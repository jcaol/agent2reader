import { createHash } from "node:crypto";
import { answerAt, answerFile, type AnswerInput, answerPath, SAVED_NOT_LISTED } from "../../../server/src/answers";
import { MAX_FILE_BYTES } from "../../../src/lib/attachments";
import { attachmentOf, FileIndex, type MayRead, type Opened, servable } from "../../../server/src/files";
import { type Entry, excluded, idleExcludes, idleMessage, type Source, Unconfirmed } from "../../../server/src/entry";
import { PRESETS, detectPreset, type Kind, type Preset } from "../../../server/src/preset";
import { GIVE_UP_AFTER_TIMEOUTS, isTimeout, reason } from "../../../server/src/reason";
import { S3Source } from "../../../server/src/s3";
import { buildCatalog, buildPage, catalogVersion, kindCounts, type Page, type PageMeta, rulesOf, webUrl } from "../../../server/src/store";
import { byPath, HOLD_QUEUED_MS, HOLD_REMOVED_MS, leftOutMessage, MAX_NAMED, refusedForGood, removedMessage, someOf, unparsedMessage, unreadMessage } from "../../../server/src/unread";
import type { KbConfig } from "./config";
import { chunks, type D1Database } from "./d1";

/**
 * One KB's index in D1, kept in step with its storage. The gateway (server/src/store.ts)
 * holds the same thing in memory; this is that store with D1 as the memory, so the
 * catalogue is built by the same code from the same files.
 */

/**
 * D1 refuses a row over 2,000,000 bytes, everything in it counted in UTF-8 (a Chinese
 * character is 3). This is a little less, for the row's own header. A page whose row would be
 * larger is listed in `skipped` instead.
 */
export const MAX_ROW_BYTES = 1_950_000;
/**
 * rowBytes: MAX_ROW_BYTES. catalogPartChars: a D1 row holds at most 2 MB. batchBytes: what one D1 batch may carry.
 * Cloudflare refuses a batch whose arguments pass 32 MiB ("Serialized RPC arguments ...
 * limited to 32MiB"); 500 pages, each stored twice (text and folded text), reached 42 MB.
 * statementBytes keeps one multi-row INSERT well inside that too. stepBytes: file text read
 * in one step, all of it in memory at once (a Worker has 128 MB). Tests lower them.
 */
export const limits = { rowBytes: MAX_ROW_BYTES, catalogPartChars: 500_000, batchBytes: 8_000_000, statementBytes: 4_000_000, stepBytes: 24_000_000 };

/** The text is stored twice (`content`, and `lc` for search), so a larger file is not even read. */
const maxPageBytes = (): number => limits.rowBytes / 2;

/** Estimated bytes each statement sends (UTF-8 is at most 3 bytes per UTF-16 unit). */
const weight = new WeakMap<object, number>();
function weighed<T extends object>(statement: T, chars: number): T {
  weight.set(statement, chars * 3);
  return statement;
}

/** Groups of at most `count` items and, past the first item, at most `bytes`. */
function groups<T>(items: T[], count: number, bytes: number, size: (item: T) => number): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  let curBytes = 0;
  for (const item of items) {
    const b = size(item);
    if (cur.length && (cur.length >= count || curBytes + b > bytes)) {
      out.push(cur);
      cur = [];
      curBytes = 0;
    }
    cur.push(item);
    curBytes += b;
  }
  if (cur.length) out.push(cur);
  return out;
}
/** Files read per sync step: keeps one cron run within the Worker's subrequest limit. */
export const READS_PER_STEP = 500;

/**
 * A listing that would remove more than this share of an indexed KB at once (and more than
 * SHRINK_MIN_PAGES pages) is not applied: storage that answers with a partial or empty
 * listing must not wipe the index. The step records a failure instead and the index stays
 * as it was; an admin confirms a real mass removal with `POST /api/admin/sync?allow_removals=<kb>`.
 */
export const SHRINK_MAX_SHARE = 0.2;
export const SHRINK_MIN_PAGES = 20;
const READ_CONCURRENCY = 12;

export interface KbRow {
  name: string;
  layout: string | null;
  version: string | null;
  updated: string | null;
  counts: string | null;
  pending: number;
  checked_at: string | null;
  failure: string | null;
}

export interface SyncResult {
  kb: string;
  read: number;
  removed: number;
  pending: number;
  changed: boolean;
  failure?: string;
  /** Pages whose search text was rewritten (see refold). */
  refolded?: number;
  /** The raw error and the pages left out, only for an admin's manual step (never shown in the app). */
  detail?: string;
}

/** The storage of a KB, or a stand-in in tests. */
export type SourceFactory = (kb: KbConfig) => Source;

export const s3Source: SourceFactory = (kb) =>
  new S3Source({
    endpoint: kb.s3.endpoint,
    bucket: kb.s3.bucket,
    prefix: kb.s3.prefix,
    region: kb.s3.region,
    accessKeyId: kb.s3.accessKeyId,
    secretAccessKey: kb.s3.secretAccessKey,
  });

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

export { reason };

export async function kbRow(db: D1Database, name: string): Promise<KbRow | null> {
  return db.prepare("SELECT * FROM kbs WHERE name = ?").bind(name).first<KbRow>();
}

/** Files each KB still had to read after its last step. */
export async function pendingByKb(db: D1Database): Promise<Map<string, number>> {
  const rows = (await db.prepare("SELECT name, pending FROM kbs WHERE pending > 0").all<{ name: string; pending: number }>()).results;
  return new Map(rows.map((r) => [r.name, r.pending]));
}

const metaOf = (page: Page): string =>
  JSON.stringify({ rules: page.rules, entry: page.entry, aliases: page.aliases, targets: page.targets, weak: page.weak, files: page.files, unparsed: page.unparsed });
/** Is a row's page unparsed? Exact: inside a JSON string a quote is always escaped. */
const UNPARSED = `instr(meta, '"unparsed":true') > 0`;
/** Does a row have the facts of earlier rules, because it has no room for new ones (rereadPages)? */
const KEPT = `instr(meta, '"kept":true') > 0`;
/** The rules a row was read by (store.ts, rulesOf), or null. They stand first: most rows are not parsed for this. */
const RULES = `CASE WHEN substr(meta, 1, 10) = '{"rules":"' THEN json_extract(meta, '$.rules') END`;

