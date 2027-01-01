import type { Catalog, CatalogPage, PagePayload } from "../src/lib/types";

const page = (path: string, fields: Partial<CatalogPage> = {}): CatalogPage => ({
  path, title: path, date: "", tags: [], kind: "article", trust: "source", source: "",
  original_link: "", etag: `e-${path}`, size: 10, modified: null, links: [], ghosts: [], ...fields,
});

/** A small KB. Positions: 0 output, 1 raw, 2 redis article, 3 concept, 4 gardening, 5 index. */
export function catalog(): Catalog {
  return {
    api: 1, kb: "notes", version: "v1", generated_at: "",
    pages: [
      page("outputs/20260105-what-is-redis.md", { title: "What is Redis", kind: "query_output", trust: "derived", links: [2] }),
      page("raw/20260101-a.md", { title: "A (source)", kind: "raw" }),
      page("wiki/20260102-redis-cluster.md", {
        title: "Redis Cluster", date: "2026-01-02", tags: ["db"], source: "kbs/notes/raw/20260101-a.md",
        links: [3, 4], ghosts: ["Nonexistent Page"],
      }),
      page("wiki/concepts/hash-slots.md", { title: "Hash Slots", kind: "concept", trust: "derived", links: [2] }),
      page("wiki/gardening.md", { title: "Gardening", date: "2026-01-03", tags: ["misc"] }),
      page("wiki/index.md", { title: "Index", kind: "meta", trust: "meta" }),
    ],
    targets: { "Hash Slots": 3, "concepts/hash-slots": 3, Gardening: 4, gardening: 4, "Redis Cluster": 2 },
  };
}

/** What the model has always been told when the interface, or the answer, is the Chinese of Hong Kong. */
export const HONG_KONG =
  "Always answer in Traditional Chinese as written in Hong Kong (繁體中文), whatever the language of the question or of the pages. Keep technical terms, product names and quoted titles in their original form where that is clearer.";

export function bodies(): Map<string, PagePayload> {
  const make =(path: string, content: string): [string, PagePayload] => [path, { path, etag: `e-${path}`, content }];
  return new Map([
    make("wiki/20260102-redis-cluster.md", "---\ntitle: Redis Cluster\n---\n\n# Redis Cluster\n\nRedis Cluster shards keys with hash slots. 叢集用雜湊槽分片。\n"),
    make("wiki/concepts/hash-slots.md", "---\ntitle: Hash Slots\n---\n\nHash slots are used by Redis Cluster. Redis again.\n"),
    make("wiki/gardening.md", "---\ntitle: Gardening\n---\n\nTomatoes like sun.\n"),
    make("outputs/20260105-what-is-redis.md", "Redis is a data store.\n"),
  ]);
}
