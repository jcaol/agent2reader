import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { clearConnection, loadLayout, saveLayout } from "../src/lib/db";
import { KbIndex } from "../src/lib/kb";
import { mapHref } from "../src/lib/links";
import { buildMap, findBridges, findGaps, placeClusters, SLOTS, summarizeClusters, wantedTopics } from "../src/lib/map";
import { computeLayout } from "../src/lib/map-layout";
import { digestLead, renderMarkdown, summaryOf } from "../src/lib/markdown";
import { DEFAULT_SETTINGS, loadSettings } from "../src/lib/settings";
import type { Catalog, CatalogPage } from "../src/lib/types";
import { parseRoute } from "../src/ui/router";
import { catalog } from "./fixtures";

const page = (path: string, fields: Partial<CatalogPage> = {}): CatalogPage => ({
  path, title: path, date: "", tags: [], kind: "concept", trust: "derived", source: "",
  original_link: "", etag: "e", size: 1, modified: null, links: [], ghosts: [], ...fields,
});

/**
 * Three subjects of ten pages each, every page linking to the next three of its own
 * subject. Page 0 of each subject is an article. One page (3) also links into the two
 * other subjects; subjects 0 and 1 share one more link; 1 and 2 share none.
 */
function threeSubjects(): Catalog {
  const pages: CatalogPage[] = [];
  for (let g = 0; g < 3; g++) {
    for (let k = 0; k < 10; k++) {
      const links = [1, 2, 3].map((d) => g * 10 + ((k + d) % 10));
      pages.push(page(`wiki/concepts/g${g}-${k}.md`, {
        title: k === 0 ? `Article ${g}` : `Subject ${g} page ${k}`,
        kind: k === 0 ? "article" : "concept", links,
        ghosts: g === 0 && k < 3 ? ["Missing Topic"] : k === 5 ? ["Mentioned Once " + g] : [],
      }));
    }
  }
  pages[3].links.push(12, 13, 22, 23);
  pages[4].links.push(14);
  pages.push(page("wiki/index.md", { title: "Index", kind: "meta", links: pages.map((_, i) => i) }));
  pages.push(page("wiki/concepts/alone.md", { title: "Alone" }));
  pages.push(page("raw/source.md", { title: "Source", kind: "raw", links: [0] }));
  return { api: 1, kb: "notes", version: "v1", generated_at: "", pages, targets: {} };
}

function laidOut() {
  const kb = new KbIndex(threeSubjects());
  const model = buildMap(kb);
  const layout = computeLayout({ n: model.pages.length, edges: model.edges, init: null });
  const clustering = summarizeClusters(model, kb, layout.l1, layout.l2);
  return { kb, model, layout, clustering };
}

describe("map model", () => {
  it("holds the compiled pages that have links, and nothing else", () => {
    const kb = new KbIndex(threeSubjects());
    const model = buildMap(kb);
    expect(model.pages).toHaveLength(30);
    expect(model.orphans.map((i) => kb.pages[i].title)).toEqual(["Alone"]);
    const index = kb.byPath.get("wiki/index.md")!;
    expect(model.nodeOf[index]).toBe(-1); // the index links to everything: it would glue the map into one ball
    expect(model.nodeOf[kb.byPath.get("raw/source.md")!]).toBe(-1);
  });
  it("counts a link once whichever way it points, and marks mutual links", () => {
    const kb = new KbIndex(catalog());
    const model = buildMap(kb);
    // Redis Cluster <-> Hash Slots link each other; Redis Cluster -> Gardening is one-way.
    const triples = Array.from({ length: model.edges.length / 3 }, (_, e) => [...model.edges.slice(3 * e, 3 * e + 3)]);
    const titles = triples.map(([a, b, w]) => [kb.pages[model.pages[a]].title, kb.pages[model.pages[b]].title, w]);
    expect(titles).toContainEqual(["Redis Cluster", "Hash Slots", 2]);
    expect(titles).toContainEqual(["Redis Cluster", "Gardening", 1]);
    expect(titles).toHaveLength(2);
  });
});