const SEE = "`detail` in the answer to POST /api/admin/sync";

const encoder = new TextEncoder();
const utf8 = (text: string): number => encoder.encode(text).length;

/** Fold for search exactly as the query is folded (queryTerms in src/lib/search.ts). */
const fold = (text: string): string => text.toLowerCase();

/** A page as its D1 row. */
interface Row {
  page: Page;
  meta: string;
  lc: string;
}

const rowOf = (page: Page): Row => ({ page, meta: metaOf(page), lc: fold(page.content) });
const rowBytes = (kb: string, r: Row): number =>
  utf8(kb) + utf8(r.page.path) + utf8(r.page.sig) + utf8(r.meta) + utf8(r.page.content) + utf8(r.lc);
const rowChars = (r: Row): number => r.page.path.length + r.meta.length + r.page.content.length + r.lc.length;

/** Insert or replace pages in one statement. */
function upsertPages(db: D1Database, kb: string, rows: Row[]) {
  return db
    .prepare(`INSERT OR REPLACE INTO pages (kb, path, sig, size, meta, content, lc, folded) VALUES ${rows.map(() => "(?, ?, ?, ?, ?, ?, ?, 1)").join(", ")}`)
    .bind(...rows.flatMap(({ page: p, meta, lc }) => [kb, p.path, p.sig, p.size, meta, p.content, lc]));
}

/**
 * The one failure that is the row's own and for ever: it is too large for D1. Every other one
 * is taken to pass (D1 busy, unreachable, moving, full, or lacking a migration): the page
 * stays as it is and is tried again. Leaving out a good page is worse than trying a bad one twice.
 */
const ROW_TOO_LARGE = /SQLITE_TOOBIG|string or blob too big|\brow (size |is )*(too (big|large)|exceed)|maximum (string, blob or table )?row size/i;
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Does `pages` take a small row right now? If so, a row that failed need not stop the others. */
async function takesRows(db: D1Database, kb: string): Promise<boolean> {
  try {
    const probe = { path: "", sig: "", size: 0, content: "" } as Page; // no file has an empty path
    await db.batch([upsertPages(db, kb, [{ page: probe, meta: "{}", lc: "" }]), db.prepare("DELETE FROM pages WHERE kb = ? AND path = ''").bind(kb)]);
    return true;
  } catch {
    return false;
  }
}

/** After this many rows in a row while the database takes none, stop trying. */
const GIVE_UP_AFTER = 3;
/** And after this many in all: every try is a request, and a step has a limited number. */
const MAX_FAILED_ROWS = 25;

/**
 * Store pages, several per statement and per batch. When a batch fails its rows are tried
 * one at a time, so one row cannot hold back the others. `refused`: rows too large for D1
 * (they would fail for ever). `left`: rows that failed for any other reason, for the next step;
 * `stuck` names those that failed while D1 took others.
 */
async function writePages(db: D1Database, kb: string, rows: Row[]) {
  const written: Row[] = [];
  const refused: Row[] = [];
  const left: Row[] = [];
  const stuck: { path: string; sig: string; why: string }[] = [];
  let error: unknown;
  let misses = 0;
  let failures = 0;
  const givenUp = () => misses >= GIVE_UP_AFTER || failures >= MAX_FAILED_ROWS;
  const perStatement = chunks(rows, 7)[0]?.length ?? 1;
  const statements = groups(rows, perStatement, limits.statementBytes / 3, rowChars);
  const weigh = (part: Row[]) => 3 * part.reduce((n, r) => n + rowChars(r), 0);
  for (const batch of groups(statements, 50, limits.batchBytes, weigh)) {
    if (!givenUp()) {
      try {
        await db.batch(batch.map((part) => upsertPages(db, kb, part)));
        written.push(...batch.flat());
        continue;
      } catch {
        // Which row it was, and whether it was a row at all, shows below.
      }
    }
    for (const row of batch.flat()) {
      if (givenUp()) {
        left.push(row);
        continue;
      }
      try {
        await upsertPages(db, kb, [row]).run();
        written.push(row);
        misses = 0;
      } catch (e) {
        if (ROW_TOO_LARGE.test(messageOf(e))) {
          refused.push(row);
          continue;
        }
        left.push(row);
        error ??= e;
        failures += 1;
        if (await takesRows(db, kb)) {
          misses = 0;
          stuck.push({ path: row.page.path, sig: row.page.sig, why: `the database did not take it: ${messageOf(e).slice(0, 200)}` });
        } else misses += 1;
      }
    }
  }
  return { written, refused, left, stuck, error };
}

interface Skip {
  path: string;
  sig: string;
  /**
   * Why a page is not indexed; null for a file that is not a page. Only a reason that names the
   * size limit settles it: with any other the file is tried again by every step, after those
   * that did not fail before, so that it cannot hold them up.
   */
  reason: string | null;
}

/**
 * A page that left the listing and is still served has a note too, beside its row in `pages`,
 * as nothing else here lasts between steps. Its `sig` holds two times in milliseconds: when it was
 * first missing, and since when files that fail are what it waits for (empty: none does).
 */
const HELD_NOTE = "deleted from the storage";
interface Hold {
  missing: number;
  failing: number | null;
}
const holdOf = (sig: string): Hold => {
  const [missing, failing] = sig.split("/");
  return { missing: Number(missing), failing: failing ? Number(failing) : null };
};
const holdSig = (h: Hold): string => `${h.missing}/${h.failing ?? ""}`;

function upsertSkipped(db: D1Database, kb: string, entries: Skip[]) {
  return chunks(entries, 4).map((part) =>
    db
      .prepare(`INSERT OR REPLACE INTO skipped (kb, path, sig, reason) VALUES ${part.map(() => "(?, ?, ?, ?)").join(", ")}`)
      .bind(...part.flatMap((e) => [kb, e.path, e.sig, e.reason])),
  );
}

