// How a page's own HTML can leave a file no room, light or ink, and ask for a picture of no size.
// The page's author decides on its layout, so a file can be there and hard or impossible to see
// (docs/sources.md, "What is served"). This counts such files in the real app:
//   node dev/e2e-attachments.mjs --cramped
import { basename } from "node:path";
import { PDF, png } from "./files.mjs";

const times = (n, tag, attrs = "") => [`<${tag}${attrs}>`.repeat(n), `</${tag}>`.repeat(n)];
const around = (before, after) => (inner) => `${before}${inner}${after}`;
const LONG = "words ".repeat(400);

/** By name: what goes around a file (HTML that Markdown is read in too, for it stands after an empty line). */
const CRAMPED = {
  nothing: around("", ""),
  "cell of width 1": around("<table><tr><td width=1>\n\n", "\n\n</td><td>x</td></tr></table>"),
  "cell of width 0": around("<table><tr><td width=0>\n\n", "\n\n</td></tr></table>"),
  "cell of 1%": around('<table><tr><td width="1%">\n\n', "\n\n</td><td>words here</td></tr></table>"),
  "cell of height 0": around("<table><tr><td height=0 width=1>\n\n", "\n\n</td></tr></table>"),
  "column of width 0": around("<table><colgroup><col width=0><col></colgroup><tr><td>\n\n", "\n\n</td><td>x</td></tr></table>"),
  "table of width 1": around("<table width=1 height=1><tr><td>\n\n", "\n\n</td></tr></table>"),
  "caption of a table of width 1": around("<table width=1><caption>\n\n", "\n\n</caption><tr><td></td></tr></table>"),
  "cell beside a long text": around(`<table><tr><td>${LONG}</td><td>\n\n`, "\n\n</td></tr></table>"),
  "last of 200 cells": around(`<table><tr>${"<td>cell</td>".repeat(200)}<td>\n\n`, "\n\n</td></tr></table>"),
  "table of 9999 pixels, to the right": around('<table width=9999><tr><td align=right>\n\n', "\n\n</td></tr></table>"),
  "tables in tables": around("<table width=1><tr><td width=1>".repeat(30) + "\n\n", "\n\n" + "</td></tr></table>".repeat(30)),
  "lists in lists": around("<ul><li>".repeat(60) + "\n\n", "\n\n" + "</li></ul>".repeat(60)),
  "quotes in quotes": around(times(80, "blockquote")[0] + "\n\n", "\n\n" + times(80, "blockquote")[1]),
  "definitions in definitions": around("<dl><dd>".repeat(60) + "\n\n", "\n\n" + "</dd></dl>".repeat(60)),
  "figures in figures": around(times(40, "figure")[0] + "\n\n", "\n\n" + times(40, "figure")[1]),
  "field sets": around(times(60, "fieldset")[0] + "\n\n", "\n\n" + times(60, "fieldset")[1]),
  "lists from the right": around('<div dir="rtl">' + "<ul><li>".repeat(60) + "\n\n", "\n\n" + "</li></ul>".repeat(60) + "</div>"),
  "lists from both sides": around('<div dir="rtl"><ul><li><div dir="ltr"><ul><li>'.repeat(20) + "\n\n", "\n\n" + "</li></ul></div></li></ul></div>".repeat(20)),
  "one line that does not break": around(`<nobr>${LONG}\n\n`, "\n\n</nobr>"),
  "one line that does not break, from the right": around(`<div dir="rtl"><nobr>${LONG}\n\n`, "\n\n</nobr></div>"),
  "a wide table, from the right": around('<table dir="rtl" width=9999><tr><td>\n\n', "\n\n</td><td>x</td></tr></table>"),
  "from the left in what is from the right": around(`<div dir="rtl"><div dir="ltr"><nobr>${LONG}\n\n`, "\n\n</nobr></div></div>"),
  "a direction where no room is left": around("<figure>".repeat(10) + '<div dir="ltr">\n\n', "\n\n</div>" + "</figure>".repeat(10)),
  "from the right in a line": around(`<span dir="rtl"><div><nobr>${LONG}\n\n`, "\n\n</nobr></div></span>"),
  "from the right in ruby text": around(`<ruby dir="rtl"><nobr>${LONG}\n\n`, "\n\n</nobr></ruby>"),
  "from the right in a list": around(`<ul><li dir="rtl"><nobr>${LONG}\n\n`, "\n\n</nobr></li></ul>"),
  "from whichever side the words are": around(`<div dir="auto">\u0627\u0644\u0641 <nobr>${LONG}\n\n`, "\n\n</nobr></div>"),
  "in the middle of a line that does not break": around(`<center><nobr>${LONG}\n\n`, `\n\n${LONG}</nobr></center>`),
  "at the right, in a line that does not break": around(`<div align=right><nobr>${LONG}\n\n`, "\n\n</nobr></div>"),
  "summary that does not break": around(`<details><summary><nobr>${LONG}\n\n`, "\n\n</nobr></summary></details>"),
  "floats beside each other": around('<img src="https://pictures.example.org/wide.png" align=left width=9999>\n<table align=left width=1><tr><td>\n\n', "\n\n</td></tr></table>"),
  "after a picture without end": around('<img src="" width=5 height=999999>\n\n', ""),
  "after a table without end": around("<table height=99999999><tr><td>x</td></tr></table>\n\n", ""),
  "after a cell without end": around("<table><tr><td height=99999999>x</td></tr></table>\n\n", ""),
  "after a line without end": around("<hr size=99999999>\n\n", ""),
  "beside a cell without end": around("<table><tr><td width=99999999>x</td><td>\n\n", "\n\n</td></tr></table>"),
  "beside a column without end": around("<table><colgroup><col width=99999999><col></colgroup><tr><td>x</td><td>\n\n", "\n\n</td></tr></table>"),
  "at the right of a table without end": around("<table width=99999999><tr><td align=right>\n\n", "\n\n</td></tr></table>"),
  "a wide table at the right": around('<table align=right width=9999><tr><td>\n\n', "\n\n</td><td>x</td></tr></table>"),
  "a wide table at the left of text from the right": around('<div dir="rtl"><table align=left width=9999><tr><td>x</td><td>x</td><td>\n\n', "\n\n</td><td>x</td></tr></table></div>"),
  "a wide table in what is at the right": around('<div align=right><table width=9999><tr><td>\n\n', "\n\n</td><td>x</td></tr></table></div>"),
  "a wide table in the middle": around('<center><table width=9999><tr><td>\n\n', "\n\n</td><td>x</td></tr></table></center>"),
  "a list item from the right with a table without end": around('<div dir="rtl"><ul><li><table width=99999999><tr><td>\n\n', "\n\n</td><td>x</td></tr></table></li></ul></div>"),
  "a cell without end, from the right": around('<div dir="rtl"><table><tr><td width=99999999>x</td><td>\n\n', "\n\n</td><td>x</td></tr></table></div>"),
  "small in small": around(times(40, "small")[0], times(40, "small")[1]),
  "below below": around(times(40, "sub")[0], times(40, "sub")[1]),
  "code in code": around(times(60, "code")[0], times(60, "code")[1]),
  "least font": around('<font size="1">'.repeat(3), "</font>".repeat(3)),
  "ruby text": around("<ruby>x<rt>".repeat(8), "</rt></ruby>".repeat(8)),
  "white on white": around('<font color="#f7f6f3">', "</font>"),
  "cell in the colour of names": around('<table bgcolor="#68707a"><tr><td bgcolor="#68707a"><font color="#68707a">\n\n', "\n\n</font></td></tr></table>"),
  "cell in the colour of links": around('<table><tr><td bgcolor="#1f6f5c">\n\n', "\n\n</td></tr></table>"),
  "opened details": around("<details open><summary>S</summary>\n\n", "\n\n</details>"),
  "closed details in a cell of width 1": around("<table><tr><td width=1><details><summary>S</summary>\n\n", "\n\n</details></td></tr></table>"),
  "floating beside a wide picture": around("<hr width=9999>\n<div align=right>\n\n", "\n\n</div>"),
};

