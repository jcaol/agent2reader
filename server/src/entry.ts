/* Runtime-neutral: no Node module here, so the Cloudflare Worker can import it. */
import type { Opened } from "./files.js";

/** Letters of Windows-1252, small and capital; signs that stand before or after a letter, or between two. */
const SMALL = /^[\x9a\x9c\x9e\xdf-\xf6\xf8-\xff]$/;
const CAPITAL = /^[\x8a\x8c\x8e\x9f\xc0-\xd6\xd8-\xde]$/;
const OPENS = /^[\x82\x84\x8b\x91-\x93\x96\x97\xa1\xa7\xab\xbf]$/;
const CLOSES = /^[\x85\x91-\x94\x96\x97\x99\x9b\xa9\xaa\xae\xb0\xb2\xb3\xb9\xba\xbb]$/;
const BETWEEN = /^[\x85\x91-\x97\xad\xb7]$/;
/** Signs nobody writes, and the first byte of many Chinese and Japanese characters. */
const RARE = /^[\x83\x86-\x89\x98\xa4\xa6\xa8\xac\xaf\xb8]$/;
const NONE = /^[\x81\x8d\x8f\x90\x9d]$/;

/**
 * Text that is not UTF-8: is it the old one-byte encoding of western Europe? Told by the bytes.
 * Not when half of it is good UTF-8 (then it is UTF-8 with broken bytes; `ß“` happens to look like
 * a character), or when it holds a byte that encoding does not have. And not when much of it is as no western word is written: old
 * Chinese, Japanese and Cyrillic encodings are longer rows of such bytes than `coração` or `blåögd` have.
 */
function isWestern(bytes: Uint8Array): boolean {
  let high = 0;
  let odd = 0;
  let good = 0; // bytes in characters that are good UTF-8
  const at = (i: number) => String.fromCharCode(bytes[i] ?? 0);
  for (let i = 0; i < bytes.length; ) {
    if (bytes[i] < 0x80) {
      i++;
      continue;
    }
    const from = i;
    let rare = false;
    for (; i < bytes.length && bytes[i] >= 0x80; i++) {
      const b = bytes[i];
      if (NONE.test(at(i))) return false;
      rare ||= RARE.test(at(i));
      const more = b >= 0xc2 && b < 0xe0 ? 1 : b >= 0xe0 && b < 0xf0 ? 2 : b >= 0xf0 && b < 0xf5 ? 3 : 0;
      let n = 1;
      while (n <= more && (bytes[i + n] & 0xc0) === 0x80) n++;
      if (more && n > more) good += n;
    }
    const run = Array.from({ length: Math.min(i - from, 6) }, (_, k) => at(from + k));
    const inWord = /[a-z]/i.test(at(from - 1)) && /[a-z]/i.test(at(i));
    let fine = run.length === 1 && (!inWord || BETWEEN.test(run[0]));
    if (!fine) {
      // `“É`, `üß“`: without the sign at either end, up to three letters of one size.
      const letters = run.slice(run.length > 1 && OPENS.test(run[0]) ? 1 : 0, run.length > 1 && CLOSES.test(run[run.length - 1]) ? -1 : undefined);
      fine = letters.length < 4 && (letters.every((c) => SMALL.test(c)) || letters.every((c) => CAPITAL.test(c)));
    }
    high += i - from;
    if (rare || !fine) odd += i - from;
  }
  return good * 2 < high && odd * 5 <= high;
}

/**
 * The text of somebody's file, for every layout but agent2kb (which writes UTF-8). Editors on
 * Windows still write UTF-16, which starts with a mark, and the one-byte encoding above.
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    // By the bytes, not by looking for U+FFFD in the text: a good file may contain that one.
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder(isWestern(bytes) ? "windows-1252" : "utf-8").decode(bytes);
  }
}

/**
 * Folders that are never notes, large as they may be. A folder source does not walk into them, and no file
 * in one is served from a bucket either.
 */
export const SKIP_DIRS: ReadonlySet<string> = new Set([".git", "node_modules", ".trash", ".venv", "__pycache__"]);

/**
 * `exclude:` of a KB's configuration: a name hides every file or folder called that, a path
 * (`archive/2019`) the one at that place in the KB.
 */
