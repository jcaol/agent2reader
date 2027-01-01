import { describe, expect, it } from "vitest";
import { KbIndex } from "../src/lib/kb";
import { headingSlug, leadingHeading, splitFrontmatter, splitNote } from "../src/lib/links";
import { pageBody, renderMarkdown, summaryOf } from "../src/lib/markdown";
import type { Catalog, CatalogPage } from "../src/lib/types";
import { expectLinear } from "./linear";

const page = (path: string, extra: Partial<CatalogPage> = {}): CatalogPage => ({
  path, title: path, date: "", tags: [], kind: "article", trust: "source", source: "", original_link: "", etag: "s", size: 1, modified: null, links: [], ghosts: [], ...extra,
});
const kbOf = (layout: string | undefined, pages: CatalogPage[], targets: Record<string, number> = {}) =>
  new KbIndex({ api: 1, kb: "notes", version: "v", generated_at: "", layout, pages, targets } as Catalog);
const kb = kbOf("obsidian", [page("a.md"), page("Guide/README.md"), page("c#-notes.md"), page("c.md"), page("plan.mdx")], { plan: 4, c: 3 });
const render = (src: string, layout = "obsidian", from = "a.md") =>
  renderMarkdown(src, { resolve: (raw) => kb.resolve(raw), images: true, from, notes: { ...kb.notes!, layout } }).html;

describe("splitting a page", () => {
  it("knows YAML, TOML and a BOM, and a horizontal rule from frontmatter", () => {
    expect(splitNote("\ufeff---\r\ntitle: A\r\n---\r\n\r\nbody")).toEqual({ frontmatter: "title: A", body: "body" });
    expect(splitNote("+++\ntitle = 'A'\n+++\nbody")).toEqual({ frontmatter: "title = 'A'", body: "body", toml: true });
    expect(splitNote("---\n---\nbody").body).toBe("body");
    for (const text of ["---\n\nIntro.\n\n---\n\nMore.", "---\n# Title\n\n---\nx", "---\n- a\n- b\n---\nx"]) expect(splitNote(text)).toEqual({ frontmatter: "", body: text });
  });

  it.each(["Created (UTC)", "\u{1f4c5} date", "status/phase", "$schema", "標題（中文）", "@id", "a.b", "k".repeat(80), '"quoted key"', "50%", "What? Why", "first name"])("a block may begin with the key %s", (key) => {
    expect(splitNote(`---\n${key}: 2026-01-01\ntitle: T\n---\n\nbody`)).toEqual({ frontmatter: `${key}: 2026-01-01\ntitle: T`, body: "body" });
  });

  it("text between two rules stays text, also with a colon in it", () => {
    for (const text of ["- one: a\n- two", "> said: this", "| a: | b |", "1. first: x", "[link]: x.md", "See https://example.org/a", "Only words"]) expect(splitNote(`---\n${text}\n---\nx`).frontmatter).toBe("");
  });

  it("an agent2kb page is split as it always was", () => {
    expect(splitFrontmatter("\ufeff---\ntitle: A\n---\nx")).toEqual({ frontmatter: "", body: "\ufeff---\ntitle: A\n---\nx" });
    expect(splitFrontmatter("+++\ntitle = 'A'\n+++\nx").body).toContain("+++");
    expect(splitFrontmatter("---\n\nIntro.\n\n---\n\nMore.")).toEqual({ frontmatter: "Intro.", body: "More." });
  });

  it("finds the heading a page opens with", () => {
    expect(leadingHeading("\n# One\ntext")).toEqual({ text: "One", start: 1, end: 7 });
    expect(leadingHeading("text\n# One\n")).toBeNull();
  });
});

describe("what is shown under the title", () => {
  const notes = (layout: string) => ({ ...kb.notes!, layout });
  it("the title is not repeated, and a heading that is not the title stays", () => {
    expect(pageBody("# Alpha\n\ntext", "alpha.md", "Alpha", notes("markdown"))).toBe("\ntext");
    expect(pageBody("# Goals\n\ntext", "Home.md", "Home", notes("obsidian"))).toBe("# Goals\n\ntext");
    expect(pageBody("---\ntitle: A\n---\n\n# Anything\n\ntext", "wiki/a.md", "A")).toBe("text"); // agent2kb: as before
  });
  it("leaves out MDX imports and Logseq's bookkeeping", () => {
    expect(pageBody("import A from 'a';\nexport const x = 1;\n\nText\n", "a.mdx", "a", notes("markdown"))).toBe("Text\n");
    expect(pageBody("title:: A\ntags:: b\nauthor:: c\n\n- x\n  id:: 1-2\n  collapsed:: true\n- y\n", "pages/A.md", "A", notes("logseq"))).toBe("author:: c\n\n- x\n- y\n");
  });
});