/** Part of every reason below, so that a page left out under another limit is known as such. */
const sizeLimit = (): string => `a row holds ${limits.rowBytes / 1e6} MB`;
const tooLarge = (bytes: number): string => `too large: ${(bytes / 1e6).toFixed(2)} MB with the copy kept for search, ${sizeLimit()}`;

/**
 * Must an unchanged file that was left out be looked at again? Yes when it was not for its size,
 * or for a limit that is not today's, and when a version before migration 0003 left it out for
 * its size without saying so.
 */
const notSettled = (s: Skip, size: number): boolean =>
  s.reason === null ? size > maxPageBytes() : !s.reason.includes(sizeLimit());

/**
 * Pages stored before migration 0003 have search text folded by SQLite (ASCII only). Fold up
 * to `count` of them again, as new pages are; nobody has to reindex by hand. Most texts fold
 * the same either way and only get their mark. Returns how many it dealt with.
 */
export async function refold(db: D1Database, kb: string, count: number): Promise<number> {
  if (count <= 0) return 0;
  // INDEXED BY: by itself SQLite walks the primary key, that is every page's text, on every step.
  const waiting = (await db.prepare("SELECT path, size FROM pages INDEXED BY pages_to_fold WHERE kb = ? AND folded = 0 LIMIT ?").bind(kb, count).all<{ path: string; size: number }>()).results;
  if (!waiting.length) return 0;
  const part = groups(waiting, count, limits.batchBytes, (r) => r.size)[0];
  const rows = [...(await pagesByPath(db, kb, part.map((r) => r.path))).values()];
  // `folded = 0`: a page stored meanwhile by another step is already right.
  const mark = (paths: string[]) =>
    chunks(paths, 1, 1).map((some) =>
      db.prepare(`UPDATE pages SET folded = 1 WHERE kb = ? AND folded = 0 AND path IN (${some.map(() => "?").join(", ")})`).bind(kb, ...some),
    );
  const rewrite = (r: PageRow) => {
    const lc = fold(r.content);
    return weighed(db.prepare("UPDATE pages SET lc = ?, folded = 1 WHERE kb = ? AND path = ? AND sig = ? AND folded = 0").bind(lc, kb, r.path, r.sig), lc.length);
  };
  const asciiFold = (text: string) => text.replace(/[A-Z]+/g, (s) => s.toLowerCase());
  const differs = rows.filter((r) => asciiFold(r.content) !== fold(r.content));
  const same = rows.filter((r) => !differs.includes(r)).map((r) => r.path);
  await apply(db, mark(same));
  try {
    await apply(db, differs.map(rewrite));
  } catch {
    for (const r of differs) {
      try {
        await rewrite(r).run();
      } catch (e) {
        if (!ROW_TOO_LARGE.test(messageOf(e))) throw e;
        // Folding can add a few bytes; a page that no longer fits keeps the text it has.
        await apply(db, mark([r.path]));
      }
    }
  }
  return rows.length;
}

/** A row of `pages` as a sync step looks at all of them. */
interface StoredRow {
  path: string;
  sig: string;
  size: number;
  unparsed: number;
  kept: number;
  rules: string | null;
}

/** Room a row needs beside its texts and `meta`: its path, signature and what D1 adds. */
const ROW_SPARE = 10_000;

/**
 * Pages stored under other rules (from before these, or those of another layout) have the
 * titles, dates and links those gave them. Work them out again from the text that is stored
 * here, up to READS_PER_STEP in one step: nothing is read from the storage, nobody has to
 * reindex by hand, and until its turn a page is served as it was. agent2kb pages have no rules,
 * and are never touched.
 *
 * The smallest come first, so that pages which fill their rows cannot stand in the way of the
 * others. One whose row has no room for the new facts keeps the old ones and is marked with the
 * rules it was tried by (`kept`), so that it has one turn and not every one.
 */
async function rereadPages(db: D1Database, kb: string, preset: Preset, stored: StoredRow[]): Promise<{ done: Set<string>; kept: Set<string>; waiting: number }> {
  const done = new Set<string>();
  const kept = new Set<string>();
  const old = stored.filter((r) => (r.rules ?? undefined) !== rulesOf(preset)).sort((a, b) => a.size - b.size);
  const part = groups(old, READS_PER_STEP, limits.stepBytes, (r) => r.size)[0] ?? [];
  if (!part.length) return { done, kept, waiting: 0 };
  const modified = new Map<string, string | null>();
  for (const some of chunks(part.map((r) => r.path), 1, 1)) {
    const rows = await db.prepare(`SELECT path, json_extract(meta, '$.entry.modified') AS modified FROM pages WHERE kb = ? AND path IN (${some.map(() => "?").join(", ")})`).bind(kb, ...some).all<{ path: string; modified: string | null }>();
    for (const r of rows.results) modified.set(r.path, r.modified);
  }
  interface Update { path: string; sig: string; run: ReturnType<D1Database["prepare"]> }
  const together: Update[] = [];
  const alone: Update[] = [];
  for (const r of (await pagesByPath(db, kb, part.map((p) => p.path))).values()) {
    const page = buildPage(preset, { path: r.path, sig: r.sig, size: r.size, modified: modified.get(r.path) ?? null }, r.content);
    if (!page) continue;
    const meta = metaOf(page);
    const run = weighed(db.prepare("UPDATE pages SET meta = ? WHERE kb = ? AND path = ? AND sig = ?").bind(meta, kb, r.path, r.sig), meta.length);
    // One that D1 refuses would take its whole batch with it.
    (r.size * 2 + meta.length * 3 > limits.rowBytes - ROW_SPARE ? alone : together).push({ path: r.path, sig: r.sig, run });
  }
  try {
    await apply(db, together.map((u) => u.run));
    for (const u of together) done.add(u.path);
  } catch {
    alone.push(...together);
  }
  for (const u of alone) {
    try {
      await u.run.run();
      done.add(u.path);
    } catch (e) {
      if (!ROW_TOO_LARGE.test(messageOf(e))) throw e;
      const mark = `CASE WHEN ${RULES} IS NULL THEN '{"rules":' || json_quote(?) || ',"kept":true,' || substr(meta, 2) ELSE json_set(meta, '$.rules', ?, '$.kept', json('true')) END`;
      try {
        await db.prepare(`UPDATE pages SET meta = ${mark} WHERE kb = ? AND path = ? AND sig = ?`).bind(rulesOf(preset), rulesOf(preset), kb, u.path, u.sig).run();
        done.add(u.path);
        kept.add(u.path);
      } catch (e2) {
        // Not even that: it is tried again, after all others.
        if (!ROW_TOO_LARGE.test(messageOf(e2))) throw e2;
        kept.add(u.path);
      }
    }
  }
  return { done, kept, waiting: old.length - done.size };
}

