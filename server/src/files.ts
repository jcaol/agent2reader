import { FILE_CACHE, fileHeaders, isImageType, MAX_FILE_BYTES, MAX_WANTED, nameOf, typeOf } from "../../src/lib/attachments";
import { MAX_NAMING_CHARS, namedFiles } from "../../src/lib/render";
import { ANSWER_SOURCE } from "./answers.js";
import { excluded, SKIP_DIRS } from "./entry.js";
import type { Preset } from "./preset.js";

/* Runtime-neutral (no Node module): shared with the Cloudflare Worker. */

/**
 * Pictures and other attachments: which there are, which one a page means, and how one is sent.
 *
 * What a browser asks for is only ever compared with the list of files the source gave; it is
 * never made into a path to open. And a file is served only for a page with a picture or link that
 * leads to it: a folder of notes may hold files nobody meant to share with all who read the notes.
 */

/** More than this many files in one KB are not listed, nor paths of more than this many characters together (they fill a few rows of D1). */
export const MAX_FILES = 50_000;
export const MAX_LIST_CHARS = 2_500_000;

/** What a source says when asked for a file. */
export type Opened =
  | { state: "missing" | "unchanged" | "large" }
  | { state: "open"; sig: string; size: number | null; body: ReadableStream<Uint8Array> };

/** The files a source found that may be served, by the rules that hide pages too. */
export function servable(found: Iterable<string>, preset: Preset, exclude: readonly string[]): { paths: string[]; left: number } {
  const paths: string[] = [];
  let left = 0;
  let chars = 0;
  for (const path of found) {
    // A bucket's keys may be anything: with `..` in it, one would name a file outside the prefix.
    if (!typeOf(path) || /[\u0000-\u001f\u007f]/.test(path)) continue;
    if (path.split("/").some((seg) => seg === "" || seg.startsWith(".") || SKIP_DIRS.has(seg) || preset.hidden(seg)) || excluded(path, exclude)) continue;
    chars += path.length + 1;
    if (paths.length >= MAX_FILES || chars > MAX_LIST_CHARS) left += 1;
    else paths.push(path);
  }
  return { paths, left };
}

/** macOS stores accents decomposed, and people do not mind upper and lower case. */
const keyOf = (path: string): string => path.normalize("NFC").toLowerCase();

/** Finds the file a link means. */
export class FileIndex {
  private readonly byName = new Map<string, { path: string; key: string }[]>();

  constructor(paths: Iterable<string>) {
    for (const path of paths) {
      const key = keyOf(path);
      const name = nameOf(key);
      const same = this.byName.get(name);
      if (same) same.push({ path, key });
      else this.byName.set(name, [{ path, key }]);
    }
  }

  /**
   * `/img/plan.png`: that path, from the top of the KB. `plan.png` or `img/plan.png`: a file whose
   * whole path or end that is, wherever it lies (`![[plan.png]]`). `byEnd`: a path below the page's own
   * folder that leads nowhere is looked for in that second way, as Obsidian does with the short paths
   * it writes into Markdown links. Of several files, one below the page's folder wins, then the one
   * nearest the top.
   */
  find(from: string, wanted: string, byEnd: boolean): string | undefined {
    const rooted = wanted.startsWith("/");
    let key = keyOf(rooted ? wanted.slice(1) : wanted);
    const same = this.byName.get(nameOf(key)) ?? [];
    const folder = keyOf(from.slice(0, from.lastIndexOf("/") + 1));
    if (rooted) {
      const path = wanted.slice(1);
      const exact = same.find((f) => f.path === path) ?? same.find((f) => f.key === key);
      if (exact || !byEnd || !key.startsWith(folder)) return exact?.path;
      key = key.slice(folder.length); // as it was written
    }
    let best: { path: string; rank: number[] } | undefined;
    for (const f of same) {
      if (f.key !== key && !f.key.endsWith(`/${key}`)) continue;
      const rank = [f.key.startsWith(folder) ? 0 : 1, f.path.split("/").length];
      const order = best ? rank[0] - best.rank[0] || rank[1] - best.rank[1] || (f.path < best.path ? -1 : 1) : -1;
      if (order < 0) best = { path: f.path, rank };
    }
    return best?.path;
  }
}

