import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Gateway } from "../src/lib/api";
import * as store from "../src/lib/db";
import { BATCH, planSync, sync } from "../src/lib/sync";
import type { Catalog, PagePayload } from "../src/lib/types";
import { catalog } from "./fixtures";

/** A gateway double holding a catalogue and page bodies, counting what is asked of it. */
function fakeGateway(cat: Catalog, opts: { deferAfter?: number } = {}) {
  const calls = { catalog: 0, pages: [] as string[][] };
  const gw = {
    async catalog(known?: string) {
      calls.catalog++;
      return known === cat.version ? null : cat;
    },
    async pages(paths: string[]) {
      calls.pages.push(paths);
      const listed = new Map(cat.pages.map((p) => [p.path, p]));
      const take = opts.deferAfter ?? paths.length;
      const pages: PagePayload[] = [];
      const missing: string[] = [];
      for (const path of paths.slice(0, take)) {
        const p = listed.get(path);
        if (p) pages.push({ path, etag: p.etag, content: `body of ${path}` });
        else missing.push(path);
      }
      return { pages, missing, deferred: paths.slice(take) };
    },
  };
  return { gw: gw as unknown as Gateway, calls };
}

let conn = 0;
const nextConn = () => `conn-${++conn}`;

describe("planSync", () => {
  it("fetches new and changed wiki/outputs pages, never raw unless already held", () => {
    const have = new Map([
      ["wiki/gardening.md", "e-wiki/gardening.md"], // unchanged
      ["wiki/20260102-redis-cluster.md", "old"], // changed
      ["wiki/deleted.md", "x"], // gone from the KB
    ]);
    const plan = planSync(catalog(), have);
    expect(plan.fetch.sort()).toEqual([
      "outputs/20260105-what-is-redis.md", "wiki/20260102-redis-cluster.md", "wiki/concepts/hash-slots.md", "wiki/index.md",
    ]);
    expect(plan.remove).toEqual(["wiki/deleted.md"]);
  });
  it("refreshes a raw page only when the device holds a stale copy", () => {
    expect(planSync(catalog(), new Map([["raw/20260101-a.md", "stale"]])).fetch).toContain("raw/20260101-a.md");
    expect(planSync(catalog(), new Map([["raw/20260101-a.md", "e-raw/20260101-a.md"]])).fetch).not.toContain("raw/20260101-a.md");
  });
});

describe("sync", () => {
  let id: string;
  beforeEach(() => {
    id = nextConn();
  });

  it("downloads everything once, then nothing when the catalogue is unchanged", async () => {
    const { gw, calls } = fakeGateway(catalog());
    const contents = new Map<string, PagePayload>();
    const first = await sync(gw, id, contents);
    expect(first.fetched).toBe(5);
    expect(first.upToDate).toBe(false);
    expect(contents.has("raw/20260101-a.md")).toBe(false);
    expect((await store.loadPages(id)).length).toBe(5);

    const second = await sync(gw, id, contents);
    expect(second.upToDate).toBe(true);
    expect(calls.pages).toHaveLength(1);
  });

  it("fetches only what changed and drops what was deleted", async () => {
    const cat = catalog();
    const contents = new Map<string, PagePayload>();
    await sync(fakeGateway(cat).gw, id, contents);

    const next: Catalog = { ...cat, version: "v2", pages: cat.pages.filter((p) => p.path !== "wiki/gardening.md") };
    next.pages = next.pages.map((p) => (p.path === "wiki/index.md" ? { ...p, etag: "changed" } : p));
    const { gw, calls } = fakeGateway(next);
    const result = await sync(gw, id, contents);
    expect(calls.pages).toEqual([["wiki/index.md"]]);
    expect(result.removed).toBe(1);
    expect(contents.has("wiki/gardening.md")).toBe(false);
    expect(contents.get("wiki/index.md")?.etag).toBe("changed");
    expect((await store.loadCatalog(id))?.catalog.version).toBe("v2");
  });

  it("asks again for pages the gateway deferred, and reports progress", async () => {
    const { gw, calls } = fakeGateway(catalog(), { deferAfter: 2 });
    const seen: number[] = [];
    const result = await sync(gw, id, new Map(), { onProgress: (p) => seen.push(p.done) });
    expect(result.fetched).toBe(5);
    expect(calls.pages.map((p) => p.length)).toEqual([5, 3, 1]);
    expect(seen).toEqual([0, 2, 4, 5]);
  });

  it("splits a large download into batches", async () => {
    const cat = catalog();
    cat.pages = Array.from({ length: BATCH + 30 }, (_, i) => ({ ...cat.pages[4], path: `wiki/p${i}.md`, etag: `e${i}` }));
    const { gw, calls } = fakeGateway(cat);
    await sync(gw, id, new Map());
    expect(calls.pages.map((p) => p.length)).toEqual([BATCH, 30]);
  });

  it("resumes an interrupted run without re-downloading finished pages", async () => {
    const cat = catalog();
    const contents = new Map<string, PagePayload>();
    const broken = fakeGateway(cat, { deferAfter: 2 });
    let n = 0;
    const original = broken.gw.pages.bind(broken.gw);
    broken.gw.pages = async (paths: string[]) => {
      if (++n === 2) throw new Error("connection lost");
      return original(paths);
    };
    await expect(sync(broken.gw, id, contents)).rejects.toThrow("connection lost");
    expect(contents.size).toBe(2);
    // The catalogue was not saved, but the two pages were; a restart reloads them.
    const reloaded = new Map((await store.loadPages(id)).map((p) => [p.path, p]));
    const { gw, calls } = fakeGateway(cat);
    await sync(gw, id, reloaded);
    expect(calls.pages[0]).toHaveLength(3);
  });

  it("forgets a connection completely", async () => {
    await sync(fakeGateway(catalog()).gw, id, new Map());
    await store.clearConnection(id);
    expect(await store.loadPages(id)).toEqual([]);
    expect(await store.loadCatalog(id)).toBeUndefined();
  });
});

