/**
 * `[[target|alias]]` / `[[target#heading]]` / `[[wiki/target.md]]` -> `target`.
 * The catalogue builder (server/src/links.ts) cleans targets with this same function, so
 * the cleaned text is the key into the catalogue's `targets` table.
 */
/** `path\\` -> `path`. Not `/\\+$/`, which starts over at each backslash of a row that ends in something else. */
export function dropBackslashes(text: string): string {
  let end = text.length;
  while (text[end - 1] === "\\") end--;
  return text.slice(0, end);
}

export function cleanLinkTarget(raw: string): string {
  // A pipe inside a Markdown table cell is written `\|`.
  let target = dropBackslashes(raw.split("|", 1)[0].split("#", 1)[0].trim()).trim();
  if (target.toLowerCase().endsWith(".md")) target = target.slice(0, -3);
  if (target.toLowerCase().startsWith("wiki/")) target = target.slice(5);
  return target;
}

/** The text a link shows: the alias if there is one, otherwise the target without its folder. */
export function linkLabel(raw: string): string {
  const [target, ...alias] = raw.split("|");
  const label = alias.join("|").trim();
  if (label) return label;
  const clean = dropBackslashes(target).trim();
  return clean.includes("/") ? clean.slice(clean.lastIndexOf("/") + 1) : clean;
}

/** Files that are pages. agent2kb writes `.md` only, and its layout takes nothing else. */
export const MARKDOWN_EXT = /\.(md|markdown|mdx)$/i;

/**
 * Split a page into its YAML frontmatter block and its Markdown body. For agent2kb pages, which
 * are read exactly as they always were; everybody else's go through `splitNote`.
 */
export function splitFrontmatter(content: string): { frontmatter: string; body: string } {
  if (!content.startsWith("---")) return { frontmatter: "", body: content };
  const end = content.indexOf("\n---", 3);
  if (end < 0) return { frontmatter: "", body: content };
  const after = content.indexOf("\n", end + 4);
  return {
    frontmatter: content.slice(3, end).trim(),
    body: after < 0 ? "" : content.slice(after + 1).replace(/^\n+/, ""),
  };
}

/**
 * Whether the text between two `---` is fields: its first line that says something is `key: ...`,
 * whatever the key is made of, and not a list item, a quote or a table with a colon in it.
 * `{`, `?`, `<<`, `!` and `&` open YAML too. YAML with a mistake in it is still no text to read.
 */