export interface AskingPage {
  kb: string;
  path: string;
  /** Another one when the content is another. */
  sig: string;
  title: string;
  content: string;
  kind: string;
  /** `source:` in its frontmatter. */
  source: string;
}

/** A page with more characters than this takes long enough to read that it matters who else is waiting. */
const COSTLY_CHARS = 100_000;
/** What an entry takes besides its text. */
const ENTRY_BYTES = 300;

/** The latest entries, up to so many bytes. */
class Shelf {
  private readonly kept = new Map<string, { state: string; names: string; bytes: number }>();
  bytes = 0;

  constructor(private readonly max: number) {}

  get(key: string, state: string): string | undefined {
    const hit = this.kept.get(key);
    if (hit?.state !== state) return undefined;
    this.kept.delete(key); // and in again as the latest
    this.kept.set(key, hit);
    return hit.names;
  }

  put(key: string, state: string, names: string): void {
    this.drop(key);
    const bytes = 2 * (key.length + state.length + names.length) + ENTRY_BYTES;
    if (bytes > this.max) return;
    this.kept.set(key, { state, names, bytes });
    this.bytes += bytes;
    for (const old of this.kept.keys()) {
      if (this.bytes <= this.max) break;
      this.drop(old);
    }
  }

  drop(key: string): void {
    this.bytes -= this.kept.get(key)?.bytes ?? 0;
    this.kept.delete(key);
  }
}

/** Whether somebody may have so many characters of pages read for them now. */
export type MayRead = (chars: number) => boolean;

/** They may not: they have had too much read lately. */
class ReadEnough extends Error {}

/**
 * What pages name, remembered: finding it out takes up to a second or two for the worst page there may
 * be, and nobody else is served meanwhile. So it is done once for each state of a page, also when
 * the answer is that it was too much, and not once for each picture. Long pages have a shelf of their
 * own, so that any number of short ones does not push them out; how many long ones one person can
 * have read again and again is for `MayRead`.
 */
export class NamedFiles {
  private readonly short: Shelf;
  private readonly long: Shelf;

  constructor(shortBytes = 4_000_000, longBytes = 8_000_000) {
    this.short = new Shelf(shortBytes);
    this.long = new Shelf(longBytes);
  }

  get bytes(): number {
    return this.short.bytes + this.long.bytes;
  }

  /** Does the page name `wanted`, as the app asks for it? */
  has(page: AskingPage, layout: string | undefined, wanted: string, mayRead: MayRead): boolean {
    if (/[\u0000-\u001f]/.test(wanted)) return false; // no name has one, and they are kept one to a line
    // join() makes new text. A piece cut from a page would keep the whole page in memory with it.
    const key = [page.kb, page.path].join("\n");
    const state = [layout ?? "", page.sig, page.title].join("\n");
    const [shelf, other] = page.content.length > COSTLY_CHARS ? [this.long, this.short] : [this.short, this.long];
    let names = shelf.get(key, state);
    if (names === undefined) {
      // Of a longer one no more than this is looked at.
      if (!mayRead(Math.min(page.content.length, MAX_NAMING_CHARS))) throw new ReadEnough();
      names = ["", ...namedFiles(page.content, page.path, page.title, layout), ""].join("\n");
      shelf.put(key, state, names);
      other.drop(key);
    }
    return names.includes(["", wanted, ""].join("\n"));
  }
}

const remembered = new NamedFiles();

/**
 * The file `wanted` stands for on a page, or undefined: the page does not name it, or there is none.
 * The two are not told apart. `wanted` has to be one of the page's own picture or file links, in the
 * words the app takes from it (lib/render.ts), so a page opens the files its links lead to and no other
 * of the same name. An answer saved from Ask names files for nobody: its text comes from whoever sent
 * it, who could write the name of any file into it to get at that file. Throws when the page has to be
 * read first and `mayRead` says no (sendFile makes that "busy").
 */
