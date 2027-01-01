// @vitest-environment node
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { attachmentOf, FileIndex, MAX_ALL, MAX_EACH, MAX_FILES, MAX_READ_CHARS, MAX_SEND_MS, NamedFiles, type Opened, READ_CHARS_PER_SECOND, sendFile, servable, sniff, Turns } from "../../server/src/files";
import { MAX_NAMING_CHARS, namedFiles } from "../../src/lib/render";
import { SKIP_DIRS } from "../../server/src/entry";
import { PRESETS } from "../../server/src/preset";
import { fileHeaders, isServedType, MAX_FILE_BYTES, typeOf } from "../../src/lib/attachments";
import { expectLinear, expectWithin } from "../linear";
import { AVIF, GIF, JPEG, PDF, PNG, WEBP, ZIP } from "../files";

/** For tests that are seconds of work: other things may be running. */
const SLOW = 240_000;
const enc = new TextEncoder();
/** What a page of `layout` gets for `wanted`, when these files are there. */
const asks = (files: string[], content: string, wanted: string, preset: keyof typeof PRESETS = "obsidian", more = {}) =>
  attachmentOf(new FileIndex(files), PRESETS[preset], { kb: "k", path: "Notes/a.md", sig: content, title: "a", content, kind: "article", source: "", ...more }, wanted, () => true);

describe("which files there are", () => {
  it("only types on the list, by the rules that hide pages", () => {
    const found = ["img/a.png", "img/b.svg", "c.html", ".trash/d.png", "e/.f/g.png", "node_modules/h.png", "private/i.pdf", "x/../../j.png", "k//l.png", "/m.png", "./n.png", "o\n.png", "p\0.png", "Q.PDF", "r.png.exe", "s"];
    expect(servable(found, PRESETS.markdown, ["private"])).toEqual({ paths: ["img/a.png", "Q.PDF"], left: 0 });
    expect(servable(["wiki/_files/a.png", "wiki/files/a.png"], PRESETS.agent2kb, []).paths).toEqual(["wiki/files/a.png"]);
    // What a folder source does not walk into, a bucket lists.
    for (const preset of Object.values(PRESETS)) expect(servable([...SKIP_DIRS].flatMap((dir) => [`${dir}/a.png`, `wiki/${dir}/b/c.png`]), preset, []).paths, preset.name).toEqual([]);
  });
  it("has an end", () => {
    const { paths, left } = servable(Array.from({ length: MAX_FILES + 5 }, (_, i) => `${i}.png`), PRESETS.markdown, []);
    expect([paths.length, left]).toEqual([MAX_FILES, 5]);
    expect(servable(Array.from({ length: 2600 }, (_, i) => `${"d".repeat(1000)}${i}.png`), PRESETS.markdown, []).left).toBeGreaterThan(100);
  });
});

describe("which file a link means", () => {
  const index = new FileIndex(["plan.png", "Notes/deep/plan.png", "Notes/Plan 2.png", "x/img/b.png", "y/img/b.png", "z/b.png", "Notes/caf\u0065\u0301.png", "A/one.pdf", "a/One.pdf"]);
  it.each([
    ["/plan.png", false, "plan.png"],
    ["/Notes/plan 2.PNG", false, "Notes/Plan 2.png"], // case
    ["/Notes/caf\u00e9.png", false, "Notes/caf\u0065\u0301.png"], // macOS
    ["/a/One.pdf", false, "a/One.pdf"], // exact before any case
    ["/Notes/plan.png", false, undefined], // a path is a path...
    ["/Notes/plan.png", true, "Notes/deep/plan.png"], // ...but in a vault also the end of one
    ["/Notes/img/b.png", true, "x/img/b.png"], // the whole of what was written
    ["/Notes/other/b.png", true, undefined], // the name alone is not enough
    ["/other/b.png", true, undefined], // not from the page's folder: written as a path, and wrong
    ["plan.png", false, "Notes/deep/plan.png"], // below the page's folder first
    ["b.png", false, "z/b.png"], // then nearest the top
    ["img/b.png", false, "x/img/b.png"],
    ["g/b.png", false, undefined], // whole names only
    ["", true, undefined],
    ["/", true, undefined],
    ["__proto__", true, undefined],
  ])("%s (by its end: %s)", (wanted, byEnd, path) => {
    expect(index.find("Notes/a.md", wanted, byEnd)).toBe(path);
  });
});

