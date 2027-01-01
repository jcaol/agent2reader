// @vitest-environment node
import { chmodSync, mkdtempSync, mkdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, request, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { kbsFromConfig, parseArgs, parseEnvFile, parseListen } from "../../server/src/config";
import { createGateway } from "../../server/src/http";
import { REQUEST_TIMEOUT_MS } from "../../server/src/s3";
import { extractTargets, resolutionTable, resolve } from "../../server/src/links";
import { PRESETS, detectPreset } from "../../server/src/preset";
import { FolderSource, S3Source } from "../../server/src/source";
import { buildCatalog, buildPage, PageStore, webUrl } from "../../server/src/store";
import { reason } from "../../server/src/reason";
import { type Source, Unconfirmed } from "../../server/src/entry";
import { MAX_LEFT_OUT } from "../../server/src/unread";
import { planSync } from "../../src/lib/sync";

const roots: string[] = [];

function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "reader-"));
  roots.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

const page = (fm: Record<string, string>, body: string) =>
  `---\n${Object.entries(fm).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n${body}\n`;

async function storeFor(root: string, preset: "auto" | "agent2kb" | "llm-wiki" | "obsidian" | "markdown" = "auto") {
  const store = new PageStore({ name: "alpha", source: new FolderSource(root), preset, refreshSeconds: 0 });
  await store.refresh(true);
  return store;
}

function catalogOf(store: PageStore) {
  return JSON.parse(store.catalog().body) as {
    pages: { path: string; title: string; kind: string; links: number[]; ghosts: string[]; date: string; tags: string[] }[];
    targets: Record<string, number>;
  };
}

describe("layout detection and kinds", () => {
  it("tells the layouts apart from the top-level names", () => {
    expect(detectPreset(["wiki/", "raw/", "outputs/", "_meta/"])).toBe("agent2kb");
    expect(detectPreset(["wiki/", "raw/", "CLAUDE.md"])).toBe("llm-wiki");
    expect(detectPreset([".obsidian/", "Notes/", "Inbox.md"])).toBe("obsidian");
    expect(detectPreset(["a.md", "b/"])).toBe("markdown");
  });

  it("agent2kb: source_kind first, then the storage layout", () => {
    const k = PRESETS.agent2kb.kindOf;
    expect(k("wiki/concepts/x.md", {})).toBe("concept");
    expect(k("wiki/x.md", { source_kind: "topic" })).toBe("topic");
    expect(k("outputs/weekly/2026-W44.md", {})).toBe("digest");
    expect(k("outputs/q.md", {})).toBe("query_output");
    expect(k("wiki/index.md", {})).toBe("meta");
    expect(k("CLAUDE.md", {})).toBeNull();
  });

  it("llm-wiki: type, then folder, then article; nothing outside raw/ and wiki/", () => {
    const k = PRESETS["llm-wiki"].kindOf;
    expect(k("wiki/entities/acme.md", {})).toBe("concept");
    expect(k("wiki/notes/x.md", { type: "concept" })).toBe("concept");
    expect(k("wiki/sources/summary-x.md", {})).toBe("article");
    expect(k("wiki/syntheses/y.md", {})).toBe("topic");
    expect(k("wiki/log.md", {})).toBe("meta");
    expect(k("wiki/answers/z.md", { filed_from_query: "why" })).toBe("query_output");
    expect(k("raw/articles/a.md", {})).toBe("raw");
    expect(k("CLAUDE.md", {})).toBeNull();
  });

  it("obsidian hides templates and dot folders; markdown keeps underscores", () => {
    expect(PRESETS.obsidian.hidden("Templates")).toBe(true);
    expect(PRESETS.obsidian.hidden(".trash")).toBe(true);
    expect(PRESETS.markdown.hidden("_inbox")).toBe(false);
    expect(PRESETS.agent2kb.hidden("_meta")).toBe(true);
  });
});

describe("links", () => {
  it("finds wikilinks and Markdown links, not code, attachments or URLs", () => {
    const body = [
      "See [[Alpha]] and [[beta|the beta]] and [[gamma#part]].",
      "![[diagram.png]] [[https://example.org]]",
      "`[[inline code]]`",
      "```\n[[fenced]]\n```",
      "A [relative](../other/delta.md) and [web](https://example.org/x.md) link.",
    ].join("\n");
    expect(extractTargets("notes/sub/page.md", body)).toEqual(["Alpha", "beta", "gamma", "notes/other/delta"]);
  });

  it("resolves by name, path suffix, title, alias and slug; the shallower page wins", () => {
    const table = resolutionTable([
      { path: "wiki/concepts/vector-database.md", title: "Vector Database", aliases: ["VDB"], raw: false },
      { path: "wiki/vector-database.md", title: "An article", aliases: [], raw: false },
      { path: "Projects/Plan.md", title: "Plan", aliases: [], raw: false },
      { path: "raw/articles/src.md", title: "src", aliases: [], raw: true },
    ]);
    expect(resolve("vector-database", table)).toBe("wiki/vector-database.md");
    expect(resolve("concepts/vector-database", table)).toBe("wiki/concepts/vector-database.md");
    expect(resolve("VDB", table)).toBe("wiki/concepts/vector-database.md");
    expect(resolve("plan", table)).toBe("Projects/Plan.md");
    expect(resolve("Projects/Plan", table)).toBe("Projects/Plan.md");
    expect(resolve("src", table)).toBeUndefined();
    expect(resolve("raw/articles/src", table)).toBe("raw/articles/src.md");
  });
});

