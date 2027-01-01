import { describe, expect, it } from "vitest";
import { currentEntityStats, datedArticles, entitiesOf, entityStats, lastMonths, ringOf, risers, tagMonths } from "../src/lib/insights";
import type { CatalogPage, PagePayload } from "../src/lib/types";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 18);
const ago = (days: number) => new Date(NOW - days * DAY).toISOString().slice(0, 10);
const page = (path: string, fields: Partial<CatalogPage> = {}): CatalogPage => ({
  path, title: path, date: "", tags: [], kind: "article", trust: "source", source: "",
  original_link: "", etag: "e", size: 1, modified: null, links: [], ghosts: [], ...fields,
});
const body = (entities: string[]) => `---\ntitle: x\nentities:\n${entities.map((e) => `- ${e}`).join("\n")}\n---\ntext\n`;

describe("trends", () => {
  it("counts tags per month, busiest first, without housekeeping tags", () => {
    const months = lastMonths(3, NOW);
    expect(months).toEqual(["2026-09", "2026-10", "2026-11"]);
    const items = datedArticles([
      page("a", { date: "2026-11-02", tags: ["agents", "output"] }),
      page("b", { date: "2026-11-05", tags: ["Agents", "rust"] }),
      page("c", { date: "2026-09-10", tags: ["rust"] }),
      page("d", { date: "2025-01-01", tags: ["old"] }),
      page("e", { kind: "concept", date: "2026-11-01", tags: ["agents"] }),
    ]);
    expect(tagMonths(items, months, 5)).toEqual([
      { key: "agents", counts: [0, 0, 2], total: 2 },
      { key: "rust", counts: [1, 0, 1], total: 2 },
    ]);
  });

  it("rising: recent mentions above the earlier pace, at least two", () => {
    const ev = (key: string, ...days: number[]) => days.map((d) => ({ key, time: NOW - d * DAY }));
    const list = risers([...ev("new", 1, 5, 9), ...ev("steady", 3, 40, 70, 100), ...ev("once", 2), ...ev("old", 50, 60)], NOW);
    expect(list.map((r) => r.key)).toEqual(["new"]);
    expect(list[0]).toMatchObject({ recent: 3, before: 0 });
  });
});

describe("tool radar", () => {
  it("reads entities from frontmatter, ignoring junk", () => {
    expect(entitiesOf(body(["Claude Code", "FFmpeg"]))).toEqual(["Claude Code", "FFmpeg"]);
    expect(entitiesOf("---\nentities: [A1, 3, {x: 1}]\n---\n")).toEqual(["A1"]);
    expect(entitiesOf("---\ntitle: [broken\n---\n")).toEqual([]);
    expect(entitiesOf("no frontmatter")).toEqual([]);
  });

  it("puts each entity on a ring", () => {
    expect(ringOf({ first: NOW - 10 * DAY, last: NOW, total: 2, last30: 2 }, NOW)).toBe("rising");
    expect(ringOf({ first: NOW - 400 * DAY, last: NOW, total: 9, last30: 3 }, NOW)).toBe("hot");
    expect(ringOf({ first: NOW - 400 * DAY, last: NOW - 100 * DAY, total: 9, last30: 0 }, NOW)).toBe("fading");
    expect(ringOf({ first: NOW - 400 * DAY, last: NOW - 20 * DAY, total: 5, last30: 1 }, NOW)).toBe("steady");
  });

  it("answers again without computing until the KB, its pages or the hour changes", () => {
    const pages = [page("a", { date: ago(1) }), page("b", { date: ago(2) })];
    const contents = new Map([["a", { path: "a", etag: "e", content: body(["Redis"]) }], ["b", { path: "b", etag: "e", content: body(["Redis"]) }]]);
    const first = currentEntityStats(pages, contents, 1, NOW);
    expect(currentEntityStats(pages, contents, 1, NOW + 1000)).toBe(first);
    expect(currentEntityStats(pages, contents, 2, NOW)).not.toBe(first);
    expect(currentEntityStats(pages, new Map(contents), 2, NOW)).toEqual(first);
    expect(currentEntityStats(pages, contents, 2, NOW + 2 * 3_600_000)).toEqual(first);
  });

  it("parses a page once, however often the radar is drawn, and again when it changed", () => {
    let reads = 0;
    const counted = (path: string, text: string): PagePayload => ({
      path, etag: "e",
      get content() {
        reads++;
        return text;
      },
    });
    const pages = [page("a", { date: ago(1) }), page("b", { date: ago(2) })];
    const contents = new Map([["a", counted("a", body(["Redis"]))], ["b", counted("b", body(["Redis"]))]]);
    expect(entityStats(pages, contents, NOW).map((s) => [s.name, s.total])).toEqual([["Redis", 2]]);
    entityStats(pages, contents, NOW);
    expect(reads).toBe(2);
    contents.set("a", counted("a", body(["Redis", "Rust"])));
    contents.set("b", counted("b", body(["Rust"])));
    expect(entityStats(pages, contents, NOW).map((s) => [s.name, s.total])).toEqual([["Rust", 2]]);
  });

  it("merges spellings, counts per article, keeps the commonest spelling", () => {
    const pages = [
      page("a", { date: ago(3) }), page("b", { date: ago(20) }), page("c", { date: ago(200) }), page("d", { date: ago(1) }),
    ];
    const contents = new Map<string, PagePayload>([
      ["a", { path: "a", etag: "", content: body(["Claude Code", "FFmpeg", "FFmpeg"]) }],
      ["b", { path: "b", etag: "", content: body(["claude code", "WhisperX"]) }],
      ["c", { path: "c", etag: "", content: body(["Claude Code", "WhisperX"]) }],
      // "d" has no body on the device yet: skipped.
    ]);
    const stats = entityStats(pages, contents, NOW);
    expect(stats.map((s) => [s.name, s.total, s.last30, s.ring])).toEqual([
      ["Claude Code", 3, 2, "steady"],
      ["WhisperX", 2, 1, "steady"],
    ]);
    expect(stats[0].articles).toEqual([0, 1, 2]);
    expect(stats[0].monthly.reduce((a, b) => a + b, 0)).toBe(3);
  });
});
