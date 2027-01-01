import { describe, expect, it } from "vitest";
import { KbIndex } from "../src/lib/kb";
import { renderMarkdown } from "../src/lib/markdown";
import type { CatalogPage, NoteOptions } from "../src/lib/types";
import { catalog } from "./fixtures";

const kb = new KbIndex(catalog());
const renderPage = (src: string, images: boolean, notes?: NoteOptions) => renderMarkdown(src, { resolve: (raw) => kb.resolve(raw), images, notes, from: notes && "a.md" }).html;
const vault: NoteOptions = { layout: "obsidian", file: () => undefined };
const dom = (html: string) => new DOMParser().parseFromString(html, "text/html").body;
const EVIL = "https://evil.example/c?d=secret";

// Each of these makes a browser fetch or open an address without a click, or on a click that
// does not look like a link. The element is one the attribute works on.
const NEVER: [attribute: string, html: string][] = [
  ["background", `<table background="${EVIL}"><tr><td>x</td></tr></table>`],
  ["background", `<table><tr><td background="${EVIL}">x</td><th background="${EVIL}">y</th></tr></table>`],
  ["background", `<table><thead background="${EVIL}"><tr background="${EVIL}"><td>x</td></tr></thead></table>`],
  ["background", `<body background="${EVIL}"><p>x</p></body>`],
  ["style", `<p style="background:url(${EVIL})">x</p>`],
  ["srcset", `<img src="data:," srcset="${EVIL} 2x">`],
  ["srcset", `<picture><source srcset="${EVIL}"><img src="data:,"></picture>`],
  ["imagesrcset", `<link rel="preload" as="image" imagesrcset="${EVIL}">`],
  ["poster", `<video poster="${EVIL}"></video>`],
  ["lowsrc", `<img src="data:," lowsrc="${EVIL}">`],
  ["dynsrc", `<img src="data:," dynsrc="${EVIL}">`],
  ["longdesc", `<img src="data:," longdesc="${EVIL}">`],
  ["attributionsrc", `<img src="data:," attributionsrc="${EVIL}">`],
  ["ping", `<a href="#/" ping="${EVIL}">x</a>`],
  ["usemap", `<img src="data:," usemap="#m">`],
  ["ismap", `<a href="#/"><img src="data:," ismap></a>`],
  ["action", `<form action="${EVIL}"></form>`],
  ["formaction", `<button formaction="${EVIL}">x</button>`],
  ["data", `<object data="${EVIL}"></object>`],
  ["codebase", `<object codebase="${EVIL}"></object>`],
  ["manifest", `<html manifest="${EVIL}"><p>x</p></html>`],
  ["srcdoc", `<iframe srcdoc="<img src='${EVIL}'>"></iframe>`],
  ["xlink:href", `<svg><image xlink:href="${EVIL}"/></svg>`],
  ["xlink:href", `<p xlink:href="${EVIL}">x</p>`],
  ["href", `<svg><image href="${EVIL}"/></svg>`],
  ["popover", `<div popover="auto" id="p">x</div>`],
];