describe("what note tools add to Markdown", () => {
  it("callouts, Obsidian's and GitHub's", () => {
    expect(render("> [!warning]- Mind **this**\n> text")).toBe('<blockquote class="callout callout-warn">\n<p class="callout-title">Mind <strong>this</strong></p>\n<p>text</p>\n</blockquote>\n');
    expect(render("> [!NOTE]\n> text")).toContain('<p class="callout-title">Note</p>\n<p>text</p>');
    expect(render("> [!tip] Only a title")).toBe('<blockquote class="callout callout-tip">\n<p class="callout-title">Only a title</p>\n</blockquote>\n');
    expect(render("> a quote")).toBe("<blockquote>\n<p>a quote</p>\n</blockquote>\n");
  });
  it("highlights, but not comparisons", () => {
    expect(render("an ==important *point*== here")).toContain("<mark>important <em>point</em></mark>");
    for (const text of ["x == y == z", "a==b==c", "`==x==`", "=== a ===", "==open"]) expect(render(text)).not.toContain("<mark>");
  });
  it("task lists as boxes to look at", () => {
    expect(render("- [ ] a\n- [x] b\n- [link](c.md)")).toMatch(/<li>☐ a<\/li>\n<li>☑ b<\/li>/);
  });
  it("footnotes", () => {
    const html = render("One[^a] two^[inline].\n\n[^a]: The note.");
    expect(html).toContain('<a href="#fn1" id="fnref1">[1]</a>');
    expect(html).toMatch(/<li id="fn1"><p>The note\. <a href="#fnref1">/);
    expect(html).toMatch(/<li id="fn2"><p>inline /);
  });
  it("comments and block ids are not shown in a vault, and are text elsewhere", () => {
    expect(render("a %%hidden%% b ^ref-1\n\n%%\nhidden too\n%%\n\nc")).toBe("<p>a  b</p>\n<p>c</p>\n");
    expect(render("%%\nnever closed")).toContain("never closed");
    expect(render("a %%shown%% b ^ref-1", "markdown")).toContain("a %%shown%% b ^ref-1");
    expect(summaryOf("%%hidden%%\n\nText ==here==. ^ref", 200, kb.notes)).toBe("Text here.");
  });
  it("many comments that never end cost little", async () => {
    await expectLinear((lines) => "%%a\n".repeat(lines), (text) => render(text), 5_000);
  }, 180_000);
  it("none of it changes an agent2kb page", () => {
    const src = "> [!note] x\n\n==a== %%b%% [^1] ^c\n\n- [ ] d\n\n[^1]: e f";
    const html = renderMarkdown(src, { resolve: () => undefined, images: true, from: "wiki/a.md" }).html;
    expect(html).toBe("<blockquote>\n<p>[!note] x</p>\n</blockquote>\n<p>==a== %%b%% [^1] ^c</p>\n<ul>\n<li>[ ] d</li>\n</ul>\n<p>[^1]: e f</p>\n");
  });
});

describe("links of a note", () => {
  const link = (src: string) => {
    const el = new DOMParser().parseFromString(render(src), "text/html").querySelector("p > *")!;
    return [el.tagName, el.className, el.getAttribute("href") ?? el.getAttribute("title"), el.textContent];
  };
  it("open the page they name, whatever the name", () => {
    expect(link("[x](guide/)")).toEqual(["A", "wl", "#/p/Guide%2FREADME.md", "x"]);
    expect(link("[x](c%23-notes.md)")).toEqual(["A", "wl", "#/p/c%23-notes.md", "x"]);
    expect(link("[x](plan)")).toEqual(["A", "wl", "#/p/plan.mdx", "x"]);
  });
  it("never open an address of this site that is not there", () => {
    expect(link("[x](gone.md)")).toEqual(["A", "wl ghost", "#/ghost/gone", "x"]);
    expect(link("[x](c%23-gone.md)")[1]).toBe("wl ghost");
    expect(link("[x](run.sh)")).toEqual(["SPAN", "wl-file", "run.sh", "x"]);
    expect(link("![a chart](img/chart.png)")).toEqual(["SPAN", "wl-file", "img/chart.png", "a chart"]);
    expect(link("![[chart.png|300]]")).toEqual(["SPAN", "wl-file", "chart.png", "chart.png"]);
    expect(render('<img src="img/logo.png" alt="Logo">')).not.toContain("src=");
    expect(link("[x](https://example.org/a.md)").slice(0, 3)).toEqual(["A", "", "https://example.org/a.md"]);
  });
  it("lead to a place on the same page", () => {
    expect(link("[[#Data flow]]")).toEqual(["A", "", "#data-flow", "Data flow"]);
    expect(render("[[#^ref|above]]")).toBe("<p>above</p>\n");
    expect(headingSlug("Data flow: 1 & 2")).toBe("data-flow-1--2");
  });
});

describe("a catalogue without a layout", () => {
  it("is agent2kb's, or from before: nothing about it changes", () => {
    const old = kbOf(undefined, [page("b.md", { modified: "2026-01-01" }), page("a.md", { modified: "2025-01-01" })]);
    expect(old.notes).toBeUndefined();
    expect(old.articles.map((i) => old.pages[i].path)).toEqual(["a.md", "b.md"]);
  });
});