function deletePaths(db: D1Database, table: "pages" | "skipped", kb: string, paths: string[]) {
  return chunks(paths, 1, 1).map((part) =>
    db.prepare(`DELETE FROM ${table} WHERE kb = ? AND path IN (${part.map(() => "?").join(", ")})`).bind(kb, ...part),
  );
}

/**
 * Run statements in batches (one round trip each, applied together), in order: at most 50
 * statements and limits.batchBytes per batch, so no batch passes D1's 32 MiB argument limit.
 */
async function apply(db: D1Database, statements: ReturnType<D1Database["prepare"]>[]): Promise<void> {
  for (const batch of groups(statements, 50, limits.batchBytes, (s) => weight.get(s) ?? 1_000)) await db.batch(batch);
}

/** Rebuild and store the catalogue from the pages in D1, then point the KB at it. */
export async function publish(db: D1Database, kb: string, layout: string, pending: number): Promise<string> {
  const rows = (await db.prepare("SELECT path, sig, meta FROM pages WHERE kb = ?").bind(kb).all<{ path: string; sig: string; meta: string }>()).results;
  const metas: PageMeta[] = rows.map((r) => {
    const m = JSON.parse(r.meta) as Omit<PageMeta, "path" | "sig">;
    // Checked again: a row from before links were checked holds the link as the page had it.
    m.entry.original_link = webUrl(m.entry.original_link);
    return { path: r.path, sig: r.sig, ...m };
  });
  const built = buildCatalog(kb, metas, PRESETS[layout as keyof typeof PRESETS]);
  const counts = JSON.stringify(kindCounts(metas.map((m) => m.entry.kind as Kind)));
  const old = await kbRow(db, kb);
  const parts: string[] = [];
  for (let i = 0; i < built.body.length; i += limits.catalogPartChars) parts.push(built.body.slice(i, i + limits.catalogPartChars));
  if (!parts.length) parts.push(built.body);
  const statements = [
    db.prepare("DELETE FROM catalog_parts WHERE kb = ? AND version = ?").bind(kb, built.version),
    // Parts may span several batches; the KB points at the new version only in the last one.
    ...parts.map((data, seq) => weighed(db.prepare("INSERT INTO catalog_parts (kb, version, seq, data) VALUES (?, ?, ?, ?)").bind(kb, built.version, seq, data), data.length)),
    db
      .prepare(
        `INSERT INTO kbs (name, layout, version, updated, counts, pending, checked_at, failure) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(name) DO UPDATE SET layout = excluded.layout, version = excluded.version, updated = excluded.updated,
           counts = excluded.counts, pending = excluded.pending, checked_at = excluded.checked_at, failure = NULL`,
      )
      .bind(kb, layout, built.version, built.updated, counts, pending, new Date().toISOString()),
  ];
  // The old catalogue goes only after the new one is in place: a reader never finds none.
  if (old?.version && old.version !== built.version) {
    statements.push(db.prepare(`DELETE FROM catalog_parts WHERE kb = ? AND version != ? AND NOT (${FILE_ROWS})`).bind(kb, built.version));
  }
  await apply(db, statements);
  forgetCatalog(kb);
  return built.version;
}

/**
 * The KB's attachments, as a list of paths: a bucket can be asked for `img/plan.png`, but not where
 * a `plan.png` is. It stands in `catalog_parts` beside the catalogue, under a version of its own
 * that no catalogue has (those are 20 hex digits), so that the database needs no new table. A
 * Worker from before this list never looks at it, and drops it when it next publishes.
 */
const FILE_ROWS = "version >= 'files:' AND version < 'files;'";

/** Store the list when it is another than before: one small query otherwise. All of it together, or nothing. */
async function keepFiles(db: D1Database, kb: string, paths: string[]): Promise<void> {
  const sorted = [...paths].sort();
  const version = sorted.length ? `files:${createHash("sha256").update(sorted.join("\n")).digest("hex").slice(0, 20)}` : "";
  const stored = (await db.prepare(`SELECT DISTINCT version FROM catalog_parts WHERE kb = ? AND ${FILE_ROWS}`).bind(kb).all<{ version: string }>()).results.map((r) => r.version);
  if (stored.join() === version) return;
  // A part ends with a whole path. servable() keeps the whole list inside one batch.
  const parts = version ? groups(sorted, Infinity, limits.catalogPartChars, (p) => p.length + 1).map((part) => part.join("\n")) : [];
  await db.batch([
    db.prepare(`DELETE FROM catalog_parts WHERE kb = ? AND ${FILE_ROWS}`).bind(kb),
    ...parts.map((data, seq) => db.prepare("INSERT INTO catalog_parts (kb, version, seq, data) VALUES (?, ?, ?, ?)").bind(kb, version, seq, data)),
  ]);
}

const fileIndexes = new Map<string, { version: string; index: FileIndex }>();

/** The list, made ready for looking things up; kept in this isolate until it changes. */
async function filesOf(db: D1Database, kb: string): Promise<FileIndex | null> {
  const version = (await db.prepare(`SELECT version FROM catalog_parts WHERE kb = ? AND ${FILE_ROWS} LIMIT 1`).bind(kb).first<{ version: string }>())?.version;
  if (!version) return null;
  const hit = fileIndexes.get(kb);
  if (hit?.version === version) return hit.index;
  const parts = (await db.prepare("SELECT data FROM catalog_parts WHERE kb = ? AND version = ? ORDER BY seq").bind(kb, version).all<{ data: string }>()).results;
  const index = new FileIndex(parts.flatMap((p) => p.data.split("\n")));
  fileIndexes.set(kb, { version, index });
  return index;
}

