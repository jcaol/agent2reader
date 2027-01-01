/*
 * Markdown -> HTML, and which files of the KB that HTML names. No DOM here: the servers read a page
 * with this same code to know which files it may be asked for (server/src/files.ts). What comes out
 * is NOT safe to show: markdown.ts cleans it.
 */
import MarkdownIt from "markdown-it";
import footnotes from "markdown-it-footnote";
import { isImageType, MAX_WANTED, typeOf } from "./attachments";
import { cleanLinkTarget, dropBackslashes, ghostHref, headingSlug, isRelative, leadingHeading, linkedPath, linkLabel, MARKDOWN_EXT, pageHref, splitFrontmatter, splitNote } from "./links";
import { noteSyntax } from "./note-syntax";
import type { CatalogPage, NoteOptions } from "./types";

type Token = ReturnType<MarkdownIt["parse"]>[number];
type RenderRule = NonNullable<MarkdownIt["renderer"]["rules"][string]>;

export interface TocEntry {
  level: number;
  text: string;
  id: string;
}

export interface RenderOptions {
  /** Resolve a raw `[[wikilink]]` body to a page; undefined for a ghost link. */
  resolve: (rawTarget: string) => CatalogPage | undefined;
  /** Load remote images. Off means the reader's address is not revealed to image hosts. */
  images: boolean;
  /** The page being rendered: relative Markdown links (`[x](../b.md)`) are resolved from it. */
  from?: string;
  /**
   * For every layout but agent2kb: the syntax people's note tools add to Markdown (callouts,
   * footnotes, task lists, ...), and relative links to files that are not pages.
   */
  notes?: NoteOptions;
  /**
   * Say which of the names shown for pictures and other files the app can put the file itself in
   * place of, or offer to open (ui/attachments.tsx). Needs `from`.
   */
  files?: boolean;
}

interface Env extends RenderOptions {
  toc: TocEntry[];
  /** The files the page names (filesNamed); only these are marked. */
  named: Set<string>;
  /** Parsed for the files alone: text that can hold no link is passed over, and nothing else is kept. */
  filesOnly?: boolean;
  /** Pieces markdown-it has made of the text that matters for the files, and those of them kept (see count). */
  made?: number;
  held?: number;
  /** Too much of either. */
  tooMuch?: boolean;
  /** markdown-it-footnote's own. */
  footnotes?: { list?: unknown[] };
  closing?: { src: string; from: number; end: number };
}

/** agent2kb pages: exactly what its compiler writes. */
const md = new MarkdownIt({ html: true, linkify: true, typographer: false });
/** Everybody else's. */
const notesMd = new MarkdownIt({ html: true, linkify: true, typographer: false }).use(footnotes).use(noteSyntax);
const both = [md, notesMd];
const esc = md.utils.escapeHtml;

/** What of a paragraph's tokens it takes to find its files (Seen): all of them where there is HTML, which may hide some. */
function telling(tokens: Token[]): Token[] {
  if (tokens.some((t) => t.type === "html_inline")) return tokens;
  let link = false;
  return tokens.filter(({ type }) => {
    if (type === "link_open" || type === "link_close") link = type === "link_open";
    else if (type !== "image" && type !== "wikilink") return link && (type === "text" || type === "text_special" || type === "code_inline");
    return true;
  });
}

/**
 * How much of a page is read to find its files. In pieces (markdown-it's tokens) and not in characters,
 * because those are what takes the time and, at some 250 bytes each, the memory: 2 MB of prose are few,
 * 2 MB of empty list items half a gigabyte, and a Cloudflare Worker has 128 MB. There is room for 50,000
 * pictures one after the other, or 30,000 that are each a paragraph.
 */
const MAX_MADE = 400_000;
const MAX_HELD = 120_000;

/** At the limit a server stops; the app, which has the page to show, goes on. */
function count(env: Env, made: number, held: number): void {
  env.made = (env.made ?? 0) + made;
  env.held = (env.held ?? 0) + held;
  if (env.made <= MAX_MADE && env.held <= MAX_HELD) return;
  if (env.filesOnly) throw new Error("too much to read");
  env.tooMuch = true;
}

/** The same parser state, counting. */
function counted<T extends new (...args: never[]) => { env: Env; push: (...args: never[]) => Token }>(State: T): T {
  const push = State.prototype.push as (...args: unknown[]) => Token;
  class Counted extends (State as unknown as new (...args: unknown[]) => { env: Env }) {
    push(...args: unknown[]): Token {
      const { env } = this;
      count(env, 1, 1);
      return push.apply(this, args);
    }
  }
  return Counted as unknown as T;
}

/**
 * What links by reference (`[a][r]`) may add to a page, in characters of their addresses and titles.
 * The first few times each is used are free (markdown-it asks more than once for one link): some
 * programs write every picture of a page this way, whole, at its end.
 */
const MAX_REFERRED = 5_000_000;
const FREE_USES = 4;
/** One this short cannot add much, however often it is used. */
const SHORT_REFERENCE = 200;