describe("a request that stalls", () => {
  it("fails as a network error after the time limit instead of hanging the sync", async () => {
    const { Gateway, NetworkError } = await import("../src/lib/api");
    const real = globalThis.fetch;
    // A server that accepts the connection and never answers.
    globalThis.fetch = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      })) as typeof fetch;
    try {
      const gw = new Gateway({ id: "c", url: "https://reader.example.org", kb: "alpha", token: "" } as never, 50);
      const t0 = Date.now();
      const error = await gw.catalog().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(NetworkError);
      expect((error as Error).message).toMatch(/in time/);
      expect(Date.now() - t0).toBeLessThan(30_000); // of the 120 s it would be without a limit of its own
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe("a sync that is stopped", () => {
  it("writes nothing after the stop, not even the batch that was on its way", async () => {
    const id = nextConn();
    const { gw } = fakeGateway(catalog());
    const stop = new AbortController();
    const contents = new Map<string, PagePayload>();
    const answer = gw.pages.bind(gw);
    gw.pages = async (paths: string[]) => {
      const res = await answer(paths);
      stop.abort(); // the reader signs out while the answer is arriving
      return res;
    };
    await expect(sync(gw, id, contents, { signal: stop.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(await store.loadPages(id)).toEqual([]);
    expect(await store.loadCatalog(id)).toBeUndefined();
    expect(contents.size).toBe(0);
  });
});

describe("where the gateway is", () => {
  const base = (href: string) => {
    document.head.innerHTML = `<base href="${href}">`;
  };
  afterEach(() => {
    document.head.innerHTML = "";
  });

  it("is next to the app when no address is given, in a folder too, as for signing in", async () => {
    const { baseUrl, Gateway } = await import("../src/lib/api");
    const { probeSession } = await import("../src/lib/session");
    const asked: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      asked.push(url);
      return new Response('{"kbs":[]}', { headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    try {
      base("https://host.example.org/reader/index.html?x#/p/a");
      await probeSession();
      await new Gateway({ id: "", label: "", url: "", token: "", kb: "" }).allKbs();
      expect(asked).toEqual(["https://host.example.org/reader/api/health", "https://host.example.org/reader/api/kbs"]);
      base("https://host.example.org/");
      expect(baseUrl({ url: "" })).toBe("https://host.example.org");
      expect(baseUrl({ url: "https://kb.example.org/x/" })).toBe("https://kb.example.org/x");
    } finally {
      globalThis.fetch = real;
    }
  });
});