describe("page store on a folder", () => {
  it("reads an agent2kb KB: pages, kinds and links", async () => {
    const root = tree({
      "wiki/20261001-first-post.md": page({ title: "First post", tags: "[alpha, beta]" }, "Links to [[Redis]] and [[Nowhere]]."),
      "wiki/concepts/redis.md": page({ title: "Redis", source_kind: "concept" }, "Used by [[First post]]."),
      "wiki/index.md": "# Index\n",
      "outputs/weekly/2026-W44.md": page({ title: "Week 44" }, "Digest."),
      "raw/20261001-first-post.md": page({ title: "Raw" }, "[[not a link]]"),
      "_meta/schema.md": "secret admin text",
      "wiki/.hidden/x.md": "hidden",
    });
    const store = await storeFor(root);
    expect(store.presetName).toBe("agent2kb");
    const cat = catalogOf(store);
    const byPath = Object.fromEntries(cat.pages.map((p) => [p.path, p]));
    expect(Object.keys(byPath).sort()).toEqual([
      "outputs/weekly/2026-W44.md",
      "raw/20261001-first-post.md",
      "wiki/20261001-first-post.md",
      "wiki/concepts/redis.md",
      "wiki/index.md",
    ]);
    const first = byPath["wiki/20261001-first-post.md"];
    expect(first.date).toBe("2026-10-01");
    expect(first.tags).toEqual(["alpha", "beta"]);
    expect(first.ghosts).toEqual(["Nowhere"]);
    expect(cat.pages[first.links[0]].path).toBe("wiki/concepts/redis.md");
    expect(byPath["outputs/weekly/2026-W44.md"].kind).toBe("digest");
    expect(byPath["raw/20261001-first-post.md"].links).toEqual([]);
    expect(cat.targets["Redis"]).toBe(cat.pages.findIndex((p) => p.path === "wiki/concepts/redis.md"));
  });

  it("reads a Karpathy-pattern wiki and skips the schema file", async () => {
    const root = tree({
      "CLAUDE.md": "# Schema",
      "raw/articles/a.md": "source text",
      "wiki/index.md": "- [[Acme]]",
      "wiki/entities/acme.md": page({ title: "Acme", type: "entity" }, "Founded by [[Jane Doe]]."),
      "wiki/sources/summary-a.md": page({ title: "Summary of A", type: "source" }, "About [[acme]]."),
    });
    const store = await storeFor(root);
    expect(store.presetName).toBe("llm-wiki");
    const cat = catalogOf(store);
    const kinds = Object.fromEntries(cat.pages.map((p) => [p.path, p.kind]));
    expect(kinds).toEqual({
      "raw/articles/a.md": "raw",
      "wiki/entities/acme.md": "concept",
      "wiki/index.md": "meta",
      "wiki/sources/summary-a.md": "article",
    });
  });

  it("reads an Obsidian vault: notes, aliases, no templates, no symlinks", async () => {
    const root = tree({
      ".obsidian/app.json": "{}",
      "Templates/Daily.md": "{{date}}",
      "Projects/Launch plan.md": page({ aliases: "[launch]", tags: "work" }, "Next: [[Ideas#soon]]"),
      "Ideas.md": "Back to [[launch]].",
    });
    const outside = tree({ "secret.md": "outside the vault" });
    symlinkSync(join(outside, "secret.md"), join(root, "linked.md"));
    const store = await storeFor(root);
    expect(store.presetName).toBe("obsidian");
    const cat = catalogOf(store);
    expect(cat.pages.map((p) => p.path)).toEqual(["Ideas.md", "Projects/Launch plan.md"]);
    expect(cat.pages[0].links).toEqual([1]);
    expect(cat.pages[1].links).toEqual([0]);
    expect(cat.pages[1].title).toBe("Launch plan");
  });

  it("reads only what changed, and drops what was deleted", async () => {
    const root = tree({ "a.md": "one", "b.md": "two" });
    let reads = 0;
    const source = new FolderSource(root);
    const read = source.read.bind(source);
    source.read = (p: string) => {
      reads += 1;
      return read(p);
    };
    const store = new PageStore({ name: "alpha", source, preset: "markdown", refreshSeconds: 0 });
    await store.refresh(true);
    expect(reads).toBe(2);
    const before = store.version;
    writeFileSync(join(root, "a.md"), "one, edited");
    utimesSync(join(root, "a.md"), new Date(), new Date(Date.now() + 5000));
    rmSync(join(root, "b.md"));
    expect(await store.refresh(true)).toBe(true);
    expect(reads).toBe(3);
    expect(store.version).not.toBe(before);
    expect(store.get("b.md")).toBeUndefined();
    expect(await store.refresh(true)).toBe(false);
  });
});