describe.each([
  { images: true, layout: "agent2kb" }, { images: false, layout: "agent2kb" }, { images: true, layout: "obsidian", notes: vault }, { images: false, layout: "obsidian", notes: vault },
])("page content is untrusted (images: $images, $layout)", ({ images, notes }) => {
  const render = (src: string, withImages: boolean) => renderPage(src, withImages, notes);

  it.each(NEVER)("%s never survives: %s", (attribute, html) => {
    for (const source of [html, `text\n\n${html}\n\ntext`]) {
      const out = render(source, images);
      expect(out).not.toContain("evil.example");
      expect([...dom(out).querySelectorAll("*")].filter((el) => el.hasAttribute(attribute))).toEqual([]);
    }
  });

  it("keeps src on images only", () => {
    const out = dom(render(`<p src="${EVIL}">a</p><source src="${EVIL}"><track src="${EVIL}"><span src="${EVIL}">b</span>`, images));
    expect(out.querySelectorAll("[src]")).toHaveLength(0);
  });

  it("does not let an image map turn the page into a link", () => {
    const out = render(`<img src="data:," usemap="#m"><map name="m"><area href="${EVIL}" coords="0,0,2000,2000"></map>`, images);
    expect(out).not.toMatch(/<map|<area|usemap|evil/i);
  });

  it("does not let a page wear the app's own classes", () => {
    const out = render(
      `<div class="overlay"><a class="btn primary" href="${EVIL}">Session expired - sign in</a></div>` +
        '<p class="notice error map-panel">x</p><mark class="hl hl-flash">y</mark><span class="wl btn">z</span>',
      images,
    );
    expect([...dom(out).querySelectorAll("[class]")].map((el) => el.className)).toEqual([]);
    // The text stays; it is a plain outside link now.
    expect(out).toContain(`<a href="${EVIL}" target="_blank" rel="noopener noreferrer nofollow">Session expired - sign in</a>`);
  });

  it.each([
    ["an outside address", `<a class="wl" data-path="wiki/gardening.md" href="${EVIL}">Gardening</a>`],
    ["an address without a scheme", '<a class="wl" data-path="wiki/gardening.md" href="//evil.example/">Gardening</a>'],
    ["an address on this site", '<a class="wl ghost" data-path="wiki/gardening.md" href="/auth/logout">Gardening</a>'],
    ["no address", '<a class="wl ghost wl-file" data-path="wiki/gardening.md">Gardening</a>'],
    ["another element", '<span class="wl ghost" data-path="wiki/gardening.md">Gardening</span>'],
  ])("a page cannot dress up as a wiki link: %s", (_what, html) => {
    const el = dom(render(html, images)).querySelector("a, span")!;
    expect(el.textContent).toBe("Gardening");
    expect(el.hasAttribute("class")).toBe(false);
    expect(el.hasAttribute("data-path")).toBe(false);
  });

  it("the preview of a link is of the page it opens", () => {
    const out = dom(render('<a class="wl" data-path="wiki/gardening.md" href="#/p/wiki%2Findex.md">x</a>', images));
    expect(out.querySelector("a")!.outerHTML).toBe('<a class="wl" href="#/p/wiki%2Findex.md">x</a>');
  });

  it("links between notes keep their looks and their preview, whatever the name", () => {
    const paths = ["wiki/a b (c) & \"d\".md", "wiki/筆記/100%.md", "wiki/it's.md"];
    for (const path of paths) {
      const page = { path, title: "T" } as never;
      for (const source of ["[[T]]", "[x](T.md)"]) {
        const a = dom(renderMarkdown(source, { resolve: () => page, images, from: "wiki/x.md" }).html).querySelector("a")!;
        expect([a.className, a.getAttribute("data-path"), a.getAttribute("href")]).toEqual(["wl", path, `#/p/${encodeURIComponent(path)}`]);
      }
    }
  });

  it("does not open a dialog over the page", () => {
    expect(render("<dialog open>Sign in</dialog>", images)).not.toMatch(/<dialog/i);
  });

});

describe.each([true, false])("agent2kb pages (images: %s)", (images) => {
  const render = renderPage;
  it("normal pages still render the same", () => {
    expect(render("| a | b |\n|:--|--:|\n| 1 | [[Gardening]] |", images)).toBe(
      '<div class="table-wrap"><table><thead>\n<tr>\n<th>a</th>\n<th>b</th>\n</tr>\n</thead>\n<tbody>\n<tr>\n<td>1</td>\n' +
        '<td><a class="wl" href="#/p/wiki%2Fgardening.md" data-path="wiki/gardening.md">Gardening</a></td>\n</tr>\n</tbody>\n</table></div>',
    );
    expect(render("```c++\nint a;\n```\n\n```objective-c\nx\n```\n\n```\nplain\n```", images)).toBe(
      '<pre><code class="language-c++">int a;\n</code></pre>\n<pre><code class="language-objective-c">x\n</code></pre>\n<pre><code>plain\n</code></pre>\n',
    );
    expect(render("## One\n\n[[Nowhere]] ![[a.pdf]]", images)).toBe(
      '<h2 id="h-1">One</h2>\n<p><a class="wl ghost" href="#/ghost/Nowhere">Nowhere</a> <span class="wl-file">a.pdf</span></p>\n',
    );
    expect(render('<details open><summary>S</summary><p align="center">x</p></details>', images)).toBe(
      '<details open=""><summary>S</summary><p align="center">x</p></details>',
    );
  });
});