export function attachmentOf(index: FileIndex, preset: Preset, page: AskingPage, wanted: string, mayRead: MayRead): string | undefined {
  if (!wanted || wanted.length > MAX_WANTED) return undefined;
  if (page.source === ANSWER_SOURCE || (preset.name === "agent2kb" && page.kind === "query_output")) return undefined;
  if (!remembered.has(page, preset.notes ? preset.name : undefined, wanted, mayRead)) return undefined;
  return index.find(page.path, wanted, preset.name === "obsidian");
}

/** As many of a file's first bytes as tell what it is. */
const HEAD_BYTES = 64;

const ascii = (bytes: Uint8Array, from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to));

/** What a picture's first bytes say it is. */
function pictureType(b: Uint8Array): string | undefined {
  if (ascii(b, 0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (/^GIF8[79]a/.test(ascii(b, 0, 6))) return "image/gif";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
  if (ascii(b, 4, 8) === "ftyp") {
    const end = Math.min(((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0, b.length);
    for (let at = 8; at + 4 <= end; at += at === 8 ? 8 : 4) if (/^avi[fs]$/.test(ascii(b, at, at + 4))) return "image/avif";
  }
  return undefined;
}

/**
 * The type to send a file with, from our own list: its name and its first bytes have to agree. A
 * picture under another picture's extension is common and harmless, and goes out as what it is.
 */
export function sniff(name: string, head: Uint8Array): string | undefined {
  const type = typeOf(name);
  if (isImageType(type)) return pictureType(head);
  if (type === "application/pdf") return ascii(head, 0, 5) === "%PDF-" ? type : undefined;
  return type && ascii(head, 0, 4) === "PK\x03\x04" ? type : undefined;
}

/** Longer without a byte, and the storage has stopped. */
const STALLED_MS = 30_000;

/** Files being sent at the same time: to one person, and to all. */
export const MAX_EACH = 8;
export const MAX_ALL = 32;
/** The longest one may take. Also when a turn ends that nobody gave back: a Worker can be stopped at any moment. */
export const MAX_SEND_MS = 5 * 60_000;

/**
 * How much of pages is read for one person to find what they name: so many characters at once, and so
 * many more each second. In characters, since a Worker's clock stands still while it works. Reading what
 * a person opens stays far below it, for a page is read once for all its pictures; it is there for
 * somebody who asks for one long page after the other, more of them than are remembered.
 */
export const MAX_READ_CHARS = 8_000_000;
export const READ_CHARS_PER_SECOND = 40_000;

/** Who is being sent a file right now. Pages do not wait for these turns, only files do, and what a page names is looked up in one. */
export class Turns {
  private held: { who: string; until: number }[] = [];
  /** Who has had pages read, and what is left to them. */
  private readonly left = new Map<string, { chars: number; at: number }>();

  /** The way to give the turn back, or null when there is none free. */
  take(who: string, now = Date.now()): (() => void) | null {
    this.held = this.held.filter((t) => t.until > now);
    if (this.held.length >= MAX_ALL || this.held.filter((t) => t.who === who).length >= MAX_EACH) return null;
    const turn = { who, until: now + MAX_SEND_MS };
    this.held.push(turn);
    return () => {
      this.held = this.held.filter((t) => t !== turn);
    };
  }

  /** What `who` may still have read. The page that goes past the limit is read too: it may be larger than what is left. */
  reading(who: string, now = Date.now()): MayRead {
    return (chars) => {
      const full = (l: { chars: number; at: number }) => Math.min(MAX_READ_CHARS, l.chars + (Math.max(0, now - l.at) / 1000) * READ_CHARS_PER_SECOND);
      const had = this.left.get(who);
      const left = had ? full(had) : MAX_READ_CHARS;
      if (left <= 0) return false;
      this.left.set(who, { chars: left - chars, at: now });
      if (this.left.size > 1_000) for (const [name, l] of this.left) if (full(l) >= MAX_READ_CHARS) this.left.delete(name);
      return true;
    };
  }
}

export interface FileReply {
  status: number;
  headers: Record<string, string>;
  /** Not there for an error (`code`, `message`) or when the browser's copy is still right (304). */
  body?: ReadableStream<Uint8Array>;
  size?: number | null;
  code?: string;
  message?: string;
}

const refusal = (status: number, code: string, message: string, headers: Record<string, string> = {}): FileReply => ({ status, code, message, headers });
const NO_FILE = refusal(404, "not_found", "no such file");

/** An ETag we can send and take back; a storage may give anything. */
const etagOf = (sig: string): Record<string, string> => (/^[\w.+/=:-]{1,200}$/.test(sig) ? { etag: `"${sig}"` } : {});

/**
 * Send one file. `find` says which (see attachmentOf), and is asked only once there is a turn, since it
 * may have a whole page to read. `open` asks the source; `known` is the browser's `If-None-Match`. Only
 * the first bytes are read before the answer starts, and never more than one piece is in memory.
 */
export async function sendFile(find: () => string | undefined | Promise<string | undefined>, known: string | null | undefined, open: (path: string, sig: string | undefined) => Promise<Opened>, turn: (() => void) | null): Promise<FileReply> {
  if (!turn) return refusal(429, "busy", "too many files at once; try again in a moment", { "retry-after": "2" });
  let passed = false;
  try {
    const path = await find();
    if (path === undefined) return NO_FILE;
    const sig = /^(?:W\/)?"([\w.+/=:-]{1,200})"$/.exec(known ?? "")?.[1];
    const file = await open(path, sig);
    if (file.state === "missing") return NO_FILE;
    if (file.state === "unchanged") return { status: 304, headers: { ...etagOf(sig ?? ""), ...FILE_CACHE } };
    if (file.state !== "open") return refusal(413, "too_large", `the file is over ${MAX_FILE_BYTES / 1e6} MB`);
    const reader = file.body.getReader();
    const { head, over } = await firstBytes(reader).catch((e: unknown) => {
      void reader.cancel().catch(() => undefined);
      throw e;
    });
    const type = sniff(path, head);
    if (!type) {
      await reader.cancel().catch(() => undefined);
      return refusal(415, "wrong_type", "the file is not what its name says");
    }
    passed = true;
    return { status: 200, size: file.size, headers: { ...fileHeaders(type, nameOf(path)), ...etagOf(file.sig) }, body: counted(head, over, reader, turn) };
  } catch (e) {
    if (e instanceof ReadEnough) return refusal(429, "busy", "too many long pages at once; try again in a minute", { "retry-after": "30" });
    throw e;
  } finally {
    if (!passed) turn();
  }
}

/** One piece, or an error when the storage has stopped sending. */
async function next(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<Uint8Array | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("storage did not answer in time"), { name: "TimeoutError" })), STALLED_MS);
  });
  try {
    const { done, value } = await Promise.race([reader.read(), late]);
    return done ? null : value;
  } finally {
    clearTimeout(timer);
  }
}

