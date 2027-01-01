import { createHash } from "node:crypto";
import { parse as parseYaml } from "yaml";
import { MARKDOWN_EXT, pathKey, pathKeys, splitNote as split } from "../../src/lib/links";
import { cleanTarget, extractTargets, MAX_TARGET, resolutionTable, resolve } from "./links.js";
import { fieldNames, noteFacts, NOTES_VERSION, pageProperties } from "./notes.js";
import { MAX_FIELDS, tomlFields } from "./toml.js";
import { ANSWER_SOURCE, answerAt, answerFile, type AnswerInput, answerPath } from "./answers.js";
import { PRESETS, TRUST, detectPreset, type Frontmatter, type Kind, type Preset, type PresetName } from "./preset.js";
import { GIVE_UP_AFTER_TIMEOUTS, isTimeout, reason } from "./reason.js";
import { MAX_FILE_BYTES } from "../../src/lib/attachments";
import { attachmentOf, FileIndex, type MayRead, type Opened, servable } from "./files.js";
import { type Entry, excluded, idleExcludes, idleMessage, type Source, Unconfirmed } from "./entry.js";
import { byPath, FailureLog, HOLD_QUEUED_MS, HOLD_REMOVED_MS, leftOutMessage, refusedForGood, removedMessage, unparsedMessage, unreadMessage } from "./unread.js";

export const API_VERSION = 1;
/** Pages larger than this are listed but not loaded: no note is 4 MB of text. */
const MAX_PAGE_BYTES = 4_000_000;
const READ_CONCURRENCY = 12;
/** A KB that was never read is tried again after this, then twice as long, up to the normal interval. */
const FIRST_RETRY_MS = 5_000;
/** Answers whose saving was not confirmed, remembered for the next try. */
const MAX_UNCONFIRMED = 50;

const SEE = "the gateway's log";

/** The first read did not get every page. The message is ours and safe to show. */
class Incomplete extends Error {}

export interface CatalogEntry {
  path: string;
  title: string;
  date: string;
  tags: string[];
  kind: Kind;
  trust: string;
  source: string;
  original_link: string;
  etag: string;
  size: number;
  modified: string | null;
}

export interface Page {
  path: string;
  sig: string;
  size: number;
  content: string;
  entry: CatalogEntry;
  aliases: string[];
  targets: string[];
  /** The rules it was read by (see rulesOf); absent for agent2kb. */
  rules?: string;
  /** Names it goes by when no other page has them (see Linkable). */
  weak?: string[];
  /** Files it links to by path (see linkedFiles). */
  files?: string[];
  /** Set when its frontmatter or links made the parser fail: it is served as plain text. */
  unparsed?: true;
}

/** Which rules a preset's pages are read by; undefined for agent2kb, whose pages have never needed any. */
export const rulesOf = (preset: Preset): string | undefined => (preset.notes ? `${preset.name}/${NOTES_VERSION}` : undefined);

/** What makes a stored page the same as before: its file, and the rules it was read by. */
export const stamp = (page: { sig: string; rules?: string }): string => (page.rules ? `${page.sig}\t${page.rules}` : page.sig);

/** The fields in a block of YAML; none when it does not parse. */
function yamlFields(yaml: string, prettyErrors = true): Frontmatter {
  try {
    // Its warnings quote the page, and a page's text does not belong in a log.
    const parsed: unknown = parseYaml(yaml, { maxAliasCount: 50, logLevel: "error", prettyErrors });
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Frontmatter;
  } catch {
    // Broken YAML is common in hand-written notes; the page is still worth reading.
  }
  return {};
}

/** `---\nyaml\n---\nbody` -> both halves. A page whose YAML does not parse keeps its body. For agent2kb (see src/lib/links.ts). */
export function splitFrontmatter(content: string): { fm: Frontmatter; body: string } {
  const m = content.match(/^\ufeff?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  return m ? { fm: yamlFields(m[1]), body: content.slice(m[0].length) } : { fm: {}, body: content };
}

/** The same for every other layout. */
export function splitNote(content: string): { fm: Frontmatter; body: string } {
  const { frontmatter, body, toml } = split(content);
  if (toml) return { fm: tomlFields(frontmatter), body };
  // The YAML parser takes minutes for a megabyte of the wrong brackets: whole lines, up to a limit.
  const yaml = frontmatter.length > MAX_FIELDS ? frontmatter.slice(0, frontmatter.lastIndexOf("\n", MAX_FIELDS) + 1) : frontmatter;
  // Finding the line of each error goes through the block again, for a message nobody sees.
  return { fm: yamlFields(yaml, false), body };
}

/** A string list from YAML that may be a list, one string, or "a, b". */
function stringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v) => v !== null && v !== undefined).map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === "string") return value.split(/[,\n]/).map((v) => v.trim()).filter(Boolean);
  return [];
}

