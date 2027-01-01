/**
 * Personal highlights. They live only on this device (IndexedDB); the KB stays read-only.
 * A highlight is anchored by its text plus a little context on both sides (the W3C
 * "text quote" selector), so it survives the page being recompiled as long as the
 * passage itself is still there.
 */

import { t } from "./i18n";
import { MARKDOWN_EXT } from "./links";

export interface Mark {
  id: string;
  connId: string;
  path: string;
  /** Page title when the mark was made, for the list (the page may be gone later). */
  title: string;
  quote: string;
  prefix: string;
  suffix: string;
  note: string;
  createdAt: number;
}

const CONTEXT = 32;

/** Whitespace runs collapse to one space, so a re-wrapped paragraph still matches. */
export function squash(text: string): string {
  return text.replace(/\s+/g, " ");
}

/** The quote and its surroundings for the characters [start, end) of `text`. */
export function quoteAt(text: string, start: number, end: number): Pick<Mark, "quote" | "prefix" | "suffix"> {
  return {
    quote: text.slice(start, end),
    prefix: text.slice(Math.max(0, start - CONTEXT), start),
    suffix: text.slice(end, end + CONTEXT),
  };
}

/** How many characters `a` and `b` share at their ends (`fromEnd`) or starts. */
function overlap(a: string, b: string, fromEnd: boolean): number {
  let n = 0;
  const max = Math.min(a.length, b.length);
  while (n < max && (fromEnd ? a[a.length - 1 - n] === b[b.length - 1 - n] : a[n] === b[n])) n++;
  return n;
}

/**
 * Where the quote sits in `text` now: [start, end), or null when the passage is gone.
 * Several occurrences: the one whose surroundings match the saved context best.
 */
export function locate(text: string, mark: Pick<Mark, "quote" | "prefix" | "suffix">): [number, number] | null {
  if (!mark.quote) return null;
  let best: [number, number] | null = null;
  let bestScore = -1;
  for (let at = text.indexOf(mark.quote); at >= 0; at = text.indexOf(mark.quote, at + 1)) {
    const end = at + mark.quote.length;
    const score =
      overlap(text.slice(Math.max(0, at - mark.prefix.length), at), mark.prefix, true) +
      overlap(text.slice(end, end + mark.suffix.length), mark.suffix, false);
    if (score > bestScore) {
      best = [at, end];
      bestScore = score;
    }
  }
  return best;
}

/** Text nodes under `root` with their offsets in its text, whitespace collapsed as in `squash`. */
function textMap(root: Node): { nodes: Text[]; starts: number[]; text: string; raw: number[][] } {
  const walker = root.ownerDocument!.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  const starts: number[] = [];
  /** For each node, squashed offset -> offset in the node's own text. */
  const raw: number[][] = [];
  let text = "";
  let lastSpace = true;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const t = node as Text;
    const map: number[] = [];
    nodes.push(t);
    starts.push(text.length);
    const value = t.data;
    for (let i = 0; i < value.length; i++) {
      const space = /\s/.test(value[i]);
      if (space && lastSpace) continue;
      map.push(i);
      text += space ? " " : value[i];
      lastSpace = space;
    }
    map.push(value.length);
    raw.push(map);
  }
  return { nodes, starts, text, raw };
}

/** The squashed text of `root`, the same string `locate` and `selectionQuote` work on. */
export function plainText(root: Node): string {
  return textMap(root).text;
}

/** The selection inside `root` as a quote with context, or null when it is empty or outside. */
export function selectionQuote(root: HTMLElement, range: Range): Pick<Mark, "quote" | "prefix" | "suffix"> | null {
  if (!root.contains(range.commonAncestorContainer)) return null;
  const { nodes, starts, text, raw } = textMap(root);
  const offsetOf = (container: Node, offset: number): number | null => {
    if (container.nodeType === Node.TEXT_NODE) {
      const i = nodes.indexOf(container as Text);
      if (i < 0) return null;
      const map = raw[i];
      let k = 0;
      while (k < map.length - 1 && map[k] < offset) k++;
      return starts[i] + k;
    }
    // An element boundary: the text before its offset-th child.
    const probe = root.ownerDocument!.createRange();
    probe.setStart(root, 0);
    probe.setEnd(container, offset);
    return textMap(probe.cloneContents()).text.length;
  };
  let start = offsetOf(range.startContainer, range.startOffset);
  let end = offsetOf(range.endContainer, range.endOffset);
  if (start === null || end === null) return null;
  while (start < end && text[start] === " ") start++;
  while (end > start && text[end - 1] === " ") end--;
  if (end - start < 2) return null;
  return quoteAt(text, start, end);
}

/**
 * Wrap each located mark in `<mark class="hl" data-mark="id">`. A passage that spans
 * several elements gets one `<mark>` per text node. Returns the ids that were found.
 */
export function paintMarks(root: HTMLElement, marks: Mark[]): Set<string> {
  const found = new Set<string>();
  const spans: { id: string; start: number; end: number }[] = [];
  const { text } = textMap(root);
  for (const mark of marks) {
    const at = locate(text, mark);
    if (!at) continue;
    found.add(mark.id);
    spans.push({ id: mark.id, start: at[0], end: at[1] });
  }
  // Last first, so wrapping one does not shift the offsets of those still to do.
  spans.sort((a, b) => b.start - a.start);
  for (const span of spans) {
    const { nodes, starts, raw } = textMap(root);
    for (let i = nodes.length - 1; i >= 0; i--) {
      const map = raw[i];
      const nodeStart = starts[i];
      const nodeEnd = nodeStart + map.length - 1;
      const from = Math.max(span.start, nodeStart);
      const to = Math.min(span.end, nodeEnd);
      if (from >= to) continue;
      const node = nodes[i];
      const a = map[from - nodeStart];
      const b = map[to - nodeStart];
      if (a >= b || !node.parentNode) continue;
      const piece = node.splitText(a);
      piece.splitText(b - a);
      const el = root.ownerDocument!.createElement("mark");
      el.className = "hl";
      el.dataset.mark = span.id;
      piece.parentNode!.replaceChild(el, piece);
      el.appendChild(piece);
    }
  }
  return found;
}

/** Marks as a Markdown document, grouped by page: the user's own export. */
export function marksToMarkdown(kbName: string, marks: Mark[]): string {
  const byPage = new Map<string, Mark[]>();
  for (const m of [...marks].sort((a, b) => a.createdAt - b.createdAt)) {
    const list = byPage.get(m.path) ?? [];
    list.push(m);
    byPage.set(m.path, list);
  }
  const out = [t("# Marks · {kb}", { kb: kbName }), ""];
  for (const [path, list] of byPage) {
    out.push(`## [[${path.replace(MARKDOWN_EXT, "")}|${list[0].title}]]`, "");
    for (const m of list) {
      out.push(`> ${squash(m.quote).trim()}`, "");
      if (m.note.trim()) out.push(m.note.trim(), "");
    }
  }
  return out.join("\n");
}