/** The file `wanted` stands for on a page (see attachmentOf). Nothing is asked of the storage. */
export async function attachment(db: D1Database, kb: string, layout: string | null, from: string, wanted: string, mayRead: MayRead): Promise<string | undefined> {
  const preset = PRESETS[layout as keyof typeof PRESETS];
  const index = preset && (await filesOf(db, kb));
  if (!index) return undefined;
  const page = await db
    .prepare("SELECT path, sig, content, json_extract(meta, '$.entry.kind') AS kind, json_extract(meta, '$.entry.source') AS source, json_extract(meta, '$.entry.title') AS title FROM pages WHERE kb = ? AND path = ?")
    .bind(kb, from)
    .first<{ path: string; sig: string; content: string; kind: string; source: string; title: string }>();
  return page ? attachmentOf(index, preset, { ...page, kb }, wanted, mayRead) : undefined;
}

export async function openFile(source: Source, path: string, sig: string | undefined): Promise<Opened> {
  return (await source.open?.(path, sig, MAX_FILE_BYTES)) ?? { state: "missing" };
}

async function noteState(db: D1Database, kb: string, fields: { failure?: string | null; layout?: string; pending?: number }): Promise<void> {
  await db
    .prepare(
      `INSERT INTO kbs (name, layout, pending, checked_at, failure) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(name) DO UPDATE SET layout = COALESCE(excluded.layout, kbs.layout), pending = COALESCE(?, kbs.pending),
         checked_at = CASE WHEN excluded.failure IS NULL THEN excluded.checked_at ELSE kbs.checked_at END, failure = excluded.failure`,
    )
    .bind(kb, fields.layout ?? null, fields.pending ?? 0, new Date().toISOString(), fields.failure ?? null, fields.pending ?? null)
    .run();
}

/**
 * One sync step for a KB: list the storage, read up to `budget` new or changed files,
 * drop removed ones, and rebuild the catalogue if anything changed. A first sync of a
 * large KB takes several steps.
 *
 * A device deletes its copy of any page the catalogue does not list. So the first catalogue is
 * published only when every page is in (until then the KB is "not indexed yet"), and later
 * pages that left the listing stay until all new ones are in: they may be the same, renamed.
 * But a deleted page does not depend on a broken file: once every new file has had its turn and
 * some have failed for HOLD_REMOVED_MS, it goes. Files that only wait for their turn (a step
 * reads `budget`) are worth waiting for, up to HOLD_QUEUED_MS.
 */
