import { type DBSchema, type IDBPDatabase, openDB } from "idb";
import { clearFiles, fileOwners } from "./files-db";
import { databaseNames, keyOf } from "./legacy";
import type { Mark } from "./marks";
import type { Catalog, PagePayload } from "./types";
import type { VisitState } from "./visits";

interface StoredCatalog {
  connId: string;
  catalog: Catalog;
  syncedAt: number;
}

interface StoredPage extends PagePayload {
  connId: string;
}

/** The map as last drawn: reopening is instant, and a changed KB starts from where things were. */
export interface StoredLayout {
  connId: string;
  /** Catalogue version the layout was computed for. */
  version: string;
  paths: string[];
  xy: Float32Array;
  l1: Int32Array;
  l2: Int32Array;
  /** Cluster key -> colour slot, so a cluster keeps its colour. */
  slots: Record<string, number>;
}

interface Schema extends DBSchema {
  layouts: { key: string; value: StoredLayout };
  catalogs: { key: string; value: StoredCatalog };
  pages: { key: [string, string]; value: StoredPage; indexes: { byConn: string } };
  visits: { key: string; value: VisitState };
  marks: { key: string; value: Mark; indexes: { byConn: string } };
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

/**
 * Two versions of the app open at once, when a release changes the database: `waiting`, an
 * older tab holds it and this one cannot start; `outdated`, this tab is the older one and has
 * just let go. The app sets the handler.
 */
export type StorageEventKind = "waiting" | "outdated";
let onStorageEvent: (kind: StorageEventKind) => void = () => undefined;
export function setStorageHandler(handler: (kind: StorageEventKind) => void): void {
  onStorageEvent = handler;
}

function db(): Promise<IDBPDatabase<Schema>> {
  if (dbPromise) return dbPromise;
  const opening = databaseNames().then(({ main, version }) => openDB<Schema>(main, version, {
    upgrade(d, oldVersion) { // to 4: nothing (legacy.ts)
      if (oldVersion < 1) {
        d.createObjectStore("catalogs", { keyPath: "connId" });
        d.createObjectStore("pages", { keyPath: ["connId", "path"] }).createIndex("byConn", "connId");
      }
      if (oldVersion < 2) d.createObjectStore("layouts", { keyPath: "connId" });
      if (oldVersion < 3) {
        d.createObjectStore("visits", { keyPath: "connId" });
        d.createObjectStore("marks", { keyPath: "id" }).createIndex("byConn", "connId");
      }
    },
    blocked: () => onStorageEvent("waiting"),
    blocking: () => {
      // A newer version waits for this tab: let go at once, or it hangs for as long as we are open.
      forgetHandle();
      void opening.then((d) => d.close(), () => undefined);
      onStorageEvent("outdated");
    },
    // The browser closed it (storage cleared, iOS reclaiming memory): the next use opens it again.
    terminated: () => forgetHandle(),
  }));
  const forgetHandle = () => {
    if (dbPromise === opening) dbPromise = null;
  };
  dbPromise = opening;
  // A failure is not kept: a private window or a full disk may pass, and the next use tries again.
  opening.catch(forgetHandle);
  return opening;
}

/** The device has no room left for this site. */
export function isQuotaError(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name;
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED";
}

const ASKED_KEY = "persist-asked";

/**
 * Ask the browser not to clear this site when space runs short: highlights exist nowhere
 * else. After a first full copy, and once on devices that had theirs before this was asked;
 * not on every start, since some browsers put the question to the reader.
 */
export async function askToPersist(first: boolean): Promise<void> {
  try {
    if (!navigator.storage?.persist || (!first && localStorage.getItem(keyOf(ASKED_KEY)))) return;
    localStorage.setItem(keyOf(ASKED_KEY), "1");
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // not supported or not allowed: the copy is kept as long as the browser likes
  }
}

/** Where a sync keeps what it downloads. */
export interface Disk {
  loadCatalog(connId: string): Promise<Pick<StoredCatalog, "catalog"> | undefined>;
  saveCatalog(connId: string, catalog: Catalog): Promise<void>;
  savePages(connId: string, pages: PagePayload[]): Promise<void>;
  deletePages(connId: string, paths: string[]): Promise<void>;
}

/**
 * For a browser that will not store: the pages live in memory until the tab closes, so
 * reading goes on while online. Only the catalogue is held here, to ask for changes only.
 */
export function memoryDisk(): Disk {
  let held: Catalog | undefined;
  return {
    loadCatalog: async () => held && { catalog: held },
    saveCatalog: async (_connId, catalog) => {
      held = catalog;
    },
    savePages: async () => undefined,
    deletePages: async () => undefined,
  };
}

export async function loadCatalog(connId: string): Promise<StoredCatalog | undefined> {
  return (await db()).get("catalogs", connId);
}

export async function saveCatalog(connId: string, catalog: Catalog): Promise<void> {
  await (await db()).put("catalogs", { connId, catalog, syncedAt: Date.now() });
}

export async function loadPage(connId: string, path: string): Promise<PagePayload | undefined> {
  return (await db()).get("pages", [connId, path]);
}

export async function loadPages(connId: string): Promise<PagePayload[]> {
  return (await db()).getAllFromIndex("pages", "byConn", connId);
}

export async function savePages(connId: string, pages: PagePayload[]): Promise<void> {
  const tx = (await db()).transaction("pages", "readwrite");
  try {
    await Promise.all([...pages.map((p) => tx.store.put({ ...p, connId })), tx.done]);
  } catch (error) {
    // The puts of an aborted transaction fail with AbortError; the reason is on the transaction.
    throw tx.error ?? error;
  }
}

export async function deletePages(connId: string, paths: string[]): Promise<void> {
  const tx = (await db()).transaction("pages", "readwrite");
  await Promise.all([...paths.map((p) => tx.store.delete([connId, p])), tx.done]);
}

/** Forget everything kept for a connection (it was removed, or the user asked to clear the copy). */
export async function clearConnection(connId: string): Promise<void> {
  // Neither waits for the other to succeed; either failing is an error, so that somebody notices.
  const files = clearFiles(connId).then(() => null, (error: unknown) => ({ error }));
  const d = await db();
  // Highlights go too: their quotes are KB text, and a signed-out device keeps none of it.
  const tx = d.transaction(["pages", "catalogs", "layouts", "visits", "marks"], "readwrite");
  const keys = await tx.objectStore("pages").index("byConn").getAllKeys(connId);
  const marks = await tx.objectStore("marks").index("byConn").getAllKeys(connId);
  await Promise.all([
    ...keys.map((k) => tx.objectStore("pages").delete(k)),
    ...marks.map((k) => tx.objectStore("marks").delete(k)),
    tx.objectStore("visits").delete(connId),
    tx.objectStore("catalogs").delete(connId),
    tx.objectStore("layouts").delete(connId),
    tx.done,
  ]);
  const failed = await files;
  if (failed) throw failed.error;
}

/**
 * Remove what is kept for connections that no longer exist: a clear that failed, or a write
 * that landed after it. `known` is asked after the device was read, so a connection added in
 * the meantime is never taken for a leftover; when it cannot tell, nothing is removed.
 */
export async function clearLeftovers(known: () => Set<string> | null): Promise<string[]> {
  const d = await db();
  const ids = await fileOwners().catch(() => new Set<string>());
  for (const name of ["catalogs", "layouts", "visits"] as const) for (const id of await d.getAllKeys(name)) ids.add(id);
  for (const name of ["pages", "marks"] as const) {
    let cursor = await d.transaction(name).store.index("byConn").openKeyCursor(null, "nextunique");
    while (cursor) {
      ids.add(cursor.key);
      cursor = await cursor.continue();
    }
  }
  const keep = known();
  const gone = keep ? [...ids].filter((id) => !keep.has(id)) : [];
  for (const id of gone) await clearConnection(id);
  return gone;
}

export async function loadLayout(connId: string): Promise<StoredLayout | undefined> {
  return (await db()).get("layouts", connId);
}

export async function saveLayout(layout: StoredLayout): Promise<void> {
  await (await db()).put("layouts", layout);
}

export async function loadVisit(connId: string): Promise<VisitState | undefined> {
  return (await db()).get("visits", connId);
}

export async function saveVisit(state: VisitState): Promise<void> {
  await (await db()).put("visits", state);
}

export async function loadMarks(connId: string): Promise<Mark[]> {
  return (await db()).getAllFromIndex("marks", "byConn", connId);
}

export async function saveMark(mark: Mark): Promise<void> {
  await (await db()).put("marks", mark);
}

export async function deleteMark(id: string): Promise<void> {
  await (await db()).delete("marks", id);
}
