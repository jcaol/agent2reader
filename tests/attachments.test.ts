import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "../src/lib/api";
import { AttachmentLoader, FRESH_MS, FilesOff, MAX_AT_ONCE } from "../src/lib/attachment-loader";
import * as store from "../src/lib/db";
import * as disk from "../src/lib/files-db";
import { renderMarkdown, type RenderOptions } from "../src/lib/markdown";
import type { NoteOptions } from "../src/lib/types";
import { type Answer, click, requests, saved, serve, session, type Site, start, stop, stored, text, until } from "./app-harness";
import { bodies, catalog } from "./fixtures";
import { PDF, PNG } from "./files";
import { expectLinear } from "./linear";

const dom = (html: string) => new DOMParser().parseFromString(html, "text/html").body;
const vault: NoteOptions = { layout: "obsidian", file: () => undefined };
const render = (src: string, more: Partial<RenderOptions> = {}) => renderMarkdown(src, { resolve: () => undefined, images: false, from: "Notes/a.md", files: true, ...more }).html;
/** What the app would fetch: file, shown in the text or only named, width, words. */
const marks = (html: string) => [...dom(html).querySelectorAll<HTMLElement>("[data-file]")].map((el) => [el.dataset.file, el.dataset.show !== undefined, el.dataset.width ?? "", el.getAttribute("alt") ?? el.textContent]);

describe("which names the renderer marks", () => {
  it.each<[string, unknown[]]>([
    ["![The plan](img/plan.png)", ["/Notes/img/plan.png", true, "", "The plan"]],
    ["![](../img/my%20plan.png)", ["/img/my plan.png", true, "", "my plan.png"]],
    ["![](<../img/my plan.png>)", ["/img/my plan.png", true, "", "my plan.png"]],
    ["![x](/img/%E5%9C%96.png?raw=1#a)", ["/img/圖.png", true, "", "x"]],
    ["![a][r]\n\n[r]: img/a.webp", ["/Notes/img/a.webp", true, "", "a"]],
    ["![[plan.png]]", ["plan.png", true, "", "plan.png"]],
    ["![[plan.png|300]]", ["plan.png", true, "300", "plan.png"]],
    ["![[plan.png|300x200]]", ["plan.png", true, "300", "plan.png"]],
    ["![[plan.png|The plan|120]]", ["plan.png", true, "120", "The plan"]],
    ["![[../img/50% of it.png]]", ["/img/50% of it.png", true, "", "50% of it.png"]],
    ["[[plan.png]]", ["plan.png", false, "", "plan.png"]],
    ["![[spec.pdf#page=3]]", ["spec.pdf", true, "", "spec.pdf"]],
    ["[[sheet.xlsx|Numbers]]", ["sheet.xlsx", false, "", "Numbers"]],
    ["[the spec](../files/spec.pdf)", ["/files/spec.pdf", false, "", "the spec"]],
    ['<img src="img/plan.png" width="300">', ["/Notes/img/plan.png", true, "", "plan.png"]],
    ['<a href="../files/spec.pdf">spec</a>', ["/files/spec.pdf", false, "", "spec"]],
  ])("%s", (src, want) => {
    for (const notes of [undefined, vault]) expect(marks(render(src, { notes })).slice(0, 1), String(notes?.layout)).toEqual([want]);
  });
  it.each(["0", "1", "15", "00000", "0x200", "1x1"])("a width of %s is one of 16, the least a page can ask for", (size) => {
    expect(marks(render(`![[plan.png|${size}]] ![w|${size}](a.png)`, { notes: vault }))).toEqual([["plan.png", true, "16", "plan.png"], ["/Notes/a.png", true, "16", "w"]]);
  });
  it("in notes, a width after the words of an image too", () => {
    expect(marks(render("![The plan|300](a.png) ![300](a.png)", { notes: vault }))).toEqual([["/Notes/a.png", true, "300", "The plan"], ["/Notes/a.png", true, "300", "a.png"]]);
  });
  it.each([
    "![](https://example.org/a.png)", "![](//example.org/a.png)", "![](data:image/png;base64,AA)", "![](../../../a.png)", "![[draw.svg]]", "![](draw.svg)", "[x](page.html)", "![[song.mp3]]", "[[A page]]", "[x](other.md)",
    "`![[plan.png]]`", "    ![](plan.png)", "![](javascript:alert(1).png)", '<img src="https://example.org/a.png">', '<a href="https://example.org/a.pdf">x</a>', '<video src="a.png"></video>',
  ])("not %s", (src) => {
    for (const notes of [undefined, vault]) expect(marks(render(src, { notes }))).toEqual([]);
  });
  it("none where the page's place is not known (an answer on the Ask screen), nor when they are switched off", () => {
    const src = "![[plan.png]] ![](a.png) [b](b.pdf) <img src='c.png'> [[d.docx]]";
    expect(marks(render(src, { from: undefined }))).toEqual([]);
    expect(render(src, { files: false })).toBe(renderMarkdown(src, { resolve: () => undefined, images: false, from: "Notes/a.md" }).html);
    expect(render(src, { files: false })).not.toContain("data-file");
  });
  it("a picture never gets an address the browser would load, whatever the page writes", () => {
    for (const src of [
      '<img src="a.png" data-file="/x.svg" onerror="alert(1)">', '<img data-file="/etc/passwd" data-show src="https://example.org/p.gif">', '<span data-file="/a.png" data-show>x</span>', '<div data-file="/a.png"></div>',
      '<a data-file="/a.png" href="https://example.org">x</a>', '<img src="a.png" srcset="https://example.org/b.png 2x">', '![x" onload="alert(1)](a.png)', "![[a.png|\"><img src=x onerror=alert(1)>]]", '![](a%22%20onerror=%22alert(1).png)',
    ]) {
      const out = dom(render(src));
      for (const el of out.querySelectorAll("*")) for (const { name } of el.attributes) expect(name, src).not.toMatch(/^on|^src$|^srcset$/);
      for (const el of out.querySelectorAll<HTMLElement>("[data-file]")) expect(el.dataset.file, src).toMatch(/\.png$/);
      expect([...out.querySelectorAll("span[data-file]:not(.wl-file), div[data-file], a[href][data-file]")], src).toEqual([]);
    }
  });
  it("costs grow with the page and no faster", async () => {
    for (const piece of ["![[a.png|300]] ", "![x|1](a.png) ", "![|||||||1](a.png)", '<img src="a.png"> ', "[a](b.pdf) ", "![[a|1"]) await expectLinear((n) => piece.repeat(n / piece.length), (src) => render(src, { notes: vault }), 20_000);
    await expectLinear((n) => `![[a.png|${"1".repeat(n)}x]] ![[a.png|${" ".repeat(n)}x]] ![[a.png|${"|".repeat(n)}]]`, (src) => render(src, { notes: vault }), 100_000);
  }, 240_000);
});

