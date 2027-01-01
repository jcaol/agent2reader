import { describe, expect, it } from "vitest";
import { digestLead, pageBody, renderMarkdown, type RenderOptions } from "../src/lib/markdown";
import { namedFiles, toHtml } from "../src/lib/render";
import { expectLinear } from "./linear";
import { ELEMENTS, markupPage, NOTHING, SOMETHING } from "./markup";

// The server gives the files that namedFiles() finds on a page. Here that is held against what the app shows of it.

/** These are seconds of work, and other things may be running. */
const SLOW = 240_000;
const dom = (html: string) => new DOMParser().parseFromString(html, "text/html").body;
const render = (src: string, more: Partial<RenderOptions> = {}) => renderMarkdown(src, { resolve: () => undefined, images: false, from: "Notes/a.md", files: true, ...more }).html;

describe("the app and the server read the same files out of a page", () => {
  // The server refuses what it does not find itself, so each difference is a picture that is not shown.
  const paths = ["plan.png", "img/plan.png", "../img/my%20plan.png", "./a.PNG", "/top/x.webp", "%E5%9C%96.png", "圖.png", "cafe\u0301.jpg", "caf%C3%A9.jpg", "../../../out.png", "a&amp;b.png", "a&b.png", "a%26b.png", "50%.png", "x.svg", "y.html", "spec.pdf", "deep/er/s.docx", "n.md", "a.png?raw=1#x", "a\\_b.png", "https://example.org/r.png", "//example.org/r.png", "a.png\\", "(1).png", "%2e%2e/up.png", "a%2Fb.png", "nul%00.png"];
  const forms: ((p: string) => string)[] = [
    (p) => `![w](${p})`, (p) => `![w|300](<${p}>)`, (p) => `[w](${p} "t")`, (p) => `[![in](${p})](${p})`, (p) => `![w][r]\n\n[r]: ${p}`, (p) => `![[${p}]]`, (p) => `![[${p}|300x20]]`, (p) => `[[${p}#page=2|w]]`, (p) => `| a |\n|---|\n| ![[${p}\\|30]] |`,
    (p) => `<img src="${p}">`, (p) => `<IMG alt='>' SRC='${p}'/>`, (p) => `<img src=${p}>`, (p) => `<a href="${p}">w</a>`, (p) => `<p>\n<img\n  width=3 src = "${p}"\n>\n</p>`, (p) => `<img src="${p}" src="other.png">`,
    (p) => `\`![](${p})\``, (p) => `\`\`\`\n![[${p}]]\n<img src="${p}">\n\`\`\``, (p) => `    ![](${p})`, (p) => `<!-- <img src="${p}"> -->`, (p) => `<!--> <img src="${p}">`, (p) => `%% ![[${p}]] %%`, (p) => `==![w](${p})==`, (p) => `> [!note] ![w](${p})\n> ![[${p}]]`,
    (p) => `text[^1]\n\n[^1]: ![w](${p})`, (p) => `# ![w](${p})`, (p) => `<span class="wl-file" data-file="${p}" data-show>w</span>`, (p) => `<div title="<img src='${p}'>">`, (p) => `<title><img src="${p}"></title>`, (p) => `\\![w](${p})`, (p) => `<b ${p}`, (p) => `import x from "${p}"`, () => "- item\n", () => "\n", () => "</div>", () => "words",
  ];
  let seed = 1;
  const pick = <T,>(all: T[]): T => all[(seed = (seed * 48271) % 2147483647) % all.length];
  const inPage = (text: string, layout: string | undefined, whole = true) => {
    const notes = layout ? { layout, file: () => undefined } : undefined;
    const html = render(whole ? pageBody(text, "Notes/sub/a.md", "a", notes) : digestLead(text, undefined, notes).lead, { from: "Notes/sub/a.md", notes });
    return new Set([...dom(html).querySelectorAll<HTMLElement>("[data-file]")].map((el) => el.dataset.file!));
  };
  const layouts = [undefined, "obsidian", "markdown", "logseq", "llm-wiki"];

  it.each(layouts)("every way to write a link, with every kind of path (%s)", (layout) => {
    // jsdom is slow: all of them in a vault and in agent2kb, and in the other layouts one each of three.
    const third = layouts.indexOf(layout) - 2;
    let some = 0;
    for (const [i, form] of forms.entries()) for (const [k, p] of paths.entries()) {
      if (third >= 0 && (i + k) % 3 !== third) continue;
      const text = form(p);
      const server = namedFiles(text, "Notes/sub/a.md", "a", layout);
      expect([...inPage(text, layout)].sort(), text).toEqual([...server].sort());
      some += server.size;
    }
    expect(some).toBeGreaterThan(100);
  }, SLOW);
  it("both give up on the same pages", () => {
    // Around the limits: so many pieces, brackets, lines, or such long addresses.
    const layout = "obsidian";
    for (const [piece, counts] of [["- a\n", [23_000, 25_000]], ["*a* [b](c.md)\n", [40_000, 60_000]], ["*a* b\n", [140_000, 151_000]], ["[ ", [99_000, 101_000]], ["^[a] ", [5_000, 20_000]]] as const) {
      for (const n of counts) {
        const text = `![](a.png)\n\n${piece.repeat(n)}`;
        const notes = { layout, file: () => undefined };
        const { named } = toHtml(pageBody(text, "Notes/a.md", "a", notes), { resolve: () => undefined, images: false, from: "Notes/a.md", notes, files: true });
        expect([...named], `${n} x ${piece}`).toEqual([...namedFiles(text, "Notes/a.md", "a", layout)]);
      }
    }
  }, SLOW);
  it("a long address used again and again is written out only so often, and a picture kept in one still is", () => {
    const picture = `data:image/png;base64,${"A".repeat(1_000_000)}`;
    const twice = render(`![][p] ![][p]\n\n[p]: ${picture}`, { images: true });
    expect(twice.match(/<img/g)).toHaveLength(2);
    // Ten large ones, each used once, are more than the limit together.
    const many = Array.from({ length: 10 }, (_, i) => i);
    expect(render(`${many.map((i) => `![][p${i}]`).join(" ")}\n\n${many.map((i) => `[p${i}]: ${picture}`).join("\n")}`, { images: true }).match(/<img/g)).toHaveLength(10);
    const { html } = toHtml(`${"[a][r] ".repeat(40_000)}\n\n[r]: https://example.org/${"a".repeat(900_000)}`, { resolve: () => undefined, images: true });
    expect(html.length).toBeLessThan(12_000_000);
    expect(html).toContain("[a][r]"); // the rest, as it is written
  });

  it.each(layouts)("pages made of these at random (%s)", (layout) => {
    let some = 0;
    for (let i = 0; i < 50; i++) {
      const text = `${pick(["", "---\ntitle: a\n---\n", "# a\n\n"])}${Array.from({ length: 12 }, () => pick(forms)(pick(paths)) + pick(["\n\n", "\n", " "])).join("")}`;
      const server = namedFiles(text, "Notes/sub/a.md", "a", layout);
      const app = inPage(text, layout);
      // Never more than the server knows. Less, where the browser takes away what an element it does not allow holds.
      expect([...app].filter((file) => !server.has(file)), JSON.stringify(text)).toEqual([]);
      if (!/<(title|div|p|!)|<b /.test(text)) expect(app.size, JSON.stringify(text)).toBe(server.size);
      // Nor in the part of it the home page shows; cut there, a comment or code may have lost its end.
      if (!/[<`~%]/.test(text)) expect([...inPage(text, layout, false)].filter((file) => !server.has(file)), JSON.stringify(text)).toEqual([]);
      some += server.size;
    }
    expect(some).toBeGreaterThan(50);
  }, SLOW);
});

describe("a file is given only for a picture or link that is there to be seen", () => {
  const vaultFiles = { from: "Notes/a.md", files: true, images: true, resolve: () => undefined };
  /** Not drawn by a browser, or only by one that knows less. jsdom draws nothing, so it is told here. */
  const UNDRAWN = "[hidden], audio, canvas, datalist, iframe, meter, noscript, object, progress, rp, select, video";
  const ink = /[^\p{White_Space}\p{C}\p{Default_Ignorable_Code_Point}\u2800]/u;
  const seen = (text: string, layout?: string) => {
    const out = dom(renderMarkdown(text, { ...vaultFiles, notes: layout ? { layout, file: () => undefined } : undefined }).html);
    const all = [...out.querySelectorAll<HTMLElement>("[data-file]")].filter((el) => !el.closest(UNDRAWN));
    return new Set(all.filter((el) => el.matches("img:not([width='0'])") || ink.test(el.textContent ?? "") || el.querySelector("img")).map((el) => el.dataset.file!));
  };
  const given = (text: string, layout?: string) => namedFiles(text, "Notes/a.md", "zz", layout);
  const unseen = (text: string, layout?: string) => {
    const shown = seen(text, layout);
    return [...given(text, layout)].filter((file) => !shown.has(file));
  };

  // 50,000 more of these pages, in Chrome with the app's own styles, were compared when this was written.
  it.each([undefined, "obsidian"])("in pages of every element and every way to hide something (%s)", (layout) => {
    let some = 0;
    for (let i = 0; i < 400; i++) {
      const text = markupPage(i);
      expect(unseen(text, layout), `${i}: ${JSON.stringify(text)}`).toEqual([]);
      some += given(text, layout).size;
    }
    expect(some).toBeGreaterThan(100);
  }, SLOW);
  it("in every element there is, by itself, hidden or not", () => {
    for (const name of ELEMENTS) for (const hidden of ["", " hidden"]) {
      const text = `<div>\n<${name}${hidden}>\n\n![w](in.png)\n\n</${name}>\n</div>\n\nx <${name}${hidden}>[w](word.pdf)</${name}>`;
      expect(unseen(text), text).toEqual([]);
      // One that holds nothing hides only itself.
      if (hidden && name !== "image" && !/^<\w+>$/.test(document.createElement(name).outerHTML)) expect([...given(text)], text).toEqual([]);
    }
  }, SLOW);
  it.each(["div", "details", "section", "figure", "center", "font", "blockquote", "p", "span", "Tabs", "x-card", "kbd", "table"])("and it is given where it is seen: in <%s>, and after it", (name) => {
    const text = `<${name}>\n\n![w](in.png)\n\n</${name}>\n\n<!-- a note\n\n![](never.png)\n\n-->\n\n<a href="b.pdf"><b>w</b></a> [[after.png]]\n\nwords <style>p{}</style> <iframe src="https://example.org/"></iframe> ![](last.png)`;
    expect([...given(text, "obsidian")].sort()).toEqual(["/Notes/b.pdf", "/Notes/in.png", "/Notes/last.png", "after.png"]);
    expect([...seen(text, "obsidian")].sort()).toEqual([...given(text, "obsidian")].sort());
  });
  it("a style of the page hides nothing, since the sanitiser takes it away", () => {
    const text = '<div style="display:none">\n\n![](a.png)\n\n</div>';
    expect(renderMarkdown(text, vaultFiles).html).not.toContain("style");
    expect([[...given(text)], [...seen(text)]]).toEqual([["/Notes/a.png"], ["/Notes/a.png"]]);
  });
  it.each(["width", "height"])("a picture with a %s of nothing is not seen, however that is written", (side) => {
    const page = (size: string) => `<img ${side}="${size}" src="a.png">\n\n<a href="b.pdf"><img src="https://example.org/b.svg" ${side}='${size}' alt="PDF"></a>`;
    for (const size of NOTHING) expect([...given(page(size))], size).toEqual([]);
    for (const size of SOMETHING) expect([...given(page(size))], size).toEqual(["/Notes/a.png", "/Notes/b.pdf"]);
  });
  it("a picture is something to see of a link, from wherever it is, and has words when it does not come", () => {
    const badges = ['src="https://example.org/b.svg"', 'src="https://example.org/b.svg" alt=""', 'src="https://example.org/b.svg" alt="&nbsp;"', 'src="data:image/png;base64,AA"', ""].map((more) => `<a href="docs/f.pdf"><img ${more}></a>`);
    for (const text of [...badges, `<a href="docs/f.pdf"><picture><source srcset="x"><img src="https://example.org/b.svg"></picture></a>`, `<a href="docs/f.pdf">\n<div>\n<img src="https://example.org/b.svg"></div></a>`, "[![](https://example.org/b.svg)](docs/f.pdf)"]) for (const images of [true, false]) {
      expect([...given(text)], text).toEqual(["/Notes/docs/f.pdf"]);
      const link = dom(renderMarkdown(text, { ...vaultFiles, images }).html).querySelector("[data-file]")!;
      expect([link.getAttribute("data-file"), link.querySelector("img")!.alt.trim()], text).toEqual(["/Notes/docs/f.pdf", "f.pdf"]);
    }
    const own = dom(renderMarkdown('<a href="docs/f.pdf"><img src="https://example.org/b.svg" alt="The PDF"></a> <img src="https://example.org/c.svg">', vaultFiles).html).querySelectorAll("img");
    expect([own[0].alt, own[1].hasAttribute("alt")]).toEqual(["The PDF", false]);
    expect([...given('<a href="docs/f.pdf"><img hidden src="https://example.org/b.svg" alt="PDF"></a>')]).toEqual([]);
  });
  it.each(["Copy <file> to <path>.", "**use <path> here**", "- a <option> b", "# In <head> and <body>", "An <image> of it", "| <text> | b |\n|---|---|\n| <filter> | c |", 'Good <svg width="9"><title>Yes</title><path d="M0"/></svg> it is', '<svg viewBox="0 0 9 9">\n  <g><path d="M0"></path></g>\n</svg>', "<?xml version='1.0'?>", "An <!ELEMENT> of it"])("what comes after %j is there to be seen", (words) => {
    const text = `${words}\n\n![](a.png)\n\n[w](b.pdf)`;
    expect([...given(text)]).toEqual(["/Notes/a.png", "/Notes/b.pdf"]);
    expect([...seen(text)]).toEqual([...given(text)]);
  });
  it.each(["<path>\nis where it goes", "<svg><p>", "<svg><title><g></title></svg>", "<svg><br/><path/></svg>", "<svg><p/><g/></svg>", "<svg><title><g/></title></svg>", "<svg><desc><path/></desc></svg>", "<select>", "a <button> b", "<template>", "<xmp></xmp> a <path> b"])("but not after %j, or it is not certain", (words) => {
    expect([...given(`${words}\n\n![](a.png)`)]).toEqual([]);
  });
  it("a table that began in a comment is none, and what its cells hold does not end with them", () => {
    expect([...given('<y>\n<!--\n\n<a-->||\n-|-\n<mo>\n<img src="a.png">', "logseq")]).toEqual([]);
  });
  it.each(["[\\ ](a.pdf)", "[&amp;](a.pdf)", "[\\*](a.pdf)", "[[a.pdf|300]]"])("a link of nothing but %j has words", (text) => {
    expect([given(text, "obsidian").size, seen(text, "obsidian").size]).toEqual([1, 1]);
  });
  it.each(["[&#8203;](a.pdf)", "[&nbsp;](a.pdf)", "[\u0301](a.pdf)", "[[a.pdf|\u200b|300]]", "![\u200b|300](a.pdf)", "![\u200b](a.pdf)"])("and one of %j has none", (text) => {
    expect([given(text, "obsidian").size, seen(text, "obsidian").size]).toEqual([0, 0]);
  });
  it("an address with a site is no file, also in a wikilink", () => {
    for (const text of ["![[https://example.org/a.png]]", "[[https://example.org/a.pdf|w]]"]) expect([...given(text, "obsidian"), ...seen(text, "obsidian")]).toEqual([]);
  });
  it("costs grow with the page and no faster", async () => {
    for (const piece of ["<!--\n\n[a](b.pdf)\n\n", "<div hidden>\n\n", "<b hidden>x</b> ", "<script></script>\n\n", "<script>\n\n", '<a href="b.pdf"><b>', "[<b>", "<x ", "<!-->", "</b>", "<?", "<!x>", "<svg>", "<svg><g>", "<svg/>", "a <path> b\n\n", "- a <path>\n", "**<path>** ", "<path> *a* ", "<b>*a*", "<b a='"])
      await expectLinear((n) => piece.repeat(n / piece.length), (text) => given(text, "obsidian"), 50_000);
  }, SLOW);
});
