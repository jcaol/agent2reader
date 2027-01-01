import type { Gateway } from "./api";
import * as store from "./db";
import type { Disk } from "./db";
import type { Catalog, CatalogPage, PagePayload } from "./types";

export const BATCH = 200;

export interface SyncProgress {
  done: number;
  total: number;
}

export interface SyncOptions {
  onProgress?: (p: SyncProgress) => void;
  /** Stops the run: nothing is written to the device after it fires. */
  signal?: AbortSignal;
  /** Where the copy is kept; the device's own storage unless it cannot be used. */
  disk?: Disk;
}

export interface SyncResult {
  catalog: Catalog;
  /** Pages downloaded in this run. */
  fetched: number;
  removed: number;
  /** The first complete copy of this KB on the device. */
  first: boolean;
  /** True when the server said nothing changed and nothing was missing locally. */
  upToDate: boolean;
}

/**
 * Raw sources are the bulk of the bytes and rarely read: one is fetched when it is
 * opened. Everything else is kept on the device. Decided by kind, not folder, so it
 * holds for every layout the gateway reads.
 */
export function isSynced(page: Pick<CatalogPage, "kind">): boolean {
  return page.kind !== "raw";
}

/**
 * What to download and what to drop, given the catalogue and the etags held locally.
 * Pure, so the rule is testable: a page is fetched when it is new or its etag differs,
 * and dropped when the catalogue no longer lists it.
 */
export function planSync(catalog: Catalog, have: Map<string, string>): { fetch: string[]; remove: string[] } {
  const listed = new Map(catalog.pages.map((p) => [p.path, p]));
  const fetch: string[] = [];
  for (const [path, page] of listed) {
    if (isSynced(page) ? have.get(path) !== page.etag : have.has(path) && have.get(path) !== page.etag) {
      fetch.push(path);
    }
  }
  const remove = [...have.keys()].filter((path) => !listed.has(path));
  return { fetch, remove };
}

/**
 * One-way sync: the gateway is the truth, the device holds a copy.
 *
 * Interrupted runs resume for free: pages are written batch by batch, and the next
 * run only asks for what is still missing. The catalogue is saved last, so a stored
 * catalogue always describes pages that are (almost all) already on the device.
 */
export async function sync(
  gw: Gateway,
  connId: string,
  contents: Map<string, PagePayload>,
  { onProgress, signal, disk = store }: SyncOptions = {},
): Promise<SyncResult> {
  const stored = await disk.loadCatalog(connId);
  const fresh = await gw.catalog(stored?.catalog.version, signal);
  signal?.throwIfAborted();
  const catalog = fresh ?? stored!.catalog;
  const have = new Map([...contents].map(([path, p]) => [path, p.etag]));
  const plan = planSync(catalog, have);

  let done = 0;
  let queue = plan.fetch;
  onProgress?.({ done, total: queue.length });
  while (queue.length) {
    const asked = queue.slice(0, BATCH);
    const res = await gw.pages(asked, signal);
    // The connection may have been cleared while this batch was on its way.
    signal?.throwIfAborted();
    if (!res.pages.length && res.deferred.length) throw new Error("gateway returned no pages");
    await disk.savePages(connId, res.pages);
    for (const p of res.pages) contents.set(p.path, p);
    done += res.pages.length + res.missing.length;
    // Deferred pages go back to the front; missing ones vanished between the two requests.
    queue = [...res.deferred, ...queue.slice(BATCH)];
    onProgress?.({ done, total: plan.fetch.length });
  }
  signal?.throwIfAborted();
  if (plan.remove.length) {
    await disk.deletePages(connId, plan.remove);
    for (const path of plan.remove) contents.delete(path);
  }
  signal?.throwIfAborted();
  if (fresh) await disk.saveCatalog(connId, catalog);
  return {
    catalog,
    fetched: done,
    removed: plan.remove.length,
    first: !stored,
    upToDate: !fresh && !plan.fetch.length && !plan.remove.length,
  };
}