describe("what the device keeps", () => {
  const bytes = (n: number) => new Uint8Array(n).buffer;
  const put = (conn: string, key: string, n: number, max?: number, may = () => true) => disk.saveFile(conn, key, { etag: `"${key}"`, type: "image/png", bytes: bytes(n) }, may, max);
  const has = async (conn: string, keys: string) => (await Promise.all([...keys].map(async (k) => ((await disk.loadFile(conn, k)) ? k : "")))).join("");
  afterEach(() => disk.clearFiles());

  it("has a limit over all KBs; what was shown longest ago goes first", async () => {
    const now = vi.spyOn(Date, "now");
    let at = 1000;
    now.mockImplementation(() => (at += 1000));
    try {
      for (const [c, k] of [["one", "a"], ["one", "b"], ["two", "c"]]) await put(c, k, 40, 120);
      await disk.touchFile("one", "a", false);
      await put("two", "d", 40, 120);
      expect([await has("one", "ab"), await has("two", "cd")]).toEqual(["a", "cd"]);
      await put("two", "c", 100, 120); // larger than it was: room is made for the difference
      expect([await has("one", "ab"), await has("two", "cd")]).toEqual(["", "c"]);
      await put("two", "e", 121, 120); // never fits
      expect(await has("two", "ce")).toBe("c");
    } finally {
      now.mockRestore();
    }
  });
  it("goes with its connection, and does not come back by a write that was under way", async () => {
    await put("one", "a", 5);
    await put("two", "a", 5);
    await store.clearConnection("one");
    expect([await has("one", "a"), await has("two", "a")]).toEqual(["", "a"]);
    await put("one", "a", 5, undefined, () => false);
    await disk.touchFile("one", "a", true);
    expect(await has("one", "a")).toBe("");
    // Left by a connection nobody knows any more.
    expect(await store.clearLeftovers(() => new Set(["one"]))).toEqual(["two"]);
    expect(await has("two", "a")).toBe("");
  });
});