export async function syncKb(db: D1Database, kb: KbConfig, source: Source, budget = READS_PER_STEP, allowRemovals = false, explain = false): Promise<SyncResult> {
  const result: SyncResult = { kb: kb.name, read: 0, removed: 0, pending: 0, changed: false };
  try {
    const row = await kbRow(db, kb.name);
    let preset: Preset;
    if (kb.layout !== "auto") preset = PRESETS[kb.layout];
    else if (row?.layout && row.layout in PRESETS) preset = PRESETS[row.layout as keyof typeof PRESETS];
    else preset = PRESETS[detectPreset(await source.topLevel())];

    const listed = new Map<string, Entry>();
    const found = await source.list();
    const others = kb.attachments === false ? [] : (source.attachments?.() ?? []);
    const idle = idleExcludes([...found.map((e) => e.path), ...others], kb.exclude ?? []);
    for (const entry of found) {
      if (excluded(entry.path, kb.exclude ?? [])) continue;
      if (entry.path.split("/").some((seg) => preset.hidden(seg))) continue;
      if (preset.kindOf(entry.path, {}) === null) continue;
      listed.set(entry.path, entry);
    }
    const known = new Map<string, string>();
    const pageRows = (await db.prepare(`SELECT path, sig, size, ${UNPARSED} AS unparsed, ${KEPT} AS kept, ${RULES} AS rules FROM pages WHERE kb = ?`).bind(kb.name).all<StoredRow>()).results;
    const skipRows = (await db.prepare("SELECT path, sig, reason FROM skipped WHERE kb = ?").bind(kb.name).all<Skip>()).results;
    const pagePaths = new Set(pageRows.map((r) => r.path));
    for (const r of pageRows) known.set(r.path, r.sig);
    const { done: reread, kept, waiting: toReread } = await rereadPages(db, kb.name, preset, pageRows.filter((r) => listed.has(r.path)));
    const failedBefore = new Set<string>();
    const holds = new Map<string, Hold>();
    for (const r of skipRows) {
      if (r.reason === HELD_NOTE) holds.set(r.path, holdOf(r.sig));
      else if (notSettled(r, listed.get(r.path)?.size ?? 0)) failedBefore.add(r.path);
      else known.set(r.path, r.sig);
    }

    const late = (e: Entry) => Number(failedBefore.has(e.path));
    const stale = [...listed.values()].filter((e) => known.get(e.path) !== e.sig).sort((a, b) => late(a) - late(b));
    const goneFromPages = pageRows.filter((r) => !listed.has(r.path)).map((r) => r.path);
    const staleNow = new Set(stale.map((e) => e.path));
    if (!allowRemovals && goneFromPages.length > SHRINK_MIN_PAGES && goneFromPages.length > pageRows.length * SHRINK_MAX_SHARE) {
      result.failure = `storage listed ${listed.size} files but ${goneFromPages.length} of ${pageRows.length} indexed pages are missing; index kept, nothing removed. If they were moved or deleted on purpose, an admin has to confirm it: POST /api/admin/sync?allow_removals=${encodeURIComponent(kb.name)}`;
      await noteState(db, kb.name, { failure: result.failure });
      return result;
    }
    const files = servable(others, preset, kb.exclude ?? []);
    // Pages come first: without this list pictures are only named, and the next step tries again.
    const filesError = await keepFiles(db, kb.name, files.paths).then(() => null, (e: unknown) => e);
    // By count and by size: everything read here is in memory at once. A file too large to
    // store is not read, so it costs nothing.
    const now = budget > 0 ? (groups(stale, budget, limits.stepBytes, (e) => (e.size > maxPageBytes() ? 0 : e.size))[0] ?? []) : [];
    const later = stale.slice(now.length);

    const rows: Row[] = [];
    const skipped: Skip[] = [];
    /** Path and error; null for a file that was not tried any more. */
    let failed = new Map<string, unknown>();
    let timeouts = 0;
    await mapLimit(now, READ_CONCURRENCY, async (entry) => {
      const { path, sig } = entry;
      if (entry.size > maxPageBytes()) return void skipped.push({ path, sig, reason: tooLarge(entry.size * 2) });
      if (timeouts >= GIVE_UP_AFTER_TIMEOUTS) return void failed.set(path, null);
      try {
        const page = buildPage(preset, entry, await source.read(path));
        if (!page) return void skipped.push({ path, sig, reason: null });
        const row = rowOf(page);
        const bytes = rowBytes(kb.name, row);
        if (bytes > limits.rowBytes) skipped.push({ path, sig, reason: tooLarge(bytes) });
        else rows.push(row);
      } catch (e) {
        failed.set(path, e); // stays stale; read again on the next step
        if (isTimeout(e)) timeouts += 1;
      }
    });
    failed = byPath(failed);
    const { written, refused, left, stuck, error: writeError } = await writePages(db, kb.name, rows);
    skipped.push(...refused.map((r) => ({ path: r.page.path, sig: r.page.sig, reason: `${tooLarge(rowBytes(kb.name, r))}; the database refused it` })));
    result.read = written.length + skipped.length;
    const absent = new Map([...failed].filter(([path]) => !pagePaths.has(path)));
    const control = written[0]?.page.path ?? pageRows.find((r) => listed.has(r.path))?.path;
    const leftOut = await refusedForGood(absent, control, (path) => source.read(path));
    const passing = new Map([...failed].filter(([path]) => !leftOut.has(path)));
    result.pending = later.length + passing.size + left.length;
    const isNew = (path: string) => !pagePaths.has(path);
    // New files that had their turn, in this step or before (then there is a note), and failed.
    const triedBefore = new Set(skipRows.filter((r) => failedBefore.has(r.path) && r.sig === listed.get(r.path)?.sig).map((r) => r.path));
    const failing = [...later.map((e) => e.path).filter((path) => triedBefore.has(path)), ...passing.keys(), ...left.map((r) => r.page.path)].some(isNew);
    // New files that had no turn yet: no room in this step, or it gave up after some time-outs.
    const waiting = [...later.map((e) => e.path), ...[...passing].filter(([, e]) => e === null).map(([path]) => path)].some((path) => isNew(path) && !triedBefore.has(path));
    const complete = !failing && !waiting;
    // Their turn comes, unless the storage gives us nothing at all: then that is what fails.
    const queued = waiting && (result.read > 0 || timeouts < GIVE_UP_AFTER_TIMEOUTS);
    const notes = [
      ...[...leftOut].map(([path, why]) => ({ path, why: `refused: ${why}` })),
      ...[...passing].filter(([, e]) => e !== null).map(([path, e]) => ({ path, why: `waiting: ${reason(e)}` })),
      ...stuck.map(({ path, why }) => ({ path, why: `waiting: ${why}` })),
    ];
    // Nobody has these pages of a KB not published yet, and an admin's word is enough.
    const holding = !complete && !allowRemovals && !!row?.version;
    const time = Date.now();
    const held = new Map<string, Hold>();
    for (const path of holding ? goneFromPages : []) {
      const before = holds.get(path);
      const hold = { missing: before?.missing ?? time, failing: failing || !queued ? (before?.failing ?? time) : null };
      const over = time - hold.missing >= HOLD_QUEUED_MS || (!queued && time - hold.failing! >= HOLD_REMOVED_MS);
      if (!over) held.set(path, hold);
    }
    const removed = goneFromPages.filter((path) => !held.has(path));
    const same = new Map(skipRows.map((r) => [r.path, `${r.sig} ${r.reason}`]));
    const noted = [
      ...[...held].map(([path, hold]) => ({ path, sig: holdSig(hold), reason: HELD_NOTE })),
      ...notes.map(({ path, why }) => ({ path, sig: listed.get(path)!.sig, reason: why })),
    ];
    // Gone, or a note about a page that is in after all, or that is back.
    const keep = new Set([...noted, ...skipped].map((r) => r.path));
    const goneFromSkipped = skipRows
      .filter((r) => !keep.has(r.path) && (!listed.has(r.path) || r.reason === HELD_NOTE || (failedBefore.has(r.path) && !staleNow.has(r.path))))
      .map((r) => r.path);
    // A path that became a non-page (or too large) leaves `pages`, and the reverse.
    const nowSkipped = skipped.filter((e) => pagePaths.has(e.path)).map((e) => e.path);
    const skippedBefore = new Set(skipRows.map((r) => r.path));
    const nowPages = written.filter((r) => skippedBefore.has(r.page.path)).map((r) => r.page.path);
    await apply(db, [
      ...upsertSkipped(db, kb.name, [...skipped, ...noted.filter((r) => same.get(r.path) !== `${r.sig} ${r.reason}`)]),
      ...deletePaths(db, "pages", kb.name, [...removed, ...nowSkipped]),
      ...deletePaths(db, "skipped", kb.name, [...goneFromSkipped, ...nowPages]),
    ]);
    result.removed = removed.length;
    result.changed = reread.size > 0 || written.length > 0 || removed.length > 0 || nowSkipped.length > 0;
    // An earlier step may have stored pages and stopped before it published them: compare
    // what is stored with what is served, not only what this step did.
    const stored = new Map<string, { path: string; sig: string; rules?: string }>(
      pageRows.map((r) => [r.path, { path: r.path, sig: r.sig, rules: (reread.has(r.path) ? rulesOf(preset) : r.rules) ?? undefined }]),
    );
    for (const path of [...removed, ...nowSkipped]) stored.delete(path);
    for (const r of written) stored.set(r.page.path, r.page);
    const behind = row?.version !== catalogVersion(stored.values());
    if ((result.changed || behind) && (complete || row?.version)) await publish(db, kb.name, preset.name, result.pending);
    else await noteState(db, kb.name, { layout: preset.name, pending: result.pending, failure: null });
    // Files that would not read are retried next step, but never silently: say so.
    const problems: string[] = [];
    if (passing.size) problems.push(unreadMessage(passing, now.length, SEE));
    if (leftOut.size) problems.push(leftOutMessage(leftOut, SEE));
    if (left.length) {
      // Those that failed while others were stored come first: somebody may have to look at them.
      const paths = [...new Set([...stuck.map((r) => r.path), ...left.map((r) => r.page.path)])];
      problems.push(`${left.length} of ${now.length} files could not be stored in the index; they are tried again (${someOf(paths, SEE)})`);
    }
    // Not when a large change is only taking several steps: nothing is wrong then.
    const waited = holding && goneFromPages.length ? removedMessage(removed.length, held.size, queued) : "";
    if (waited && problems.length) problems.push(waited);
    const settledNow = new Set([...skipped.map((s) => s.path), ...written.map((r) => r.page.path), ...removed]);
    const unparsed = [...written.filter((r) => r.page.unparsed).map((r) => r.page.path), ...pageRows.filter((r) => r.unparsed && !settledNow.has(r.path)).map((r) => r.path)].sort();
    if (unparsed.length) problems.push(unparsedMessage(unparsed, SEE));
    const asBefore = [...new Set([...pageRows.filter((r) => r.kept && !reread.has(r.path)).map((r) => r.path), ...kept])].filter((path) => !settledNow.has(path)).sort();
    if (asBefore.length) problems.push(`${asBefore.length} page(s) keep the title, date and links an earlier version gave them: the text leaves no room for new ones in the index (${someOf(asBefore, SEE)})`);
    if (problems.length) {
      result.failure = problems.join("; ");
      await noteState(db, kb.name, { layout: preset.name, pending: result.pending, failure: result.failure });
    }
    if (explain) {
      const details = left.length ? [messageOf(writeError).slice(0, 400)] : [];
      const out = (await db.prepare("SELECT path, reason FROM skipped WHERE kb = ? AND reason IS NOT NULL ORDER BY path").bind(kb.name).all<{ path: string; reason: string }>()).results;
      const list = (state: string, some: typeof out) => {
        details.push(...some.slice(0, MAX_NAMED).map((s) => `${state}: ${s.path} (${s.reason})`));
        if (some.length > MAX_NAMED) details.push(`and ${some.length - MAX_NAMED} more ${state}`);
      };
      const again = (why: string) => why.startsWith("waiting:");
      details.push(...out.filter((s) => s.reason !== HELD_NOTE && !again(s.reason)).map((s) => `not indexed: ${s.path} (${s.reason})`));
      list("to be tried again", out.filter((s) => again(s.reason)));
      list("still shown", out.filter((s) => s.reason === HELD_NOTE));
      if (waited) details.push(waited);
      details.push(...unparsed.slice(0, MAX_NAMED).map((path) => `shown as plain text: ${path} (its frontmatter or links cannot be understood)`));
      if (unparsed.length > MAX_NAMED) details.push(`and ${unparsed.length - MAX_NAMED} more shown as plain text`);
      details.push(...asBefore.slice(0, MAX_NAMED).map((path) => `as an earlier version read it: ${path}`));
      if (idle.length) details.push(idleMessage(idle));
      if (filesError) details.push(`the list of attachments was not stored: ${messageOf(filesError).slice(0, 200)}`);
      if (files.left) details.push(`${files.left} attachment(s) are not served: more than there is room for in the list`);
      if (toReread) details.push(`${toReread} page(s) still to be read by this version's rules, in the next steps`);
      if (details.length) result.detail = details.join("; ");
    }
  } catch (e) {
    result.failure = reason(e);
    if (explain) result.detail = (e instanceof Error ? `${e.name}: ${e.message}` : String(e)).slice(0, 400);
    // When D1 itself is what fails, this fails too; the other KBs still get their turn.
    await noteState(db, kb.name, { failure: result.failure }).catch(() => undefined);
  }
  return result;
}