describe("a file is served for a page that refers to it", () => {
  const EVERY = Object.keys(PRESETS) as (keyof typeof PRESETS)[];

  it.each(EVERY)("and for no other file of that name (%s)", (layout) => {
    const files = ["Notes/img/plan.png", "Notes/other/plan.png", "other/plan.png", "plan.png"];
    for (const page of ["![](img/plan.png)", "![a][r]\n\n[r]: img/plan.png", "[x](./img/plan.png)", '<img src="img/plan.png">', '<a href="../Notes/img/plan.png">x</a>']) {
      expect(asks(files, page, "/Notes/img/plan.png", layout), page).toBe("Notes/img/plan.png");
      for (const other of ["/Notes/other/plan.png", "/other/plan.png", "/plan.png", "plan.png", "img/plan.png", "other/plan.png", "Notes/img/plan.png", "/Notes/./img/plan.png", "/notes/IMG/plan.png"]) expect(asks(files, page, other, layout), `${page} ${other}`).toBeUndefined();
    }
    // Shown by the page, but not there: nothing else in its place.
    expect(asks(["other/plan.png", "Notes/other/plan.png"], "![](img/plan.png)", "/Notes/img/plan.png", layout)).toBeUndefined();
  });

  it.each(EVERY)("a bare name is the one file the rule picks, for each page its own (%s)", (layout) => {
    const files = ["z/plan.png", "a/b/plan.png", "Other/img/plan.png", "Notes/deep/plan.png"];
    expect(asks(files, "![[plan.png]]", "plan.png", layout)).toBe("Notes/deep/plan.png");
    expect(asks(files, "![[plan.png]]", "plan.png", layout, { path: "Other/b.md" })).toBe("Other/img/plan.png");
    expect(asks(files, "![[plan.png]]", "plan.png", layout, { path: "top.md" })).toBe("z/plan.png");
    for (const f of files) expect(asks(files, "![[plan.png]]", `/${f}`, layout), f).toBeUndefined();
    expect(asks(files, "![[b/plan.png|300]]", "b/plan.png", layout)).toBe("a/b/plan.png");
    expect(asks(files, "![[b/plan.png|300]]", "plan.png", layout)).toBeUndefined();
  });

  it.each(EVERY)("a name that is no reference authorises nothing (%s)", (layout) => {
    for (const page of [
      "The file plan.png is in the folder img/plan.png.", "`![](plan.png)` and `[[plan.png]]`", "```\n![[plan.png]]\n![](plan.png)\n<img src=plan.png>\n```", "~~~md\n[[plan.png]]\n~~~", "text\n\n    ![[plan.png]] ![](plan.png)",
      "\\![x]\\(plan.png)", "<!-- ![[plan.png]] <img src='plan.png'> -->", "<code>plan.png</code>", '<p title="plan.png">x</p>', '<img alt="plan.png" data-src="plan.png">', '<img src="https://example.org/plan.png">', "![](https://example.org/plan.png)", "[plan.png](other.md)",
      '<span class="wl-file" data-file="plan.png" data-show>x</span>', '<span class="wl-file" data-file="/Notes/plan.png">x</span>', '<script>"<img src=plan.png>"</script>', '<div title="<img src=plan.png>">x</div>', "&lt;img src=plan.png&gt;", "[r]: plan.png", "---\ncover: plan.png\nimage: '![[plan.png]]'\n---\ntext", "plan.png\n===", "<div><plaintext><img src=plan.png>", '<img src="plan.png',
    ]) for (const wanted of ["plan.png", "/Notes/plan.png", "/plan.png"]) expect(asks(["plan.png", "Notes/plan.png"], page, wanted, layout), page).toBeUndefined();
  });

  it("not in what the layout leaves out of the page", () => {
    expect(asks(["plan.png"], "a %%![[plan.png]]%% b", "plan.png", "obsidian")).toBeUndefined();
    expect(asks(["plan.png"], "a %%![[plan.png]]%% b", "plan.png", "markdown")).toBe("plan.png"); // shown there
  });

  it("nor for a saved answer, whose text anybody with the right to save may choose", () => {
    const ask = (preset: keyof typeof PRESETS, more = {}) => asks(["Notes/salary.pdf"], "[[salary.pdf]]", "salary.pdf", preset, more);
    expect(ask("obsidian")).toBe("Notes/salary.pdf");
    expect(ask("obsidian", { source: "agent2reader ask" })).toBeUndefined();
    expect(ask("agent2kb", { kind: "query_output" })).toBeUndefined();
    expect(ask("obsidian", { kind: "query_output" })).toBe("Notes/salary.pdf"); // somebody's own folder of answers
  });

  it("follows the page as it is now, and is not mixed up between KBs, titles or layouts", () => {
    for (let round = 0; round < 2; round++) {
      expect(asks(["plan.png"], "![[plan.png]]", "plan.png")).toBe("plan.png");
      expect(asks(["plan.png"], "gone", "plan.png")).toBeUndefined();
      expect(asks(["plan.png"], "![[plan.png]]", "plan.png", "obsidian", { kb: "other" })).toBe("plan.png");
      expect(asks(["plan.png"], "%%![[plan.png]]%%", "plan.png", "markdown")).toBe("plan.png");
      expect(asks(["plan.png"], "%%![[plan.png]]%%", "plan.png", "obsidian")).toBeUndefined();
    }
  });
});