for (const it of both) {
  // An address is written once and used any number of times: a page of 1 MB could become one of many
  // GB. Past the limit a reference is not found, and stays as it is written.
  it.core.ruler.after("block", "reference_limit", (state) => {
    const references = (state.env as { references?: Record<string, { href: string; title: string }> }).references ?? {};
    let used = 0;
    for (const [label, reference] of Object.entries(references)) {
      const size = reference.href.length + reference.title.length;
      let uses = 0;
      const get = () => (++uses > FREE_USES && (used += size) > MAX_REFERRED ? undefined : reference);
      if (size > SHORT_REFERENCE) Object.defineProperty(references, label, { get });
    }
  });
  // As markdown-it does it, and keeping count.
  it.core.ruler.at("inline", (state) => {
    const env = state.env as Env;
    for (const token of state.tokens) {
      if (token.type !== "inline") continue;
      const { made = 0, held = 0, tooMuch } = env;
      const footnotes = env.footnotes?.list?.length ?? 0;
      const matters = /[[<]/.test(token.content);
      if (!matters && env.filesOnly) continue;
      const children = (token.children ??= []);
      state.md.inline.parse(token.content, state.md, env, children);
      const kept = telling(children);
      if (env.filesOnly) token.children = kept;
      if (!matters) Object.assign(env, { made, held, tooMuch });
      else {
        env.held = held;
        // Each footnote is given some pieces of its own at the end.
        const more = 8 * ((env.footnotes?.list?.length ?? 0) - footnotes);
        count(env, more, kept.length + more);
      }
    }
  });
  it.block.State = counted(it.block.State);
  it.inline.State = counted(it.inline.State);
}

/** A longer one is text. */
const MAX_WIKILINK = 4_000;

/** Where the next `]]` is. Looked for once and not for every `[[` before it: a page may open thousands and end none. */
function closing(src: string, from: number, env: Env): number {
  const last = env.closing;
  if (last && last.src === src && last.from <= from && (last.end < 0 || last.end >= from)) return last.end;
  const end = src.indexOf("]]", from);
  env.closing = { src, from, end };
  return end;
}

// `[[target|alias]]` and the Obsidian embed form `![[target]]`, rendered as a link.
for (const it of both) it.inline.ruler.before("link", "wikilink", (state, silent) => {
  const src = state.src;
  let pos = state.pos;
  const embed = src.charCodeAt(pos) === 0x21; /* ! */
  if (embed) pos += 1;
  if (!src.startsWith("[[", pos)) return false;
  const end = closing(src, pos + 2, state.env as Env);
  if (end < 0 || end - pos - 2 > MAX_WIKILINK) return false;
  const raw = src.slice(pos + 2, end);
  if (!raw.trim() || raw.includes("\n") || raw.includes("[[")) return false;
  if (!silent) Object.assign(state.push("wikilink", "", 0), { content: raw, meta: { embed } });
  state.pos = end + 2;
  return true;
});

/** Attachments (images, PDFs, ...) are not pages. Some are served all the same (attachments.ts). */
const ATTACHMENT = /\.(png|jpe?g|gif|svg|webp|avif|bmp|pdf|mp3|mp4|webm|mov|m4a|wav|ogg|canvas|base)$/i;

/**
 * By its name. No server lists a file with a control character in it, and a browser would change some
 * of them; the sanitiser takes out a `data-file` like the rest. An address with a site is no file.
 */
const mayBeServed = (file: string): boolean =>
  file.length <= MAX_WANTED && !!typeOf(file) && !/[\u0000-\u001f\u007f\ufffd]|:\/\//.test(file) && !DROPPED_VALUE.test(file);

/**
 * What the app needs to know of a file to fetch it: `data-file`, which file (a path from the top of
 * the KB when it begins with `/`, else a name to look for), `data-show` when the page shows it in
 * its text, and `data-width` in pixels. Only names: that they lead to a file, or may, is the
 * server's to say. None for a file that is not served.
 */
type FileMark = [string, string][];
function fileMark(env: Env, file: string | undefined, shown: boolean, width = ""): FileMark {
  if (!file || !env.named.has(file)) return [];
  return [["data-file", file], ...(shown ? [["data-show", ""]] : []), ...(shown && width ? [["data-width", width]] : [])] as FileMark;
}

/** The least width a reference can ask for, in pixels: `plan|0` is a slip, and showed nothing at all. */
const MIN_WIDTH = 16;

/** `plan|300`, `plan|300x200`, `300`: the words, and the width (the height follows from the picture). */
function sized(text: string): { words: string; width: string } {
  const m = /^(?:([\s\S]*)\|)?\s*(\d{1,5})(?:x\d{1,5})?\s*$/.exec(text);
  return m ? { words: (m[1] ?? "").trim(), width: `${Math.max(MIN_WIDTH, Number(m[2]))}` } : { words: text, width: "" };
}

/** The name of a file shown in its place. */
const fileSpan = (label: string, path?: string, mark: FileMark = []) =>
  `<span class="wl-file"${path ? ` title="${esc(path)}"` : ""}${mark.map(([k, v]) => ` ${k}="${esc(v)}"`).join("")}>${esc(label)}</span>`;

/** The file a wikilink names: by a name or the end of a path, or from the page's own folder (`../img/plan.png`). */
function wikiFile(env: RenderOptions, target: string): string | undefined {
  if (!/^\.\.?\//.test(target)) return target;
  const path = linkedPath(env.from ?? "", target.replace(/[%?#]/g, encodeURIComponent)); // it is no address
  return path && `/${path}`;
}

/** What stands in a wikilink's place when it is a file, and its width. */
function wikiWords(raw: string): { words: string; width: string } {
  const { words, width } = sized(raw.includes("|") ? linkLabel(raw) : "");
  return { words: words || linkLabel(wikiName(raw)), width };
}

const wikiName = (raw: string): string => dropBackslashes(raw.split("|", 1)[0].split("#", 1)[0].trim()).trim();

const wikilink: RenderRule = (tokens, idx, _opts, env: Env) => {
  const raw = tokens[idx].content;
  const name = wikiName(raw);
  const size = wikiWords(raw);
  const mark = env.named.size && typeOf(name) && (ATTACHMENT.test(name) || !env.resolve(raw)) ? fileMark(env, wikiFile(env, name), !!(tokens[idx].meta as { embed?: boolean })?.embed, size.width) : [];
  if (mark.length) return fileSpan(size.words, name, mark);
  if (ATTACHMENT.test(cleanLinkTarget(raw))) {
    const label = linkLabel(raw);
    // `![[plan.png|300]]`: a width, not a name.
    if (!env.notes) return fileSpan(label);
    const file = raw.split("|", 1)[0];
    return fileSpan(/^\d+(x\d+)?$/.test(label) ? linkLabel(file) : label, file.trim());
  }
  // `[[#Part]]`: a place on this page.
  if (env.notes && /^\s*#[^^]/.test(raw)) {
    const [part, alias] = raw.trim().slice(1).split("|");
    return `<a href="#${esc(encodeURIComponent(headingSlug(part.split("#").pop() ?? "")))}">${esc(alias ?? part)}</a>`;
  }
  // `[[#^block]]`: which paragraph that is, is not known here.
  if (env.notes && !cleanLinkTarget(raw)) return esc(linkLabel(raw));
  const page = env.resolve(raw);
  let text = linkLabel(raw);
  // A link written as a bare file name ("[[20260102-some-post-1a2b3c4d]]") reads as its page's title.
  if (page && !raw.includes("|") && /^\d{8}[-_]/.test(text)) text = page.title;
  const label = esc(text);
  if (page) {
    return `<a class="wl" href="${esc(pageHref(page.path))}" data-path="${esc(page.path)}">${label}</a>`;
  }
  return `<a class="wl ghost" href="${esc(ghostHref(cleanLinkTarget(raw)))}">${label}</a>`;
};

const headingOpen: RenderRule = (tokens, idx, opts, env: Env, self) => {
  const token = tokens[idx];
  const text = (tokens[idx + 1]?.children ?? [])
    .map((t) => (t.type === "wikilink" ? linkLabel(t.content) : t.content))
    .join("")
    .trim();
  const id = `h-${env.toc.length + 1}`;
  env.toc.push({ level: Number(token.tag.slice(1)), text, id });
  token.attrSet("id", id);
  return self.renderToken(tokens, idx, opts);
};

/**
 * A relative link to another note (`[text](../other.md#part)`), the link style of plain
 * Markdown folders, resolved like a wikilink: the gateway lists it in `targets` under the
 * note's KB path without `.md`.
 */
export function relativeNoteTarget(from: string, href: string): string | undefined {
  const m = href.match(/^([^:?#]+\.md)(#.*)?$/i);
  if (!m || /^[a-z][a-z0-9+.-]*:/i.test(href)) return undefined;
  let path = m[1];
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep it as written
  }
  const parts = path.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const seg of path.replace(/^\/+/, "").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (!parts.length) return undefined;
      parts.pop();
    } else parts.push(seg);
  }
  return parts.join("/").slice(0, -3);
}

const linkOpen: RenderRule = (tokens, idx, opts, env: Env, self) => {
  const token = tokens[idx];
  // A link to a file of the KB that is no page: its text, and where it is. As a link it would open
  // an address of this site, where no such file is.
  const toFile = (path: string) => {
    let close = idx + 1; // from here, not from the top: a page may be a list of thousands of files
    while (close < tokens.length && !(tokens[close].type === "link_close" && tokens[close].level === token.level)) close++;
    token.tag = "span";
    token.attrs = [["class", "wl-file"], ["title", path], ...fileMark(env, `/${path}`, false)];
    if (close < tokens.length) tokens[close].tag = "span";
    return self.renderToken(tokens, idx, opts);
  };
  const toPage = (page: CatalogPage) => {
    token.attrSet("href", pageHref(page.path));
    token.attrSet("class", "wl");
    token.attrSet("data-path", page.path);
    return self.renderToken(tokens, idx, opts);
  };
  const href = token.attrGet("href") ?? "";
  const path = env.from ? linkedPath(env.from, href) : undefined;
  if (env.notes && path !== undefined) {
    const isNote = MARKDOWN_EXT.test(path);
    const stem = path.replace(MARKDOWN_EXT, "");
    // `#` and `|` in a file name are no part of a wikilink, and would name another page.
    const page = env.notes.file(path) ?? (isNote && !/[#|]/.test(stem) ? env.resolve(stem) : undefined);
    if (page) return toPage(page);
    if (isNote) {
      token.attrSet("href", ghostHref(cleanLinkTarget(stem)));
      token.attrSet("class", "wl ghost");
      return self.renderToken(tokens, idx, opts);
    }
    return toFile(path);
  }
  if (path && !/\.md$/i.test(path)) return toFile(path);
  const target = env.from ? relativeNoteTarget(env.from, href) : undefined;
  const page = target ? env.resolve(target) : undefined;
  return page ? toPage(page) : self.renderToken(tokens, idx, opts);
};

for (const { renderer } of both) {
  renderer.rules.wikilink = wikilink;
  renderer.rules.heading_open = headingOpen;
  renderer.rules.link_open = linkOpen;
  // Wide tables scroll inside their own box instead of widening the page.
  renderer.rules.table_open = () => '<div class="table-wrap"><table>';
  renderer.rules.table_close = () => "</table></div>";
}

/** What stands in the place of a picture of the KB. Notion repeats the path as the text of the image. */
const pictureWords = (words: string, path: string): string => (words && !words.includes("/") ? words : path.split("/").pop() || path);

// The KB's own pictures have no address the browser could load: without this it asks this site for
// one, and shows its broken-image icon. The app puts them in place of the name (fileMark).
for (const { renderer } of both) {
  const image = renderer.rules.image!;
  renderer.rules.image = (tokens, idx, opts, env: Env, self) => {
    const token = tokens[idx];
    const src = token.attrGet("src") ?? "";
    if (!env.from || !isRelative(src)) return image(tokens, idx, opts, env, self);
    const inside = linkedPath(env.from, src);
    const path = inside ?? src; // out of the KB: as it is written
    let words = token.content;
    let mark = fileMark(env, inside && `/${inside}`, true);
    // `![plan|300](plan.png)`: as Obsidian writes a width here.
    if (mark.length && env.notes) {
      const size = sized(words);
      words = size.words;
      mark = fileMark(env, `/${inside}`, true, size.width);
    }
    return fileSpan(pictureWords(words, path), path, mark);
  };
}

/** The file an address on a page leads to, as `data-file` has it. */
export function addressedFile(from: string | undefined, address: string): string | undefined {
  const path = from && linkedPath(from, address.trim());
  return path && mayBeServed(`/${path}`) ? `/${path}` : undefined;
}

const words = (list: string): Set<string> => new Set(list.split(" "));
const SPACE = /[\t\n\f\r ]/;
/** As HTML compares names. toLowerCase also makes a `k` of the Kelvin sign, which HTML does not. */
const lowerAscii = (text: string): string => text.replace(/[A-Z]/g, (c) => c.toLowerCase());
/** Tags that hold nothing. */
const VOID = words("area base basefont bgsound br col embed hr image img input keygen link meta param source track wbr");
/** Up to their end tag these hold text, whatever it looks like, and none of it is shown. */
const RAW_TEXT = words("iframe noembed noframes script style textarea title xmp");
/** Read as any other, and not shown with what is in them: by the browser, or because the sanitiser takes them out whole. */
const UNSEEN = words(
  // Names of SVG and MathML, which are no elements of HTML: DOMPurify drops one found there with all it holds.
  "altglyph altglyphdef altglyphitem animatecolor animatemotion animatetransform circle clippath defs ellipse feblend fecolormatrix fecomponenttransfer " +
  "fecomposite feconvolvematrix fediffuselighting fedisplacementmap fedistantlight fedropshadow feflood fefunca fefuncb fefuncg fefuncr fegaussianblur " +
  "feimage femerge femergenode femorphology feoffset fepointlight fespecularlighting fespotlight fetile feturbulence filter g glyph glyphref hkern line " +
  "lineargradient marker mask menclose merror metadata mfenced mfrac mglyph mlabeledtr mmultiscripts mover mpadded mpath mphantom mprescripts mroot mrow " +
  "mspace msqrt mstyle msub msubsup msup mtable mtd mtr munder munderover path pattern polygon polyline radialgradient rect stop switch symbol text " +
  "textpath tref tspan view vkern " +
  "annotation-xml audio canvas datalist desc foreignobject meter mi mn mo ms mtext noscript optgroup option progress rp selectedcontent template video",
);
/** These change how the browser reads or shows what follows, or make it something else than it says. */
const UNSURE = words("applet button form frame frameset marquee math object plaintext select");
/** Of these there is one of each, and it is there before the first paragraph: another is passed over. */
const ONCE = words("body head html");
/**
 * Names with a meaning when HTML is read. Every other is an element like any other, whether anybody knows
 * it or not (`<path>` and `<file>` in a sentence): one that nobody closes ends with the one around it.
 */
const SPECIAL = words(
  "a address applet area article aside b base basefont bgsound big blockquote body br button caption center code col colgroup dd details dialog dir div dl dt em embed " +
  "fieldset figcaption figure font footer form frame frameset h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe image img input keygen li link listing main " +
  "marquee math menu meta nav nobr noembed noframes noscript object ol p param plaintext pre rb rp rt rtc ruby s script search section select small source strike strong style summary svg " +
  "table tbody td template textarea tfoot th thead title tr track tt u ul wbr xmp",
);
/** In an `<svg>`, these end it or make what follows HTML again. */
const NOT_IN_SVG = words(
  "b big blockquote body br center code dd div dl dt em embed font foreignobject h1 h2 h3 h4 h5 h6 head hr i iframe img li listing math menu meta nobr noembed noframes ol p plaintext " +
  "pre ruby s script small span strike strong sub sup table textarea tt u ul var xmp",
);
/** And these hold text there, as long as no tag comes in it. */
const SVG_TEXT = words("desc style title");
/** In a link these leave it a link. */
const IN_LINK = words("abbr b big br cite code del em font i img ins kbd mark picture q s samp small source span strike strong sub sup tt u var wbr");
/** Is there something to see in a text, besides spaces, characters that are drawn as nothing and accents on none? */
export const hasInk = (text: string): boolean => /[^\p{White_Space}\p{C}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u.test(text);
/** DOMPurify drops an attribute with one of these in its value, and compares addresses without such spaces. */
const DROPPED_VALUE = /(?:--!?|])>|<\/(?:style|script|title|xmp|textarea|noscript|iframe|noembed|noframes)/i;
const ADDRESS_SPACE = /[\u0000-\u0020\u00A0\u1680\u180E\u2000-\u2029\u205F\u3000]/g;

/** An attribute's value as the browser has it; undefined where that is not certain. */
function attributeValue(text: string): string | undefined {
  let sure = true;
  const value = text.replace(/&([#a-z0-9]+)(;?)/gi, (whole, name: string, end: string) => {
    const meant = md.utils.unescapeAll(`&${name};`);
    if (meant === `&${name};`) {
      if (/^#x?[\da-f]/i.test(name)) sure = false; // a number all the same, with more zeros or letters after it
      return whole; // no such character: `R&D.png`
    }
    if (!end || /[\u0000\u0080-\u009f\ufffd]/.test(meant)) sure = false; // `&copy.png` depends on what follows; old numbers stand for others
    return meant;
  });
  return sure ? value : undefined;
}

/** A width or height of nothing, or next to nothing. Read more strictly than any browser does. */
function tiny(value: string): boolean {
  const size = attributeValue(value);
  const digits = size === undefined ? "0" : /^\s*[+-]?([\d.]*)/.exec(size)![1];
  return digits !== "" && !(parseFloat(digits) >= 2);
}

interface OpenLink {
  file: string;
  /** There is something of it to see. */
  seen: boolean;
  /** Tags open within it. */
  inside: string[];
}

/**
 * Which pictures and links of a page are there to be seen, told from its tokens in the order they are
 * drawn. A page's own HTML decides that too: what stands between `<!--` and `-->`, in a `<template>` or
 * under `hidden` is not, even where markdown-it, which ends HTML at an empty line, goes on with links.
 *
 * A server has no browser to ask, so this is on the safe side by construction: it says yes only while
 * it knows for certain what the browser and DOMPurify make of the HTML so far. At the first tag that
 * leaves a doubt (UNSURE, a tag cut short, end tags out of order) it ends, and nothing after it counts. The app marks only
 * what is found here, so a doubt costs a picture, which stays a name, and never gives one away.
 */
class Seen {
  private ended = false;
  /** What came last hides all that follows it: a comment (`!--`), or text of the element of this name. */
  private within = "";
  /** The unseen element we are in, and the tags opened in it. Empty: what comes now is seen. */
  private unseen: string[] = [];
  /** The `<svg>` we are in, and the tags opened in it. The sanitiser takes it out whole. */
  private svg: string[] = [];
  /** What Markdown has open, and the page's own `<b>` and the like (with a `<`). */
  private open: string[] = [];
  /** How much was open when something unseen began. */
  private before = 0;
  /** So much of what is open the page's HTML may have closed or moved. */
  private doubtful = 0;
  /** Markdown has written something: the browser is in the body of the page. */
  private begun = false;
  /** A link of the page's own HTML, and one of Markdown. */
  private anchor: OpenLink | null = null;
  private link: OpenLink | null = null;

  /** `file`: what an address leads to. `add`: it is there to be seen. */
  constructor(private readonly file: (address: string) => string | undefined, private readonly add: (file: string) => void) {}

  private get now(): boolean {
    return !this.ended && !this.within && !this.unseen.length && !this.svg.length;
  }

  /** Something stands here: a picture, a name, words. */
  private see(): void {
    if (this.anchor) this.anchor.seen = true;
    if (this.link) this.link.seen = true;
  }

  private close(link: OpenLink | null): null {
    if (link?.seen && this.now) this.add(link.file);
    return null;
  }

  text(text: string): void {
    if ((this.anchor || this.link) && this.now && hasInk(text)) this.see();
  }

  code(text: string): void {
    this.markdown("code", 0);
    this.text(text);
  }

  /** A picture from elsewhere. In a link to a file the app gives it that file's name when it has no words (markdown.ts). */
  picture(): void {
    this.markdown("img", 0);
    if (this.now) this.see();
  }

  /** A picture of the KB, or a wikilink, in one piece. `ink`: there is something to see of what stands there. */
  leaf(file: string | undefined, ink: boolean, isLink: boolean): void {
    this.markdown("span", 0);
    if (isLink) this.anchor = null; // a link ends the one around it
    if (!this.now || !ink) return;
    this.see();
    if (file) this.add(file);
  }

  openLink(file: string | undefined): void {
    this.anchor = null;
    this.markdown("a", 1);
    this.link = file && this.now ? { file, seen: false, inside: [] } : null;
  }

  closeLink(): void {
    this.link = this.close(this.link);
    this.markdown("a", -1);
  }

  /** A tag markdown-it writes: always closed in order, if the page's HTML does not come between. */
  markdown(tag: string, nesting: number, block = false): void {
    if (this.ended || this.within) return;
    if (this.svg.length) {
      this.ended = true; // most tags end it
      return;
    }
    if (block) this.anchor = null;
    this.begun = true;
    if (nesting > 0) {
      // Outside their table the browser passes over these, and the table may have begun in a comment.
      const lost = /^(?:t[dhr]|tbody|thead)$/.test(tag) && this.open.length <= this.doubtful;
      this.open.push(tag);
      if (lost) this.doubtful = this.open.length;
      if (this.unseen.length) this.unseen.push(tag);
    } else if (nesting < 0) {
      const last = this.open.pop();
      if (last !== tag) this.open = []; // opened where the browser did not see it, or something in it was not closed
      const sure = last === tag && this.open.length >= this.doubtful;
      this.doubtful = Math.min(this.doubtful, this.open.length);
      if (!this.unseen.length) return;
      // `Copy <path> there.`: nobody closes it, so it ends with the paragraph.
      if (sure && this.unseen.at(-1) !== tag && this.open.length < this.before && this.unseen.every((t) => !SPECIAL.has(t))) this.unseen = [];
      else this.nest(tag, false);
    }
  }

  /** In something unseen. It ends at its own end tag, which is certain as long as all in it is in order. */
  private nest(tag: string, opens: boolean): void {
    if (opens) this.unseen.push(tag);
    else if (this.unseen.pop() !== tag) this.ended = true;
  }

  html(html: string): void {
    let at = 0;
    while (!this.ended) {
      if (this.within) {
        const end = this.endOf(html, at);
        if (end < 0) return; // goes on after the Markdown that follows, where every `<` and `>` is escaped
        this.within = "";
        at = end;
      }
      const next = html.indexOf("<", at);
      this.text(html.slice(at, next < 0 ? html.length : next).replace(/&[#\w]*;?/g, ""));
      if (next < 0) return;
      if (html.startsWith("<!--", next)) {
        // One in a link can make DOMPurify take the link out.
        this.anchor = this.link = null;
        const short = /^-?>/.exec(html.slice(next + 4, next + 6)); // `<!-->` is a whole comment
        at = next + 4 + (short?.[0].length ?? 0);
        this.within = short ? "" : "!--";
      } else if (/^<(?:[!?]|\/[^a-z])/i.test(html.slice(next, next + 3))) {
        // `<?xml ?>`, `<!x>`, `</>`: to the browser comments as well, up to the first `>`.
        this.anchor = this.link = null;
        at = html.indexOf(">", next) + 1;
        if (!at || (this.svg.length && html.startsWith("<![", next))) this.ended = true;
      } else at = this.tag(html, next);
    }
  }

  /** Where the comment or text we are in ends; -1: not in this piece. */
  private endOf(html: string, at: number): number {
    const end = this.within === "!--" ? /--!?>/g : new RegExp(`</${this.within}[\\t\\n\\f\\r />]`, "gi");
    end.lastIndex = at;
    const found = end.exec(html);
    // A script with `<!--` in it may go on after its end tag.
    if (this.within === "script" && html.slice(at, found?.index).includes("<!--")) this.ended = true;
    if (!found) return -1;
    return this.within === "!--" ? end.lastIndex : found.index;
  }

  /** Read the tag at `at`; says where it ends. */
  private tag(html: string, at: number): number {
    const closing = html[at + 1] === "/";
    let p = at + (closing ? 2 : 1);
    if (!/[a-z]/i.test(html[p] ?? "")) {
      if (p >= html.length) this.ended = true; // cut short
      return at + 1; // else a `<` that is text
    }
    const begin = p;
    while (p < html.length && html[p] !== "/" && html[p] !== ">" && !SPACE.test(html[p])) p++;
    const tag = lowerAscii(html.slice(begin, p));
    const wanted = tag === "img" ? "src" : tag === "a" ? "href" : "";
    let address: string | undefined;
    let alt: string | undefined;
    let hidden = false;
    let empty = false; // `<path/>`, which counts in an `<svg>` only
    for (;;) {
      empty = false;
      while (p < html.length && (html[p] === "/" || SPACE.test(html[p]))) empty = html[p++] === "/";
      if (html[p] === ">") break;
      const start = p++;
      while (p < html.length && !/[/>=]/.test(html[p]) && !SPACE.test(html[p])) p++;
      const name = lowerAscii(html.slice(start, Math.min(p, start + 12)));
      while (p < html.length && SPACE.test(html[p])) p++;
      let value = "";
      if (html[p] === "=") {
        p++;
        while (p < html.length && SPACE.test(html[p])) p++;
        if (html[p] === '"' || html[p] === "'") {
          const end = html.indexOf(html[p], p + 1);
          value = html.slice(p + 1, end);
          p = end < 0 ? html.length : end + 1;
        } else {
          const from = p;
          while (p < html.length && html[p] !== ">" && !SPACE.test(html[p])) p++;
          value = html.slice(from, p);
        }
      }
      if (p >= html.length) {
        this.ended = true; // cut short: the Markdown that follows becomes part of the tag
        return p;
      }
      if (name === wanted) address ??= value; // of two, the first counts
      if (name === "alt") alt ??= value;
      if (name === "hidden" || (tag === "img" && /^(?:width|height)$/.test(name) && tiny(value))) hidden = true;
    }
    p++;
    if (this.svg.length) this.inSvg(tag, closing, empty);
    else if (tag === "svg") this.svg = closing || empty ? [] : [tag];
    else if (UNSURE.has(tag) || /[^\x00-\x7f]/.test(tag) || (ONCE.has(tag) && (closing || !this.begun))) this.ended = true;
    else if (ONCE.has(tag)) return p;
    else if (RAW_TEXT.has(tag)) {
      this.track(tag, closing); // an `<xmp>` ends the paragraph
      if (closing) return p;
      this.anchor = this.link = null;
      this.within = tag;
    } else this.element(tag, closing, hidden, address, alt);
    return p;
  }

  private inSvg(tag: string, closing: boolean, empty: boolean): void {
    if (closing ? this.svg.pop() !== tag : NOT_IN_SVG.has(tag) || SVG_TEXT.has(this.svg.at(-1)!)) this.ended = true;
    else if (!closing && !empty) this.svg.push(tag);
  }

  /** Whether what Markdown has open is still what the browser has open, after this tag. */
  private track(tag: string, closing: boolean): void {
    if (!SPECIAL.has(tag) && !IN_LINK.has(tag)) return;
    if (/^(?:br|image|img|source|wbr)$/.test(tag) && !closing) return;
    if (tag === "a" || !IN_LINK.has(tag)) this.doubtful = this.open.length;
    else if (!closing) this.open.push(`<${tag}`);
    else if (this.open.at(-1) === `<${tag}`) {
      this.open.pop();
      this.doubtful = Math.min(this.doubtful, this.open.length);
    } else this.doubtful = this.open.length;
  }

  private element(tag: string, closing: boolean, hidden: boolean, address: string | undefined, alt: string | undefined): void {
    this.track(tag, closing);
    for (const open of [this.link, this.anchor]) {
      if (!open || (tag === "a" && open === this.anchor)) continue;
      // A `<div>` ends the `<span>` that a link of Markdown becomes, but not an `<a>`.
      const may = IN_LINK.has(tag) || (tag === "div" && open === this.anchor);
      const fits = may && (closing ? open.inside.pop() === tag : (VOID.has(tag) || open.inside.push(tag), true));
      if (fits) continue;
      if (open === this.link) this.link = null;
      else this.anchor = null;
    }
    if (tag === "a") {
      this.anchor = closing ? this.close(this.anchor) : null;
      if (!closing && !hidden && this.now) {
        const file = this.addressed(address);
        if (file) this.anchor = { file, seen: false, inside: [] };
      }
    }
    if (VOID.has(tag)) {
      if (tag !== "img" || closing || hidden || !this.now) return;
      const file = this.addressed(address);
      this.see(); // as picture()
      if (file && (isImageType(typeOf(file)) || !alt || hasInk(attributeValue(alt) ?? ""))) this.add(file);
    } else if (this.unseen.length) this.nest(tag, !closing);
    else if (!closing && (hidden || UNSEEN.has(tag))) {
      this.before = this.open.length;
      this.unseen.push(tag);
      this.anchor = tag === "a" ? null : this.anchor;
    }
  }

  private addressed(text: string | undefined): string | undefined {
    const address = text && !DROPPED_VALUE.test(text) ? attributeValue(text) : undefined;
    if (!address || DROPPED_VALUE.test(address) || !isRelative(address.replace(ADDRESS_SPACE, ""))) return undefined;
    return this.file(address);
  }
}

/**
 * A page with more than this is not looked through for files (nor one that takes MAX_MADE or MAX_HELD):
 * neither here nor on a server, which has others to answer meanwhile. Brackets, because markdown-it
 * goes over what follows each to find its end; lines, because it keeps a record of every one.
 */
export const MAX_NAMING_CHARS = 2_000_000;
export const MAX_NAMING_BRACKETS = 100_000;
export const MAX_NAMING_LINES = 150_000;
/** What its links may come to when each is written from the top of the KB, in characters. */
const MAX_NAMING_WORK = 10_000_000;
/** Its files' names together: a server remembers them (server/src/files.ts). */
const MAX_NAMES_CHARS = 1_000_000;

function mayNameFiles(source: string): boolean {
  const atMost = (mark: string, limit: number) => {
    let n = 0;
    for (let at = source.indexOf(mark); at >= 0; at = source.indexOf(mark, at + 1)) if (++n > limit) return false;
    return true;
  };
  return source.length <= MAX_NAMING_CHARS && atMost("[", MAX_NAMING_BRACKETS) && atMost("\n", MAX_NAMING_LINES);
}

/**
 * Every file a page shows or links to, in the words the app asks for it with (`data-file`); none at all when that
 * is too much work. Read from the parsed page and not from its HTML, which can be far larger.
 */
function filesNamed(tokens: Token[], env: Env): Set<string> {
  const from = env.from ?? "";
  const named = new Set<string>();
  let chars = 0;
  let work = 0;
  const address = (href: string): string | undefined => {
    if (!isRelative(href.trim())) return undefined;
    work += from.length + href.length;
    return work <= MAX_NAMING_WORK ? addressedFile(from, href) : undefined;
  };
  const seen = new Seen(address, (file) => {
    if (!named.has(file)) chars += file.length;
    if (chars <= MAX_NAMES_CHARS) named.add(file);
  });
  const read = (token: Token) => {
    const { type, content, nesting } = token;
    if (type === "html_block" || type === "html_inline") seen.html(content);
    else if (type === "image") {
      const src = token.attrGet("src") ?? "";
      const path = isRelative(src) ? (linkedPath(from, src) ?? src) : undefined;
      // In notes a width is taken off the words, if it is a file the app shows.
      const words = [content, ...(env.notes ? [sized(content).words] : [])];
      if (path === undefined) seen.picture();
      else seen.leaf(address(src), words.every((w) => hasInk(pictureWords(w, path))), false);
    }
    else if (type === "link_open") seen.openLink(address(token.attrGet("href") ?? ""));
    else if (type === "link_close") seen.closeLink();
    else if (type === "wikilink") {
      work += from.length;
      const file = work <= MAX_NAMING_WORK ? wikiFile(env, wikiName(content)) : undefined;
      seen.leaf(file && mayBeServed(file) ? file : undefined, hasInk(wikiWords(content).words), true);
    } else if (type === "text" || type === "text_special") seen.text(content);
    else if (type === "code_inline") seen.code(content);
    else if (type !== "softbreak" && !token.hidden) seen.markdown(token.tag || type.replace(/_(open|close)$/, ""), nesting, token.block);
  };
  for (const token of tokens) {
    if (token.type === "inline") token.children?.forEach(read);
    else read(token);
  }
  return work <= MAX_NAMING_WORK && chars <= MAX_NAMES_CHARS ? named : new Set();
}

/** A page's HTML, not cleaned yet. `named`: the files it names; empty unless `files` was asked for. */
export function toHtml(source: string, options: RenderOptions): { html: string; toc: TocEntry[]; named: Set<string> } {
  const it = options.notes ? notesMd : md;
  const env: Env = { ...options, toc: [], named: new Set() };
  const tokens = it.parse(source, env);
  if (options.files && options.from && !env.tooMuch && mayNameFiles(source)) env.named = filesNamed(tokens, env);
  return { html: it.renderer.render(tokens, it.options, env), toc: env.toc, named: env.named };
}

/**
 * The files a page names, for a server: by the very code that marks them for the app, so that each
 * side knows the same ones. `layout` is that of the catalogue: none for agent2kb. A link that leads to
 * a page when the KB has one by that name counts as naming the file too, since that is not known here.
 * A page that cannot be read names none.
 */
export function namedFiles(content: string, path: string, title: string, layout?: string): Set<string> {
  const notes = layout ? { layout, file: () => undefined } : undefined;
  try {
    const body = pageBody(content, path, title, notes);
    if (!mayNameFiles(body)) return new Set();
    const env: Env = { resolve: () => undefined, images: false, from: path, notes, toc: [], named: new Set(), filesOnly: true };
    return filesNamed((notes ? notesMd : md).parse(body, env), env);
  } catch {
    return new Set();
  }
}

/**
 * What of a page's file is shown under its title. The title itself is not: compiled pages
 * open with it. Notes may open with a heading that is not their title, which has to stay.
 */
export function pageBody(content: string, path: string, title: string, notes?: NoteOptions): string {
  if (!notes) return splitFrontmatter(content).body.replace(/^#\s+(.+)\n+/, "");
  let text = splitNote(content).body;
  const first = leadingHeading(text);
  if (first?.text.toLowerCase() === title.toLowerCase()) text = text.slice(0, first.start) + text.slice(first.end);
  if (/\.mdx$/i.test(path)) text = text.replace(/^(?:[ \t]*(?:(?:import|export)[ \t][^\n]*)?\r?\n)+/, "");
  // Logseq's own bookkeeping, a line under the block it belongs to.
  if (notes.layout === "logseq") {
    text = text.replace(/^[ \t]*(?:id|collapsed)::[ \t].*\r?\n?/gm, "");
    // Its title, tags and other names are above the text already.
    text = text.replace(/^(?:(?:title|tags|alias|icon)::.*\r?\n?)+/i, "");
  }
  return text;
}