describe("layout and clusters", () => {
  it("finds the subjects and puts every page somewhere", () => {
    const { model, layout, clustering } = laidOut();
    expect(clustering.clusters.map((c) => c.nodes.length)).toEqual([10, 10, 10]);
    expect([...layout.xy].every(Number.isFinite)).toBe(true);
    for (const cluster of clustering.clusters) {
      const subjects = new Set(cluster.nodes.map((n) => Math.floor(model.pages[n] / 10)));
      expect(subjects.size).toBe(1);
    }
  });
  it("draws the same map every time", () => {
    const a = laidOut().layout;
    const b = laidOut().layout;
    expect([...a.xy]).toEqual([...b.xy]);
    expect([...a.l1]).toEqual([...b.l1]);
  });
  it("keeps pages where they were when laid out again", () => {
    const { model, layout } = laidOut();
    const again = computeLayout({ n: model.pages.length, edges: model.edges, init: layout.xy });
    let moved = 0;
    let span = 0;
    for (let i = 0; i < layout.xy.length; i++) {
      moved = Math.max(moved, Math.abs(again.xy[i] - layout.xy[i]));
      span = Math.max(span, Math.abs(layout.xy[i]));
    }
    expect(moved).toBeLessThan(span * 0.5);
  });
  it("names a cluster after a concept, not after an article or a file name", () => {
    const { clustering } = laidOut();
    for (const cluster of clustering.clusters) expect(cluster.label).toMatch(/^Subject \d page \d$/);
    const kb = new KbIndex(threeSubjects());
    kb.pages.forEach((p) => {
      if (p.kind === "concept") p.title = `20260101-${p.title.replace(/ /g, "-")}-ab12cd34`;
    });
    const model = buildMap(kb);
    const layout = computeLayout({ n: model.pages.length, edges: model.edges, init: null });
    const named = summarizeClusters(model, kb, layout.l1, layout.l2).clusters.map((c) => c.label);
    expect(named.every((label) => label.startsWith("Article"))).toBe(true);
  });
  it("gives a cluster the colour it had before", () => {
    const { kb, model, layout, clustering } = laidOut();
    expect(clustering.clusters.map((c) => c.slot).sort()).toEqual([0, 1, 2]);
    const previous = { [clustering.clusters[2].key]: 5, [clustering.clusters[0].key]: 1 };
    const again = summarizeClusters(model, kb, layout.l1, layout.l2, previous);
    expect(again.clusters[2].slot).toBe(5);
    expect(again.clusters[0].slot).toBe(1);
    expect(again.clusters[1].slot).toBe(0);
    expect(again.clusters.every((c) => c.slot < SLOTS)).toBe(true);
  });
  it("places each cluster at the middle of its pages", () => {
    const { layout, clustering } = laidOut();
    placeClusters(clustering, layout.xy);
    const [a, b] = clustering.clusters;
    expect(a.r).toBeGreaterThan(0);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(Math.max(a.r, b.r));
  });
});

describe("ideas from the map", () => {
  it("finds the page that sits between subjects", () => {
    const { kb, model, clustering } = laidOut();
    const bridges = findBridges(model, clustering, null);
    expect(kb.pages[model.pages[bridges[0].node]].path).toBe("wiki/concepts/g0-3.md");
    expect(bridges[0].spans).toHaveLength(2);
    const scoped = findBridges(model, clustering, clustering.clusters[clustering.of[model.nodeOf[13]]].nodes);
    expect(scoped).toEqual([]); // pages 12 and 13 each have one link out: not a bridge
  });
  it("points at subjects that are large and barely linked", () => {
    const { model, clustering } = laidOut();
    const gaps = findGaps(model, clustering);
    const subject = (c: number) => Math.floor(model.pages[clustering.clusters[c].nodes[0]] / 10);
    expect([subject(gaps[0].a), subject(gaps[0].b)].sort()).toEqual([1, 2]);
    expect(gaps[0].links).toBe(0);
    expect(gaps[0].expected).toBeGreaterThan(gaps[0].links);
  });
  it("lists topics mentioned more than once that have no page", () => {
    const { kb, model, clustering } = laidOut();
    expect(wantedTopics(model, kb, null)).toEqual([["Missing Topic", 3]]);
    const other = clustering.clusters.find((c) => !c.nodes.includes(model.nodeOf[0]))!;
    expect(wantedTopics(model, kb, other.nodes)).toEqual([]);
  });
});

describe("map addresses and stored layout", () => {
  it("round-trips a cluster, a sub-topic and a page through the address", () => {
    const href = mapHref({ c: "wiki/concepts/雜湊 槽.md", s: "wiki/a&b.md", n: "wiki/x?.md" });
    const route = parseRoute(href);
    expect(route.name).toBe("map");
    expect(route.query.get("c")).toBe("wiki/concepts/雜湊 槽.md");
    expect(route.query.get("s")).toBe("wiki/a&b.md");
    expect(route.query.get("n")).toBe("wiki/x?.md");
    expect(mapHref()).toBe("#/map");
  });
  it("keeps a layout per connection and forgets it with the connection", async () => {
    const layout = {
      connId: "c1", version: "v1", paths: ["a", "b"], xy: new Float32Array([1, 2, 3, 4]),
      l1: new Int32Array([0, 0]), l2: new Int32Array([0, 1]), slots: { a: 0 },
    };
    await saveLayout(layout);
    const kept = await loadLayout("c1");
    expect(kept?.paths).toEqual(["a", "b"]);
    expect([...kept!.xy]).toEqual([1, 2, 3, 4]);
    await clearConnection("c1");
    expect(await loadLayout("c1")).toBeUndefined();
  });
});

