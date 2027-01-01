/**
 * Links between pages: finding them in Markdown and deciding which page each one names.
 *
 * The rules are the union of Obsidian's (a link names a file by its base name, or by a
 * path when names clash; aliases count) and agent2kb's (titles and slugs count too, so a
 * link written as "Vector Database" finds `vector-database.md`).
 */
import { cleanLinkTarget, linkedPath, MARKDOWN_EXT } from "../../src/lib/links";

/** A file-system-safe slug, the same as agent2kb's `slugify` (CJK kept). */
export function slugify(text: string, max = 80): string {
  const slug = text
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\p{M}_\s-]/gu, "")
    .replace(/[-\s]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (slug || "untitled").slice(0, max);
}

/** Code is quoted text: brackets inside it are not links. */
function withoutCode(markdown: string): string {
  return markdown
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, " ")
    .replace(/`[^`\n]*`/g, " ");
}

/**
 * The app's own cleaning rule: the cleaned text is the key the app looks up in the
 * catalogue's `targets` table, so both sides must clean a link the same way.
 */
export const cleanTarget = cleanLinkTarget;

/** A link to an image or a PDF is an attachment, not a page. */
const ATTACHMENT = /\.(png|jpe?g|gif|svg|webp|avif|bmp|pdf|mp3|mp4|webm|mov|m4a|wav|ogg|canvas|base)$/i;

/** Longer than this, a link is not the name of a page. */
export const MAX_TARGET = 160;

function linkable(target: string): boolean {
  return !!target && target.length <= MAX_TARGET && !target.includes("://") && !ATTACHMENT.test(target);
}

/** Join a relative link to the folder of the page it is written in. */
function joinRelative(fromPath: string, href: string): string | null {
  const parts = href.startsWith("/") ? [] : fromPath.split("/").slice(0, -1);
  for (const seg of href.replace(/^\/+/, "").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(seg);
  }
  return parts.join("/");
}

/**
 * The scanners below go through a text once: a page is untrusted, and one made of nothing but
 * `[[` or `](` kept the regular expressions they stand for busy for minutes.
 */

/** What `/\[\[([^\]\n]+)\]\]/g` captures. */
function wikilinks(text: string): string[] {
  const found: string[] = [];
  const stops = /[\]\n]/g;
  for (let at = text.indexOf("[["); at >= 0; at = text.indexOf("[[", at)) {
    stops.lastIndex = at + 2;
    const stop = stops.exec(text)?.index;
    if (stop === undefined) break;
    // Not closed here: then no `[[` between here and there is either.
    if (stop > at + 2 && text.startsWith("]]", stop)) {
      found.push(text.slice(at + 2, stop));
      at = stop + 2;
    } else at = stop;
  }
  return found;
}

/** What `/\]\(\s*<?([^)\s>]+\.md)(?:#[^)\s>]*)?>?(?:\s+"[^"]*")?\s*\)/gi` captures. */
function markdownLinks(text: string): string[] {
  const found: string[] = [];
  const space = /\S|$/g;
  const stops = /[)\s>]|$/g;
  const next = (re: RegExp, from: number) => {
    re.lastIndex = from;
    return re.exec(text)!.index;
  };
  /** Of the address that ends at `end`: where its last usable `.md` starts, and where the link ends. */
  let known = { end: -1, dot: -1, close: -1 };
  const look = (from: number, end: number) => {
    let at = text[end] === ">" ? end + 1 : end;
    const title = next(space, at);
    if (title > at && text[title] === '"') {
      const quote = text.indexOf('"', title + 1);
      const after = quote < 0 ? -1 : next(space, quote + 1);
      if (after >= 0 && text[after] === ")") return { end, dot: dotOf(from, end), close: after + 1 };
    }
    at = title;
    return { end, dot: text[at] === ")" ? dotOf(from, end) : -1, close: at + 1 };
  };
  const dotOf = (from: number, end: number) => {
    const address = text.slice(from, end).toLowerCase();
    for (let dot = address.lastIndexOf(".md"); dot >= 0; dot = dot ? address.lastIndexOf(".md", dot - 1) : -1) {
      if (dot + 3 === address.length || address[dot + 3] === "#") return from + dot;
    }
    return -1;
  };
  for (let at = text.indexOf("]("); at >= 0; at = text.indexOf("](", at)) {
    const start = next(space, at + 2);
    // Every `](` inside one address ends with it: its end, and what follows, are looked for once.
    if (start > known.end) known = look(start, next(stops, start));
    const open = text[start] === "<" && known.dot > start + 1 ? start + 1 : start;
    if (known.dot > open) {
      found.push(text.slice(open, known.dot + 3));
      at = known.close;
    } else at += 2;
  }
  return found;
}

/**
 * Every page a page links to, in document order, without duplicates: `[[wikilinks]]`
 * (embeds too) and Markdown links to other `.md` files. A Markdown link becomes its
 * KB-relative path without `.md`, which the resolution table knows.
 */
export function extractTargets(path: string, body: string): string[] {
  const text = withoutCode(body);
  const found = new Set<string>();
  const add = (target: string) => {
    if (linkable(target)) found.add(target);
  };
  for (const raw of wikilinks(text)) add(cleanTarget(raw));
  for (const href of markdownLinks(text)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) continue;
    let decoded = href;
    try {
      decoded = decodeURIComponent(href);
    } catch {
      // keep it as written
    }
    const joined = joinRelative(path, decoded);
    // Cleaned like a wikilink, so the app finds it under the same key.
    if (joined) add(cleanTarget(joined));
  }
  return [...found];
}

/** The address of `[text](address)`, in `<...>` or not, with a title after it or not. */
const INLINE_LINK = /\]\([ \t]*(?:<([^<>\n]+)>|((?:[^()\s<]|\([^()\s]*\))(?:[^()\s]|\([^()\s]*\))*))(?=[\s)])/g;
/** `[name]: address`, the definition behind `[text][name]` (`[^1]: ...` is a footnote). */
const DEFINITION = /^ {0,3}\[(?!\^)[^\]\n]+\]:[ \t]*(?:<([^<>\n]+)>|(\S+))/gm;
const MAX_PATH = 1000;
/** Files in frontmatter or a list of thousands of links; past this a page is an index of files. */
const MAX_FILES = 5000;

