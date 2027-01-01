import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { KbIndex } from "../src/lib/kb";
import { buildMap, inWindow, lastDays, monthStarts, pageTime, shortestPath } from "../src/lib/map";
import { locate, marksToMarkdown, type Mark, paintMarks, plainText, selectionQuote } from "../src/lib/marks";
import type { Catalog, CatalogPage } from "../src/lib/types";
import { freshPaths, markAllSeen, nextVisit, VISIT_GAP_MS } from "../src/lib/visits";

const page = (path: string, fields: Partial<CatalogPage> = {}): CatalogPage => ({
  path, title: path, date: "", tags: [], kind: "concept", trust: "derived", source: "",
  original_link: "", etag: "e", size: 1, modified: null, links: [], ghosts: [], ...fields,
});
const kbOf = (pages: CatalogPage[]) =>
  new KbIndex({ api: 1, kb: "notes", version: "v", generated_at: "", pages, targets: {} } as Catalog);

describe("new since last visit", () => {
  it("counts nothing on the first visit, then pages that arrived between visits", () => {
    let v = nextVisit(undefined, "c", ["a", "b"], 0);
    expect(freshPaths(v).size).toBe(0);
    // Same visit: a page arriving now is new against this visit's baseline.
    v = nextVisit(v, "c", ["a", "b", "c"], 60_000);
    expect([...freshPaths(v)]).toEqual(["c"]);
    // Next visit: what the device saw last time is the baseline.
    v = nextVisit(v, "c", ["a", "b", "c", "d"], 60_000 + VISIT_GAP_MS + 1);
    expect([...freshPaths(v)]).toEqual(["d"]);
    expect(freshPaths(markAllSeen(v, 1e9)).size).toBe(0);
  });
});

describe("paths between pages", () => {
  it("goes around a hub when a specific route is about as short", () => {
    // 0 - 1 - 2 - 3 (a chain), and a hub 4 linked to 0, 3 and a hundred others.
    const pages = Array.from({ length: 105 }, (_, i) => page(`p${i}`));
    const link = (a: number, b: number) => pages[a].links.push(b);
    link(0, 1); link(1, 2); link(2, 3);
    link(4, 0); link(4, 3);
    for (let i = 5; i < 105; i++) { link(4, i); link(i, 4); }
    const kb = kbOf(pages);
    const model = buildMap(kb);
    const node = (p: string) => model.nodeOf[kb.byPath.get(p)!];
    const path = shortestPath(model, node("p0"), node("p3"))!.map((n) => kb.pages[model.pages[n]].path);
    expect(path).toEqual(["p0", "p1", "p2", "p3"]);
    expect(shortestPath(model, node("p0"), node("p0"))).toEqual([node("p0")]);
  });

  it("says null when two pages are not connected", () => {
    const pages = [page("a", { links: [1] }), page("b"), page("c", { links: [3] }), page("d")];
    const kb = kbOf(pages);
    const model = buildMap(kb);
    expect(shortestPath(model, model.nodeOf[0], model.nodeOf[2])).toBeNull();
  });
});

describe("time on the map", () => {
  it("reads the date, falls back to the last change, filters a window", () => {
    expect(pageTime({ date: "2026-11-01", modified: null })).toBe(Date.UTC(2026, 10, 1));
    expect(pageTime({ date: "", modified: "2026-10-02T00:00:00Z" })).toBe(Date.UTC(2026, 9, 2));
    expect(pageTime({ date: "", modified: null })).toBeNull();
    const now = Date.UTC(2026, 10, 18);
    expect(inWindow(Date.UTC(2026, 10, 15), lastDays(7, now))).toBe(true);
    expect(inWindow(Date.UTC(2026, 10, 1), lastDays(7, now))).toBe(false);
    expect(inWindow(null, lastDays(7, now))).toBe(false);
    expect(inWindow(null, null)).toBe(true);
    expect(monthStarts(Date.UTC(2026, 9, 20), Date.UTC(2026, 11, 3))).toEqual([
      Date.UTC(2026, 9, 1), Date.UTC(2026, 10, 1), Date.UTC(2026, 11, 1), Date.UTC(2027, 0, 1),
    ]);
  });
});

describe("highlights", () => {
  const mark = (fields: Partial<Mark>): Mark => ({
    id: "m", connId: "c", path: "wiki/a.md", title: "A", quote: "", prefix: "", suffix: "", note: "", createdAt: 0, ...fields,
  });

  it("picks the occurrence whose context matches", () => {
    const text = "the cat sat. later the cat ran.";
    expect(locate(text, { quote: "the cat", prefix: "later ", suffix: " ran" })).toEqual([19, 26]);
    expect(locate(text, { quote: "a dog", prefix: "", suffix: "" })).toBeNull();
  });

  it("captures a selection across elements and paints it back", () => {
    document.body.innerHTML = `<div id="r"><p>Alpha  beta <em>gamma</em> delta.</p><p>Epsilon</p></div>`;
    const root = document.getElementById("r")!;
    const range = document.createRange();
    const em = root.querySelector("em")!.firstChild!;
    range.setStart(root.querySelector("p")!.firstChild!, 7); // after "Alpha  " -> "beta"
    range.setEnd(em, 3); // "gam"
    const q = selectionQuote(root, range)!;
    expect(q.quote).toBe("beta gam");
    expect(plainText(root)).toContain("Alpha beta gamma");
    const found = paintMarks(root, [mark({ id: "x", ...q })]);
    expect(found.has("x")).toBe(true);
    expect([...root.querySelectorAll("mark.hl")].map((m) => m.textContent).join("")).toBe("beta gam");
  });

  it("exports Markdown grouped by page", () => {
    const md = marksToMarkdown("notes", [mark({ quote: "a  passage", note: "why it matters" })]);
    expect(md).toContain("## [[wiki/a|A]]");
    expect(md).toContain("> a passage");
    expect(md).toContain("why it matters");
  });
});