/** By name: how a page may ask for the file `f` (without its ending). */
const ASKED = {
  "![[|0]]": (f) => `![[${f}.png|0]]`,
  "![[|1]]": (f) => `![[${f}.png|1]]`,
  "![[|0x200]]": (f) => `![[${f}.png|0x200]]`,
  "![[|200x0]]": (f) => `![[${f}.png|200x0]]`,
  "![[|00000]]": (f) => `![[${f}.png|00000]]`,
  "![[|99999]]": (f) => `![[${f}.png|99999]]`,
  "![[words|0]]": (f) => `![[${f}.png|words|0]]`,
  "![[]]": (f) => `![[${f}.png]]`,
  "![|0]()": (f) => `![w|0](${f}.png)`,
  "![0]()": (f) => `![0](${f}.png)`,
  "![|1]()": (f) => `![|1](${f}.png)`,
  "<img>": (f) => `<img src="${f}.png">`,
  "<img border>": (f) => `<img src="${f}.png" width=40 height=40 border=30>`,
  "<img of 2 by 2>": (f) => `<img src="${f}.png" width=2 height=2 alt="w">`,
  "[]()": (f) => `[w](${f}.pdf)`,
  "<a>": (f) => `<a href="${f}.pdf">w</a>`,
  "[[]]": (f) => `[[${f}.pdf]]`,
  "a long name": (f) => `[[${"long".repeat(60)}-${f}.pdf]]`,
  "small in a link": (f) => `<a href="${f}.pdf">${times(40, "small").join("w")}</a>`,
  "white in a link": (f) => `<a href="${f}.pdf"><font color="#f7f6f3">w</font></a>`,
  "picture of 0 in a link": (f) => `[![w|0](${f}.png)](${f}.pdf)`,
  "remote picture in a link": (f) => `[![](https://pictures.example.org/${f}.png)](${f}.pdf)`,
  "remote picture of 2 by 2 in a link": (f) => `<a href="${f}.pdf"><img src="https://pictures.example.org/${f}.png" width=2 height=2 border=1></a>`,
};

