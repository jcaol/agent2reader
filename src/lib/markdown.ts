import DOMPurify from "dompurify";
import { nameOf } from "./attachments";
import { isRelative, linkedPath, MARKDOWN_EXT, pageHref, splitPage } from "./links";
import { addressedFile, hasInk, type RenderOptions, toHtml, type TocEntry } from "./render";
import type { NoteOptions } from "./types";

export { pageBody, relativeNoteTarget, type RenderOptions, type TocEntry } from "./render";

/**
 * Tags a page may not use, on top of what DOMPurify removes itself: anything interactive,
 * embedded or styled, and the ones that take over the screen or turn a picture into a link
 * (`dialog`; `map` and `area`, which would also skip the link rules below).
 */
const FORBID_TAGS = [
  "style", "form", "input", "button", "textarea", "select", "iframe", "object", "embed", "svg", "math",
  "video", "audio", "source", "track", "link", "meta", "base", "map", "area", "dialog",
];

/**
 * Attributes DOMPurify allows (or might one day) that make the browser fetch an address or
 * navigate without the reader asking. `<td background="https://...">` is the one that got
 * through: it loads with images off, so a page, or a model answer steered by a page, could
 * send text out in the address. `src` is not here because images need it: the hook below
 * keeps it on IMG only.
 */
const FORBID_ATTR = [
  "style", "srcset", "imagesrcset", "ping", "attributionsrc",
  "background", "poster", "lowsrc", "dynsrc", "longdesc", "data", "codebase", "classid", "archive", "manifest", "profile", "srcdoc",
  "usemap", "ismap", "action", "formaction", "xlink:href",
  "popover", "popovertarget", "popovertargetaction", "command", "commandfor",
];

/**
 * The classes this renderer writes itself. A page gets no others: the rest of the stylesheet
 * is the app's own interface (`.overlay` covers the screen, `.btn.primary` looks like ours),
 * and a page wearing it could pass for the app.
 */