export function excluded(path: string, exclude: readonly string[]): boolean {
  return exclude.length > 0 && excludedBy(path.normalize("NFC"), exclude) !== undefined;
}

const excludedBy = (path: string, exclude: readonly string[]): string | undefined =>
  exclude.find((rule) => (rule.includes("/") ? `/${path}/`.startsWith(`${rule.startsWith("/") ? "" : "/"}${rule}/`) : path.split("/").includes(rule)));

/** The rules that leave nothing out: a misspelt one means that something is served which should not be. */
export function idleExcludes(paths: Iterable<string>, exclude: readonly string[]): string[] {
  // What no source lists is not looked for in the list.
  const idle = new Set(exclude.filter((rule) => !rule.split("/").some((seg) => seg.startsWith(".") || SKIP_DIRS.has(seg))));
  for (const path of idle.size ? paths : []) {
    const at = path.normalize("NFC");
    for (const rule of idle) if (excludedBy(at, [rule])) idle.delete(rule);
    if (!idle.size) break;
  }
  return [...idle];
}

export const idleMessage = (rules: string[]): string => `exclude leaves nothing out for ${rules.map((r) => JSON.stringify(r)).join(", ")}: no Markdown file has that name or is in a folder of that name (upper and lower case count)`;

/** The `exclude:` list as `excluded` takes it; throws on anything else. */
export function excludeList(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string" && v.replace(/[/.\s]/g, ""))) {
    throw new Error("exclude must be a list of file or folder names, or of paths in the KB");
  }
  return value.map((v: string) => {
    // Refused, not ignored: whoever writes `*.md` or `a\b` believes that those files are left out.
    if (/[*?\\]/.test(v) || v.split("/").includes("..")) throw new Error(`exclude takes names and paths with "/", not patterns: ${JSON.stringify(v)}`);
    // A leading slash says "from the top", also for a single name. macOS writes accents in another form.
    return v.trim().normalize("NFC").replace(/\/(?:\.?\/)+/g, "/").replace(/^\.\//, "").replace(/\/+(?:\.\/*)?$/, "");
  });
}

/** One Markdown file as a listing describes it. */
export interface Entry {
  /** Relative to the KB root, with `/` separators. */
  path: string;
  /** Changes whenever the content does: an ETag, or size and modification time. */
  sig: string;
  size: number;
  modified: string | null;
}

/**
 * Where a KB's files live. Reading is all a source does, with one exception: `create`,
 * a new file that never replaces an existing one, used only to save answers into a KB
 * whose config allows it (`save_answers: true`).
 */
export interface Source {
  /** For logs: never includes a secret. */
  describe(): string;
  /** Names directly under the KB root, folders with a trailing `/`. */
  topLevel(): Promise<string[]>;
  /** Every Markdown file (MARKDOWN_EXT), hidden ones included (the preset decides what to drop). */
  list(): Promise<Entry[]>;
  /** Folders the last `list` could not look into. A listing without them is not proof that their files are gone. */
  closed?(): string[];
  /** The files the last `list` met that are no pages and may be served (typeOf), before anything is hidden or excluded. */
  attachments?(): string[];
  /** One of those, its bytes as they come; "unchanged" when it is still what `sig` says. Not over `max` bytes. */
  open?(path: string, sig: string | undefined, max: number): Promise<Opened>;
  /** `anyEncoding`: it may be other than UTF-8 (decodeText); a source that cannot tell ignores it. */
  read(path: string, anyEncoding?: boolean): Promise<string>;
  /**
   * Write a new file; fails if another exists at `path`. A file there with this very content is
   * this file, from an earlier try: a success. Throws Unconfirmed when it cannot be known.
   */
  create(path: string, content: string): Promise<void>;
}

/** A file was sent to the storage, which did not say whether it took it, not even when asked. */
export class Unconfirmed extends Error {
  constructor() {
    super("the storage did not confirm the file");
    this.name = "Unconfirmed";
  }
}

/** A path the gateway itself built, checked anyway: relative, no `..`, no empty or hidden segment. */
export function safeRelative(path: string): boolean {
  return path.split("/").every((seg) => seg !== "" && seg !== "." && seg !== ".." && !seg.startsWith(".") && !seg.includes("\\"));
}