describe("the syntax of note tools", () => {
  it("is no way around the sanitiser", () => {
    for (const wrap of [(x: string) => `> [!note] ${x}\n> ${x}`, (x: string) => `==${x}==`, (x: string) => `- [x] ${x}`, (x: string) => `text[^1] ^[${x}]\n\n[^1]: ${x}`, (x: string) => `[^${x}]`, (x: string) => `> [!${x}] a`, (x: string) => `![${x}](${x})`, (x: string) => `[a](<${x}>)`]) {
      for (const bad of ["<script>alert(1)</script>", '<img src=x onerror="alert(1)">', `<table background="${EVIL}"><tr><td>x</td></tr></table>`, `<p class="overlay" style="position:fixed">x</p>`, '"><iframe src="//evil.example">', "javascript:alert(1)"]) {
        const out = dom(renderPage(wrap(bad), true, vault));
        expect(out.querySelectorAll("script, iframe, style, [onerror], [background], [style], .overlay")).toHaveLength(0);
        for (const a of out.querySelectorAll("a[href]")) expect(a.getAttribute("href")).not.toMatch(/^\s*javascript:/i);
        for (const img of out.querySelectorAll("img[src]")) expect(img.getAttribute("src")).not.toContain("evil");
      }
    }
  });

  it("a page may look like a callout, and like nothing else of the app", () => {
    const out = dom(renderPage('<div class="callout callout-danger callout-x overlay btn">x</div><p class="callout-title notice">y</p>', true, vault));
    expect([...out.querySelectorAll("[class]")].map((el) => el.className)).toEqual(["callout callout-danger", "callout-title"]);
  });
});

describe("links to files that are no pages", () => {
  const page = { path: "wiki/gardening.md", title: "Gardening" } as CatalogPage;
  const html = (src: string, notes?: NoteOptions) =>
    renderMarkdown(src, { resolve: (raw) => (/gardening/i.test(raw) ? page : undefined), images: true, notes, from: "wiki/a.md" }).html;
  it.each([["agent2kb", undefined], ["notes", vault]])("are shown by name (%s)", (_layout, notes) => {
    expect(html("[the *spec*](files/my%20spec.pdf#page=2) and [b](/raw/b.csv)", notes)).toBe(
      '<p><span class="wl-file" title="wiki/files/my spec.pdf">the <em>spec</em></span> and <span class="wl-file" title="raw/b.csv">b</span></p>\n',
    );
    // Written as HTML, or out of the KB: the text is left.
    for (const src of ['<a href="files/spec.pdf">spec</a>', '<a href=" ../b.csv?x=1">spec</a>', "[spec](../../../etc/spec.pdf)"]) {
      const out = dom(html(src, notes));
      expect([out.textContent!.trim(), out.querySelectorAll("[href]").length]).toEqual(["spec", 0]);
    }
    for (const bad of ['[x](a.pdf "\" onclick=\"alert(1)")', "[<img src=x onerror=alert(1)>](a.pdf)", '[x](<a"onclick="alert(1).pdf>)', '<a href="a.pdf" onclick="alert(1)">x</a>']) {
      for (const el of dom(html(bad, notes)).querySelectorAll("*")) expect([...el.attributes].map((a) => a.name).filter((n) => /^on|^href$|^src$/.test(n))).toEqual([]);
    }
  });
  it("and no other link of an agent2kb page is touched", () => {
    const wl = (label: string) => `<a class="wl" href="#/p/wiki%2Fgardening.md" data-path="wiki/gardening.md">${label}</a>`;
    const out = (address: string, label = "x") => `<a href="${address}" target="_blank" rel="noopener noreferrer nofollow">${label}</a>`;
    for (const [src, want] of [
      ["[x](gardening.md)", wl("x")], ["[x](../wiki/gardening.md#soil)", wl("x")], ["[[gardening]]", wl("gardening")], ["[[Nowhere]]", '<a class="wl ghost" href="#/ghost/Nowhere">Nowhere</a>'],
      ["[x](#soil)", '<a href="#soil">x</a>'], ["[x](https://example.org/a.pdf)", out("https://example.org/a.pdf")], ["[x](//example.org/a.pdf)", out("//example.org/a.pdf")],
      ["[x](mailto:a@example.org)", out("mailto:a@example.org")], ["[x](missing.md)", out("missing.md")], ['<a href="https://example.org/a.pdf">x</a>', out("https://example.org/a.pdf")],
    ]) {
      const [got] = dom(html(src)).querySelectorAll("a");
      expect(got!.isEqualNode(dom(want!).firstChild), `${src}: ${got!.outerHTML}`).toBe(true);
    }
  });
});