describe("S3 source", () => {
  let server: Server;
  let endpoint = "";
  const seen: { url: string; auth: string }[] = [];
  const objects: Record<string, string> = {
    "notes/wiki/a.md": "# A & B",
    "notes/wiki/b c.md": "# spaced",
    "notes/wiki/img.png": "x",
    "other/wiki/z.md": "not ours",
  };

  beforeAll(async () => {
    server = createServer((req, res) => {
      seen.push({ url: req.url ?? "", auth: String(req.headers.authorization ?? "") });
      const url = new URL(req.url ?? "/", "http://s3");
      if (url.searchParams.get("list-type") === "2") {
        const prefix = url.searchParams.get("prefix") ?? "";
        const keys = Object.keys(objects).filter((k) => k.startsWith(prefix));
        // Two pages of results, to exercise the continuation token.
        const first = !url.searchParams.get("continuation-token");
        const part = first ? keys.slice(0, 2) : keys.slice(2);
        const esc = (s: string) => s.replace(/&/g, "&amp;");
        const xml = `<?xml version="1.0"?><ListBucketResult>${part
          .map((k) => `<Contents><Key>${esc(k)}</Key><Size>${objects[k].length}</Size><ETag>&quot;e-${esc(k)}&quot;</ETag><LastModified>2026-11-01T00:00:00Z</LastModified></Contents>`)
          .join("")}<IsTruncated>${first && keys.length > 2}</IsTruncated><NextContinuationToken>t2</NextContinuationToken></ListBucketResult>`;
        res.writeHead(200, { "content-type": "application/xml" });
        return res.end(xml);
      }
      const key = decodeURIComponent(url.pathname.replace(/^\/bucket\//, ""));
      if (key in objects) return res.end(objects[key]);
      res.writeHead(404);
      res.end("<Error/>");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it("lists under the prefix across pages, signs requests and reads keys with spaces", async () => {
    const s3 = new S3Source({ endpoint, bucket: "bucket", prefix: "notes", accessKeyId: "AKIDEXAMPLE", secretAccessKey: "example-secret" });
    const listed = await s3.list();
    expect(listed.map((e) => e.path).sort()).toEqual(["wiki/a.md", "wiki/b c.md"]);
    expect(listed[0].sig).toMatch(/^e-notes\/wiki\//);
    expect(await s3.read("wiki/b c.md")).toBe("# spaced");
    expect(seen.every((r) => r.auth.startsWith("AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/"))).toBe(true);
    expect(s3.describe()).not.toContain("example-secret");
  });

  it("a KB whose storage refuses stays unavailable between checks", async () => {
    const s3 = new S3Source({ endpoint, bucket: "bucket", prefix: "nothing-here", accessKeyId: "a", secretAccessKey: "b" });
    s3.list = async () => {
      throw new Error("storage answered 403");
    };
    const store = new PageStore({ name: "alpha", source: s3, preset: "agent2kb", refreshSeconds: 60 });
    await expect(store.refresh(true)).rejects.toThrow("403");
    await expect(store.refresh()).rejects.toThrow("403");
  });

  it("reports a refused key by status only", async () => {
    const s3 = new S3Source({ endpoint, bucket: "bucket", prefix: "notes", accessKeyId: "a", secretAccessKey: "b" });
    await expect(s3.read("wiki/missing.md")).rejects.toThrow("storage answered 404");
  });
});

describe("a storage that fails or stalls", () => {
  const servers: Server[] = [];
  afterAll(() => servers.forEach((s) => s.close()));
  const listen = async (server: Server) => {
    servers.push(server);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    return (server.address() as AddressInfo).port;
  };
  const s3At = (port: number, timeoutMs?: number) =>
    new S3Source({ endpoint: `http://127.0.0.1:${port}`, bucket: "b", accessKeyId: "a", secretAccessKey: "s", timeoutMs });

  it("tries a 5xx again, a few times only", async () => {
    let calls = 0;
    let failures = 2;
    const port = await listen(
      createServer((_req, res) => {
        calls += 1;
        res.writeHead(failures-- > 0 ? 503 : 200);
        res.end("text");
      }),
    );
    expect(await s3At(port).read("a.md")).toBe("text");
    expect(calls).toBe(3);
    failures = 100;
    calls = 0;
    await expect(s3At(port).read("a.md")).rejects.toThrow("storage answered 503");
    expect(calls).toBe(3);
  });

  it("a save whose first answer was lost is not reported as 'exists already'", async () => {
    const answers = [500, 412];
    const port = await listen(
      createServer((req, res) => {
        req.resume();
        res.writeHead(answers.shift() ?? 412);
        res.end();
      }),
    );
    await s3At(port).create("answers/a.md", "x");
  });

  it("a write without an answer is looked up before anybody is told it failed", async () => {
    // PUT: "keep" takes the file and is silent, "drop" is only silent, a number is the answer.
    const stored = new Map<string, string>();
    let put: "keep" | "drop" | number = "keep";
    let get: "ok" | "silent" | "odd" = "ok";
    // Silence ends the wait at once: the clock moves when the storage has the request, not before.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const pass = (ms: number) => setImmediate(() => vi.isFakeTimers() && vi.advanceTimersByTime(ms));
    const silence = () => (pass(REQUEST_TIMEOUT_MS), new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", async (req: Request) => {
      if (req.method === "GET") {
        if (get === "silent") return silence();
        if (get === "odd") return new Response("the same page for every address");
        return new Response(stored.get(req.url) ?? "", { status: stored.has(req.url) ? 200 : 404 });
      }
      if (stored.has(req.url)) return new Response("", { status: 412 });
      if (put !== "drop") stored.set(req.url, await req.text());
      if (typeof put !== "number") return silence();
      pass(1000); // the pause before the next try
      return new Response("", { status: put });
    });
    try {
      const s3 = s3At(1);
      await s3.create("kept.md", "one"); // timed out, but it is there
      await s3.create("kept.md", "one"); // 412: the same file
      await expect(s3.create("kept.md", "two")).rejects.toThrow("storage answered 412"); // another one
      put = "drop";
      // Not there, or no telling; the storage may still be at it.
      for (get of ["ok", "silent", "odd"] as const) await expect(s3.create("lost.md", "x")).rejects.toBeInstanceOf(Unconfirmed);
      get = "ok";
      put = 500; // stores it, then fails
      await s3.create("odd.md", "x");
      put = 403;
      await expect(s3.create("no.md", "x")).rejects.toThrow("storage answered 403");
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("a folder that appears later is found without a restart", async () => {
    const root = tree({});
    const store = new PageStore({ name: "late", source: new FolderSource(join(root, "vault")), preset: "markdown", refreshSeconds: 0 });
    await expect(store.refresh()).rejects.toThrow("ENOENT");
    mkdirSync(join(root, "vault"));
    writeFileSync(join(root, "vault", "a.md"), "# A");
    await store.refresh();
    expect(store.get("a.md")?.content).toBe("# A");
  });

  /** A gateway over `good` (a folder that can be made to fail or hang) and `hung` (never answers). */
  async function setup() {
    const root = tree({ "a.md": "# A", "b.md": "# B" });
    const source = new FolderSource(root);
    const list = source.list.bind(source);
    let mode: "ok" | "fail" | "hang" = "ok";
    source.list = async () => {
      if (mode === "fail") throw new Error("connect ECONNREFUSED 10.1.2.3:8333");
      if (mode === "hang") return new Promise(() => {});
      return list();
    };
    const never = new FolderSource(root);
    never.list = () => new Promise(() => {});
    const store = new PageStore({ name: "good", source, preset: "markdown", refreshSeconds: 0 });
    const hung = new PageStore({ name: "hung", source: never, preset: "markdown", refreshSeconds: 0 });
    const token = "t".repeat(24);
    const probe = createServer();
    const port = await listen(probe);
    await new Promise<void>((r) => probe.close(() => r()));
    const server = createGateway(
      { stores: [store, hung], token, allowedHosts: [], allowedOrigins: [], webDir: null, login: null, trustProxy: false, refreshWaitMs: 200, log: () => {} },
      { host: "127.0.0.1", port },
    );
    servers.push(server);
    await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
    const get = (path: string) => fetch(`http://127.0.0.1:${port}${path}`, { headers: { authorization: `Bearer ${token}` } });
    return { root, store, get, set: (m: typeof mode) => (mode = m) };
  }

  it("keeps serving the last good load, says what is wrong, and recovers by itself", async () => {
    const { root, store, get, set } = await setup();
    await store.refresh(true);
    expect(store.info()).not.toHaveProperty("problem");
    set("fail");
    const cat = await get("/api/kbs/good/catalog");
    expect(cat.status).toBe(200);
    expect((await cat.json()).pages).toHaveLength(2);
    expect(await (await get("/api/kbs/good/page?path=a.md")).json()).toMatchObject({ content: "# A" });
    const text = await (await get("/api/kbs")).text();
    const good = JSON.parse(text).kbs.find((k: { name: string }) => k.name === "good");
    expect(good).toMatchObject({ available: true, problem: "storage could not be read (the connection failed)" });
    expect(Date.now() - Date.parse(good.checked_at)).toBeLessThan(60_000);
    expect(text).not.toContain("10.1.2.3");
    set("ok");
    writeFileSync(join(root, "c.md"), "# C");
    expect((await (await get("/api/kbs/good/catalog")).json()).pages).toHaveLength(3);
    expect(store.info()).not.toHaveProperty("problem");
  });

  it("does not let one storage that never answers hold up the list or a loaded KB", async () => {
    const { store, get, set } = await setup();
    await store.refresh(true);
    set("hang");
    // `hung` never answers at all, so that there is an answer is the point.
    const { kbs } = await (await get("/api/kbs")).json();
    expect(kbs).toEqual([expect.objectContaining({ name: "good", available: true }), { name: "hung", available: false }]);
    expect((await get("/api/kbs/good/page?path=a.md")).status).toBe(200);
    // A KB that was never read has nothing to serve: it says so within the same limit.
    for (const path of ["catalog", "page?path=a.md", "search?q=x"]) {
      const res = await get(`/api/kbs/hung/${path}`);
      expect(res.status).toBe(503);
      expect((await res.json()).error).toMatchObject({ code: "not_indexed", message: expect.stringContaining("has not been read yet") });
    }
  });

  it("names files that could not be read", async () => {
    const source = new FolderSource(tree({ "a.md": "# A", "b.md": "# B" }));
    const read = source.read.bind(source);
    source.read = async (p) => {
      if (p === "b.md") throw new Error("storage answered 503");
      return read(p);
    };
    const store = new PageStore({ name: "x", source, preset: "markdown", refreshSeconds: 0 });
    await expect(store.refresh(true)).rejects.toThrow();
    expect(store.info().problem).toBe("1 of 2 files could not be read: storage answered 503 (b.md)");
  });

  it("says what kind of failure it was, never the error's own text", () => {
    expect(reason(new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND s3.internal.example") }))).toBe("storage could not be read (the storage's name did not resolve)");
    expect(reason(Object.assign(new Error("ENOENT: no such file or directory, realpath '/srv/private/notes'")))).toBe(
      "storage could not be read (the folder or a file in it is missing or not readable)",
    );
  });
});

describe("a KB of which some files cannot be read", () => {
  const timedOut = () => Object.assign(new Error("late"), { name: "TimeoutError" });
  const answered = (status: number) => () => new Error(`storage answered ${status}`);
  /** `n` pages; `bad` says which cannot be read now, and how. */
  function setup(n: number, refreshSeconds = 0, log?: (m: string) => void) {
    const files = new Map(Array.from({ length: n }, (_, i) => [`p${i}.md`, "v1"]));
    const state = { bad: (_: string): (() => Error) | null => null, reads: 0, lists: 0, files };
    const source: Source = {
      describe: () => "memory",
      topLevel: async () => [],
      list: async () => ((state.lists += 1), [...files].map(([path, sig]) => ({ path, sig, size: 9, modified: null }))),
      read: async (path) => {
        state.reads += 1;
        await Promise.resolve();
        const error = state.bad(path);
        if (error) throw error();
        return `# ${path} ${files.get(path)}`;
      },
      create: async () => {},
    };
    const store = new PageStore({ name: "kb", source, preset: "markdown", refreshSeconds, log });
    const paths = () => (JSON.parse(store.catalog().body).pages as { path: string }[]).map((p) => p.path);
    return { store, state, paths };
  }
  const some = (error: () => Error, ...paths: string[]) => (p: string) => (paths.includes(p) ? error : null);

  const passing: [string, (p: string) => (() => Error) | null][] = [
    ["3 of them time out", some(timedOut, "p5.md", "p6.md", "p7.md")],
    ["all time out", () => timedOut],
    ["all answer 403", () => answered(403)],
    ["all answer 404", () => answered(404)],
    ["one answers 503", some(answered(503), "p5.md")],
    ["one answers 429", some(answered(429), "p5.md")],
    ["one loses its connection", some(() => new TypeError("fetch failed"), "p299.md")],
    ["more are refused than single files would be", (p) => (Number(p.slice(1, -3)) <= MAX_LEFT_OUT ? answered(403) : null)],
  ];
  it.each(passing)("is not served after its first read when %s, and is once they can be read", async (_, bad) => {
    const { store, state, paths } = setup(300);
    state.bad = bad;
    await expect(store.refresh()).rejects.toThrow(/of 300 files could not be read/);
    expect(store.loaded).toBe(false);
    expect(store.info().problem).toMatch(/^\d+ of 300 files could not be read: storage/);
    await expect(store.refresh()).rejects.toThrow(/could not be read/); // still
    state.bad = () => null;
    await store.refresh();
    expect(store.loaded).toBe(true);
    expect(store.info()).not.toHaveProperty("problem");
    expect(paths()).toHaveLength(300);
  });

  it("reads what is missing only, and the files that failed last", async () => {
    const { store, state } = setup(300);
    state.bad = some(timedOut, "p0.md", "p1.md", "p2.md");
    await store.refresh().catch(() => undefined);
    const first = state.reads;
    expect(first).toBeLessThan(40); // stopped after three time-outs
    await store.refresh().catch(() => undefined);
    expect(state.reads).toBe(300 + 3); // all the others now, whatever those three do
    state.bad = () => null;
    await store.refresh();
    expect(state.reads).toBe(300 + 3 + 3);
    expect(store.loaded).toBe(true);
  });

  it("a key that stops working half way is not a refusal of single files", async () => {
    const { store, state } = setup(300);
    let left = 290;
    state.bad = () => (left-- > 0 ? null : answered(403));
    await expect(store.refresh()).rejects.toThrow("10 of 300 files could not be read: storage answered 403");
    expect(store.loaded).toBe(false);
  });

  it("a file refused for good while the rest is readable is left out by name, and comes back", async () => {
    const { store, state, paths } = setup(30);
    state.bad = some(answered(403), "p7.md");
    await store.refresh();
    expect(store.loaded).toBe(true);
    expect(paths()).toHaveLength(29);
    expect(store.info().problem).toBe("not shown, because the storage refuses the file: p7.md (storage answered 403)");
    expect(await store.refresh()).toBe(false); // looked at again, nothing new
    state.bad = () => null;
    await store.refresh();
    expect(paths()).toHaveLength(30);
    expect(store.info()).not.toHaveProperty("problem");
  });

  it.each([["403", answered(403)], ["a time-out", timedOut]])("once served it loses no page to %s, not even one that was renamed", async (_, error) => {
    const { store, state, paths } = setup(100);
    await store.refresh();
    // p0-p39 change, p40-p69 get a new name, and nothing can be read.
    for (let i = 0; i < 40; i++) state.files.set(`p${i}.md`, "v2");
    for (let i = 40; i < 70; i++) state.files.delete(`p${i}.md`), state.files.set(`new/p${i}.md`, "v1");
    state.bad = () => error;
    await store.refresh();
    expect(paths()).toHaveLength(100);
    expect(planSync(JSON.parse(store.catalog().body), new Map(paths().map((p) => [p, "v1"]))).remove).toEqual([]);
    expect(store.get("p0.md")!.content).toContain("v1");
    expect(store.info().problem).toMatch(/of 70 files could not be read/);
    state.bad = () => null;
    await store.refresh();
    expect(paths()).toHaveLength(100);
    expect(paths()).toContain("new/p40.md");
    expect(paths()).not.toContain("p40.md");
    expect(store.get("p0.md")!.content).toContain("v2");
  });

  it("names every file in the log, once, and a few in the app", async () => {
    const lines: string[] = [];
    const { store, state } = setup(100, 0, (m) => lines.push(m));
    state.bad = (p) => (Number(p.slice(1, -3)) < 60 ? answered(p === "p1.md" ? 500 : 403) : null);
    const named = () => lines.filter((l) => l.includes(": not read: "));
    await store.refresh().catch(() => undefined);
    expect(store.info().problem).toBe("60 of 100 files could not be read: storage answered 403 (p0.md, p1.md, p10.md and 57 more; see the gateway's log)");
    expect(named()).toHaveLength(51);
    expect(named()).toContain("KB 'kb': not read: p1.md: storage answered 500");
    expect(named().at(-1)).toBe("KB 'kb': not read: and 10 more");
    // The same files, read in another order: not said again every minute.
    for (let i = 0; i < 5; i++) {
      const files = [...state.files].reverse();
      state.files.clear();
      for (const [path, sig] of files.concat(files.splice(0, 7 * i))) state.files.set(path, sig);
      await store.refresh().catch(() => undefined);
    }
    expect(named()).toHaveLength(51);
    // Some are repaired: those that had no room are named, one that was named is not again.
    const all = Array.from({ length: 60 }, (_, i) => `p${i}.md`).sort();
    state.bad = some(answered(403), ...all.slice(49));
    await store.refresh().catch(() => undefined);
    expect(named().slice(51)).toEqual(all.slice(50).map((p) => `KB 'kb': not read: ${p}: storage answered 403`));
    state.bad = () => null;
    await store.refresh();
    state.files.set("p7.md", "v2").set("odd\nname.md", "v1");
    state.bad = some(() => Object.assign(new Error("EACCES: /srv/x"), { code: "EACCES" }), "p7.md", "odd\nname.md");
    await store.refresh();
    expect(named().slice(61)).toEqual([
      "KB 'kb': not read: odd?name.md: storage could not be read (the folder or a file in it is missing or not readable) [EACCES]",
      "KB 'kb': not read: p7.md: storage could not be read (the folder or a file in it is missing or not readable) [EACCES]",
    ]);
  });

  describe("deleted pages, while another file cannot be read", () => {
    const MINUTE = 60_000;
    const clocked = async (work: () => Promise<void>) => {
      vi.useFakeTimers({ toFake: ["performance"] });
      try {
        await work();
      } finally {
        vi.useRealTimers();
      }
    };

    it("go after ten minutes, however long the other file fails", () =>
      clocked(async () => {
        const { store, state, paths } = setup(30);
        await store.refresh();
        state.files.delete("p3.md");
        state.files.set("broken.md", "v1");
        state.bad = some(answered(500), "broken.md");
        await store.refresh();
        expect(store.get("p3.md")).toBeDefined(); // broken.md may be p3.md, renamed
        expect(store.info().problem).toContain("1 page deleted from the storage may still be shown for up to 10 minutes");
        vi.advanceTimersByTime(9 * MINUTE);
        state.files.delete("p4.md"); // its own ten minutes begin now
        await store.refresh();
        expect(paths()).toHaveLength(30);
        vi.advanceTimersByTime(MINUTE);
        await store.refresh();
        expect(store.get("p3.md")).toBeUndefined();
        expect(paths()).not.toContain("p3.md");
        expect(store.get("p4.md")).toBeDefined();
        const { problem } = store.info();
        expect(problem).toContain("(broken.md)");
        expect(problem).toContain("1 page deleted from the storage removed, although not every new file could be read");
        expect(problem).not.toMatch(/p[34]\.md/); // perhaps deleted so that nobody sees it
        vi.advanceTimersByTime(9 * MINUTE);
        await store.refresh();
        expect(paths()).toHaveLength(28);
        expect(store.info().problem).toBe("1 of 1 files could not be read: storage answered 500 (broken.md)" + "; 1 page deleted from the storage removed, although not every new file could be read");
        await store.refresh();
        expect(store.info().problem).toBe("1 of 1 files could not be read: storage answered 500 (broken.md)");
      }));

    it("wait for files that had no turn yet, and go once each had one", () =>
      clocked(async () => {
        const { store, state, paths } = setup(30);
        await store.refresh();
        for (let i = 0; i < 5; i++) state.files.delete(`p${i}.md`);
        // 40 that hang come first, so a refresh gives up before it is through; p0-p4 are behind them.
        for (let i = 0; i < 40; i++) state.files.set(`slow/${i}.md`, "v1");
        for (let i = 0; i < 5; i++) state.files.set(`new/p${i}.md`, "v1");
        // Something else is new every time: the storage does answer.
        const slow = (p: string) => (p.startsWith("slow/") ? timedOut : null);
        state.bad = slow;
        let refreshes = 0;
        while (!paths().includes("new/p4.md")) {
          expect(paths().filter((p) => /^p[0-4]\.md$/.test(p))).toHaveLength(5);
          state.files.delete(`more-${refreshes - 1}.md`);
          const files = [...state.files];
          state.files.clear();
          state.files.set(`more-${refreshes}.md`, "v1");
          for (const [p, sig] of files) state.files.set(p, sig);
          await store.refresh();
          vi.advanceTimersByTime(4 * MINUTE);
          expect(++refreshes).toBeLessThan(10); // every file gets its turn, whoever fails before it
        }
        expect(refreshes).toBeGreaterThan(3); // longer than ten minutes
        await store.refresh();
        expect(paths().filter((p) => /^p[0-4]\.md$/.test(p))).toEqual([]);
        // A storage that answers nothing is what fails: no turn to wait for.
        state.bad = () => timedOut;
        state.files.delete("p9.md");
        for (let i = 0; i < 40; i++) state.files.set(`even-slower/${i}.md`, "v1");
        await store.refresh();
        expect(paths()).toContain("p9.md");
        vi.advanceTimersByTime(10 * MINUTE);
        await store.refresh();
        expect(paths()).not.toContain("p9.md");
      }));

    it("a page that came back starts anew, and nothing goes while the listing itself fails", () =>
      clocked(async () => {
        const { store, state, paths } = setup(30);
        await store.refresh();
        state.files.delete("p3.md");
        state.files.set("broken.md", "v1");
        state.bad = some(timedOut, "broken.md");
        await store.refresh();
        state.files.set("p3.md", "v1");
        await store.refresh();
        vi.advanceTimersByTime(20 * MINUTE);
        state.files.delete("p3.md");
        await store.refresh();
        expect(store.get("p3.md")).toBeDefined();
        const keys = vi.spyOn(state.files, Symbol.iterator).mockImplementation(() => {
          throw answered(503)();
        });
        for (let i = 0; i < 5; i++) {
          vi.advanceTimersByTime(20 * MINUTE);
          await store.refresh();
          expect(paths()).toHaveLength(30);
        }
        keys.mockRestore();
        await store.refresh();
        expect(paths()).toHaveLength(29);
      }));
  });

  it("is tried again after 5 s, 10 s, 20 s and so on, never more often, and by itself", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    try {
      const { store, state } = setup(3, 60);
      state.bad = () => timedOut;
      const done = store.warmUp();
      const at: number[] = [];
      for (let s = 1, seen = 0; s <= 240; s++) {
        await vi.advanceTimersByTimeAsync(1000);
        await store.settle(0).catch(() => undefined); // somebody asks every second
        if (state.lists > seen) at.push(s), (seen = state.lists);
      }
      const gaps = at.slice(1).map((s, i) => s - at[i]);
      gaps.slice(0, 5).forEach((gap, i) => expect(Math.abs(gap - [5, 10, 20, 40, 60][i])).toBeLessThanOrEqual(1));
      expect(at.length).toBeLessThanOrEqual(8);
      state.bad = () => null;
      await vi.advanceTimersByTimeAsync(62_000);
      await done;
      expect(store.loaded).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a page the parser cannot take", () => {
  const BAD = "---\ntitle: Odd\ntags: [{toString: 1}]\n---\nIts text, and [[a]].\n";

  it("is shown as plain text and named; the KB is served", async () => {
    const root = tree({ "a.md": page({ title: "A" }, "x"), "odd.md": BAD });
    const store = await storeFor(root);
    expect(catalogOf(store).pages.map((p) => [p.path, p.title, p.tags])).toEqual([["a.md", "A", []], ["odd.md", "odd", []]]);
    expect(store.get("odd.md")!.content).toBe(BAD);
    const problem = "shown as plain text, because the frontmatter or the links cannot be understood: odd.md";
    expect(store.info().problem).toBe(problem);
    await store.refresh(true); // nothing new, and still so
    expect(store.info().problem).toBe(problem);
    writeFileSync(join(root, "odd.md"), "---\ntitle: Even\ntags: [x]\n---\nrepaired\n");
    await store.refresh(true);
    expect(store.info()).not.toHaveProperty("problem");
    expect(catalogOf(store).pages[1]).toMatchObject({ title: "Even", tags: ["x"] });
  });

  it.each(Object.values(PRESETS).map((preset) => [preset.name, preset] as const))("whatever the frontmatter holds, a page and its catalogue come out well-formed (%s)", (_name, preset) => {
    const deep = (open: string, close: string, n: number) => open.repeat(n) + close.repeat(n);
    const values = [
      "", "~", "true", "1", "-0", "1e999", ".nan", "0x7fffffffffffffffffff", "9".repeat(400), "2026-13-45", "2026-02-30T99:99:99Z", "0000-00-00", "2026-11-01", "!!timestamp 2026-11-01", "!!timestamp 9999999-01-01",
      "!!binary AAAA", "!!set {a, b}", "!!omap [a: 1]", "!!pairs [a: 1]", "!!js/function x", "!nope x", "{}", "[]", "[[[a]]]", "[[a, [b, {c: d}]]]", "[~, [], {}]", "[{toString: 1}]", "[{toString: 1, valueOf: 2}]",
      "[{toString: {}}]", "[[{toString: 1}]]", "{toString: 1}", "{valueOf: 1, toString: 2}", "[{__proto__: ~}]", "{__proto__: [1]}", "[{__proto__: {toString: 1}}]", "{constructor: {prototype: 1}}", "[{length: -1}]",
      "{length: 1e9}", "constructor", "__proto__", "[constructor, __proto__, hasOwnProperty]", "toString", "[{? [a, b] : c}]", "&x [*x]", "&x {a: *x}", "&x [&y [*x, *y]]", '"\\ud800"', '"\\u0000"', "|\n  a\n  b", deep("[", "]", 300),
      deep("{a: ", "}", 300), "[" + "a, ".repeat(300) + "]", "'", "[", "javascript:alert(1)", "https://[", "http://\u0000", "<<: {a: 1}", "[<<]",
    ];
    const fields = ["title", "tags", "tag", "aliases", "alias", "date", "created", "source", "original_link", "url", "type", "source_kind", "filed_from_query", "__proto__", "constructor", "toString", "<<", "? [a]"];
    const kinds = ["article", "concept", "topic", "stub", "raw", "digest", "query_output", "meta"];
    const isText = (v: unknown) => typeof v === "string";
    const files = values.flatMap((v) => [...fields.map((f) => `---\n${f}: ${v}\n---\n[[a]] [[__proto__]]`), `---\n${v}\n---\n`, `---\n${fields.map((f) => `${f}: ${v}`).join("\n")}\n---\n`]);
    // What is too deep for the parser, and very long, costs it a tenth of a second each time: once
    // for each way a value is read (text, list, date, link, no field at all), not in all of them.
    const heavy = [deep("[", "]", 20_000), "[" + "a, ".repeat(5000) + "]"];
    files.push(...heavy.flatMap((v) => [...["title", "tags", "aliases", "date", "source", "original_link", "type"].map((f) => `---\n${f}: ${v}\n---\n[[a]]`), `---\n${v}\n---\n`]));
    let plain = 0;
    const warned = vi.spyOn(process, "emitWarning");
    const pages = files.flatMap((content, i) => {
      const built = buildPage(preset, { path: `wiki/constructor/p${i}.md`, sig: `s${i}`, size: 1, modified: null }, content);
      if (!built) return [];
      const e = built.entry;
      const good = kinds.includes(e.kind) && isText(e.trust) && [e.title, e.date, e.source, e.original_link, ...e.tags, ...built.aliases, ...built.targets].every(isText) && built.content === content && !/^(?!https?:)./.test(e.original_link);
      if (!good) throw new Error(`${preset.name}: ${content.slice(0, 80)} -> ${JSON.stringify(built).slice(0, 300)}`);
      plain += Number(!!built.unparsed);
      return [built];
    });
    const catalogue = JSON.parse(buildCatalog("kb", pages).body);
    expect(catalogue.pages).toHaveLength(pages.length);
    expect(plain).toBeGreaterThan(0);
    expect(warned).not.toHaveBeenCalled(); // it would put the page's text into the log
    warned.mockRestore();
    expect(({} as { a?: unknown }).a).toBeUndefined();
  }, 60_000);

  it("a link or a type called like a property of every object is an ordinary one", async () => {
    const store = await storeFor(tree({ "__proto__.md": page({ type: "constructor" }, "x"), "b.md": "[[__proto__]] [[constructor]]" }), "obsidian");
    const { pages, targets } = catalogOf(store);
    expect(pages.map((p) => [p.path, p.kind, p.ghosts])).toEqual([["__proto__.md", "article", []], ["b.md", "article", ["constructor"]]]);
    expect(Object.keys(targets)).toEqual(["__proto__"]);
  });
});

describe("the original link of a page", () => {
  it("is kept only when it is a web address", () => {
    for (const ok of ["https://example.org/a?b=c#d", "http://example.org"]) expect(webUrl(ok)).toBe(ok);
    for (const bad of ["javascript:alert(1)", "JavaScript:alert(1)", "java\nscript:alert(1)", "data:text/html,x", "file:///etc/passwd", "vbscript:x", "//example.org", "notes/a.md", ""]) expect(webUrl(bad)).toBe("");
  });

  it("is dropped from the catalogue otherwise; another field may still give one", async () => {
    const store = await storeFor(
      tree({
        "a.md": page({ title: "A", original_link: '"javascript:alert(document.domain)"' }, "x"),
        "b.md": page({ title: "B", original_link: '"javascript:alert(1)"', url: "https://example.org/b" }, "x"),
        "c.md": page({ title: "C", source_url: "https://example.org/c" }, "x"),
      }),
      "markdown",
    );
    const links = (JSON.parse(store.catalog().body) as { pages: { original_link: string }[] }).pages.map((p) => p.original_link);
    expect(links).toEqual(["", "https://example.org/b", "https://example.org/c"]);
  });
});

describe("gateway HTTP", () => {
  let server: Server;
  let base = "";
  let port = 0;
  let web = "";
  const token = "t".repeat(24);
  const BIG_JS = "export const a = 1;\n".repeat(5000);

  beforeAll(async () => {
    const root = tree({
      "wiki/20261001-first.md": page({ title: "First" }, "About [[Redis]] caching."),
      "wiki/concepts/redis.md": page({ title: "Redis" }, "An in-memory store used for caching."),
      "outputs/q.md": "answer",
    });
    web = tree({ "index.html": "<!doctype html><title>app</title>", "assets/app-abc.js": "1", "assets/big-abc.js": BIG_JS, "assets/locked.png": "x" });
    const store = new PageStore({ name: "alpha", source: new FolderSource(root), preset: "auto", refreshSeconds: 60 });
    // Bind first to learn the port: the Host allow-list is built from it.
    const probe = createServer();
    await new Promise<void>((r) => probe.listen(0, "127.0.0.1", r));
    port = (probe.address() as AddressInfo).port;
    await new Promise<void>((r) => probe.close(() => r()));
    server = createGateway(
      { stores: [store], token, allowedHosts: [], allowedOrigins: ["http://localhost:5173"], webDir: web, login: null, trustProxy: false, log: () => {} },
      { host: "127.0.0.1", port },
    );
    await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
    base = `http://127.0.0.1:${port}`;
  });
  afterAll(() => server.close());

  const auth = { authorization: `Bearer ${token}` };

  it("needs the token for data but not for health or the app", async () => {
    const health = await fetch(`${base}/api/health`);
    expect(health.status).toBe(200);
    // Without a sign-in of its own, neither name of the header that announces one.
    for (const name of ["x-agent2reader-login", "x-kb-reader-login"]) expect(health.headers.get(name)).toBeNull();
    expect((await fetch(`${base}/api/kbs`)).status).toBe(401);
    expect((await fetch(`${base}/api/kbs`, { headers: { authorization: "Bearer wrong" } })).status).toBe(401);
    const app = await fetch(`${base}/`);
    expect(app.status).toBe(200);
    expect(app.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  });

  it("refuses a Worker that leaves the sign-in to a gateway without one", async () => {
    const proxied = { ...auth, "x-reader-proxy": "1", "x-reader-client": "203.0.113.9" };
    for (const extra of [{ "x-reader-session": "x" }, {}] as Record<string, string>[]) {
      for (const path of ["/api/kbs", "/api/kbs/alpha/catalog", "/api/kbs/alpha/page?path=outputs/q.md", "/auth/me", "/auth/challenge"]) {
        const res = await fetch(`${base}${path}`, { headers: { ...proxied, ...extra } });
        expect([path, res.status]).toEqual([path, 503]);
        const { error } = await res.json();
        expect(error.code).toBe("gateway_has_no_sign_in");
        expect(error.message).toContain("SIGN_IN");
      }
    }
    expect((await fetch(`${base}/api/health`, { headers: proxied })).status).toBe(200);
    // Without the right token the header says nothing new, and the token alone still works.
    expect((await fetch(`${base}/api/kbs`, { headers: { ...proxied, authorization: "Bearer wrong" } })).status).toBe(401);
    expect((await fetch(`${base}/api/kbs`, { headers: auth })).status).toBe(200);
  });

  it("rejects foreign Host and Origin, answers allowed CORS preflight", async () => {
    // fetch() will not let us forge Host; a raw request will.
    const raw = await new Promise<number>((done) => {
      const r = request({ host: "127.0.0.1", port, path: "/api/health", headers: { host: "evil.example:80" } }, (res) => done(res.statusCode ?? 0));
      r.end();
    });
    expect(raw).toBe(421);
    expect((await fetch(`${base}/api/kbs`, { headers: { ...auth, origin: "https://evil.example" } })).status).toBe(403);
    const pre = await fetch(`${base}/api/kbs`, {
      method: "OPTIONS",
      headers: { origin: "http://localhost:5173", "access-control-request-method": "GET" },
    });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
  });

  it("serves the catalogue with a validator, pages in bulk and keyword search", async () => {
    const kbs = await (await fetch(`${base}/api/kbs`, { headers: auth })).json();
    expect(kbs.kbs[0]).toMatchObject({ name: "alpha", layout: "agent2kb", available: true });
    const cat = await fetch(`${base}/api/kbs/alpha/catalog`, { headers: auth });
    const etag = cat.headers.get("etag")!;
    expect((await cat.json()).pages).toHaveLength(3);
    expect((await fetch(`${base}/api/kbs/alpha/catalog`, { headers: { ...auth, "if-none-match": etag } })).status).toBe(304);
    const batch = await (
      await fetch(`${base}/api/kbs/alpha/pages`, {
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify({ paths: ["wiki/concepts/redis.md", "wiki/../../etc/passwd.md"] }),
      })
    ).json();
    expect(batch.pages.map((p: { path: string }) => p.path)).toEqual(["wiki/concepts/redis.md"]);
    expect(batch.missing).toEqual(["wiki/../../etc/passwd.md"]);
    const hits = await (await fetch(`${base}/api/kbs/alpha/search?q=redis`, { headers: auth })).json();
    expect(hits.hits[0].path).toBe("wiki/concepts/redis.md");
    const asked = async (extra: string) => (await (await fetch(`${base}/api/kbs/alpha/search?q=${encodeURIComponent("What does Redis do?")}${extra}`, { headers: auth })).json()).hits.length;
    expect(await asked("")).toBe(0);
    expect(await asked("&for=question")).toBeGreaterThan(0);
    expect((await fetch(`${base}/api/kbs/nope/catalog`, { headers: auth })).status).toBe(404);
  });

  /** The response as sent, not unpacked: fetch() hides the encoding. */
  const rawGet = (path: string, headers: Record<string, string>, method = "GET") =>
    new Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }>((done, fail) => {
      const r = request({ host: "127.0.0.1", port, path, method, headers }, (res: IncomingMessage) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => done({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
      });
      r.on("error", fail);
      r.end();
    });

  it("serves text assets compressed to those who accept it, and the new file after a new build", async () => {
    const plain = await rawGet("/assets/big-abc.js", {});
    expect(plain.headers["content-encoding"]).toBeUndefined();
    expect(plain.headers.vary).toBe("accept-encoding");
    expect(plain.body.toString()).toBe(BIG_JS);
    const gz = await rawGet("/assets/big-abc.js", { "accept-encoding": "gzip, br" });
    expect(gz.headers).toMatchObject({ "content-encoding": "gzip", "content-length": String(gz.body.length), "content-type": "text/javascript; charset=utf-8" });
    expect(gz.headers["cache-control"]).toContain("immutable");
    expect(gz.body.length).toBeLessThan(BIG_JS.length / 10);
    expect(gunzipSync(gz.body).toString()).toBe(BIG_JS);
    const head = await rawGet("/assets/big-abc.js", { "accept-encoding": "gzip" }, "HEAD");
    expect([head.headers["content-length"], head.body.length]).toEqual([String(gz.body.length), 0]);
    writeFileSync(join(web, "assets/big-abc.js"), `${BIG_JS}// new`);
    expect(gunzipSync((await rawGet("/assets/big-abc.js", { "accept-encoding": "gzip" })).body).toString()).toContain("// new");
  });

  it("answers 400 to an address or a list of paths it cannot use", async () => {
    const { hostname, port } = new URL(base);
    // fetch() would tidy the address up first.
    const status = await new Promise((done, fail) => request({ hostname, port, path: "//" }, (res) => done(res.resume().statusCode)).on("error", fail).end());
    expect(status).toBe(400);
    const paths = (body: string) => fetch(`${base}/api/kbs/alpha/pages`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body });
    expect((await paths(`{"paths": [${"[".repeat(5000)}${"]".repeat(5000)}]}`)).status).toBe(400);
    expect((await paths('{"paths": ["wiki/a.md", 7]}')).status).toBe(400);
  });

  it("answers 400 to a bad KB name in the address, not 'storage could not be read'", async () => {
    const res = await fetch(`${base}/api/kbs/%E0%A4%A/catalog`, { headers: auth });
    expect(res.status).toBe(400);
  });

  // Root reads any file, so there is nothing to refuse.
  it.skipIf(process.getuid?.() === 0)("a file that cannot be opened after all is a 404 and the gateway goes on", async () => {
    chmodSync(join(web, "assets/locked.png"), 0);
    expect((await fetch(`${base}/assets/locked.png`)).status).toBe(404);
    expect((await fetch(`${base}/api/health`)).status).toBe(200);
  });

  it("never serves files outside the app folder", async () => {
    const res = await fetch(`${base}/%2e%2e/%2e%2e/etc/passwd`);
    expect(res.status).toBe(404);
    expect((await fetch(`${base}/assets/app-abc.js`)).headers.get("cache-control")).toContain("immutable");
  });
});

describe("config", () => {
  it("parses listen addresses", () => {
    expect(parseListen("0.0.0.0:9000")).toEqual({ host: "0.0.0.0", port: 9000 });
    expect(parseListen("[::1]:8780")).toEqual({ host: "::1", port: 8780 });
    expect(() => parseListen("nope")).toThrow();
  });

  it("takes S3 secrets only from the environment", () => {
    const doc = { kbs: { notes: { s3: { endpoint: "https://s3.example.org", bucket: "b", access_key: "AKIA", secret_key_env: "S" } } } };
    expect(() => kbsFromConfig(doc, {}, "/")).toThrow(/environment variable/);
    const ok = { kbs: { notes: { s3: { endpoint: "https://s3.example.org", bucket: "b", access_key_env: "K", secret_key_env: "S" } } } };
    expect(() => kbsFromConfig(ok, {}, "/")).toThrow(/K is not set/);
    expect(kbsFromConfig(ok, { K: "a", S: "b" }, "/")[0].name).toBe("notes");
  });

  it("names a folder KB after the folder and refuses duplicates", () => {
    const a = tree({ "x.md": "x" });
    const cfg = parseArgs([a, "--listen", "127.0.0.1:9999"], {}, null);
    expect(cfg.kbs[0].name).toMatch(/^reader-/);
    expect(() => parseArgs([a, a], {}, null)).toThrow(/two KBs/);
  });

  it("reads the secrets a config's env_file names; a variable already set wins", () => {
    const dir = tree({});
    const s3 = { endpoint: "http://seaweedfs:8333", bucket: "kb-data", access_key_env: "K", secret_key_env: "S" };
    writeFileSync(join(dir, "reader.yaml"), JSON.stringify({ env_file: "reader.env", kbs: { notes: { layout: "agent2kb", s3 } } }));
    writeFileSync(join(dir, "reader.env"), "# made by a tool\nK='from-file'\nexport S=\"s2\"\n\nREADER_SESSION_SECRET=abc\n");
    const cfg = parseArgs(["--config", join(dir, "reader.yaml")], { K: "from-env" }, null);
    expect(cfg.kbs[0].name).toBe("notes");
    expect(cfg.env.K).toBe("from-env");
    expect(cfg.env.S).toBe("s2");
    expect(cfg.env.READER_SESSION_SECRET).toBe("abc");
  });

  it("names the bad line of an env file, never its value", () => {
    expect(parseEnvFile("A=1\n# note\nB = 2\n", "x.env")).toEqual({ A: "1", B: "2" });
    expect(() => parseEnvFile("A=1\nsecret-value-here\n", "x.env")).toThrow(/^x\.env, line 2: expected NAME=value$/);
  });
});