const OWN_CLASS = /^(wl|ghost|wl-file|table-wrap|language-[\w+#.-]+)$/;
/** And for `notes`, whose callouts are its own work too (note-syntax.ts). */
const CALLOUT_CLASS = /^callout(-tip|-warn|-danger|-title)?$/;

/**
 * The looks and the hover preview of a link between notes say "this stays in the KB", so they
 * are kept only where that is true. Checked on the address, not on where the tag came from: a
 * page's own HTML may contain such a link too, as long as it goes where it says.
 */
function checkWikiLink(node: Element): void {
  const href = (node.tagName === "A" && node.getAttribute("href")) || "";
  if (href !== pageHref(node.getAttribute("data-path") ?? "")) node.removeAttribute("data-path");
  if (!/^#\/(p|ghost)\//.test(href)) node.classList.remove("wl", "ghost");
  if (node.tagName !== "SPAN") node.classList.remove("wl-file");
}

let allowImages = true;
/** The page being cleaned is one of `notes`: it may have callouts. */
let ofNotes = false;
/** For the files a page names: where it is, and which they are. Null when they are not marked. */
let naming: { from: string | undefined; named: Set<string> } | null = null;

const FILE_ATTR = ["data-file", "data-show", "data-width"];

/**
 * A picture or link in the page's own HTML gets its mark here, where it is known what the browser made
 * of that HTML. Nothing is marked that render.ts did not find: the server would refuse it. A mark
 * the page wrote itself is taken off.
 */
function markFile(node: Element): void {
  if (!naming) return;
  if (node.classList.contains("wl-file") && naming.named.has(node.getAttribute("data-file") ?? "")) return;
  for (const name of FILE_ATTR) node.removeAttribute(name);
  const shown = node.tagName === "IMG";
  if (!shown && node.tagName !== "A") return;
  const file = addressedFile(naming.from, node.getAttribute(shown ? "src" : "href") ?? "");
  if (!file || !naming.named.has(file)) return;
  node.setAttribute("data-file", file);
  if (shown) node.setAttribute("data-show", "");
}

DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (!(node instanceof Element)) return;
  checkWikiLink(node);
  if (node.hasAttribute("class")) {
    const kept = [...node.classList].filter((c) => OWN_CLASS.test(c) || (ofNotes && CALLOUT_CLASS.test(c)));
    if (kept.length) node.setAttribute("class", kept.join(" "));
    else node.removeAttribute("class");
  }
  markFile(node);
  if (node.tagName !== "IMG") node.removeAttribute("src");
  if (node.tagName === "A") {
    const href = node.getAttribute("href") ?? "";
    // Written as HTML; the Markdown form is a file name by now (linkOpen). Its text is left.
    if (isRelative(href.trim()) && !MARKDOWN_EXT.test(href.trim().split(/[?#]/, 1)[0])) node.removeAttribute("href");
    else if (!href.startsWith("#")) {
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer nofollow");
    }
  } else if (node.tagName === "IMG") {
    node.setAttribute("loading", "lazy");
    node.setAttribute("referrerpolicy", "no-referrer");
    // Written as HTML; the Markdown form is a file name by now. Only its `alt` is left, or its name.
    const own = (node.getAttribute("src") ?? "").trim();
    if (isRelative(own)) {
      node.removeAttribute("src");
      if (!node.getAttribute("alt")) node.setAttribute("alt", linkedPath("", own)?.split("/").pop() || own);
    }
    // All there is of a link to a file: it must not be nothing when the picture does not come.
    const link = naming && !hasInk(node.getAttribute("alt") ?? "") && node.parentElement?.closest("[data-file]");
    if (link) node.setAttribute("alt", nameOf(link.getAttribute("data-file")!));
    if (!allowImages && node.hasAttribute("src")) {
      const src = node.getAttribute("src") ?? "";
      if (!src.startsWith("data:")) {
        node.setAttribute("data-src", src);
        node.removeAttribute("src");
        node.classList.add("img-blocked");
      }
    }
  }
});

/**
 * Markdown -> safe HTML. Page content is web-derived and untrusted, so everything goes
 * through DOMPurify: no scripts, forms, frames, inline styles, event handlers or classes of
 * the app's own survive, and nothing but an allowed image is fetched.
 */
export function renderMarkdown(source: string, options: RenderOptions): { html: string; toc: TocEntry[] } {
  const { html: dirty, toc, named } = toHtml(source, options);
  allowImages = options.images;
  ofNotes = !!options.notes;
  naming = options.files ? { from: options.from, named } : null;
  const html = DOMPurify.sanitize(dirty, {
    FORBID_TAGS,
    FORBID_ATTR,
    ADD_ATTR: ["target", "data-path", "data-src", "loading", "referrerpolicy"],
  });
  return { html, toc };
}

/** Plain text for previews and snippets: no frontmatter, no Markdown punctuation. */
export function plainText(markdown: string, max = 220): string {
  const text = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, "$2")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+.*$/gm, " ")
    .replace(/[*_`>#|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

const MAX_PREVIEWED = 4_000;
const LIST_ITEM = /^([-*+]|\d+[.)])\s+/;

/**
 * How a page reads in a list: its first real paragraph. Compiled pages open with a quoted
 * source line, the title and sometimes a bold label ("**Definition**"); none of that says
 * what the page is about, so it is stepped over.
 */
export function summaryOf(markdown: string, max = 200, notes?: NoteOptions): string {
  let body = splitPage(markdown, notes).body;
  if (notes?.layout === "obsidian") body = body.replace(/%%[\s\S]*?%%/g, "").replace(/[ \t]\^[A-Za-z0-9-]+[ \t]*$/gm, "");
  if (notes) body = body.replace(/==([^\s=](?:[^\n=]*[^\s=])?)==/g, "$1");
  const para: string[] = [];
  let fenced = false;
  for (const raw of body.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("```")) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    if (notes && /^={3,}$/.test(line)) para.length = 0; // it underlines a title: what came before is that
    const furniture =
      !line || /^[>#|]/.test(line) || (notes && (/^={3,}$/.test(line) || /^[\w-]+::(\s|$)/.test(line) || /^import\s.+\sfrom\s["'].+["'];?$/.test(line))) || /^!\[/.test(line) || /^(-{3,}|\*{3,}|_{3,})$/.test(line) ||
      /^(\*\*|__)[^*_]{1,40}(\*\*|__)[::]?$/.test(line);
    if (furniture) {
      if (para.length) break;
      continue;
    }
    para.push(line.replace(LIST_ITEM, ""));
    if (para.join(" ").length >= max) break;
  }
  const said = para.length ? para.join(" ") : body;
  // plainText looks for the end of every bracket. A preview does not need more than this of a page
  // that is one long line (agent2kb pages are previewed as they always were).
  return plainText(notes ? said.slice(0, MAX_PREVIEWED) : said, max);
}

/**
 * The opening of a digest, as Markdown: its sections up to the first one that is mostly a
 * list (top entities, new pages, follow-ups). Headings differ by language, so the cut is
 * by shape and not by name. `more` says whether anything was left out.
 */
export function digestLead(markdown: string, max = 2600, notes?: NoteOptions): { lead: string; more: boolean } {
  const body = splitPage(markdown, notes).body.replace(/^\s*#\s+.+\n+/, "");
  const sections = body.split(/\n(?=##\s)/);
  const kept: string[] = [];
  let size = 0;
  for (const section of sections) {
    const lines = section.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
    const listy = lines.filter((l) => LIST_ITEM.test(l)).length > lines.length / 2;
    if (kept.length && (listy || size + section.length > max)) break;
    if (!lines.length) continue;
    kept.push(section.trim());
    size += section.length;
    if (listy) break;
  }
  const lead = kept.join("\n\n");
  return { lead, more: lead.length < body.trim().length };
}