describe("what a file is", () => {
  it("is told by its name and its first bytes together", () => {
    expect([PNG, JPEG, GIF, WEBP, AVIF].map((b) => sniff("a.png", b))).toEqual(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"]);
    expect(sniff("a.pdf", PDF)).toBe("application/pdf");
    expect(sniff("a.docx", ZIP)).toBe(typeOf("a.docx"));
    const no: [string, Uint8Array][] = [
      ["a.png", PDF], ["a.pdf", PNG], ["a.docx", PDF], ["a.png", enc.encode("<svg onload=alert(1)>")], ["a.png", enc.encode("<!doctype html>")], ["a.pdf", enc.encode("<html>%PDF-1.4")],
      ["a.svg", PNG], ["a.html", PNG], ["a.png", new Uint8Array(0)], ["a.png", PNG.slice(0, 7)], ["a.avif", enc.encode("\0\0\0\x18ftypmp42\0\0\0\0mp42isom")],
    ];
    for (const [name, bytes] of no) expect(sniff(name, bytes), name).toBeUndefined();
  });
  it("decides its headers; no other type is ever sent", () => {
    for (const type of ["text/html", "image/svg+xml", "application/xhtml+xml", "text/plain", ""]) expect(isServedType(type)).toBe(false);
    expect(fileHeaders("image/png", "a.png")["content-disposition"]).toBe("inline");
    const h = fileHeaders("application/pdf", "a\r\nset-cookie: x\"; b\ud800'(1).pdf");
    expect(h["content-disposition"]).toBe("attachment; filename*=UTF-8''a%0D%0Aset-cookie%3A%20x%22%3B%20b_%27%281%29.pdf");
    expect(h).toMatchObject({ "x-content-type-options": "nosniff", "content-security-policy": expect.stringContaining("sandbox"), "cross-origin-resource-policy": "same-origin", "cache-control": "private, no-cache" });
  });
});

describe("sending", () => {
  const stream = (pieces: Uint8Array[], onCancel = () => undefined as void) => {
    let i = 0;
    return new ReadableStream<Uint8Array>({ pull: (c) => (i < pieces.length ? c.enqueue(pieces[i++]) : c.close()), cancel: onCancel }, { highWaterMark: 0 });
  };
  const opened = (body: ReadableStream<Uint8Array>, more = {}): Opened => ({ state: "open", sig: "s1", size: null, body, ...more });
  const read = async (body: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(body).arrayBuffer());

  it("gives the bytes as they are, however they are cut, and the turn back at the end", async () => {
    const whole = new Uint8Array(300).map((_, i) => PNG[i] ?? i % 251);
    for (const cut of [1, 7, 63, 64, 65, 300]) {
      const turns = new Turns();
      const pieces = Array.from({ length: Math.ceil(300 / cut) }, (_, i) => whole.slice(i * cut, (i + 1) * cut));
      const r = await sendFile(() => "a.png", null, async () => opened(stream(pieces)), turns.take("ann"));
      expect(r.status).toBe(200);
      expect(await read(r.body!)).toEqual(whole);
      expect(Array.from({ length: MAX_EACH }, () => turns.take("ann")).every(Boolean)).toBe(true);
    }
  });
  it("stops at the limit whatever the storage had said, and tells it to stop", async () => {
    let cancelled = false;
    let given = 0;
    const endless = new ReadableStream<Uint8Array>({ pull: (c) => (c.enqueue(given ? new Uint8Array(1_000_000) : PNG), void (given += 1)), cancel: () => void (cancelled = true) }, { highWaterMark: 0 });
    const r = await sendFile(() => "a.png", null, async () => opened(endless, { size: 10 }), () => undefined);
    await expect(read(r.body!)).rejects.toThrow();
    expect(cancelled).toBe(true);
    expect(given * 1_000_000).toBeLessThanOrEqual(MAX_FILE_BYTES + 2_000_000);
  });
  it("gives the turn back when it is refused, fails or is broken off", async () => {
    let back = 0;
    const turn = () => void (back += 1);
    expect((await sendFile(() => "a.png", null, async () => ({ state: "missing" }), turn)).status).toBe(404);
    expect((await sendFile(() => "a.png", null, async () => ({ state: "large" }), turn)).status).toBe(413);
    expect((await sendFile(() => "a.png", '"s1"', async (_, sig) => ({ state: sig === "s1" ? "unchanged" : "missing" }), turn)).status).toBe(304);
    let cancelled = 0;
    expect((await sendFile(() => "a.png", null, async () => opened(stream([PDF], () => void (cancelled += 1))), turn)).code).toBe("wrong_type");
    await expect(sendFile(() => "a.png", null, async () => Promise.reject(new Error("storage answered 403")), turn)).rejects.toThrow("403");
    const r = await sendFile(() => "a.png", null, async () => opened(stream([PNG, PNG], () => void (cancelled += 1))), turn);
    await r.body!.cancel();
    expect([back, cancelled]).toEqual([6, 2]);
    let looked = 0;
    const find = () => void (looked += 1);
    expect((await sendFile(find, null, async () => ({ state: "missing" }), null)).status).toBe(429);
    expect(looked).toBe(0); // what a page names is not worked out without a turn
    back = 0;
    expect((await sendFile(find, null, async () => ({ state: "missing" }), turn)).status).toBe(404);
    expect([looked, back]).toEqual([1, 1]);
    await expect(sendFile(() => { throw new Error("no page"); }, null, async () => ({ state: "missing" }), turn)).rejects.toThrow("no page");
    expect(back).toBe(2);
  });
  it("one person cannot take all turns, all together have an end, and one nobody gave back runs out", () => {
    const turns = new Turns();
    const now = Date.now();
    expect(Array.from({ length: MAX_EACH + 3 }, () => turns.take("ann", now)).filter(Boolean)).toHaveLength(MAX_EACH);
    expect(turns.take("bob", now)).toBeTruthy();
    for (let i = 0; i < 100; i++) turns.take(`p${i}`, now);
    expect(Array.from({ length: 100 }, (_, i) => turns.take(`q${i}`, now)).filter(Boolean)).toHaveLength(0);
    expect(MAX_ALL).toBeGreaterThanOrEqual(4 * MAX_EACH);
    expect(turns.take("ann", now + MAX_SEND_MS + 1)).toBeTruthy();
  });
});

describe("what pages name is remembered", () => {
  const page = (path: string, content: string, sig = "1") => ({ kb: "k", path, sig, title: "a", content, kind: "article", source: "" });
  const prose = "Some words of a long page. ".repeat(4_000);
  /** Whether the page had to be read for it. */
  const reads = (files: NamedFiles, p: ReturnType<typeof page>, wanted = "a.png") => {
    let read = false;
    files.has(p, "obsidian", wanted, () => (read = true));
    return read;
  };

  it("for that state of the page, and by whole names", () => {
    const files = new NamedFiles();
    const p = page("a.md", "![[a.png]] ![[b c.pdf]]");
    expect(["a.png", "b c.pdf", ".png", "a.pn", "c.pdf", "", "a.png\nb c.pdf", "\n"].map((w) => files.has(p, "obsidian", w, () => true))).toEqual([true, true, false, false, false, false, false, false]);
    expect([reads(files, p), reads(files, page("a.md", "none", "2")), reads(files, page("a.md", "none", "2"))]).toEqual([false, true, false]);
    expect(files.has(page("a.md", "none", "2"), "obsidian", "a.png", () => true)).toBe(false);
  });
  it("up to so many bytes, the latest; short pages do not push out long ones", () => {
    const files = new NamedFiles(20_000, 20_000);
    const long = page("long.md", `![[a.png]] ${prose}`);
    reads(files, long);
    for (let i = 0; i < 500; i++) {
      reads(files, page(`${i}.md`, `![[${"x".repeat(i)}.png]]`));
      expect(files.bytes).toBeLessThanOrEqual(40_000);
    }
    expect(reads(files, long)).toBe(false);
    expect([reads(files, page("499.md", `![[${"x".repeat(499)}.png]]`)), reads(files, page("0.md", "![[.png]]"))]).toEqual([false, true]);
    for (let i = 0; i < 100; i++) reads(files, page(`long${i}.md`, `![[${"x".repeat(900)}.png]] ${prose}`));
    expect(files.bytes).toBeLessThanOrEqual(40_000);
    expect(reads(files, long)).toBe(true);
    for (let i = 0; i < 100; i++) reads(files, page("one.md", "![[a.png]]", String(i))); // one entry for a page, whatever its states
    expect(files.bytes).toBeLessThanOrEqual(40_000);
  });
  it("without the pages themselves", () => {
    setFlagsFromString("--expose-gc");
    const gc = runInNewContext("gc") as () => void;
    const files = new NamedFiles();
    const held = () => (gc(), process.memoryUsage().heapUsed);
    const before = held();
    const text = (i: number) => Buffer.from(`![[picture-of-something-${i}.png]] ${i} ${prose.repeat(8)}`).toString();
    for (let i = 0; i < 40; i++) reads(files, page(`${i}.md`, text(i)));
    expect(held() - before).toBeLessThan(10_000_000); // the pages: 35 MB
    expect(reads(files, page("0.md", text(0)), "picture-of-something-0.png")).toBe(false);
  });
  it("and one person can have only so much read, whoever else is there", async () => {
    const turns = new Turns();
    const now = 1_000_000;
    const many = (who: string, at: number, chars: number) => {
      let n = 0;
      while (n < 1000 && turns.reading(who, at)(chars)) n += 1;
      return n;
    };
    expect(many("ann", now, 1_000_000)).toBe(MAX_READ_CHARS / 1_000_000);
    expect(many("ann", now + 1000, 1_000_000)).toBe(1); // more than is left, once
    expect(many("ann", now + 2000, 1)).toBe(0);
    expect(many("bob", now, 1_000_000)).toBe(MAX_READ_CHARS / 1_000_000);
    expect(many("ann", now + 1000 + (1_000_000 / READ_CHARS_PER_SECOND) * 1000, 1_000_000)).toBe(1);
    expect(many("ann", now + 1e9, 1_000_000)).toBe(MAX_READ_CHARS / 1_000_000); // never more than that at once
    const refused = await sendFile(() => attachmentOf(new FileIndex(["a.png"]), PRESETS.obsidian, page("new.md", "![[a.png]]"), "a.png", () => false), null, async () => ({ state: "missing" }), () => undefined);
    expect([refused.status, refused.code, refused.headers["retry-after"]]).toEqual([429, "busy", "30"]);
  });
});

describe("costs grow with the size and no faster", () => {
  // `[r]: ` and the like are markdown-it's; the tags are read by our own code.
  it.each([
    "![](a.png) ", "![[a.png|3]] ", "[a](b.pdf)\n\n", "[r]: a.png\n", '<img src="a.png"> ', "<img src='", '<img src="', "<img ", "<a href=", "<", "<!--", "<!--!>", "<!---", "<!-- <img src=a.png> -->\n", "<title>", "<title></title>", "<script><img src=a.png>", "</a", "<img a=b", "<img" + " ".repeat(50), "&amp;", '<img src="&amp;&#', "![](a.png", "[[a.png", "%E5%9C",
  ])("a page of %j", async (piece) => {
    await expectLinear((n) => piece.repeat(n / piece.length), (text) => namedFiles(text, "n/a.md", "a", "obsidian"), 50_000);
  }, SLOW);
  it("a page with 50,000 references, and one of 2 MB, are read once and not for each picture", async () => {
    const files = Array.from({ length: 50_000 }, (_, i) => `img/p${i}.png`);
    const index = new FileIndex(files);
    for (const content of [files.map((f) => `![](../${f})`).join("\n"), `![](../img/p7.png)\n\n${"Some words of a long page. ".repeat(74_000)}`]) {
      const page = { kb: "k", path: "n/a.md", sig: String(content.length), title: "a", content, kind: "article", source: "" };
      expect(attachmentOf(index, PRESETS.obsidian, page, "/img/p7.png", () => true)).toBe("img/p7.png");
      // From here on it may not be read. A thousand look-ups take some 15 ms; reading the page for each, minutes.
      await expectWithin(() => { for (let i = 0; i < 1000; i++) attachmentOf(index, PRESETS.obsidian, page, `/img/p${i}.png`, () => false); }, 2000, "a thousand pictures of one page");
    }
  }, SLOW);
  it("past the limit a page names nothing, for the app as for the server", () => {
    expect(namedFiles(`![](a.png)${" x".repeat(MAX_NAMING_CHARS / 2)}`, "a.md", "a").size).toBe(0);
    expect(namedFiles(`![](a.png)${" x".repeat(MAX_NAMING_CHARS / 2 - 100)}`, "a.md", "a").size).toBe(1);
  }, SLOW);

  // Each of these once took from many seconds to minutes, or more memory than there is.
  const HARD: [string, (n: number) => string][] = [
    ["backslashes in a link", (n) => `[[${"\\".repeat(n)}x]y]]`],
    ["short links full of backslashes", (n) => `[[${"\\".repeat(3000)}x]] `.repeat(n / 3006)],
    ["links that never end", (n) => "[[a] ".repeat(n / 27) + "x".repeat(n * 0.8)],
    ["pictures that never end", (n) => "![[a] ".repeat(n / 27) + "x".repeat(n * 0.77)],
    ["links that all end in one place", (n) => `${"[[a] ".repeat(n / 27)}${"x".repeat(n * 0.8)}]]`],
    ["brackets, then text", (n) => "[".repeat(n * 0.07) + "x".repeat(n * 0.9)],
    ["one long address, used over and over", (n) => `[r]: ${"a".repeat(n / 2)}.png\n\n${"![][r] ".repeat(n / 28)}`],
    ["one long title, used over and over", (n) => `[r]: a.png "${"a".repeat(n / 2)}"\n\n${"[r] ".repeat(n / 14)}`],
  ];
  it.each(HARD)("%s", async (_, make) => {
    await expectLinear(make, (text) => namedFiles(text, "n/a.md", "a", "obsidian"), 200_000);
  }, SLOW);
  // What markdown-it makes of a page takes far more memory than the page, and a Worker has 128 MB.
  it.each(["- a\n", "|a|b|\n|-|-|\n", "**a** _b_ [", "^[a] ", "![](a.png)\n\n", "> - > - ["])("a page made of %j is given up once it is too much, by the app as well", async (piece) => {
    const text = `![](a.png)\n\n${piece.repeat(1_900_000 / piece.length)}`;
    await expectWithin(() => expect(namedFiles(text, "n/a.md", "a", "obsidian").size).toBe(0), 6000, piece);
    expect(namedFiles(text.slice(0, 20_000), "n/a.md", "a", "obsidian").size).toBe(1);
  }, SLOW);
  it("names that come to too much together", () => {
    const names = (n: number) => Array.from({ length: n }, (_, i) => `![[${"x".repeat(90)}${10_000 + i}.png]]`).join("\n");
    expect(namedFiles(names(9_000), "a.md", "a", "obsidian").size).toBe(9_000);
    expect(namedFiles(names(12_000), "a.md", "a", "obsidian").size).toBe(0);
  }, SLOW);
  it("text without a link in it does not count", () => {
    expect(namedFiles(`![](a.png)\n\n${"*some* words\n".repeat(140_000)}`, "n/a.md", "a").size).toBe(1);
  }, SLOW);
  it("30,000 pictures that are each a paragraph are not too many", () => {
    expect(namedFiles(Array.from({ length: 30_000 }, (_, i) => `![](p${i}.png)\n\n`).join(""), "n/a.md", "a", "obsidian").size).toBe(30_000);
  }, SLOW);
  it("a page in a deep folder", async () => {
    await expectLinear((n) => "[](a.png) ".repeat(n / 10), (text) => namedFiles(text, `${"a/".repeat(500)}a.md`, "a", "obsidian"), 50_000);
    expect(namedFiles("![](a.png)\n".repeat(50_000), "Some notes/of mine/a.md", "a", "obsidian").size).toBe(1);
  }, SLOW);
  it("the worst that is let through at all, in every layout", async () => {
    for (const [name, make] of HARD) for (const layout of [undefined, "obsidian"]) {
      const text = make(1_990_000);
      await expectWithin(() => namedFiles(text, "n/a.md", "a", layout), 10_000, name);
    }
  }, SLOW);
  it("a costly page is read once for each state of it, also when it is over a limit", () => {
    const index = new FileIndex(["a.png"]);
    let reads = 0; // asked before each reading, and only then
    const find = (sig: string) => attachmentOf(index, PRESETS.obsidian, { kb: "k", path: "costly.md", title: "a", content, kind: "article", source: "", sig }, "a.png", () => (reads += 1) > 0);
    let content = `![[a.png]]\n\n${"Prose with a [link](b.md) in it.\n".repeat(20_000)}`;
    expect([find("1"), find("1"), reads]).toEqual(["a.png", "a.png", 1]);
    content = `![[a.png]]\n${"[r] ".repeat(140_000)}\n\n[r]: ${"a".repeat(1_000)}.png`;
    expect(namedFiles(content, "costly.md", "a", "obsidian").size).toBe(0); // its links come to too much
    expect([find("2"), find("2"), reads]).toEqual([undefined, undefined, 2]);
  }, SLOW);
  it("many files of one name, and a long path to look for", async () => {
    await expectLinear((n) => new FileIndex(Array.from({ length: n }, (_, i) => `d${i}/img/image.png`)), (index) => index.find("d5/a.md", "/q/img/image.png", true), 12_000);
    await expectLinear((n) => ({ index: new FileIndex([`${"a/".repeat(n)}b.png`]), wanted: `/${"a/".repeat(n - 1)}b.png` }), ({ index, wanted }) => index.find("a.md", wanted, true), 20_000);
  }, SLOW);
});