function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  return "";
}

/** An http(s) address, or "": the app makes this a link, and a page could carry `javascript:`. */
export function webUrl(value: string): string {
  try {
    return /^https?:$/.test(new URL(value).protocol) ? value : "";
  } catch {
    return "";
  }
}

const DATE_IN_NAME = /^(\d{4})-?(\d{2})-?(\d{2})(?:[-_ ]|$)/;

/** The page's own date, or the one in its file name; never "today". */
function pageDate(fm: Frontmatter, path: string): string {
  for (const field of ["date", "created", "date_published", "date_ingested"]) {
    const v = fm[field];
    if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
    const s = text(v);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  }
  const m = (path.split("/").pop() ?? "").match(DATE_IN_NAME);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}

/**
 * The page in a file; null when the file is not a page. Never throws: whatever people (or a
 * web page somebody ingested) put into a file, it costs that page its title, tags and links and
 * nothing else. Its text is all there, and `unparsed` says that something is wrong with it.
 */
export function buildPage(preset: Preset, entry: Entry, content: string): Page | null {
  try {
    return parsePage(preset, entry, (preset.notes ? splitNote : splitFrontmatter)(content), content);
  } catch {
    const page = parsePage(preset, entry, { fm: {}, body: "" }, content);
    return page && { ...page, unparsed: true };
  }
}