const pages = Object.entries(CRAMPED).map(([name, around], i) => ({ name, path: `Cramped/${i}.md`, text: Object.values(ASKED).map((ask) => around(ask("u"))).join("\n\n") }));

/** The files of a vault with one page for each of the ways above, by path. */
export const crampedFiles = {
  ...Object.fromEntries(pages.map((p) => [p.path, p.text])),
  "Cramped/u.png": png(300, 200, 5),
  "Cramped/u.pdf": PDF,
  [`Cramped/${"long".repeat(60)}-u.pdf`]: PDF,
};

/**
 * In the page: scrolls to each of its files, and says which of them cannot be seen. A picture or a
 * letter that can be has at least 8 pixels each way or in height, and nothing lies over its middle.
 */
async function findHidden(loaded) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const all = [...document.querySelectorAll(".prose [data-file]")];
  for (const d of document.querySelectorAll(".prose details")) d.open = true;
  const show = (el) => {
    el.scrollIntoView({ block: "center", inline: "center" });
    // Where the window goes by itself, but not for a reader.
    document.documentElement.scrollLeft = document.body.scrollLeft = 0;
  };
  const atTop = (el, box) => {
    const [x, y] = [(Math.max(box.left, 0) + Math.min(box.right, innerWidth)) / 2, (box.top + box.bottom) / 2];
    const top = document.elementFromPoint(x, y);
    return !!top && (el.contains(top) || top.contains(el));
  };
  const picture = (img) => {
    show(img);
    const box = img.getBoundingClientRect();
    return Math.min(box.right, innerWidth) - Math.max(box.left, 0) >= 8 && box.height >= 8 && document.elementFromPoint((Math.max(box.left, 0) + Math.min(box.right, innerWidth)) / 2, (box.top + box.bottom) / 2) === img;
  };
  const words = (el) => {
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let text = texts.nextNode(); text; text = texts.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(text);
      if (!text.data.trim() || !range.getClientRects().length || parseFloat(getComputedStyle(text.parentElement).fontSize) < 8) continue;
      show(text.parentElement);
      if ([...range.getClientRects()].some((box) => box.width >= 2 && box.height >= 8 && atTop(text.parentElement, box))) return true;
    }
    return false;
  };
  const hidden = [];
  for (const el of all) {
    const embedded = el.dataset.show !== undefined && el.dataset.file.endsWith(".png");
    if (embedded) show(el);
    const done = () => (loaded ? el.matches(".shown") : el.title.endsWith("not in the KB."));
    for (let i = 0; i < (hidden.length > 3 ? 1 : 100) && embedded && !done(); i++) await pause(20);
    if (embedded && !done()) hidden.push(`not ${loaded ? "drawn" : "tried"}: ${el.outerHTML.slice(0, 120)}`);
    const pictures = el.tagName === "IMG" ? [el] : [...el.querySelectorAll("img")];
    for (const img of pictures) img.loading = "eager"; // decode() waits for one that is off the screen
    await Promise.race([pause(5000), Promise.all(pictures.filter((i) => i.src).map((i) => i.decode().catch(() => undefined)))]);
    if (!pictures.some(picture) && (el.tagName === "IMG" || !words(el))) hidden.push(el.outerHTML.slice(0, 120));
  }
  return { files: all.length, hidden };
}

/** Says how many files of those pages cannot be seen, with the pictures there and not. */
export async function countHidden(browser, connect, open) {
  // Without the service worker: past it some requests are not to be caught here.
  const room = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-GB", serviceWorkers: "block" });
  const tight = await room.newPage();
  await connect(tight);
  const clear = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"); // one clear pixel
  // Pictures that do not come first: afterwards they are on the device.
  for (const [state, own, far] of [
    ["cannot be loaded", (r) => r.fulfill({ status: 404, json: { error: { code: "not_found", message: "no such file" } } }), (r) => r.abort()],
    ["are loaded", (r) => r.continue(), (r) => r.fulfill({ contentType: "image/gif", body: clear })],
  ]) {
    await room.unrouteAll();
    await room.route(/\/file\?/, own);
    await room.route(/^https:\/\/pictures\.example\.org\//, far);
    let files = 0;
    const by = [];
    for (const { name, path } of pages) {
      await open(path, tight);
      await tight.locator(".page-head h1", { hasText: new RegExp(`^${basename(path, ".md")}$`) }).waitFor(); // not the one before
      const found = await tight.evaluate(findHidden, state === "are loaded");
      files += found.files;
      if (found.hidden.length) by.push(`${name} ${found.hidden.length}`);
    }
    console.log(`INFO  when pictures ${state}, these surroundings hide some of ${files} files: ${by.join(", ") || "none"}`);
  }
  await room.close();
}
