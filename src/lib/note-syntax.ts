import type MarkdownIt from "markdown-it";

/** Callout names in use (Obsidian's and GitHub's), by the look they get; any other looks like a note. */
const LOOK: [string, RegExp][] = [
  ["callout-tip", /^(tip|hint|success|check|done)$/],
  ["callout-warn", /^(warning|caution|attention|important|question|help|faq|todo)$/],
  ["callout-danger", /^(danger|error|bug|failure|fail|missing)$/],
];

interface Env {
  notes?: { layout: string };
  /** Lines among which no comment ends: looked through once, not again for every `%%` in them. */
  noEnd?: [from: number, to: number];
}

/**
 * What note tools add to Markdown, as far as it changes how a page reads: callouts, `==marks==`,
 * task lists, and in an Obsidian vault `%%comments%%` and `^block-ids` (which Obsidian does not
 * show either; elsewhere these characters are taken for text). Written as tokens, so the
 * result goes through the same sanitiser as everything else.
 */
export function noteSyntax(md: MarkdownIt): void {
  const inVault = (env: Env) => env.notes?.layout === "obsidian";

  // %% ... %% over several lines.
  md.block.ruler.before("fence", "comment", (state, startLine, endLine, silent) => {
    if (!inVault(state.env)) return false;
    const line = (n: number) => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]);
    if (!line(startLine).startsWith("%%") || line(startLine).indexOf("%%", 2) >= 0) return false;
    const env = state.env as Env;
    if (env.noEnd && startLine >= env.noEnd[0] && endLine <= env.noEnd[1]) return false;
    for (let n = startLine + 1; n < endLine; n++) {
      if (!line(n).trimEnd().endsWith("%%")) continue;
      if (!silent) state.line = n + 1;
      return true;
    }
    env.noEnd = [startLine, endLine];
    return false; // never closed: better shown than a page cut short
  }, { alt: ["paragraph"] });

  md.inline.ruler.before("link", "comment", (state, silent) => {
    if (!state.src.startsWith("%%", state.pos) || !inVault(state.env)) return false;
    const end = state.src.indexOf("%%", state.pos + 2);
    if (end < 0 || end + 2 > state.posMax) return false;
    if (!silent) state.push("text", "", 0).content = "";
    state.pos = end + 2;
    return true;
  });

  // `==text==`, but not `a == b == c` or `a==b`.
  md.inline.ruler.before("link", "highlight", (state, silent) => {
    const { src, pos } = state;
    if (!src.startsWith("==", pos) || /[\w=]/.test(src[pos - 1] ?? "") || /[\s=]/.test(src[pos + 2] ?? " ")) return false;
    const end = src.indexOf("==", pos + 2);
    if (end < 0 || end + 2 > state.posMax || /\s/.test(src[end - 1]) || src[end + 2] === "=") return false;
    if (!silent) {
      const max = state.posMax;
      state.push("mark_open", "mark", 1);
      state.pos = pos + 2;
      state.posMax = end;
      state.md.inline.tokenize(state);
      state.push("mark_close", "mark", -1);
      state.posMax = max;
    }
    state.pos = end + 2;
    return true;
  });

  md.core.ruler.before("inline", "note-blocks", (state) => {
    // Into a new list: a page may be thousands of callouts, and each insertion moves all that follows.
    const out: typeof state.tokens = [];
    const { tokens } = state;
    for (let i = 0; i < tokens.length; i++) {
      out.push(tokens[i]);
      const inline = tokens[i + 2];
      if (tokens[i + 1]?.type !== "paragraph_open" || inline?.type !== "inline") continue;
      if (tokens[i].type === "list_item_open") {
        // A box to look at: this app never writes to a page.
        inline.content = inline.content.replace(/^\[([ xX])\](?=\s)/, (_, mark: string) => (mark === " " ? "\u2610" : "\u2611"));
      } else if (tokens[i].type === "blockquote_open") {
        const m = /^\[!([\w-]+)\][+-]?[ \t]*([^\n]*)(?:\n|$)/.exec(inline.content);
        if (!m) continue;
        const kind = m[1].toLowerCase();
        tokens[i].attrJoin("class", ["callout", LOOK.find(([, names]) => names.test(kind))?.[0]].filter(Boolean).join(" "));
        const title = new state.Token("inline", "", 0);
        title.content = m[2].trim() || kind[0].toUpperCase() + kind.slice(1).replace(/-/g, " ");
        title.level = inline.level;
        title.children = [];
        const open = new state.Token("paragraph_open", "p", 1);
        open.block = true;
        open.attrSet("class", "callout-title");
        const close = new state.Token("paragraph_close", "p", -1);
        close.block = true;
        out.push(open, title, close);
        inline.content = inline.content.slice(m[0].length);
        // Nothing but a title: its paragraph is the whole callout.
        if (!inline.content) i += 3;
      }
    }
    if (inVault(state.env)) for (const t of out) if (t.type === "inline") t.content = withoutBlockId(t.content);
    state.tokens = out;
  });
}

/** A paragraph without the `^block-id` at its end. */
function withoutBlockId(text: string): string {
  const end = text.trimEnd();
  const id = /^\^[A-Za-z0-9-]+$/.exec(end.slice(Math.max(end.lastIndexOf(" "), end.lastIndexOf("\n"), end.lastIndexOf("\t")) + 1));
  return id ? end.slice(0, end.length - id[0].length).trimEnd() : text;
}