describe("list summaries", () => {
  it("steps over the source line, the title and labels", () => {
    const article = "---\ntitle: A\n---\n\n> 來源:[site](https://example.org/a) · 2026-01-02\n\n# A Title\n\n第一段講重點。**粗體**同 [[Hash Slots|槽]]。\n\n## 背景\n\n第二段。\n";
    expect(summaryOf(article)).toBe("第一段講重點。粗體同 槽。");
    expect(summaryOf("---\ntitle: C\n---\n\n**Definition**\n\nA concept is a thing.\n\n**Key Points**\n- one\n")).toBe("A concept is a thing.");
    expect(summaryOf("# Digest\n\n## Headline\n\nQuiet week.\n\n## Top entities\n- a\n")).toBe("Quiet week.");
  });
  it("reads a page that opens with a list or a table", () => {
    expect(summaryOf("# T\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- first point\n- second point\n\nLater.\n")).toBe("first point second point");
    expect(summaryOf("# T\n\n```bash\nrm -rf /\n```\n\nReal text.\n")).toBe("Real text.");
  });
  it("cuts long openings and copes with pages that have nothing to show", () => {
    expect(summaryOf(`# T\n\n${"長".repeat(500)}\n`, 50)).toHaveLength(51);
    expect(summaryOf("# Only a title\n")).toBe("");
    expect(summaryOf("")).toBe("");
  });
});

describe("digest lead", () => {
  const digest = [
    "---", "title: D", "---", "", "# KB Digest — Week 1", "", "## Headline", "", "One line.", "",
    "## What dominated", "", "A paragraph about [[Hash Slots]].", "", "Another paragraph.", "",
    "## Top entities", "", "- [[A]] — 3", "- [[B]] — 2", "", "## Follow-ups", "", "- do this", "",
  ].join("\n");
  it("keeps the narrative and stops at the first list section, whatever it is called", () => {
    const { lead, more } = digestLead(digest);
    expect(lead).toContain("## Headline");
    expect(lead).toContain("Another paragraph.");
    expect(lead).not.toContain("Top entities");
    expect(lead).not.toContain("# KB Digest");
    expect(more).toBe(true);
    const localized = digest.replace("## Top entities", "## 重點實體").replace("## Headline", "## 頭條");
    expect(digestLead(localized).lead).not.toContain("重點實體");
  });
  it("shows something even when the digest is only lists, and says when nothing is left out", () => {
    const { lead, more } = digestLead("# D\n\n## Entities\n\n- a\n- b\n\n## More\n\n- c\n");
    expect(lead).toContain("- a");
    expect(lead).not.toContain("- c");
    expect(more).toBe(true);
    expect(digestLead("# D\n\n## Headline\n\nAll there is.\n")).toEqual({ lead: "## Headline\n\nAll there is.", more: false });
  });
  it("stops before a digest runs long", () => {
    const long = `# D\n\n## One\n\n${"字".repeat(2000)}\n\n## Two\n\n${"字".repeat(2000)}\n`;
    expect(digestLead(long).lead).not.toContain("## Two");
  });
});

describe("links written as file names", () => {
  const kb = new KbIndex(catalog());
  const options = { resolve: (raw: string) => (raw.startsWith("20260102") ? kb.pages[2] : kb.resolve(raw)), images: true };
  it("show the page's title, unless the writer gave an alias", () => {
    expect(renderMarkdown("See [[20260102-redis-cluster-ab12cd34]].", options).html).toContain(">Redis Cluster</a>");
    expect(renderMarkdown("See [[20260102-redis-cluster-ab12cd34|that post]].", options).html).toContain(">that post</a>");
    expect(renderMarkdown("See [[Hash Slots]].", options).html).toContain(">Hash Slots</a>");
  });
});

describe("settings", () => {
  beforeEach(() => localStorage.clear());
  it("starts light, and moves an untouched old default to light once", () => {
    expect(DEFAULT_SETTINGS.theme).toBe("light");
    expect(loadSettings().theme).toBe("light");
    localStorage.setItem("agent2reader.settings.v1", JSON.stringify({ theme: "auto", fontSize: 19 }));
    expect(loadSettings()).toMatchObject({ theme: "light", fontSize: 19, v: 3 });
  });
  it("keeps a choice made after that, including following the system", () => {
    localStorage.setItem("agent2reader.settings.v1", JSON.stringify({ theme: "auto", v: 2 }));
    expect(loadSettings().theme).toBe("auto");
    localStorage.setItem("agent2reader.settings.v1", JSON.stringify({ theme: "dark" }));
    expect(loadSettings().theme).toBe("dark");
  });
});