function isFields(block: string, mark: string): boolean {
  let comments = false;
  for (let at = 0; at <= block.length; ) {
    const nl = block.indexOf("\n", at);
    const line = block.slice(at, nl < 0 ? block.length : nl).trim();
    at = nl < 0 ? block.length + 1 : nl + 1;
    if (line.startsWith("#")) comments = true;
    if (!line || line.startsWith("#")) continue;
    if (mark === "+++") return line.startsWith("[") || line.includes("=");
    if (/^(?:[{?!&]|<<)/.test(line)) return true;
    if (/^(?:[-*+>|]\s|\d+[.)]\s|!?\[)/.test(line)) return false;
    // `tags:[a]`: without the space it is a mistake, but one word and a colon are still meant as a key.
    return /:(?:\s|$)/.test(line) || /^[\p{L}\p{N}_-]+:(?!\/\/)/u.test(line);
  }
  return !comments;
}

/**
 * The same for pages of every other layout: a byte order mark, Windows line ends and TOML between
 * `+++` are known, and a page that merely opens with a horizontal rule has no frontmatter: taking
 * the text up to the next rule for one would hide it. Goes through the text once.
 */
export function splitNote(content: string): { frontmatter: string; body: string; toml?: true } {
  const text = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  const open = /^(---|\+\+\+)[ \t]*\r?\n/.exec(text);
  if (!open) return { frontmatter: "", body: text };
  const [first, mark] = open;
  // From the line end of the opening mark, so that an empty block is found too.
  for (let at = text.indexOf(`\n${mark}`, first.length - 1); at >= 0; at = text.indexOf(`\n${mark}`, at + 1)) {
    const nl = text.indexOf("\n", at + 1);
    const end = nl < 0 ? text.length : nl;
    if (text.slice(at + 1 + mark.length, end).trim()) continue;
    const block = text.slice(first.length, Math.max(first.length, at));
    if (!isFields(block, mark)) break;
    return { frontmatter: block.trim(), body: text.slice(end).replace(/^[\r\n]+/, ""), ...(mark === "+++" ? { toml: true } : {}) };
  }
  return { frontmatter: "", body: text };
}

/** Either of the two above, by the KB's layout (`KbIndex.notes`). */
export const splitPage = (content: string, notes?: object): { frontmatter: string; body: string } => (notes ? splitNote(content) : splitFrontmatter(content));

/** Markdown of one line -> the words a reader sees. */
function plainLine(line: string): string {
  return line
    .replace(/\s*\{#[^}]*\}\s*$/, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/!?\[\[([^\]]+)\]\]/g, (_, raw: string) => linkLabel(raw))
    .replace(/\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/(`+)(.+?)\1/g, "$2")
    .replace(/(\*{1,3}|~~|==)(\S(?:.*?\S)?)\1/g, "$2")
    .replace(/(^|[^\p{L}\p{N}_])(_{1,3})(\S(?:.*?\S)?)\2(?![\p{L}\p{N}_])/gu, "$1$3")
    .replace(/\\([!-/:-@[-`{-~])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export interface Heading {
  text: string;
  /** Where its line(s) are in the body. */
  start: number;
  end: number;
}

/** Lines that may stand above a title: a quote, HTML (a logo), a rule, `#tags`, MDX imports, links and badges alone. */
const ABOVE_TITLE = /^(?:[<>]|[-*_]{3,}$|(?:#[^\s#]+\s*)+$|(?:import|export)\s)/;
const linksOnly = (line: string): boolean =>
  line.includes("](") && !/[\p{L}\p{N}]/u.test(line.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[[^\]]*\]\([^)]*\)/g, ""));

/** Longer than this, a line is no title, and the patterns above are not tried on it. */
const MAX_TITLE_LINE = 400;

/** The level-1 heading a page opens with (`# Title`, or underlined with `=`), if it opens with one. */
export function leadingHeading(body: string): Heading | null {
  let at = 0;
  for (let n = 0; n < 40 && at < body.length; n++) {
    const next = (from: number) => {
      const nl = body.indexOf("\n", from);
      return nl < 0 ? body.length : nl + 1;
    };
    const end = next(at);
    if (end - at > MAX_TITLE_LINE) return null;
    const line = body.slice(at, end).trimEnd();
    const atx = /^ {0,3}#[ \t]+(.*?)(?:[ \t]+#+)?$/.exec(line);
    if (atx) return found(atx[1], end);
    const under = next(end);
    if (line.trim() && !/^\s*[>#<]/.test(line) && /^ {0,3}=+\s*$/.test(body.slice(end, under))) return found(line, under);
    if (line.trim() && !ABOVE_TITLE.test(line.trim()) && !linksOnly(line)) return null;
    at = end;
  }
  return null;

  function found(text: string, end: number): Heading | null {
    const words = plainLine(text);
    return words ? { text: words, start: at, end } : null;
  }
}

/** A heading's anchor as GitHub and most tools write it in `[text](#anchor)`. */
export const headingSlug = (text: string): string =>
  text.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "").replace(/\s/g, "-");

/** Whether an address has no site of its own: it names a file near the page, not one on the web. */
export const isRelative = (href: string): boolean => !!href && !/^(?:[a-z][a-z0-9+.-]*:|#|\?|\/\/)/i.test(href);

/**
 * The file a relative link names, as a path in the KB; undefined when it is no such link (a web
 * address, a place on the same page, a path that leaves the KB).
 */
export function linkedPath(from: string, href: string): string | undefined {
  if (!isRelative(href)) return undefined;
  let path = href.split(/[?#]/, 1)[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep it as written
  }
  const parts = path.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const seg of path.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (!parts.length) return undefined;
      parts.pop();
    } else parts.push(seg);
  }
  return parts.join("/");
}

/** A page's path as links are compared: no extension or case; macOS stores accents decomposed. */
export const pathKey = (path: string): string => path.replace(MARKDOWN_EXT, "").normalize("NFC").toLowerCase();

/** The keys a linked path may have: the note itself, or for a folder the page that stands for it. */
export function pathKeys(path: string): string[] {
  const key = pathKey(path);
  if (MARKDOWN_EXT.test(path)) return [key];
  return [key, ...["readme", "index", "_index"].map((name) => (key ? `${key}/${name}` : name))];
}

/**
 * An address from a page's frontmatter, when it is a web address. Anything else (`javascript:`,
 * `data:`, a path, plain words) is not a link: the text was collected from the web.
 */
export function webLink(address: string): string | undefined {
  try {
    const url = new URL(address.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** The host of an address, or "" when it is not one. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

export const pageHref = (path: string) => `#/p/${encodeURIComponent(path)}`;
export const ghostHref = (name: string) => `#/ghost/${encodeURIComponent(name)}`;
export const tagHref = (tag: string) => `#/tag/${encodeURIComponent(tag)}`;

/**
 * Where the map is looking: a cluster, a sub-topic inside it, a page (each by page path),
 * and optionally a second page to find the chain of links to from `n`. All optional.
 */
export interface MapTarget {
  c?: string;
  s?: string;
  n?: string;
  to?: string;
}

export function mapHref(target: MapTarget = {}): string {
  const query = new URLSearchParams();
  if (target.c) query.set("c", target.c);
  if (target.s) query.set("s", target.s);
  if (target.n) query.set("n", target.n);
  if (target.n && target.to) query.set("to", target.to);
  const text = query.toString();
  return text ? `#/map?${text}` : "#/map";
}