/**
 * The files of the KB that a note links to with ordinary Markdown links, as KB paths. Pages
 * among them become links when the catalogue is built: `guide/` or `intro` may be one or not,
 * and only the whole KB tells. Wikilinks come from extractTargets.
 */
export function linkedFiles(path: string, body: string): string[] {
  const text = withoutCode(body);
  const found = new Set<string>();
  for (const pattern of [INLINE_LINK, DEFINITION]) {
    for (const m of text.matchAll(pattern)) {
      const file = linkedPath(path, m[1] ?? m[2]);
      if (file !== undefined && file.length <= MAX_PATH && !ATTACHMENT.test(file)) found.add(file);
      if (found.size >= MAX_FILES) return [...found];
    }
  }
  return [...found];
}

/** The `[[wikilinks]]` of a note; its other links are linkedFiles'. */
export function wikiTargets(body: string): string[] {
  const found = new Set<string>();
  for (const raw of wikilinks(withoutCode(body))) {
    const target = cleanTarget(raw);
    if (linkable(target)) found.add(target);
  }
  return [...found];
}

/** `#tags` in a note's text, as Obsidian and Logseq read them: not only digits, after a space. */
export function inlineTags(body: string): string[] {
  const found = new Set<string>();
  for (const m of withoutCode(body).matchAll(/(?<=^|\s)#(?:\[\[([^\]\n]{1,80})\]\]|([\p{L}\p{N}\p{M}_/-]{1,80}))(?![\p{L}\p{N}\p{M}_/#-])/gmu)) {
    const tag = (m[1] ?? m[2]).replace(/\/+$/, "").trim();
    if (/[^\p{N}/_-]/u.test(tag)) found.add(tag);
  }
  return [...found];
}

export interface Linkable {
  path: string;
  title: string;
  aliases: string[];
  /** Names the page has by its text only (its first heading): they never take a link from another page. */
  weak?: string[];
  /** Raw sources are only reachable by their full path. */
  raw: boolean;
}

/**
 * Lookup key (lowercase) -> page path.
 *
 * When two pages claim the same name, the shallower one wins (Obsidian's rule), and at
 * equal depth the later path wins: `wiki/x.md` beats `wiki/concepts/x.md` for `[[x]]`,
 * as in agent2kb.
 */
export function resolutionTable(pages: Linkable[]): Map<string, string> {
  const table = new Map<string, { path: string; depth: number }>();
  const weak = new Map<string, { path: string; depth: number }>();
  const sorted = [...pages].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const page of sorted) {
    const segments = page.path.replace(MARKDOWN_EXT, "").split("/");
    const depth = segments.length;
    const put = (key: string, into = table) => {
      if (!key) return;
      const k = key.toLowerCase();
      const held = into.get(k);
      if (!held || depth <= held.depth) into.set(k, { path: page.path, depth });
    };
    if (page.raw) {
      put(segments.join("/"));
      continue;
    }
    // Every path suffix: `wiki/concepts/x`, `concepts/x`, `x`. Obsidian writes the
    // shortest unique one; agent2kb writes `concepts/x`.
    for (let i = 0; i < segments.length; i++) put(segments.slice(i).join("/"));
    const stem = segments[segments.length - 1];
    put(slugify(stem));
    for (const name of [page.title, ...page.aliases]) {
      if (!name) continue;
      put(name);
      put(slugify(name));
    }
    for (const name of page.weak ?? []) {
      put(name, weak);
      put(slugify(name), weak);
    }
    // Logseq writes the page `a/b` to `a___b.md`, or in older graphs to `a%2Fb.md`.
    if (page.weak && /___|%2F/i.test(stem)) put(stem.replace(/___|%2F/gi, "/"), weak);
    if (page.path.startsWith("outputs/")) put(`query:${stem}`);
  }
  return new Map([...weak, ...table].map(([k, v]) => [k, v.path]));
}