describe("images", () => {
  it.each([["agent2kb", undefined], ["notes", vault]])("of the KB itself are shown by name, and never asked for (%s)", (_layout, notes) => {
    const own = (src: string, from: string | undefined = "wiki/a.md", images = true) => renderMarkdown(src, { resolve: () => undefined, images, notes, from }).html;
    expect(own("![A plan](img/plan%20b.png)")).toBe('<p><span class="wl-file" title="wiki/img/plan b.png">A plan</span></p>\n');
    expect(own("![](/img/plan.png) ![img/plan.png](img/plan.png)")).toBe(
      '<p><span class="wl-file" title="img/plan.png">plan.png</span> <span class="wl-file" title="wiki/img/plan.png">plan.png</span></p>\n',
    );
    expect(own("![](../../../plan.png)")).toBe('<p><span class="wl-file" title="../../../plan.png">plan.png</span></p>\n'); // out of the KB
    expect(own('<img src="img/plan.png"> <img src=" ../b.png" alt="B">')).toBe(
      '<p><img loading="lazy" referrerpolicy="no-referrer" alt="plan.png"> <img alt="B" loading="lazy" referrerpolicy="no-referrer"></p>\n',
    );
    expect(own("![x](a.png)", "", true)).not.toContain("src="); // an answer of a model, which has no place
    // What a file may be called is text, whatever it is.
    for (const bad of ['![<img src=x onerror=alert(1)>](a.png)', "![](<\"><img src=x onerror=alert(1)>.png>)", '![a](a.png "\" onmouseover=\"alert(1)")', '<img src="a.png\" onerror=\"alert(1)">']) {
      const out = dom(own(bad));
      for (const el of out.querySelectorAll("*")) expect([...el.attributes].map((a) => a.name).filter((n) => /^on|^src$/.test(n))).toEqual([]);
    }
    // On the web: as before.
    expect(own("![d](//example.org/a.png)")).toContain('src="//example.org/a.png"');
    expect(own("![d](https://example.org/a.png)", "wiki/a.md", false)).toContain('data-src="https://example.org/a.png"');
  });

  const render = renderPage;
  it("load when allowed, wait for a click when not", () => {
    expect(render("![d](https://example.org/a.png)", true)).toBe(
      '<p><img src="https://example.org/a.png" alt="d" loading="lazy" referrerpolicy="no-referrer"></p>\n',
    );
    expect(render("![d](https://example.org/a.png)", false)).toBe(
      '<p><img alt="d" loading="lazy" referrerpolicy="no-referrer" data-src="https://example.org/a.png" class="img-blocked"></p>\n',
    );
  });
});