/** The pieces that hold the first HEAD_BYTES, and whether the file ends with them. */
async function firstBytes(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<{ head: Uint8Array; over: boolean }> {
  let head = new Uint8Array(0);
  while (head.length < HEAD_BYTES) {
    const piece = await next(reader);
    if (!piece) return { head, over: true };
    const joined = new Uint8Array(head.length + piece.length);
    joined.set(head);
    joined.set(piece, head.length);
    head = joined;
  }
  return { head, over: false };
}

/** The file from its first bytes on, stopped at the limit whatever size the storage had given. */
function counted(head: Uint8Array, over: boolean, reader: ReadableStreamDefaultReader<Uint8Array>, done: () => void): ReadableStream<Uint8Array> {
  let sent = 0;
  let first: Uint8Array | null = head;
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          const piece: Uint8Array | null = first ?? (over ? null : await next(reader));
          first = null;
          if (!piece) {
            done();
            return controller.close();
          }
          sent += piece.length;
          if (sent > MAX_FILE_BYTES) throw new Error("the file is larger than its storage said");
          controller.enqueue(piece);
        } catch (e) {
          done();
          void reader.cancel().catch(() => undefined);
          controller.error(e);
        }
      },
      async cancel(why) {
        done();
        await reader.cancel(why).catch(() => undefined);
      },
    },
    { highWaterMark: 0 },
  );
}