function parsePage(preset: Preset, entry: Entry, { fm, body }: { fm: Frontmatter; body: string }, content: string): Page | null {
  const stem = (entry.path.split("/").pop() ?? "").replace(MARKDOWN_EXT, "");
  if (preset.notes) return parseNote(preset, entry, fieldNames(Object.keys(fm).length ? fm : pageProperties(body)), body, stem, content);
  const kind = preset.kindOf(entry.path, fm);
  if (!kind) return null;
  // Brackets in a raw source are quoted text, not links.
  const targets = kind === "raw" ? [] : extractTargets(entry.path, body);
  return {
    path: entry.path,
    sig: entry.sig,
    size: entry.size,
    content,
    aliases: stringList(fm.aliases ?? fm.alias),
    targets,
    entry: {
      path: entry.path,
      title: text(fm.title) || stem,
      date: pageDate(fm, entry.path),
      tags: stringList(fm.tags ?? fm.tag).map((t) => t.replace(/^#/, "")),
      kind,
      trust: TRUST[kind],
      source: text(fm.source),
      original_link: [fm.original_link, fm.url, fm.source_url].map((v) => webUrl(text(v))).find(Boolean) ?? "",
      etag: entry.sig,
      size: entry.size,
      modified: entry.modified,
    },
  };
}

/** A page of any other layout: the same fields, found where people leave them (notes.ts). */
function parseNote(preset: Preset, entry: Entry, fields: Frontmatter, body: string, stem: string, content: string): Page | null {
  const kind = preset.kindOf(entry.path, fields);
  if (!kind) return null;
  const facts = noteFacts(preset.notes!, entry.path, stem, fields, body, { list: stringList, text });
  const quoted = kind === "raw";
  return {
    path: entry.path,
    sig: entry.sig,
    size: entry.size,
    content,
    rules: rulesOf(preset),
    aliases: facts.aliases,
    targets: quoted ? [] : facts.targets,
    weak: facts.weak,
    files: quoted ? [] : facts.files,
    entry: {
      path: entry.path,
      title: facts.title,
      date: facts.date,
      tags: facts.tags,
      kind,
      trust: text(fields.source) === ANSWER_SOURCE ? TRUST.query_output : (preset.trustOf?.(entry.path, kind) ?? TRUST[kind]),
      source: text(fields.source),
      original_link: [fields.original_link, fields.url, fields.source_url].map((v) => webUrl(text(v))).find(Boolean) ?? "",
      etag: entry.sig,
      size: entry.size,
      modified: entry.modified,
    },
  };
}

/** Obsidian may write the shortest path that is unique in the vault, not one from the page: try the ends of this one. */
function shorter(target: string, table: Map<string, string>): string | undefined {
  const low = target.toLowerCase();
  for (let at = low.indexOf("/"); at >= 0; at = low.indexOf("/", at + 1)) {
    const hit = table.get(low.slice(at + 1));
    if (hit) return hit;
  }
  return resolve(target.slice(target.lastIndexOf("/") + 1), table);
}

/** What the catalogue needs of a page: everything but its text. */
export type PageMeta = Pick<Page, "path" | "sig" | "entry" | "aliases" | "targets" | "rules" | "weak" | "files">;

/** The catalogue's version: changes with any file and with the rules it is read by, and with nothing else. */
export function catalogVersion(pages: Iterable<{ path: string; sig: string; rules?: string }>): string {
  const sigs = new Map([...pages].map((p) => [p.path, stamp(p)]));
  const digest = createHash("sha256");
  for (const path of [...sigs.keys()].sort()) digest.update(`${path}\t${sigs.get(path)}\n`);
  return digest.digest("hex").slice(0, 20);
}

/**
 * The catalogue of a set of pages: links resolved, a version that changes with any file,
 * and the newest modification time of a non-raw page. Shared by the gateway and the
 * Cloudflare Worker, so both serve the same catalogue for the same files. The layout is named
 * for the app, which shows notes otherwise than agent2kb's pages.
 */
export function buildCatalog(name: string, all: Iterable<PageMeta>, preset?: Preset): { version: string; updated: string | null; body: string } {
  const byPath = new Map([...all].map((p) => [p.path, p]));
  const paths = [...byPath.keys()].sort();
  const index = new Map(paths.map((p, i) => [p, i]));
  const table = resolutionTable(
    paths.map((path) => {
      const page = byPath.get(path)!;
      const title = page.weak?.includes(page.entry.title) ? "" : page.entry.title;
      return { path, title, aliases: page.aliases, raw: page.entry.kind === "raw", weak: page.weak };
    }),
  );
  const files = new Map(paths.map((p) => [pathKey(p), p]));
  // No prototype: `[[__proto__]]` is a link like any other.
  const resolved = Object.create(null) as Record<string, number>;
  const entries = paths.map((path) => {
    const page = byPath.get(path)!;
    const links = new Set<number>();
    const ghosts = new Set<string>();
    const link = (dest: string) => {
      if (dest !== path) links.add(index.get(dest)!);
    };
    for (const file of page.files ?? []) {
      const dest = byPath.has(file) ? file : pathKeys(file).map((k) => files.get(k)).find((p) => p !== undefined);
      if (dest !== undefined) {
        link(dest);
        continue;
      }
      // No such file. A note by that name elsewhere is what was meant, as for a wikilink; any
      // other missing file (a script, a folder without a page) is not a topic to write about.
      if (!MARKDOWN_EXT.test(file)) continue;
      const stem = file.replace(MARKDOWN_EXT, "");
      // As for a wikilink: longer, it is a path and not a name. This is done for every link of
      // every page whenever one page changes, so what a link may cost has to have an end.
      if (stem.length > MAX_TARGET) continue;
      if (/[#|]/.test(stem)) {
        ghosts.add(stem);
        continue;
      }
      const target = cleanTarget(stem);
      const other = resolve(target, table) ?? (preset?.name === "obsidian" ? shorter(target, table) : undefined);
      if (other !== undefined) {
        resolved[target] = index.get(other)!;
        link(other);
      } else if (target) ghosts.add(target);
    }
    for (const target of page.targets) {
      const dest = resolve(target, table);
      if (dest === undefined) {
        ghosts.add(target);
        continue;
      }
      resolved[target] = index.get(dest)!;
      link(dest);
    }
    return { ...page.entry, links: [...links], ghosts: [...ghosts] };
  });
  const version = catalogVersion(byPath.values());
  const stamps = paths.map((p) => byPath.get(p)!.entry).filter((e) => e.kind !== "raw" && e.modified).map((e) => e.modified!);
  const updated = stamps.length ? stamps.reduce((a, b) => (a > b ? a : b)) : null;
  const body = JSON.stringify({
    api: API_VERSION,
    kb: name,
    version,
    generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    ...(preset?.notes ? { layout: preset.name } : {}),
    pages: entries,
    targets: resolved,
  });
  return { version, updated, body };
}

/** Counts for `/api/kbs`. */
export function kindCounts(kinds: Iterable<Kind>): { wiki: number; raw: number; outputs: number } {
  let raw = 0;
  let outputs = 0;
  let wiki = 0;
  for (const kind of kinds) {
    if (kind === "raw") raw += 1;
    else if (kind === "digest" || kind === "query_output") outputs += 1;
    else wiki += 1;
  }
  return { wiki, raw, outputs };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export interface StoreOptions {
  name: string;
  source: Source;
  /** A preset name, or "auto" to detect it from the KB's top-level folders. */
  preset: PresetName | "auto";
  refreshSeconds: number;
  /** Files and folders that are not served (`exclude:`, see entry.ts). */
  exclude?: readonly string[];
  /** Answers may be saved into this KB (`save_answers: true`). */
  canSave?: boolean;
  /** Pictures and other files that its pages name are served too (`attachments: false` switches it off). */
  attachments?: boolean;
  log?: (message: string) => void;
}

/** Wait for `work`, but no longer than `ms`; it goes on by itself after that. */
async function within(work: Promise<unknown>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((done) => {
    timer = setTimeout(done, ms);
  });
  // The caller looks at the store's state afterwards, so how `work` ended is not needed here.
  await Promise.race([work.then(() => undefined, () => undefined), limit]);
  clearTimeout(timer);
}

/**
 * Every readable page of one KB, in memory, refreshed by signature: one listing per
 * refresh, and only new or changed files are read again. Once loaded it is always served:
 * when the storage fails or is slow, the last good load stays and `info()` names the problem.
 *
 * "Loaded" means completely: devices delete what the catalogue does not list, so a KB of which
 * some files could not be read is not served until they were (see unread.ts). What was read is
 * kept for the next try. Later, a file that cannot be read keeps its previous copy, and pages
 * that left the listing stay until all new ones were read, but no longer than HOLD_REMOVED_MS
 * once each of those had its turn.
 */
export class PageStore {
  readonly name: string;
  private preset: Preset | null = null;
  private pages = new Map<string, Page>();
  private checked = -Infinity;
  private inflight: Promise<boolean> | null = null;
  private failure: Error | null = null;
  /** Shown with the pages: the last refresh failed, or could not read every file. */
  private problem: string | null = null;
  private lastGood: Date | null = null;
  private catalogBody = "";
  private versionId = "";
  private updated: string | null = null;
  /** Refreshes that failed since the last good one. */
  private failures = 0;
  /** Files that failed and were not read since: tried after the others, which they could hold up. */
  private failedBefore = new Set<string>();
  private readonly failureLog = new FailureLog();
  /** Pages that left the listing and are still served, and since when. */
  private held = new Map<string, number>();
  private unservedSaid = "";
  /** Answers being saved, or whose saving was not confirmed: path and content. */
  private readonly unconfirmed = new Map<string, string>();
  private files: string[] = [];
  /** Made of `files` when somebody asks for one: most refreshes nobody does. */
  private fileIndex: FileIndex | null = null;
  private filesLeft = 0;

  constructor(private readonly opts: StoreOptions) {
    this.name = opts.name;
    this.publish();
  }

  get presetName(): PresetName | null {
    return this.preset?.name ?? null;
  }

  get version(): string {
    return this.versionId;
  }

  /** True once every page was read: there is something to serve. */
  get loaded(): boolean {
    return this.lastGood !== null;
  }

  /**
   * Before a request that needs this KB: look for changes, but wait at most `waitMs` for them,
   * so a slow storage delays a change and not the reader. Never throws; a KB that has not been
   * read even once is not `loaded` afterwards.
   */
  async settle(waitMs: number): Promise<void> {
    await within(this.refresh(), waitMs);
  }

  /**
   * Throttled: a call within `refreshSeconds` of the last check (sooner at first, see
   * `pause`) is free; callers share one refresh. Rejects only while there is nothing to serve; after a good load a failure is
   * kept in `info().problem` and tried again on the normal schedule.
   */
  refresh(force = false): Promise<boolean> {
    if (this.inflight) return this.inflight;
    if (!force && performance.now() - this.checked < this.pause()) {
      // Within the pause, a failed first read stays failed: the KB is not "available" with no pages.
      return this.failure && !this.loaded ? Promise.reject(this.failure) : Promise.resolve(false);
    }
    this.inflight = this.refreshNow()
      .then(
        (changed) => {
          this.failure = null;
          this.failures = 0;
          this.lastGood = new Date();
          return changed;
        },
        (e: unknown) => {
          this.failure = e instanceof Error ? e : new Error(String(e));
          this.failures += 1;
          this.problem = e instanceof Incomplete ? e.message : reason(e);
          this.opts.log?.(`KB '${this.name}': could not be read (${this.failure.message}); ${this.loaded ? "serving the last good load" : "requests will retry"}`);
          if (!this.loaded) throw this.failure;
          return false;
        },
      )
      .finally(() => {
        this.checked = performance.now();
        this.inflight = null;
      });
    return this.inflight;
  }

  /** Milliseconds between two checks. */
  private pause(): number {
    const normal = this.opts.refreshSeconds * 1000;
    return this.loaded ? normal : Math.min(normal, FIRST_RETRY_MS * 2 ** Math.max(this.failures - 1, 0));
  }

  /** Read the KB for the first time, and keep trying: it should be there when somebody comes. */
  async warmUp(): Promise<void> {
    for (;;) {
      await this.refresh().catch(() => undefined); // logged there
      if (this.loaded) return;
      await new Promise<void>((done) => {
        setTimeout(done, Math.max(this.pause(), 1000) + 50).unref();
      });
    }
  }

  private async refreshNow(): Promise<boolean> {
    const { source, log } = this.opts;
    if (!this.preset) {
      const name = this.opts.preset === "auto" ? detectPreset(await source.topLevel()) : this.opts.preset;
      this.preset = PRESETS[name];
      log?.(`KB '${this.name}': ${this.opts.preset === "auto" ? "detected" : "using"} layout ${name}`);
    }
    const preset = this.preset;
    const listed = new Map<string, Entry>();
    const unserved = { large: 0, other: 0 };
    const exclude = this.opts.exclude ?? [];
    const found = await source.list();
    const others = this.opts.attachments === false ? [] : (source.attachments?.() ?? []);
    const idle = idleExcludes([...found.map((e) => e.path), ...others], exclude);
    const { paths, left } = servable(others, preset, exclude);
    if (left && left !== this.filesLeft) log?.(`KB '${this.name}': ${left} attachment(s) are not served: more than the gateway keeps a list of`);
    this.filesLeft = left;
    for (const entry of found) {
      if (excluded(entry.path, exclude)) continue;
      const hides = entry.path.split("/").find((seg) => preset.hidden(seg));
      if (hides !== undefined) {
        // Nobody looks for what is in `.git`; a note called `_draft.md` is another matter.
        if (!hides.startsWith(".") && hides !== "node_modules") unserved.other += 1;
        continue;
      }
      if (entry.size > MAX_PAGE_BYTES) {
        unserved.large += 1;
        continue;
      }
      // Decide from the path first, without reading: files the preset never serves
      // (a schema file, tooling) are skipped at no cost.
      if (preset.kindOf(entry.path, {}) === null) {
        unserved.other += 1;
        continue;
      }
      listed.set(entry.path, entry);
    }
    const closed = source.closed?.() ?? [];
    const lost = closed.find((dir) => [...this.pages.keys()].some((p) => p.startsWith(`${dir}/`)));
    // Its pages are not deleted, only out of reach: as when the whole listing fails.
    if (lost !== undefined) throw new Incomplete(`the folder ${JSON.stringify(lost)} can no longer be opened; nothing is updated until it can, or is left out with exclude`);
    this.files = paths;
    this.fileIndex = null;
    this.logUnserved(unserved, closed, idle);
    const late = (e: Entry) => Number(this.failedBefore.has(e.path));
    const stale = [...listed.values()].filter((e) => this.pages.get(e.path)?.sig !== e.sig).sort((a, b) => late(a) - late(b));
    const removed = [...this.pages.keys()].filter((p) => !listed.has(p));
    if (!stale.length && !removed.length && this.loaded) {
      this.held.clear();
      this.logFailures(new Map());
      this.problem = this.unparsed();
      return false;
    }

    /** Path and error; null for a file that was not tried any more. */
    let failed = new Map<string, unknown>();
    let timeouts = 0;
    let read = 0;
    const next = new Map([...this.pages].filter(([p]) => listed.has(p)));
    await mapLimit(stale, READ_CONCURRENCY, async (entry) => {
      if (timeouts >= GIVE_UP_AFTER_TIMEOUTS) return void failed.set(entry.path, null);
      try {
        const page = buildPage(preset, entry, await source.read(entry.path, !!preset.notes));
        if (page?.unparsed) log?.(`KB '${this.name}': shown as plain text, its frontmatter or links cannot be understood: ${JSON.stringify(entry.path)}`);
        if (page) next.set(entry.path, page);
        if (page || next.delete(entry.path)) read += 1;
      } catch (e) {
        if (isTimeout(e)) timeouts += 1;
        failed.set(entry.path, e); // keeps the previous copy, if any; retried on the next refresh
      }
    });
    failed = byPath(failed);
    // One not tried this time keeps its place: many slow files would take turns at the front.
    const queued = read > 0 && [...failed].some(([p, e]) => e === null && !next.has(p) && !this.failedBefore.has(p));
    this.failedBefore = new Set([...failed].filter(([p, e]) => e !== null || this.failedBefore.has(p)).map(([p]) => p));

    const absent = new Map([...failed].filter(([p]) => !next.has(p)));
    const leftOut = await refusedForGood(absent, next.keys().next().value, (p) => source.read(p));
    const complete = absent.size === leftOut.size;
    const passing = new Map([...failed].filter(([p]) => !leftOut.has(p)));
    const problems: string[] = [];
    if (passing.size) problems.push(unreadMessage(passing, stale.length, SEE));
    if (leftOut.size) problems.push(leftOutMessage(leftOut, SEE));
    this.logFailures(failed);
    if (!complete && !this.loaded) {
      this.pages = next; // not served; the next try reads only the rest
      throw new Incomplete(problems.join("; "));
    }
    const time = performance.now();
    const since = new Map(removed.map((p) => [p, this.held.get(p) ?? time]));
    this.held = new Map(complete ? [] : [...since].filter(([, t]) => time - t < (queued ? HOLD_QUEUED_MS : HOLD_REMOVED_MS)));
    for (const p of this.held.keys()) next.set(p, this.pages.get(p)!);
    const gone = removed.length - this.held.size;
    if (!complete && removed.length) problems.push(removedMessage(gone, this.held.size, queued));
    this.pages = next;
    const unparsed = this.unparsed();
    if (unparsed) problems.push(unparsed);
    this.problem = problems.join("; ") || null;
    if (this.loaded && !read && !gone) return false;
    this.publish();
    log?.(`KB '${this.name}': ${next.size} pages (${read} changed, ${gone} removed)`);
    return true;
  }

  /** The app is told of a few files, and that they are all here. */
  private logFailures(failed: Map<string, unknown>): void {
    const { log } = this.opts;
    const untried = [...failed.values()].filter((e) => e === null).length;
    if (failed.size) log?.(`KB '${this.name}': ${failed.size} file(s) could not be read${untried ? ` (${untried} not tried, after ${GIVE_UP_AFTER_TIMEOUTS} that timed out)` : ""}; will retry`);
    for (const line of this.failureLog.news(failed)) log?.(`KB '${this.name}': not read: ${line}`);
  }

  /** Said when it changes: files that somebody may look for in the app and not find. */
  private logUnserved({ large, other }: { large: number; other: number }, closed: string[], idle: string[]): void {
    const parts: string[] = [];
    if (large) parts.push(`${large} over ${MAX_PAGE_BYTES / 1e6} MB`);
    if (other) parts.push(`${other} that the ${this.preset!.name} layout leaves out${this.preset!.name === "markdown" ? "" : ' (with "layout: markdown" every file is a page)'}`);
    if (closed.length) parts.push(`those in ${closed.length} folder(s) the gateway may not open: ${closed.slice(0, 5).map((d) => JSON.stringify(d)).join(", ")}`);
    const lines = [...(parts.length ? [`Markdown files not shown: ${parts.join("; ")}`] : []), ...(idle.length ? [idleMessage(idle)] : [])];
    if (lines.join() !== this.unservedSaid) for (const line of lines) this.opts.log?.(`KB '${this.name}': ${line}`);
    this.unservedSaid = lines.join();
  }

  private unparsed(): string | null {
    const paths = [...this.pages.values()].filter((p) => p.unparsed).map((p) => p.path);
    return paths.length ? unparsedMessage(paths, SEE) : null;
  }

  /** Resolve links and serialise the catalogue once, for every later request. */
  private publish(): void {
    const built = buildCatalog(this.name, this.pages.values(), this.preset ?? undefined);
    this.versionId = built.version;
    this.updated = built.updated;
    this.catalogBody = built.body;
  }

  catalog(): { version: string; body: string } {
    return { version: this.versionId, body: this.catalogBody };
  }

  get(path: string): Page | undefined {
    return this.pages.get(path);
  }

  /** The file `wanted` stands for on a page (see attachmentOf). */
  attachment(from: string, wanted: string, mayRead: MayRead): string | undefined {
    const page = this.pages.get(from);
    if (!page || !this.preset || !this.files.length) return undefined;
    this.fileIndex ??= new FileIndex(this.files);
    return attachmentOf(this.fileIndex, this.preset, { kb: this.name, path: page.path, sig: stamp(page), title: page.entry.title, content: page.content, kind: page.entry.kind, source: page.entry.source }, wanted, mayRead);
  }

  /** A file `attachment` gave. */
  async openFile(path: string, sig: string | undefined): Promise<Opened> {
    return (await this.opts.source.open?.(path, sig, MAX_FILE_BYTES)) ?? { state: "missing" };
  }

  get servesFiles(): boolean {
    return this.opts.attachments !== false && !!this.opts.source.open;
  }

  all(): IterableIterator<Page> {
    return this.pages.values();
  }

  /**
   * Save an answer as a new page and pick it up at once. Only pages this store serves
   * may be cited; their titles come from here, not from the browser. Throws when nothing was
   * written, or Unconfirmed when that is not known; once the file exists, a refresh that fails
   * is not the answer's failure (the caller can see whether `get(path)` has it yet). The same
   * answer again gives the path it has.
   */
  async saveAnswer(input: AnswerInput, now = new Date()): Promise<string> {
    if (!this.opts.canSave || !this.preset) throw new Error("saving is off for this KB");
    const sources = input.sources
      .map((s) => ({ n: s.n, page: this.pages.get(s.path) }))
      .filter((s): s is { n: number; page: Page } => !!s.page)
      .map((s) => ({ n: s.n, path: s.page.path, title: s.page.entry.title }));
    const layout = this.preset.name;
    const answer = { ...input, sources };
    for (const [path, page] of this.pages) if (answerAt(layout, answer, path) === page.content) return path;
    const earlier = [...this.unconfirmed].find(([path, content]) => answerAt(layout, answer, path) === content);
    const [path, content] = earlier ?? [answerPath(layout, input.question, now), answerFile(layout, answer, now)];
    // Remembered from the start, so that the same answer sent again meanwhile gets the same name.
    this.unconfirmed.set(path, content);
    try {
      await this.opts.source.create(path, content);
      this.unconfirmed.delete(path);
    } catch (e) {
      if (!(e instanceof Unconfirmed)) this.unconfirmed.delete(path);
      else if (this.unconfirmed.size > MAX_UNCONFIRMED) this.unconfirmed.delete(this.unconfirmed.keys().next().value!);
      throw e;
    }
    this.opts.log?.(`KB '${this.name}': saved an answer to ${path}`);
    // A refresh already under way may have listed the files before this one was there.
    if (this.inflight) await this.inflight.catch(() => undefined);
    await this.refresh(true).catch(() => undefined);
    return path;
  }

  info() {
    const counts = kindCounts([...this.pages.values()].map((p) => p.entry.kind));
    return {
      name: this.name,
      layout: this.presetName,
      language: "",
      privacy_mode: false,
      search: "keyword" as const,
      version: this.versionId,
      counts,
      updated: this.updated,
      can_save: !!this.opts.canSave,
      attachments: this.servesFiles,
      // As the Cloudflare-only site says it: what is wrong, and when it last was not.
      ...(this.problem ? { problem: this.problem, checked_at: this.lastGood?.toISOString() ?? null } : {}),
    };
  }
}