describe("loading", () => {
  type Reply = { type: string; etag: string; bytes: ArrayBuffer } | null | Error;
  const png: Reply = { type: "image/png", etag: '"1"', bytes: PNG.slice().buffer };
  let replies: Reply[] = [];
  let asked: (string | undefined)[] = [];
  let kbs: unknown[] | Error = [];
  let gone = 0;
  const loader = (keep = true) => new AttachmentLoader({
    connId: "c", kb: "alpha", mayKeep: () => keep, onGone: () => void (gone += 1),
    gateway: {
      allKbs: async () => { if (kbs instanceof Error) throw kbs; return kbs as never; },
      file: async (_p, _f, etag) => { asked.push(etag); const r = replies.length > 1 ? replies.shift()! : replies[0]; if (r instanceof Error) throw r; return r; },
    },
  });
  const kept = () => disk.loadFile("c", "N/\n/a.png");
  const old = () => disk.saveFile("c", "N/\n/a.png", { type: "image/png", etag: '"1"', bytes: PNG.slice().buffer }, () => true);
  beforeEach(() => {
    [replies, asked, kbs, gone] = [[png], [], [{ name: "alpha", available: true, attachments: true }], 0];
  });
  afterEach(async () => {
    vi.useRealTimers();
    await disk.clearFiles();
  });

  it("asks once for a picture shown twice, keeps it, and does not ask again for a while", async () => {
    const l = loader();
    const [a, b] = await Promise.all([l.get("N/a.md", "/a.png"), l.get("N/b.md", "/a.png")]);
    expect(a).toBe(b);
    expect(a.type).toBe("image/png");
    await expect.poll(kept).toBeTruthy();
    await loader().get("N/a.md", "/a.png");
    expect(asked).toEqual([undefined]);
  });
  it("later it asks whether the copy is still right, and shows it at once when it is, or when nobody answers", async () => {
    await old();
    const at = Date.now() + FRESH_MS + 1;
    vi.spyOn(Date, "now").mockImplementation(() => at);
    try {
      replies = [null];
      expect((await loader().get("N/a.md", "/a.png")).size).toBe(PNG.length);
      expect(asked).toEqual(['"1"']);
      await expect.poll(async () => (await kept())!.checked).toBe(at);
      for (const e of [new NetworkError("off"), new ApiError(401, "login_required", "x")]) {
        await old();
        vi.spyOn(Date, "now").mockImplementation(() => at + FRESH_MS * 3);
        replies = [e];
        kbs = e;
        expect((await loader().get("N/a.md", "/a.png")).size).toBe(PNG.length);
        expect(await kept()).toBeTruthy();
      }
    } finally {
      vi.restoreAllMocks();
    }
  });
  it("a copy whose file has gone, or that may no longer be read, goes", async () => {
    for (const [code, calls] of [["not_found", 0], ["unknown_kb", 1]] as const) {
      await old();
      vi.spyOn(Date, "now").mockImplementation(() => performance.timeOrigin + performance.now() + FRESH_MS * 2);
      replies = [new ApiError(404, code, "x")];
      await expect(loader().get("N/a.md", "/a.png")).rejects.toThrow();
      vi.restoreAllMocks();
      await expect.poll(kept).toBeUndefined();
      expect(gone).toBe(calls);
      gone = 0;
    }
  });
  it("tries once more for what passes by itself, not for what does not", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const l = loader(false);
    replies = [new ApiError(429, "busy", "x"), png];
    const got = l.get("N/a.md", "/a.png");
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(2500);
    expect((await got).size).toBe(PNG.length);
    expect(asked).toHaveLength(2);
    replies = [new ApiError(413, "too_large", "x")];
    await expect(l.get("N/a.md", "/b.png")).rejects.toThrow();
    expect(asked).toHaveLength(3);
  });
  it("asks for nothing where files are not served, and removes what was kept from before", async () => {
    await old();
    for (const info of [{ attachments: false }, {}]) {
      kbs = [{ name: "alpha", available: true, ...info }];
      await expect(loader().get("N/a.md", "/b.png")).rejects.toThrow(FilesOff);
    }
    expect(asked).toEqual([]);
    await expect.poll(kept).toBeUndefined();
  });
  it("keeps nothing where it may not", async () => {
    await loader(false).get("N/a.md", "/a.png");
    await new Promise((r) => setTimeout(r, 30));
    expect(await kept()).toBeUndefined();
  });
  it("fetches a few at a time, and passes over those nobody waits for any more", async () => {
    const l = loader(false);
    let running = 0;
    let most = 0;
    const get = vi.spyOn(l, "get").mockImplementation(async () => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, 5));
      running -= 1;
      return new Blob();
    });
    const all = await Promise.all(Array.from({ length: 40 }, (_, i) => l.inTurn("a.md", `/${i}.png`, () => i % 2 === 0)));
    expect(most).toBe(MAX_AT_ONCE);
    expect(get).toHaveBeenCalledTimes(20 + MAX_AT_ONCE / 2);
    expect(all.filter((b) => !b)).toHaveLength(20 - MAX_AT_ONCE / 2);
    expect(await l.inTurn("a.md", "/z.png", () => true)).toBeTruthy(); // the turns came back
  });
});