/**
 * The names in a table that begin with `query:`, sorted, and for each the next one that names
 * another page. Made once for a table: a page may hold thousands of such links, and going through
 * all names of the KB for each took seconds whenever any page changed.
 */
const queryKeys = new WeakMap<Map<string, string>, { keys: string[]; other: number[] }>();
function queryNames(table: Map<string, string>): { keys: string[]; other: number[] } {
  let made = queryKeys.get(table);
  if (!made) {
    const keys = [...table.keys()].filter((k) => k.startsWith("query:")).sort();
    const other: number[] = new Array<number>(keys.length);
    for (let i = keys.length - 1; i >= 0; i--) other[i] = i + 1 < keys.length && table.get(keys[i + 1]) === table.get(keys[i]) ? other[i + 1] : i + 1;
    queryKeys.set(table, (made = { keys, other }));
  }
  return made;
}

/** Every reasonable spelling of a link, tried in turn (agent2kb's `_resolve_link`). */
export function resolve(target: string, table: Map<string, string>): string | undefined {
  const low = target.toLowerCase();
  const tries = [
    low,
    slugify(target).toLowerCase(),
    target.replace(/ /g, "-").toLowerCase(),
    target.replace(/\s*\/\s*/g, "-").toLowerCase(),
  ];
  if (low.startsWith("wiki/")) tries.push(low.slice(5));
  for (const t of tries) {
    const hit = table.get(t);
    if (hit) return hit;
  }
  // Old agent2kb pages carry `[[query:<truncated name>]]`: accept a unique prefix match.
  if (low.startsWith("query:") && low.length >= 20) {
    const { keys, other } = queryNames(table);
    let at = 0;
    for (let end = keys.length; at < end; ) {
      const middle = (at + end) >> 1;
      if (keys[middle] < low) at = middle + 1;
      else end = middle;
    }
    if (keys[at]?.startsWith(low) && !keys[other[at]]?.startsWith(low)) return table.get(keys[at]);
  }
  return undefined;
}