// ── reading ──

const catalogs = new Map<string, { version: string; body: string }>();

function forgetCatalog(kb: string): void {
  catalogs.delete(kb);
  searchIndexes.delete(kb);
}

/**
 * A catalogue from before links were checked holds each page's link as the page had it, a
 * `javascript:` one too, and is rebuilt only when its KB changes: check the links on the way
 * out as well. The match is exact: a quote inside a JSON string is always escaped.
 */
const webLinksOnly = (body: string): string =>
  body.replace(/"original_link":("[^"\\]*(?:\\.[^"\\]*)*")/g, (whole, link: string) => (webUrl(JSON.parse(link) as string) ? whole : '"original_link":""'));

/** The catalogue served now, cached in this isolate by version. */
export async function catalog(db: D1Database, kb: string, version: string): Promise<string | null> {
  const hit = catalogs.get(kb);
  if (hit?.version === version) return hit.body;
  const parts = (await db.prepare("SELECT data FROM catalog_parts WHERE kb = ? AND version = ? ORDER BY seq").bind(kb, version).all<{ data: string }>()).results;
  if (!parts.length) return null;
  const body = webLinksOnly(parts.map((p) => p.data).join(""));
  catalogs.set(kb, { version, body });
  return body;
}

export interface PageRow {
  path: string;
  sig: string;
  size: number;
  content: string;
}

export async function page(db: D1Database, kb: string, path: string): Promise<PageRow | null> {
  return db.prepare("SELECT path, sig, size, content FROM pages WHERE kb = ? AND path = ?").bind(kb, path).first<PageRow>();
}

export async function pagesByPath(db: D1Database, kb: string, paths: string[]): Promise<Map<string, PageRow>> {
  const out = new Map<string, PageRow>();
  for (const part of chunks([...new Set(paths)], 1, 1)) {
    const rows = await db
      .prepare(`SELECT path, sig, size, content FROM pages WHERE kb = ? AND path IN (${part.map(() => "?").join(", ")})`)
      .bind(kb, ...part)
      .all<PageRow>();
    for (const r of rows.results) out.set(r.path, r);
  }
  return out;
}

/**
 * The pages asked for, in that order, up to `maxBytes` (past it by at most one page). The
 * sizes are read first, so the rest is never loaded: `deferred` names it.
 */
export async function pagesWithin(db: D1Database, kb: string, paths: string[], maxBytes: number): Promise<{ pages: Map<string, PageRow>; deferred: Set<string> }> {
  const wanted = [...new Set(paths)];
  const sizes = new Map<string, number>();
  for (const part of chunks(wanted, 1, 1)) {
    const rows = await db
      .prepare(`SELECT path, size FROM pages WHERE kb = ? AND path IN (${part.map(() => "?").join(", ")})`)
      .bind(kb, ...part)
      .all<{ path: string; size: number }>();
    for (const r of rows.results) sizes.set(r.path, r.size);
  }
  const load: string[] = [];
  const deferred = new Set<string>();
  let total = 0;
  for (const path of wanted) {
    const size = sizes.get(path);
    if (size === undefined) continue;
    if (total >= maxBytes) deferred.add(path);
    else {
      load.push(path);
      total += size;
    }
  }
  return { pages: await pagesByPath(db, kb, load), deferred };
}

/** Search indexes (parsed catalogues) per KB, built on first use in this isolate (see search.ts). */
export const searchIndexes = new Map<string, unknown>();

/**
 * Save an answer as a new file in the KB's storage, then index it at once. Only pages
 * this KB serves may be cited; their titles come from the index, not from the browser.
 *
 * Throws when nothing was written, or Unconfirmed when that is not known. Once the file is in
 * the storage the answer is saved, even if the index cannot take it now (`warning`): reported
 * as a failure, it would be saved a second time. The next sync step finds the file. The same
 * answer again gives the path it has, or tries the one whose saving was not confirmed.
 */
export async function saveAnswer(db: D1Database, kb: KbConfig, source: Source, input: AnswerInput, now = new Date()): Promise<{ path: string; version: string; warning?: string }> {
  const row = await kbRow(db, kb.name);
  const layout = (row?.layout ?? (kb.layout === "auto" ? null : kb.layout)) as keyof typeof PRESETS | null;
  if (!layout || !(layout in PRESETS)) throw new Error("the KB has not been indexed yet");
  const titles = await titlesOf(db, kb.name, input.sources.map((s) => s.path));
  const sources = input.sources.filter((s) => titles.has(s.path)).map((s) => ({ n: s.n, path: s.path, title: titles.get(s.path)! }));
  const answer = { ...input, sources };
  const earlier = await savedBefore(db, kb.name, layout, answer);
  if (earlier?.indexed) return { path: earlier.path, version: row?.version ?? "" };
  const path = earlier?.path ?? answerPath(layout, input.question, now);
  const content = answerAt(layout, answer, path) ?? answerFile(layout, answer, now);
  try {
    await source.create(path, content);
  } catch (e) {
    if (e instanceof Unconfirmed) {
      // For the next try, in any isolate. The sync reads the file, or drops the note if there is none.
      await apply(db, upsertSkipped(db, kb.name, [{ path, sig: hashOf(content), reason: UNCONFIRMED_NOTE }])).catch(() => undefined);
    }
    throw e;
  }
  const entry: Entry = { path, sig: `saved-${now.getTime()}`, size: new TextEncoder().encode(content).length, modified: now.toISOString() };
  try {
    const built = buildPage(PRESETS[layout], entry, content);
    if (built) await upsertPages(db, kb.name, [rowOf(built)]).run();
    // The storage's own ETag replaces `sig` on the next sync, which reads the file once more.
    return { path, version: await publish(db, kb.name, layout, row?.pending ?? 0) };
  } catch {
    return { path, version: row?.version ?? "", warning: SAVED_NOT_LISTED };
  }
}

const UNCONFIRMED_NOTE = "waiting: an answer the storage did not confirm";
const hashOf = (text: string): string => createHash("sha256").update(text).digest("hex");

/** Where this very answer is already: in the index, or sent to the storage without an answer. */
async function savedBefore(db: D1Database, kb: string, layout: keyof typeof PRESETS, answer: AnswerInput): Promise<{ path: string; indexed: boolean } | null> {
  // The names it can have differ in their time only. A range of the primary key, not a scan.
  const [folder, rest] = answerPath(layout, answer.question, new Date(2000, 0, 1)).split("20000101-000000");
  const names = async (sql: string) => (await db.prepare(sql).bind(kb, folder, `${folder}:`, folder.length + 16, rest).all<{ path: string; sig: string }>()).results;
  // `:` follows the digits; 15 characters of time. (Not LIKE: D1 takes patterns of 50 bytes at most.)
  const range = "kb = ? AND path >= ? AND path < ? AND substr(path, ?) = ?";
  const known = await names(`SELECT path, sig FROM pages WHERE ${range} ORDER BY path DESC LIMIT 50`);
  const texts = await pagesByPath(db, kb, known.map((r) => r.path));
  for (const [path, p] of texts) if (answerAt(layout, answer, path) === p.content) return { path, indexed: true };
  const notes = await names(`SELECT path, sig FROM skipped WHERE ${range} AND reason = '${UNCONFIRMED_NOTE}'`);
  const note = notes.find((r) => hashOf(answerAt(layout, answer, r.path) ?? "") === r.sig);
  return note ? { path: note.path, indexed: false } : null;
}

async function titlesOf(db: D1Database, kb: string, paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const part of chunks(paths, 1, 1)) {
    const rows = await db
      .prepare(`SELECT path, json_extract(meta, '$.entry.title') AS title FROM pages WHERE kb = ? AND path IN (${part.map(() => "?").join(", ")})`)
      .bind(kb, ...part)
      .all<{ path: string; title: string }>();
    for (const r of rows.results) out.set(r.path, r.title);
  }
  return out;
}