describe("in the app", () => {
  const PAGE = "wiki/gardening.md";
  const CONTENT = "---\ntitle: Gardening\n---\n\nTomatoes ![A bed](../img/bed.png) like sun. ![[bed.png|40]] [the plan](../files/plan.pdf) ![](draw.svg) ![[small.png]]\n";
  const made: string[] = [];
  const revoked: string[] = [];
  let answer: (path: string) => Answer | undefined;
  const site: Site = (path, init) => {
    if (path.includes("/file?")) return answer(decodeURIComponent(path));
    if (path.endsWith("/pages")) {
      const { paths } = JSON.parse(String(init.body)) as { paths: string[] };
      return { body: { pages: paths.map((p) => ({ path: p, etag: `e-${p}`, content: p === PAGE ? CONTENT : (bodies().get(p)?.content ?? "") })), missing: [], deferred: [] } };
    }
    return undefined;
  };
  const kbs = (attachments?: boolean) => [{ name: "alpha", available: true, attachments }];
  const png: Answer = { bytes: PNG, headers: { "content-type": "image/png", etag: '"1"' } };
  const fileRequests = () => requests.filter((r) => r.includes("/file?")).map((r) => decodeURIComponent(r.split("&file=")[1]));
  const shown = () => [...document.querySelectorAll<HTMLImageElement>(".prose img[src]")];
  const open = async (hash = `#/p/${encodeURIComponent(PAGE)}`) => start(hash);

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    made.length = revoked.length = 0;
    URL.createObjectURL = () => { made.push(`blob:x/${made.length}`); return made.at(-1)!; };
    URL.revokeObjectURL = (u) => void revoked.push(u);
    answer = (path) => (path.includes(".pdf") ? { bytes: PDF, headers: { "content-type": "application/pdf" } } : png);
    saved({ connections: [session("alpha")], activeId: "id-alpha" });
  });
  afterEach(async () => {
    await stop();
    await store.clearConnection("id-alpha");
    await disk.clearFiles();
  });

  it("puts pictures in place of their names, with their words and width, and opens one larger", async () => {
    serve({ user: "ann", kbs: kbs(true), catalog: catalog() }, site);
    await open();
    await until(() => shown().length === 3, "the pictures");
    expect(shown().map((i) => [i.alt, i.getAttribute("width")])).toEqual([["A bed", null], ["bed.png", "40"], ["small.png", null]]);
    expect(shown().every((i) => i.src.startsWith("blob:"))).toBe(true);
    expect(fileRequests().sort()).toEqual(["/img/bed.png", "bed.png", "small.png"]); // no PDF, no SVG
    await act(async () => shown()[0].click());
    expect(document.querySelector(".viewer img")?.getAttribute("alt")).toBe("A bed");
    await act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(document.querySelector(".viewer")).toBeNull();
    await act(async () => void (location.hash = "#/"));
    await until(() => !document.querySelector(".page .prose img[src]") && revoked.length >= 3, "the pictures to be let go");
    expect(made.filter((u) => !revoked.includes(u))).toEqual([]);
  });

  it("downloads another file when it is clicked, and not before", async () => {
    serve({ user: "ann", kbs: kbs(true) }, site);
    const saves: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saves.push(`${this.download} ${this.href}`); });
    try {
      await open();
      await until(() => document.querySelector(".prose .opens"), "the file to be offered");
      await act(async () => document.querySelector<HTMLElement>('.prose [data-file$=".pdf"]')!.click());
      await until(() => saves.length, "the download");
      expect(saves[0]).toMatch(/^plan\.pdf blob:/);
    } finally {
      click.mockRestore();
    }
  });

  it("keeps the page's language on what comes from it, and the interface's on its own words", async () => {
    const before = answer;
    answer = (path) => (path.includes("missing") ? { status: 404, body: { error: { code: "not_found", message: "no such file" } } } : before(path));
    const text = "---\ntitle: Gardening\nlang: ja\n---\n\n![A bed](../img/bed.png) <span lang=\"ko\">![정원](small.png)</span> [the plan](../files/畑のmissing.pdf)\n";
    serve({ user: "ann", kbs: kbs(true) }, (path, init) => {
      const said = site(path, init);
      return path.endsWith("/pages") ? { body: JSON.parse(JSON.stringify((said as { body: unknown }).body).replaceAll(JSON.stringify(CONTENT), JSON.stringify(text))) } : said;
    });
    await open();
    await until(() => shown().length === 2 && document.querySelector(".prose .opens[data-file$='.pdf']"), "the pictures and the file");
    for (const [i, name, lang] of [[0, "A bed", "ja"], [1, "정원", "ko"]] as const) {
      await act(async () => shown()[i].click());
      const viewer = document.querySelector<HTMLElement>(".viewer")!;
      expect([viewer.getAttribute("aria-label"), viewer.lang, viewer.querySelector("img")!.alt]).toEqual([name, lang, name]);
      expect([...viewer.querySelectorAll("button")].map((b) => [b.textContent, b.closest<HTMLElement>("[lang]")!.lang])).toEqual([["Download", "en"], ["Close", "en"]]);
      await act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    }
    await act(async () => document.querySelector<HTMLElement>('.prose [data-file$=".pdf"]')!.click());
    await until(() => document.querySelector(".notice [lang]"), "the notice");
    const notice = document.querySelector(".notice")!;
    expect(notice.textContent).toContain("畑のmissing.pdf: This file is not in the KB.");
    expect(notice.querySelector<HTMLElement>("[lang]")).toMatchObject({ lang: "ja", textContent: "畑のmissing.pdf" });
  });

  it("shows the names as ever, and asks for nothing, where files are not served", async () => {
    for (const attachments of [false, undefined]) {
      serve({ user: "ann", kbs: kbs(attachments) }, site);
      await open();
      await until(() => document.querySelector(".prose .wl-file") && !document.querySelector(".prose [data-file]"), "plain names");
      expect(shown()).toEqual([]);
      expect(fileRequests()).toEqual([]);
      await stop();
    }
  });

  it("without a connection shows what was shown before; a sign-out removes it", async () => {
    serve({ user: "ann", kbs: kbs(true) }, site);
    await open();
    await until(() => shown().length === 3, "the pictures");
    await until(async () => (await disk.fileOwners()).has("id-alpha"), "a copy");
    await stop();
    serve({ user: "ann", kbs: kbs(true) }, () => "offline");
    await open();
    await until(() => shown().length === 3, "the pictures, offline");
    await stop();
    serve({ user: "ann", kbs: kbs(true) }, site);
    window.confirm = () => true;
    await start("#/settings");
    await until(() => /Sign out/.test(text()), "the settings");
    await click(/^Sign out/);
    await until(async () => (await disk.fileOwners()).size === 0 && stored().connections.length === 0, "nothing left");
  });

  it("a KB that is taken from this person while the app is open goes, with its pictures", async () => {
    let list = kbs(true);
    let may = true;
    serve({ user: "ann" }, (path, init) => {
      if (path === "/api/kbs") return { body: { kbs: list } };
      if (!may && path.startsWith("/api/kbs/alpha/")) return { status: 404, body: { error: { code: "unknown_kb", message: "x" } } };
      return site(path, init);
    });
    await open();
    await until(() => shown().length === 3, "the pictures");
    await until(async () => (await disk.fileOwners()).size === 1, "a copy");
    [list, may] = [[], false];
    await act(async () => document.querySelector<HTMLElement>(".nav [class*=sync]")!.click());
    await until(async () => stored().connections.length === 0 && (await disk.fileOwners()).size === 0, "the copy to go");
    expect(await store.loadPages("id-alpha")).toEqual([]);
  });

  it("leaves the name where there is no picture, and offers to try again where there may be", async () => {
    answer = (path) => (path.includes("small") ? { status: 404, body: { error: { code: "not_found", message: "x" } } } : { status: 500, body: { error: { code: "x", message: "x" } } });
    serve({ user: "ann", kbs: kbs(true) }, site);
    await open();
    await until(() => document.querySelectorAll(".prose .failed").length === 2, "the failure");
    expect(document.querySelector(".prose")!.textContent).toContain("small.png");
    answer = () => png;
    await act(async () => document.querySelector<HTMLElement>(".prose .failed")!.click());
    await until(() => shown().length === 1, "the picture");
  });

  it("asks for no picture on the home screen, in search or for the pages it only syncs", async () => {
    serve({ user: "ann", kbs: kbs(true) }, site);
    await start("#/");
    await until(() => text().includes("Gardening"), "the home screen");
    await new Promise((r) => setTimeout(r, 200));
    expect(fileRequests()).toEqual([]);
  });
});
