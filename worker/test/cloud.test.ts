// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Entry, type Source, Unconfirmed } from "../../server/src/entry";
import type { Opened } from "../../server/src/files";
import { S3Source } from "../../server/src/s3";
import { Searcher } from "../../server/src/search";
import { PageStore } from "../../server/src/store";
import { KbIndex } from "../../src/lib/kb";
import { formsOf, MAX_QUESTION_TERMS } from "../../src/lib/question";
import { questionSearch } from "../../src/lib/search";
import type { Catalog } from "../../src/lib/types";
import { COOKIE, FORM_MIN_AGE_MS, formToken, hashPassword, passwordStamp, readSession, signSession } from "../../shared/auth";
import worker, { type CloudEnv, syncAll, useSource } from "../src/cloud/index";
import { MAX_ROW_BYTES, SHRINK_MIN_PAGES, catalog, limits, pagesWithin, saveAnswer, syncKb } from "../src/cloud/kbindex";
import { parseKbs } from "../src/cloud/config";
import { search, searchQuestion } from "../src/cloud/search";
import { PDF, PNG } from "../../tests/files";
import { WORDS } from "../../tests/words";
import { sqliteD1 } from "./sqlite-d1";

const SITE = "https://reader.example.org";
const SECRET = "c".repeat(48);

/** A KB in memory: what S3 would list and serve. */
class MemorySource implements Source {
  files = new Map<string, { content: string; sig: string }>();
  reads = 0;
  created: string[] = [];
  refuseWrites = false;
  constructor(files: Record<string, string>) {
    for (const [p, c] of Object.entries(files)) this.put(p, c);
  }
  put(path: string, content: string) {
    this.files.set(path, { content, sig: `s${Math.random().toString(36).slice(2)}` });
  }
  describe() {
    return "memory";
  }
  async topLevel() {
    return [...new Set([...this.files.keys()].map((p) => (p.includes("/") ? `${p.split("/")[0]}/` : p)))];
  }
  async list(): Promise<Entry[]> {
    return [...this.files].filter(([p]) => p.endsWith(".md")).map(([path, f]) => ({ path, sig: f.sig, size: f.content.length, modified: "2026-11-01T00:00:00Z" }));
  }
  attachments() {
    return [...this.files.keys()].filter((p) => !p.endsWith(".md"));
  }
  opened: string[] = [];
  async open(path: string, sig: string | undefined): Promise<Opened> {
    this.opened.push(path);
    if (this.refuseFiles) throw new Error("storage answered 403");
    const f = this.files.get(path);
    if (!f) return { state: "missing" };
    if (f.sig === sig) return { state: "unchanged" };
    return { state: "open", sig: f.sig, size: f.content.length, body: new Blob([Uint8Array.from(f.content, (c) => c.charCodeAt(0))]).stream() };
  }
  refuseFiles = false;
  async read(path: string) {
    this.reads += 1;
    const f = this.files.get(path);
    if (!f) throw new Error("storage answered 404");
    return f.content;
  }
  async create(path: string, content: string) {
    if (this.refuseWrites) throw new Error("storage answered 403");
    if (this.files.has(path)) throw new Error("exists");
    this.created.push(path);
    this.put(path, content);
  }
}

const md = (fm: Record<string, string>, body: string) => `---\n${Object.entries(fm).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n${body}\n`;

function alphaFiles(n = 30): Record<string, string> {
  const files: Record<string, string> = {
    "wiki/concepts/vector-database.md": md({ title: "Vector Database", tags: "[db]" }, "Stores embeddings. See [[Retrieval]]."),
    "wiki/concepts/retrieval.md": md({ title: "Retrieval", aliases: "[RAG]" }, "Finding passages; uses [[Vector Database]] and [[Missing Topic]]."),
    "outputs/weekly/2026-W45.md": md({ title: "Week 45" }, "Digest of [[RAG]]."),
    "raw/20261101-source.md": md({ title: "Source", source_kind: "raw" }, "Quoted [[not a link]]."),
    "CLAUDE.md": "tooling, not a page",
    "_meta/schema.md": "hidden",
  };
  for (let i = 0; i < n; i++) {
    files[`wiki/articles/2026110${i % 10}-note-${i}.md`] = md({ title: `Note ${i}`, date: `2026-11-0${(i % 9) + 1}`, tags: "[alpha]" }, `Body ${i} about retrieval. Links [[Retrieval]].`);
  }
  return files;
}

const sources = new Map<string, MemorySource>();
useSource((kb) => sources.get(kb.name)!);

function limiter() {
  return { async limit() { return { success: true }; } };
}

/** Allows `max` calls per key, like the binding within one window. */
function counting(max: number) {
  const seen = new Map<string, number>();
  return {
    async limit({ key }: { key: string }) {
      seen.set(key, (seen.get(key) ?? 0) + 1);
      return { success: seen.get(key)! <= max };
    },
  };
}

const KBS = JSON.stringify({
  alpha: { layout: "auto", save_answers: true, s3: { endpoint: "https://s3.example.org", bucket: "kb", prefix: "alpha/", access_key: "AK", secret_key: "SK" } },
  beta: { layout: "agent2kb", s3: { endpoint: "https://s3.example.org", bucket: "kb", prefix: "beta/", access_key: "AK", secret_key: "SK" } },
});

let env: CloudEnv & { DB: ReturnType<typeof sqliteD1> };
const PASSWORDS: Record<string, string> = { ann: "ann-password-0123456789", bob: "bob-password-0123456789" };
const HASHES: Record<string, string> = {};

beforeAll(async () => {
  for (const [u, p] of Object.entries(PASSWORDS)) HASHES[u] = await hashPassword(p, 1000);
});

beforeEach(async () => {
  sources.set("alpha", new MemorySource(alphaFiles()));
  sources.set("beta", new MemorySource({ "wiki/concepts/x.md": md({ title: "X" }, "x") }));
  const db = sqliteD1();
  env = {
    DB: db,
    READER_KBS: KBS,
    SESSION_SECRET: SECRET,
    ASSETS: { fetch: async () => new Response("<!doctype html>", { headers: { "content-type": "text/html" } }) },
    LOGIN_IP: limiter(), LOGIN_GLOBAL: limiter(), API_LIMIT: limiter(), PUBLIC_LIMIT: limiter(),
  };
  db.raw.prepare("INSERT INTO users (name, role, kbs, password_hash) VALUES (?, ?, ?, ?)").run("ann", "admin", null, HASHES.ann);
  db.raw.prepare("INSERT INTO users (name, role, kbs, password_hash) VALUES (?, ?, ?, ?)").run("bob", "reader", '["beta"]', HASHES.bob);
});

const call = (path: string, init: RequestInit & { cookie?: string } = {}) => {
  const headers = new Headers(init.headers);
  if (init.cookie) headers.set("cookie", `${COOKIE}=${init.cookie}`);
  if (init.method === "POST" || init.method === "DELETE") headers.set("origin", SITE);
  return worker.fetch(new Request(SITE + path, { ...init, headers }), env);
};

async function signIn(user: string, password = PASSWORDS[user]): Promise<string> {
  const t = await formToken(SECRET, Date.now() - FORM_MIN_AGE_MS - 10);
  const res = await call("/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: user, password, t }) });
  expect(res.status).toBe(200);
  return res.headers.get("set-cookie")!.split(";")[0].split("=").slice(1).join("=");
}

describe("config", () => {
  it("names the KB and field, never a value", () => {
    expect(() => parseKbs('{"a": {"s3": {"endpoint": "https://x", "bucket": "b", "access_key": "AK"}}}')).toThrow("'a': s3.secret_key is missing");
    expect(() => parseKbs('{"a": {"s3": {"endpoint": "http://x", "bucket": "b", "access_key": "AK", "secret_key": "SECRETVALUE"}}}')).toThrow(/https/);
    try {
      parseKbs('{"a": {"layout": "nope", "s3": {"endpoint": "https://x", "bucket": "b", "access_key": "AK", "secret_key": "SECRETVALUE"}}}');
    } catch (e) {
      expect(String(e)).not.toContain("SECRETVALUE");
    }
  });
});

describe("sync into D1", () => {
  it("builds the same catalogue as the gateway from the same files", async () => {
    await syncAll(env);
    const gateway = new PageStore({ name: "alpha", source: sources.get("alpha")!, preset: "auto", refreshSeconds: 0 });
    await gateway.refresh(true);
    const cookie = await signIn("ann");
    const res = await call("/api/kbs/alpha/catalog", { cookie });
    expect(res.status).toBe(200);
    const mine = await res.json();
    const theirs = JSON.parse(gateway.catalog().body);
    expect(mine.version).toBe(theirs.version);
    expect({ ...mine, generated_at: 0 }).toEqual({ ...theirs, generated_at: 0 });
    expect(mine.pages.find((p: { path: string }) => p.path === "wiki/concepts/retrieval.md").ghosts).toEqual(["Missing Topic"]);
  });

  it("a large first sync runs in steps, and is published when every page is in", async () => {
    const db = env.DB;
    const kb = parseKbs(KBS).get("alpha")!;
    const src = sources.get("alpha")!;
    const first = await syncKb(db, kb, src, 10);
    expect(first.read).toBe(10);
    expect(first.pending).toBeGreaterThan(0);
    // A part of the KB would look like the rest had been deleted: devices drop their copies.
    const cookie = await signIn("ann");
    const early = await call("/api/kbs/alpha/catalog", { cookie });
    expect(early.status).toBe(503);
    expect((await early.json()).error).toMatchObject({ code: "not_indexed", message: expect.stringContaining(`${first.pending} files to go`) });
    expect((await (await call("/api/kbs", { cookie })).json()).kbs[0]).toEqual({ name: "alpha", available: false, indexing: first.pending });
    let last = first;
    for (let i = 0; i < 10 && last.pending; i++) last = await syncKb(db, kb, src, 10);
    expect(last.pending).toBe(0);
    expect((await (await call("/api/kbs/alpha/catalog", { cookie })).json()).pages).toHaveLength(34);
    const readsBefore = src.reads;
    const again = await syncKb(db, kb, src, 10);
    expect(again).toMatchObject({ read: 0, changed: false });
    expect(src.reads).toBe(readsBefore); // nothing read twice
    const row = db.raw.prepare("SELECT count(*) AS n FROM pages WHERE kb = 'alpha'").get() as { n: number };
    expect(row.n).toBe(34); // 30 notes + 2 concepts + digest + raw; CLAUDE.md and _meta are not pages
  });

  it("picks up changed and removed files, and a large catalogue is stored in parts", async () => {
    limits.catalogPartChars = 1000;
    try {
      await syncAll(env);
      const src = sources.get("alpha")!;
      src.put("wiki/concepts/retrieval.md", md({ title: "Retrieval v2" }, "Changed."));
      src.files.delete("wiki/articles/20261100-note-0.md");
      const r = (await syncAll(env))[0];
      expect(r).toMatchObject({ read: 1, removed: 1, changed: true });
      const parts = env.DB.raw.prepare("SELECT count(*) AS n FROM catalog_parts WHERE kb = 'alpha'").get() as { n: number };
      expect(parts.n).toBeGreaterThan(3); // one version only, in many parts
      const versions = env.DB.raw.prepare("SELECT count(DISTINCT version) AS n FROM catalog_parts WHERE kb = 'alpha'").get() as { n: number };
      expect(versions.n).toBe(1);
      const cat = await (await call("/api/kbs/alpha/catalog", { cookie: await signIn("ann") })).json();
      expect(cat.pages.some((p: { title: string }) => p.title === "Retrieval v2")).toBe(true);
      expect(cat.pages.some((p: { path: string }) => p.path === "wiki/articles/20261100-note-0.md")).toBe(false);
    } finally {
      limits.catalogPartChars = 500_000;
    }
  });

  it("a link stored by an earlier version is checked again when the catalogue is built", async () => {
    await syncAll(env);
    env.DB.raw.exec("UPDATE pages SET meta = json_set(meta, '$.entry.original_link', 'javascript:alert(1)') WHERE path = 'wiki/concepts/retrieval.md'");
    sources.get("alpha")!.put("wiki/articles/20261101-more.md", md({ title: "More", url: "https://example.org/more" }, "x"));
    await syncAll(env);
    const text = await (await call("/api/kbs/alpha/catalog", { cookie: await signIn("ann") })).text();
    expect(text).not.toContain("javascript:");
    expect(text).toContain("https://example.org/more");
  });

  it("a link in a catalogue an earlier version published is not served, though nothing changes", async () => {
    await syncAll(env);
    const good = "https://example.org/a?b=1";
    const { version } = env.DB.raw.prepare("SELECT version FROM kbs WHERE name = 'alpha'").get() as { version: string };
    const stored = JSON.parse((await catalog(env.DB, "alpha", version))!) as { pages: { title: string; original_link: string }[] };
    const links = ["javascript:alert(1)", " JavaScript:x('\\\"')", "data:text/html,x", good, ""];
    links.forEach((link, i) => (stored.pages[i].original_link = link));
    // A title that looks like the field is text, and stays.
    stored.pages[0].title = '"original_link":"javascript:in a title"';
    env.DB.raw.prepare("DELETE FROM catalog_parts WHERE kb = 'alpha'").run();
    // In parts, one of them cut in the middle of a link.
    const body = JSON.stringify(stored);
    const cut = body.indexOf("javascript:alert") + 4;
    [body.slice(0, cut), body.slice(cut)].forEach((data, seq) => env.DB.raw.prepare("INSERT INTO catalog_parts (kb, version, seq, data) VALUES ('alpha', ?, ?, ?)").run(version, seq, data));
    // As after a deploy: a new isolate, with nothing kept from before.
    vi.resetModules();
    const fresh = await import("../src/cloud/index");
    const res = await fresh.default.fetch(new Request(`${SITE}/api/kbs/alpha/catalog`, { headers: { cookie: `${COOKIE}=${await signIn("ann")}` } }), env);
    const served = (await res.json()) as typeof stored;
    expect(served.pages.slice(0, 5).map((p) => p.original_link)).toEqual(["", "", "", good, ""]);
    expect(served.pages[0].title).toBe(stored.pages[0].title);
    expect(served.pages).toHaveLength(stored.pages.length);
  });

  it("a KB whose storage refuses us is unavailable, and says nothing secret", async () => {
    sources.get("beta")!.list = async () => {
      throw new Error("storage answered 403 with key AKIA-SECRET");
    };
    const results = await syncAll(env);
    expect(results[1].failure).toMatch(/^storage could not be read/);
    const kbs = await (await call("/api/kbs", { cookie: await signIn("ann") })).json();
    const beta = kbs.kbs.find((k: { name: string }) => k.name === "beta");
    expect(beta).toMatchObject({ name: "beta", available: false });
    expect(JSON.stringify(kbs)).not.toContain("AKIA");
  });
});

describe("API and access", () => {
  beforeEach(async () => {
    await syncAll(env);
  });

  it("needs a session", async () => {
    expect((await call("/api/kbs")).status).toBe(401);
    expect((await call("/api/kbs", { cookie: "forged.value" })).status).toBe(401);
    expect((await call("/api/health")).status).toBe(200);
  });

  it("wrong passwords and unknown users get the same answer", async () => {
    const t = await formToken(SECRET, Date.now() - FORM_MIN_AGE_MS - 10);
    for (const [username, password] of [["ann", "wrong"], ["nobody", "x"]]) {
      const res = await call("/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password, t }) });
      expect(res.status).toBe(401);
      expect((await res.json()).error.code).toBe("bad_credentials");
    }
  });

  it("one address cannot use up the sign-in limit everybody shares", async () => {
    env.LOGIN_IP = counting(5);
    env.LOGIN_GLOBAL = counting(30);
    const from = (ip: string) => call("/auth/login", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: "{}" });
    const codes: number[] = [];
    for (let i = 0; i < 40; i++) codes.push((await from("203.0.113.7")).status);
    expect(codes.filter((c) => c === 429)).toHaveLength(35);
    expect((await from("198.51.100.9")).status).toBe(400);
    const flood: number[] = [];
    for (let i = 0; i < 40; i++) flood.push((await from(`192.0.2.${i}`)).status);
    expect(flood.filter((c) => c === 429)).toHaveLength(40 - (30 - 6));
  });

  it("reads no body past its limit, and answers 400 to JSON that is not an object", async () => {
    const cookie = await signIn("ann");
    const json = { "content-type": "application/json" };
    for (const [path, max] of [["/auth/login", 2048], ["/api/kbs/alpha/pages", 256_000], ["/api/kbs/alpha/answers", 256_000], ["/api/admin/users", 4096]] as const) {
      let pulled = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(c) {
          pulled += 1024;
          if (pulled > 4_000_000) c.close();
          else c.enqueue(new Uint8Array(1024).fill(32));
        },
      });
      expect([path, (await call(path, { method: "POST", cookie, headers: json, body, duplex: "half" } as RequestInit)).status]).toEqual([path, 413]);
      expect(pulled).toBeLessThan(max + 10_000);
      expect([path, (await call(path, { method: "POST", cookie, headers: json, body: "null" })).status]).toEqual([path, 400]);
    }
  });

  it("an admin sees every KB and may save; a reader sees theirs only, read-only", async () => {
    const ann = await (await call("/api/kbs", { cookie: await signIn("ann") })).json();
    expect(ann.kbs.map((k: { name: string; can_save: boolean }) => `${k.name}:${k.can_save}`)).toEqual(["alpha:true", "beta:false"]);
    const bobCookie = await signIn("bob");
    const bob = await (await call("/api/kbs", { cookie: bobCookie })).json();
    expect(bob.kbs.map((k: { name: string; can_save: boolean }) => `${k.name}:${k.can_save}`)).toEqual(["beta:false"]);
    expect((await call("/api/kbs/alpha/catalog", { cookie: bobCookie })).status).toBe(404);
    const me = await (await call("/auth/me", { cookie: bobCookie })).json();
    expect(me).toMatchObject({ user: "bob", role: "reader", kbs: ["beta"] });
  });

  it("a new password or a removed user ends the session at once", async () => {
    const cookie = await signIn("bob");
    env.DB.raw.prepare("UPDATE users SET password_hash = ? WHERE name = 'bob'").run(HASHES.ann);
    expect((await call("/api/kbs", { cookie })).status).toBe(401);
    const annCookie = await signIn("ann");
    env.DB.raw.prepare("DELETE FROM users WHERE name = 'ann'").run();
    expect((await call("/api/kbs", { cookie: annCookie })).status).toBe(401);
  });

  it("answers 400 to a list of paths that holds anything else", async () => {
    await syncAll(env);
    const cookie = await signIn("ann");
    for (const paths of [`[${"[".repeat(5000)}${"]".repeat(5000)}]`, '["wiki/a.md", 7]']) {
      expect((await call("/api/kbs/alpha/pages", { method: "POST", cookie, body: `{"paths": ${paths}}` })).status).toBe(400);
    }
  });

  it("serves pages, batches and a 304 for an unchanged catalogue", async () => {
    const cookie = await signIn("ann");
    const page = await (await call(`/api/kbs/alpha/page?path=${encodeURIComponent("wiki/concepts/retrieval.md")}`, { cookie })).json();
    expect(page.content).toContain("Finding passages");
    const batch = await (
      await call("/api/kbs/alpha/pages", { method: "POST", cookie, headers: { "content-type": "application/json" }, body: JSON.stringify({ paths: ["wiki/concepts/retrieval.md", "nope.md"] }) })
    ).json();
    expect(batch.pages).toHaveLength(1);
    expect(batch.missing).toEqual(["nope.md"]);
    const cat = await call("/api/kbs/alpha/catalog", { cookie });
    const again = await call("/api/kbs/alpha/catalog", { cookie, headers: { "if-none-match": cat.headers.get("etag")! } });
    expect(again.status).toBe(304);
  });

  it("searches with the app's scorer", async () => {
    const cookie = await signIn("ann");
    const res = await (await call(`/api/kbs/alpha/search?q=${encodeURIComponent("vector database")}`, { cookie })).json();
    expect(res.hits[0].path).toBe("wiki/concepts/vector-database.md");
  });

  it("saves an answer into storage and the catalogue at once; a reader cannot", async () => {
    const cookie = await signIn("ann");
    const body = JSON.stringify({ question: "What is RAG?", answer: "Retrieval plus generation [1].", sources: [{ n: 1, path: "wiki/concepts/retrieval.md" }, { n: 2, path: "../../etc/passwd" }] });
    const res = await call("/api/kbs/alpha/answers", { method: "POST", cookie, headers: { "content-type": "application/json" }, body });
    expect(res.status).toBe(200);
    const saved = await res.json();
    expect(saved.path).toMatch(/^outputs\/\d{8}-\d{6}-what-is-rag\.md$/i);
    const file = sources.get("alpha")!.files.get(saved.path)!.content;
    expect(file).toContain("source_kind: query_output");
    expect(file).toContain("[[concepts/retrieval|Retrieval]]");
    expect(file).not.toContain("passwd");
    const cat = await (await call("/api/kbs/alpha/catalog", { cookie })).json();
    expect(cat.version).toBe(saved.version);
    expect(cat.pages.some((p: { path: string }) => p.path === saved.path)).toBe(true);
    // Not a 403: the app reads 404 as "saving is not offered here".
    const bob = await call("/api/kbs/beta/answers", { method: "POST", cookie: await signIn("bob"), headers: { "content-type": "application/json" }, body });
    expect(bob.status).toBe(404);
    sources.get("alpha")!.refuseWrites = true;
    const send = (text: string) => call("/api/kbs/alpha/answers", { method: "POST", cookie, headers: { "content-type": "application/json" }, body: text });
    const refused = await send(body.replace("plus", "and"));
    expect(refused.status).toBe(422);
    expect((await refused.json()).error.code).toBe("storage_refused");
    // The same answer is there already: nothing to write.
    expect((await (await send(body)).json()).path).toBe(saved.path);
  });

  it("an answer written to storage is saved even when the index fails, and appears after the next sync", async () => {
    const cookie = await signIn("ann");
    env.DB.raw.exec("CREATE TEMP TRIGGER down BEFORE INSERT ON pages BEGIN SELECT RAISE(ABORT, 'D1_ERROR: internal error'); END");
    const body = JSON.stringify({ question: "What is RAG?", answer: "Retrieval.", sources: [] });
    const res = await call("/api/kbs/alpha/answers", { method: "POST", cookie, headers: { "content-type": "application/json" }, body });
    expect(res.status).toBe(200);
    const saved = await res.json();
    expect(saved.warning).toMatch(/was saved/);
    expect(sources.get("alpha")!.created).toEqual([saved.path]);
    env.DB.raw.exec("DROP TRIGGER down");
    await syncAll(env);
    const cat = await (await call("/api/kbs/alpha/catalog", { cookie })).json();
    expect(cat.pages.some((p: { path: string }) => p.path === saved.path)).toBe(true);
  });

  it("refuses a cross-site POST and admin-only sync for others", async () => {
    const cookie = await signIn("ann");
    const res = await worker.fetch(
      new Request(SITE + "/api/kbs/alpha/pages", { method: "POST", headers: { cookie: `${COOKIE}=${cookie}`, origin: "https://evil.example", "content-type": "application/json" }, body: '{"paths":["a"]}' }),
      env,
    );
    expect(res.status).toBe(403);
    expect((await call("/api/admin/sync", { method: "POST", cookie: await signIn("bob") })).status).toBe(404);
    const sync = await call("/api/admin/sync", { method: "POST", cookie });
    expect(sync.status).toBe(200);
  });

  it("hardens every response and keeps the login header the app looks for", async () => {
    const res = await call("/");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("x-agent2reader-login")).toBe("1");
    expect(res.headers.get("x-kb-reader-login")).toBe("1"); // for an app from before its name changed
  });
});

describe("user management by admins", () => {
  beforeEach(async () => {
    await syncAll(env);
  });
  const post = (path: string, cookie: string, body: unknown, method = "POST") =>
    call(path, { method, cookie, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  it("only admins see it; others get 'no such endpoint'", async () => {
    expect((await call("/api/admin/users", { cookie: await signIn("bob") })).status).toBe(404);
    const res = await (await call("/api/admin/users", { cookie: await signIn("ann") })).json();
    expect(res.users).toEqual([{ name: "ann", role: "admin", kbs: null }, { name: "bob", role: "reader", kbs: ["beta"] }]);
    expect(res.kbs).toEqual(["alpha", "beta"]);
    expect(JSON.stringify(res)).not.toContain("pbkdf2");
  });

  it("an admin adds a user who can sign in with the password shown once, seeing only their KBs", async () => {
    const ann = await signIn("ann");
    const res = await post("/api/admin/users", ann, { name: "cara", role: "editor", kbs: ["alpha"] });
    expect(res.status).toBe(200);
    const { user, password } = await res.json();
    expect(user).toEqual({ name: "cara", role: "editor", kbs: ["alpha"] });
    expect(password).toMatch(/^[A-Za-z0-9]{20}$/);
    const cara = await signIn("cara", password);
    const kbs = await (await call("/api/kbs", { cookie: cara })).json();
    expect(kbs.kbs.map((k: { name: string; can_save: boolean }) => `${k.name}:${k.can_save}`)).toEqual(["alpha:true"]);
    expect((await post("/api/admin/users", ann, { name: "cara", role: "reader", kbs: ["alpha"] })).status).toBe(409);
  });

  it("refuses bad input: name, role, unknown KB, no KB", async () => {
    const ann = await signIn("ann");
    expect((await post("/api/admin/users", ann, { name: "../x", role: "reader", kbs: ["alpha"] })).status).toBe(400);
    expect((await post("/api/admin/users", ann, { name: "dan", role: "owner", kbs: ["alpha"] })).status).toBe(400);
    expect((await post("/api/admin/users", ann, { name: "dan", role: "reader", kbs: ["nope"] })).status).toBe(400);
    expect((await post("/api/admin/users", ann, { name: "dan", role: "reader", kbs: [] })).status).toBe(400);
  });

  it("changing KBs or the password, or removing someone, takes effect on their next request", async () => {
    const ann = await signIn("ann");
    const bob = await signIn("bob");
    expect((await post("/api/admin/users/bob", ann, { kbs: ["alpha"] })).status).toBe(200);
    const kbs = await (await call("/api/kbs", { cookie: bob })).json();
    expect(kbs.kbs.map((k: { name: string }) => k.name)).toEqual(["alpha"]);
    const reset = await (await post("/api/admin/users/bob/password", ann, {})).json();
    expect((await call("/api/kbs", { cookie: bob })).status).toBe(401); // old session ended
    const bob2 = await signIn("bob", reset.password);
    expect((await call("/api/admin/users/bob", { method: "DELETE", cookie: ann })).status).toBe(200);
    expect((await call("/api/kbs", { cookie: bob2 })).status).toBe(401);
  });

  it("keeps at least one admin, and nobody removes or demotes themselves", async () => {
    const ann = await signIn("ann");
    expect((await call("/api/admin/users/ann", { method: "DELETE", cookie: ann })).status).toBe(409);
    expect((await post("/api/admin/users/ann", ann, { role: "reader", kbs: ["alpha"] })).status).toBe(409);
    const made = await (await post("/api/admin/users", ann, { name: "eve", role: "admin" })).json();
    const eve = await signIn("eve", made.password);
    expect((await post("/api/admin/users/ann", eve, { role: "reader", kbs: ["alpha"] })).status).toBe(200);
    // ann is no longer an admin; eve is the last one and cannot be demoted by anyone.
    expect((await call("/api/admin/users", { cookie: ann })).status).toBe(404);
  });

  it("two admins removing or demoting each other at once leave one", async () => {
    const ann = await signIn("ann");
    const admins = () => (env.DB.raw.prepare("SELECT count(*) AS n FROM users WHERE role = 'admin'").get() as { n: number }).n;
    for (const act of [
      (name: string, cookie: string) => call(`/api/admin/users/${name}`, { method: "DELETE", cookie }),
      (name: string, cookie: string) => post(`/api/admin/users/${name}`, cookie, { role: "reader", kbs: ["alpha"] }),
    ]) {
      env.DB.raw.prepare("INSERT OR REPLACE INTO users (name, role, kbs, password_hash) VALUES (?, 'admin', NULL, ?)").run("ann", HASHES.ann);
      env.DB.raw.prepare("INSERT OR REPLACE INTO users (name, role, kbs, password_hash) VALUES (?, 'admin', NULL, ?)").run("eve", HASHES.bob);
      const eve = await signIn("eve", PASSWORDS.bob);
      const real = env.DB.prepare.bind(env.DB);
      // Hold each request after it has read the users until both have: the worst timing.
      let release = () => {};
      const bothRead = new Promise<void>((done) => (release = done));
      let reads = 0;
      env.DB.prepare = (sql: string) => {
        const st = real(sql);
        if (sql.startsWith("SELECT name, role, kbs FROM users ORDER")) {
          const all = st.all.bind(st);
          st.all = (async () => {
            const out = await all();
            if (++reads === 2) release();
            await bothRead;
            return out;
          }) as typeof st.all;
        }
        return st;
      };
      const both = await Promise.all([act("eve", ann), act("ann", eve)]);
      env.DB.prepare = real;
      expect(admins()).toBe(1);
      expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
      expect((await both.find((r) => r.status === 409)!.json()).error.code).toBe("last_admin");
    }
  });

  it("refuses a cross-site delete", async () => {
    const ann = await signIn("ann");
    const res = await worker.fetch(new Request(SITE + "/api/admin/users/bob", { method: "DELETE", headers: { cookie: `${COOKIE}=${ann}`, origin: "https://evil.example" } }), env);
    expect(res.status).toBe(403);
  });
});

describe("remember me", () => {
  async function login(remember?: boolean) {
    const t = await formToken(SECRET, Date.now() - FORM_MIN_AGE_MS - 10);
    const res = await call("/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "ann", password: PASSWORDS.ann, t, ...(remember === undefined ? {} : { remember }) }) });
    expect(res.status).toBe(200);
    return { header: res.headers.get("set-cookie")!, value: res.headers.get("set-cookie")!.split(";")[0].split("=").slice(1).join("="), body: await res.json() };
  }

  it("without it: a browser-session cookie, 7 days at most", async () => {
    const { header, body } = await login();
    expect(header).not.toContain("Max-Age");
    expect(body.exp - Date.now() / 1000).toBeLessThanOrEqual(7 * 86_400);
  });

  it("with it: a 30-day cookie", async () => {
    const { header, body } = await login(true);
    expect(header).toContain(`Max-Age=${30 * 86_400}`);
    expect(Math.round((body.exp - Date.now() / 1000) / 86_400)).toBe(30);
  });

  it("opening the app renews a remembered session, at most once a day", async () => {
    const fresh = await login(true);
    expect((await call("/auth/me", { cookie: fresh.value })).headers.get("set-cookie")).toBeNull();
    // A remembered session made 10 days ago.
    const old = await signSession(SECRET, { u: "ann", exp: Math.floor(Date.now() / 1000) + 20 * 86_400, p: await passwordStamp(HASHES.ann), r: 1 });
    const res = await call("/auth/me", { cookie: old });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain(`Max-Age=${30 * 86_400}`);
    expect(Math.round(((await res.json()).exp - Date.now() / 1000) / 86_400)).toBe(30);
    // One that was not remembered is never extended.
    const plain = await signSession(SECRET, { u: "ann", exp: Math.floor(Date.now() / 1000) + 86_400, p: await passwordStamp(HASHES.ann) });
    expect((await call("/auth/me", { cookie: plain })).headers.get("set-cookie")).toBeNull();
  });

  describe("has an absolute end", () => {
    const now = () => Math.floor(Date.now() / 1000);
    const cookieWith = async (fields: { exp: number; s?: number }) => signSession(SECRET, { u: "ann", p: await passwordStamp(HASHES.ann), r: 1, ...fields });
    const me = async (cookie: string) => {
      const res = await call("/auth/me", { cookie });
      const set = res.headers.get("set-cookie");
      return { status: res.status, set, session: set ? await readSession(SECRET, set.split(";")[0].split("=").slice(1).join("=")) : null };
    };

    it("a renewal keeps the start, and is cut at SESSION_MAX_DAYS", async () => {
      const begun = await readSession(SECRET, (await login(true)).value);
      expect(Math.abs(begun!.s! - now())).toBeLessThan(5);
      const start = now() - 80 * 86_400;
      const late = await me(await cookieWith({ exp: now() + 5 * 86_400, s: start }));
      expect(late.session).toMatchObject({ s: start, exp: start + 90 * 86_400, r: 1 });
      expect(Number(late.set!.match(/Max-Age=(\d+)/)![1])).toBeLessThanOrEqual(10 * 86_400);
      // Already as long as it can be: no new cookie on every visit.
      expect((await me(await cookieWith({ exp: start + 90 * 86_400, s: start }))).set).toBeNull();
    });

    it("past it the person signs in again, for the API too", async () => {
      const old = await cookieWith({ exp: now() + 20 * 86_400, s: now() - 91 * 86_400 });
      expect((await me(old)).status).toBe(401);
      expect((await call("/api/kbs", { cookie: old })).status).toBe(401);
      const month = await cookieWith({ exp: now() + 20 * 86_400, s: now() - 31 * 86_400 });
      expect((await me(month)).status).toBe(200);
      env.SESSION_MAX_DAYS = "30";
      expect((await me(month)).status).toBe(401);
      expect((await login(true)).body.exp).toBeLessThanOrEqual(now() + 30 * 86_400);
    });

    it("a cookie from before has no start: it keeps working, and its first renewal is the start", async () => {
      const before = await cookieWith({ exp: now() + 10 * 86_400 });
      expect((await call("/api/kbs", { cookie: before })).status).toBe(200);
      const renewed = await me(before);
      expect(renewed.status).toBe(200);
      expect(Math.abs(renewed.session!.s! - now())).toBeLessThan(5);
      expect(Math.round((renewed.session!.exp - now()) / 86_400)).toBe(30);
    });
  });

  it("a new password still ends a remembered session", async () => {
    const { value } = await login(true);
    env.DB.raw.prepare("UPDATE users SET password_hash = ? WHERE name = 'ann'").run(await hashPassword("another-password-0123", 1000));
    expect((await call("/auth/me", { cookie: value })).status).toBe(401);
  });
});

describe("a storage that answers badly never wipes the index", () => {
  async function pagesOf(kb: string) {
    return (env.DB.raw.prepare("SELECT count(*) AS n FROM pages WHERE kb = ?").get(kb) as { n: number }).n;
  }

  it("a listing that suddenly lacks most pages is not applied, and the app is told", async () => {
    await syncAll(env);
    const before = await pagesOf("alpha");
    expect(before).toBeGreaterThan(SHRINK_MIN_PAGES);
    // The storage now lists almost nothing (a partial or empty answer).
    const src = sources.get("alpha")!;
    for (const path of [...src.files.keys()].slice(3)) src.files.delete(path);
    const [r] = await syncAll(env);
    expect(r.failure).toMatch(/index kept/);
    expect(await pagesOf("alpha")).toBe(before);
    const kbs = (await (await call("/api/kbs", { cookie: await signIn("ann") })).json()).kbs;
    const alpha = kbs.find((k: { name: string }) => k.name === "alpha");
    expect(alpha.available).toBe(true);
    expect(alpha.problem).toMatch(/index kept/);
    // With what to do about it.
    expect(r.failure).toContain("an admin has to confirm it: POST /api/admin/sync?allow_removals=alpha");
    // An admin confirms a real removal.
    const ok = await (await call("/api/admin/sync?allow_removals=alpha", { method: "POST", cookie: await signIn("ann") })).json();
    expect(ok.results.find((x: { kb: string }) => x.kb === "alpha").failure).toBeUndefined();
    expect(await pagesOf("alpha")).toBeLessThan(5);
  });

  it("a few removals still apply as before", async () => {
    await syncAll(env);
    const before = await pagesOf("alpha");
    const src = sources.get("alpha")!;
    const article = [...src.files.keys()].find((p) => p.startsWith("wiki/articles/"))!;
    src.files.delete(article);
    const [r] = await syncAll(env);
    expect(r.failure).toBeUndefined();
    expect(await pagesOf("alpha")).toBe(before - 1);
  });

  it("a 200 that is not an S3 listing is an error, not an empty KB", async () => {
    const real = globalThis.fetch;
    const s3 = new S3Source({ endpoint: "https://s3.example.org", bucket: "kb", prefix: "alpha/", accessKeyId: "AK", secretAccessKey: "SK" });
    try {
      globalThis.fetch = (async () => new Response("<html><body>Just a moment...</body></html>", { status: 200 })) as typeof fetch;
      await expect(s3.list()).rejects.toThrow(/other than a listing/);
      globalThis.fetch = (async () => new Response('<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>alpha/a.md</Key>', { status: 200 })) as typeof fetch;
      await expect(s3.list()).rejects.toThrow(/other than a listing/);
      globalThis.fetch = (async () => new Response('<?xml version="1.0"?><ListBucketResult><IsTruncated>true</IsTruncated></ListBucketResult>', { status: 200 })) as typeof fetch;
      await expect(s3.list()).rejects.toThrow(/cut the listing short/);
      globalThis.fetch = (async () => new Response('<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>alpha/a.md</Key><Size>3</Size><ETag>"e"</ETag></Contents></ListBucketResult>', { status: 200 })) as typeof fetch;
      expect((await s3.list()).map((e) => e.path)).toEqual(["a.md"]);
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe("failure reasons", () => {
  it("say what kind of failure, never the error's own text", async () => {
    const { reason } = await import("../src/cloud/kbindex");
    expect(reason(new Error("storage answered 403"))).toBe("storage answered 403");
    expect(reason(new TypeError("Network connection lost to https://s3.example.org/kb?X-Amz-Signature=abc"))).toBe("storage could not be read (the connection failed)");
    expect(reason(new Error("Too many subrequests."))).toBe("storage could not be read (too many subrequests in one step)");
    const odd = reason(new Error("weird thing with key AKIA-SECRET"));
    expect(odd).toBe("storage could not be read (unexpected error)");
  });
});

describe("D1 batch size", () => {
  it("splits one step's writes so no batch passes the byte limit, and loses nothing", async () => {
    const saved = { ...limits };
    limits.batchBytes = 60_000;
    limits.statementBytes = 30_000;
    const src = sources.get("alpha")!;
    // A few large pages next to the small ones.
    for (let i = 0; i < 4; i++) src.put(`wiki/articles/20261120-big-${i}.md`, md({ title: `Big ${i}`, date: "2026-11-20" }, "長文 ".repeat(4_000)));
    const sizes: number[] = [];
    const real = env.DB.batch.bind(env.DB);
    env.DB.batch = (async (statements: Parameters<typeof real>[0]) => {
      sizes.push(statements.length);
      return real(statements);
    }) as typeof env.DB.batch;
    try {
      const [r] = await syncAll(env);
      expect(r.failure).toBeUndefined();
      const n = (env.DB.raw.prepare("SELECT count(*) AS n FROM pages WHERE kb = 'alpha'").get() as { n: number }).n;
      expect(n).toBe(r.read);
      expect(sizes.length).toBeGreaterThan(3);
    } finally {
      Object.assign(limits, saved);
      env.DB.batch = real;
    }
  });
});

describe("a page that does not fit a D1 row", () => {
  const count = (where = "") => (env.DB.raw.prepare(`SELECT count(*) AS n FROM pages WHERE kb = 'alpha' ${where}`).get() as { n: number }).n;
  const skippedReason = (path: string) => (env.DB.raw.prepare("SELECT reason FROM skipped WHERE kb = 'alpha' AND path = ?").get(path) as { reason: string } | undefined)?.reason;
  const adminSync = async () => (await (await call("/api/admin/sync", { method: "POST", cookie: await signIn("ann") })).json()).results[0];

  it("is skipped with a reason; the rest of the KB is published", async () => {
    const src = sources.get("alpha")!;
    src.put("wiki/articles/20261101-long.md", md({ title: "Long" }, "x".repeat(1_100_000)));
    // Under the limit in characters, over it in bytes (3 a character, stored twice).
    src.put("wiki/articles/20261102-long-cjk.md", md({ title: "Long CJK" }, "長".repeat(400_000)));
    src.put("wiki/articles/20261103-fits.md", md({ title: "Fits" }, "y".repeat(900_000)));
    const r = await adminSync();
    expect(r.failure).toBeUndefined();
    expect(r.pending).toBe(0);
    expect(r.detail).toMatch(/20261101-long\.md \(too large: 2\.20 MB/);
    expect(count()).toBe(35);
    expect(count("AND path LIKE '%long%'")).toBe(0);
    expect(skippedReason("wiki/articles/20261102-long-cjk.md")).toMatch(/^too large: 2\.40 MB/);
    const cat = await (await call("/api/kbs/alpha/catalog", { cookie: await signIn("ann") })).json();
    expect(cat.pages.some((p: { title: string }) => p.title === "Fits")).toBe(true);
    // Not read again until it changes.
    const reads = src.reads;
    expect((await syncAll(env))[0]).toMatchObject({ read: 0, changed: false });
    expect(src.reads).toBe(reads);
  });

  it("counts every column: a page just over the limit is caught before D1 refuses it", async () => {
    const src = sources.get("alpha")!;
    const links = Array.from({ length: 3000 }, (_, i) => `[[Topic number ${i}]]`).join(" ");
    src.put("wiki/articles/20261101-edge.md", md({ title: "Edge" }, links + "z".repeat(MAX_ROW_BYTES / 2 - 70_000)));
    await syncAll(env);
    expect(skippedReason("wiki/articles/20261101-edge.md")).toMatch(/^too large/);
  });

  it("a row D1 itself finds too large is skipped; removals and the catalogue still happen", async () => {
    await syncAll(env);
    env.DB.raw.exec("CREATE TEMP TRIGGER odd BEFORE INSERT ON pages WHEN NEW.path LIKE '%odd%' BEGIN SELECT RAISE(ABORT, 'D1_ERROR: string or blob too big: SQLITE_TOOBIG'); END");
    const src = sources.get("alpha")!;
    src.put("wiki/articles/20261101-odd.md", md({ title: "Odd" }, "x"));
    src.put("wiki/articles/20261102-new.md", md({ title: "New one" }, "x"));
    src.files.delete("wiki/articles/20261101-note-1.md");
    const r = await adminSync();
    expect(r).toMatchObject({ removed: 1, pending: 0, changed: true });
    expect(r.failure).toBeUndefined();
    expect(r.detail).toMatch(/20261101-odd\.md \(too large.*the database refused it\)/);
    const titles = (await (await call("/api/kbs/alpha/catalog", { cookie: await signIn("ann") })).json()).pages.map((p: { title: string }) => p.title);
    expect(titles).toContain("New one");
    expect(titles).not.toContain("Note 1");
    expect((await syncAll(env))[0]).toMatchObject({ read: 0, pending: 0 }); // for good, until something changes
  });

  // What D1 says when it is the database, not the page. None of these may cost a page.
  const PASSING = [
    "D1_ERROR: D1 DB is overloaded. Requests queued for too long.",
    "D1_ERROR: table pages has no column named folded",
    "Cannot resolve D1 DB due to transient issue on remote node.",
    "D1_ERROR: database is locked: SQLITE_BUSY",
    "Replica disconnected from primary.",
    "Network connection lost.",
    "D1_ERROR: something nobody has seen yet",
  ];
  it.each(PASSING)("a failure of the database loses no page: %s", async (message) => {
    await syncAll(env);
    const src = sources.get("alpha")!;
    const changed = Array.from({ length: 6 }, (_, i) => `wiki/articles/2026110${i}-note-${i}.md`);
    for (const p of changed) src.put(p, md({ title: "Edited" }, "the new text"));
    const page = async () => (await (await call(`/api/kbs/alpha/page?path=${changed[0]}`, { cookie: await signIn("ann") })).json()).content;
    env.DB.raw.exec(`CREATE TEMP TRIGGER down BEFORE INSERT ON pages BEGIN SELECT RAISE(ABORT, '${message}'); END`);
    const before = env.DB.statements;
    const r = await adminSync();
    expect(r.failure).toMatch(/^6 of 6 files could not be stored in the index; they are tried again \(.+ and 3 more; see `detail` in the answer to POST \/api\/admin\/sync\)$/);
    expect(r).toMatchObject({ pending: 6, changed: false, detail: expect.stringContaining(message) });
    expect(env.DB.statements - before).toBeLessThan(60); // gives up instead of trying each row
    expect(count()).toBe(34);
    expect(await page()).toContain("Body 0");
    expect((await (await call("/api/kbs", { cookie: await signIn("ann") })).json()).kbs[0]).toMatchObject({ available: true, problem: r.failure });
    env.DB.raw.exec("DROP TRIGGER down");
    expect((await syncAll(env))[0]).toMatchObject({ read: 6, pending: 0, changed: true });
    expect(await page()).toContain("the new text");
    expect(count()).toBe(34);
  });

  it.each(PASSING)("nor when it is over a moment later: %s", async (message) => {
    await syncAll(env);
    const path = "wiki/articles/20261100-note-0.md";
    sources.get("alpha")!.put(path, md({ title: "Edited" }, "the new text"));
    // Fails for the batch and for the row by itself, and works again for whatever comes next.
    const db = env.DB;
    let failures = 2;
    const fail = () => {
      if (failures-- > 0) throw new Error(message);
    };
    const { prepare, batch } = db;
    db.batch = async (statements) => (fail(), batch.call(db, statements));
    db.prepare = (sql) => {
      const st = prepare.call(db, sql);
      const run = st.run.bind(st);
      if (sql.startsWith("INSERT OR REPLACE INTO pages")) st.run = async () => (fail(), run());
      return st;
    };
    const [r] = await syncAll(env);
    expect(failures).toBeLessThanOrEqual(0);
    expect(r).toMatchObject({ pending: 1, changed: false, failure: `1 of 1 files could not be stored in the index; they are tried again (${path})` });
    expect(count(`AND path = '${path}'`)).toBe(1);
    expect(skippedReason(path)).toMatch(/^waiting: /); // a note, for the order of the next step
    expect((await syncAll(env))[0]).toMatchObject({ read: 1, pending: 0, changed: true });
    expect(skippedReason(path)).toBeUndefined();
    expect(count(`AND path = '${path}' AND content LIKE '%the new text%'`)).toBe(1);
  });

  it("a page that fails while others are taken is tried again and does not hold them back", async () => {
    await syncAll(env);
    env.DB.raw.exec("CREATE TEMP TRIGGER odd BEFORE INSERT ON pages WHEN NEW.path LIKE '%odd%' BEGIN SELECT RAISE(ABORT, 'D1_ERROR: malformed something'); END");
    const src = sources.get("alpha")!;
    for (let i = 0; i < 5; i++) src.put(`wiki/articles/20261101-odd-${i}.md`, md({ title: "Odd" }, "x"));
    src.put("wiki/articles/20261102-new.md", md({ title: "New one" }, "x"));
    expect(await adminSync()).toMatchObject({ read: 1, pending: 5, changed: true, failure: expect.stringContaining("5 of 6 files could not be stored"), detail: expect.stringContaining("malformed something") });
    expect(count()).toBe(35);
    // The error's own text is for the admin only.
    expect(await (await call("/api/kbs", { cookie: await signIn("ann") })).text()).not.toContain("malformed");
    env.DB.raw.exec("DROP TRIGGER odd");
    expect((await syncAll(env))[0]).toMatchObject({ read: 5, pending: 0 });
  });

  it("a D1 that fails altogether for one KB does not end the step for the others", async () => {
    env.DB.raw.exec("CREATE TEMP TRIGGER down BEFORE INSERT ON kbs WHEN NEW.name = 'alpha' BEGIN SELECT RAISE(ABORT, 'D1_ERROR: database is locked: SQLITE_BUSY'); END");
    const [alpha, beta] = await syncAll(env);
    expect(alpha.failure).toBeTruthy();
    expect(beta).toMatchObject({ kb: "beta", read: 1, changed: true });
  });

  it("is looked at again when the limit changes, not only when the file does", async () => {
    const saved = { ...limits };
    const path = "wiki/articles/20261101-mid.md";
    sources.get("alpha")!.put(path, md({ title: "Mid" }, "x".repeat(100_000)));
    try {
      limits.rowBytes = 150_000;
      await syncAll(env);
      expect(skippedReason(path)).toMatch(/^too large: 0\.20 MB.*a row holds 0\.15 MB/);
      expect((await syncAll(env))[0]).toMatchObject({ read: 0 });
    } finally {
      Object.assign(limits, saved);
    }
    expect((await syncAll(env))[0]).toMatchObject({ read: 1, changed: true });
    expect(skippedReason(path)).toBeUndefined();
    expect(count(`AND path = '${path}'`)).toBe(1);
  });

  it("names a page the version before left out without a reason, and does not read it for that", async () => {
    const path = "wiki/articles/20261101-huge.md";
    const src = sources.get("alpha")!;
    src.put(path, md({ title: "Huge" }, "x".repeat(2_000_000)));
    env.DB.raw.prepare("INSERT INTO skipped (kb, path, sig) VALUES ('alpha', ?, ?)").run(path, src.files.get(path)!.sig);
    expect((await adminSync()).detail).toMatch(/not indexed: wiki\/articles\/20261101-huge\.md \(too large: 4\.00 MB/);
    expect(src.reads).toBe(34);
    expect((await syncAll(env))[0]).toMatchObject({ read: 0, changed: false });
  });

  it("publishes what an earlier step stored but never got to publish", async () => {
    await syncAll(env);
    // As the version before this one left it: rows written, then an error before the catalogue.
    sources.get("alpha")!.put("wiki/articles/20261101-late.md", md({ title: "Late" }, "x"));
    const row = env.DB.raw.prepare("SELECT version FROM kbs WHERE name = 'alpha'").get() as { version: string };
    await syncAll(env);
    env.DB.raw.prepare("UPDATE kbs SET version = ? WHERE name = 'alpha'").run(row.version);
    expect((await syncAll(env))[0]).toMatchObject({ read: 0 });
    const after = env.DB.raw.prepare("SELECT version FROM kbs WHERE name = 'alpha'").get() as { version: string };
    expect(after.version).not.toBe(row.version);
    expect(await catalog(env.DB, "alpha", after.version)).toContain("Late");
  });
});

describe("files that cannot be read", () => {
  const timedOut = () => Object.assign(new Error("late"), { name: "TimeoutError" });
  const answered = (status: number) => () => new Error(`storage answered ${status}`);
  /** Makes reads fail as `bad` says, until it is given another. */
  function fail(src: MemorySource, bad: (path: string) => (() => Error) | null) {
    src.read = async (path) => {
      const error = bad(path);
      if (error) throw error();
      return MemorySource.prototype.read.call(src, path);
    };
  }
  const catalogPages = async () => {
    const res = await call("/api/kbs/alpha/catalog", { cookie: await signIn("ann") });
    return res.status === 200 ? ((await res.json()).pages as { path: string }[]).map((p) => p.path) : res.status;
  };
  const note = (i: number) => `wiki/articles/2026110${i % 10}-note-${i}.md`;

  it.each<[string, (p: string) => (() => Error) | null]>([
    ["3 time out", (p) => ([note(1), note(2), note(3)].includes(p) ? timedOut : null)],
    ["all time out", () => timedOut],
    ["all answer 403", () => answered(403)],
    ["one answers 503", (p) => (p === note(5) ? answered(503) : null)],
  ])("a first sync in which %s publishes nothing, and everything once they can be read", async (_, bad) => {
    const src = sources.get("alpha")!;
    fail(src, bad);
    const [r, beta] = await syncAll(env);
    expect(r.failure).toMatch(/of 36 files could not be read|of 34 files could not be read/);
    expect(beta).toMatchObject({ kb: "beta", changed: true });
    expect(await catalogPages()).toBe(503);
    await syncAll(env);
    expect(await catalogPages()).toBe(503);
    fail(src, () => null);
    expect((await syncAll(env))[0].failure).toBeUndefined();
    expect(await catalogPages()).toHaveLength(34);
    expect(env.DB.raw.prepare("SELECT count(*) AS n FROM skipped WHERE reason IS NOT NULL").get()).toEqual({ n: 0 });
  });

  it("three files that always time out do not keep the others from being read", async () => {
    const src = sources.get("alpha")!;
    for (let i = 30; i < 200; i++) src.put(note(i), md({ title: `Note ${i}` }, "x"));
    // First in the listing, so without a memory every step would stop at them.
    const order = [...src.files].sort(([a], [b]) => Number(/note-[012]\.md/.test(b)) - Number(/note-[012]\.md/.test(a)));
    src.files = new Map(order);
    fail(src, (p) => (/note-[012]\.md/.test(p) ? timedOut : null));
    await syncAll(env);
    const [r] = await syncAll(env);
    expect(r.pending).toBe(3);
    expect((env.DB.raw.prepare("SELECT count(*) AS n FROM pages WHERE kb = 'alpha'").get() as { n: number }).n).toBe(201);
  });

  it("one file refused for good is left out by name; the KB is published", async () => {
    const src = sources.get("alpha")!;
    fail(src, (p) => (p === note(5) ? answered(403) : null));
    const r = (await (await call("/api/admin/sync", { method: "POST", cookie: await signIn("ann") })).json()).results[0];
    expect(r).toMatchObject({ pending: 0, changed: true, failure: `not shown, because the storage refuses the file: ${note(5)} (storage answered 403)` });
    expect(r.detail).toContain(`not indexed: ${note(5)} (refused: storage answered 403)`);
    expect(await catalogPages()).toHaveLength(33);
    expect((await syncAll(env))[0].failure).toContain(note(5)); // still said
    fail(src, () => null);
    expect((await syncAll(env))[0].failure).toBeUndefined();
    expect(await catalogPages()).toHaveLength(34);
  });

  it("pages that were renamed stay under the old name until the new files are read", async () => {
    await syncAll(env);
    const src = sources.get("alpha")!;
    for (let i = 0; i < 6; i++) {
      src.put(`wiki/moved/note-${i}.md`, src.files.get(note(i))!.content);
      src.files.delete(note(i));
    }
    fail(src, (p) => (p.startsWith("wiki/moved/") ? timedOut : null));
    expect((await syncAll(env))[0]).toMatchObject({ removed: 0, changed: false });
    expect(await catalogPages()).toContain(note(0));
    fail(src, () => null);
    expect((await syncAll(env))[0]).toMatchObject({ removed: 6, read: 6 });
    const after = await catalogPages();
    expect(after).toHaveLength(34);
    expect(after).not.toContain(note(0));
  });

  const heldNotes = () => (env.DB.raw.prepare("SELECT count(*) AS n FROM skipped WHERE reason = 'deleted from the storage'").get() as { n: number }).n;
  const adminSync = async (query = "") => (await (await call(`/api/admin/sync${query}`, { method: "POST", cookie: await signIn("ann") })).json()).results[0];
  const clocked = async (work: (forward: (minutes: number) => void) => Promise<void>) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      await work((minutes) => vi.setSystemTime(Date.now() + minutes * 60_000));
    } finally {
      vi.useRealTimers();
    }
  };

  it.each(["the storage", "D1"])("a deleted page goes after ten minutes, however long %s refuses another file", (who) =>
    clocked(async (forward) => {
      await syncAll(env);
      const src = sources.get("alpha")!;
      src.files.delete(note(3));
      src.put("wiki/articles/broken.md", "x");
      if (who === "D1") env.DB.raw.exec("CREATE TEMP TRIGGER odd BEFORE INSERT ON pages WHEN NEW.path LIKE '%broken%' BEGIN SELECT RAISE(ABORT, 'D1_ERROR: malformed something'); END");
      else fail(src, (p) => (p.includes("broken") ? answered(500) : null));
      const first = await adminSync();
      expect(first).toMatchObject({ removed: 0, changed: false, failure: expect.stringContaining("1 page deleted from the storage may still be shown for up to 10 minutes") });
      expect(first.failure).toContain("(wiki/articles/broken.md)");
      expect(first.detail).toContain(`still shown: ${note(3)} (deleted from the storage)`);
      for (let i = 0; i < 9; i++) await syncAll(env); // an admin's extra steps do not count
      expect(await catalogPages()).toContain(note(3));
      forward(5);
      src.files.delete(note(4)); // its own ten minutes begin now
      await syncAll(env);
      expect(heldNotes()).toBe(2);
      forward(5);
      const [r] = await syncAll(env);
      expect(r).toMatchObject({ removed: 1, changed: true, failure: expect.stringContaining("1 page deleted from the storage removed, although not every new file could be read") });
      expect(r.failure).not.toContain(note(3));
      expect((await call(`/api/kbs/alpha/page?path=${note(3)}`, { cookie: await signIn("ann") })).status).toBe(404);
      expect(await catalogPages()).not.toContain(note(3));
      expect(await catalogPages()).toContain(note(4));
      // Not even its name stays behind.
      expect(env.DB.raw.prepare("SELECT count(*) AS n FROM skipped WHERE path = ?").get(note(3))).toEqual({ n: 0 });
      forward(5);
      expect((await syncAll(env))[0].removed).toBe(1);
      expect(heldNotes()).toBe(0);
      expect((await syncAll(env))[0].failure).not.toContain("deleted");
    }));

  /** Pages 0 to n-1 of alpha get another name. */
  const rename = (src: MemorySource, n: number) => {
    for (let i = 0; i < n; i++) {
      src.files.set(`wiki/moved/note-${i}.md`, src.files.get(note(i))!);
      src.files.delete(note(i));
    }
  };

  it("another KB's long first sync does not hold a KB up, or take its renamed pages away", () =>
    clocked(async (forward) => {
      await syncAll(env);
      const beta = sources.get("beta")!;
      for (let i = 0; i < 20; i++) beta.put(`wiki/p${i}.md`, "x");
      await syncAll(env);
      const names = async () => ((await (await call("/api/kbs/beta/catalog", { cookie: await signIn("ann") })).json()).pages as { path: string }[]).map((p) => p.path);
      const before = (await names()).length;
      // alpha is first in line and has far more to read than a step may.
      for (let i = 0; i < 400; i++) sources.get("alpha")!.put(`wiki/new/n${i}.md`, "x");
      for (let i = 0; i < 4; i++) {
        beta.files.set(`wiki/moved/p${i}.md`, beta.files.get(`wiki/p${i}.md`)!);
        beta.files.delete(`wiki/p${i}.md`);
      }
      const seen: number[] = [];
      for (let step = 0; step < 12; step++) {
        const [, b] = await syncAll(env, 20);
        expect(b.failure).toBeUndefined();
        const now = await names();
        expect(now).toHaveLength(before);
        seen.push(now.filter((p) => p.startsWith("wiki/moved/")).length);
        forward(5);
      }
      expect(seen.slice(0, 3)).toEqual([0, 4, 4]); // it waits for one step
      expect((env.DB.raw.prepare("SELECT count(*) AS n FROM pages WHERE kb = 'alpha'").get() as { n: number }).n).toBeGreaterThan(200); // and alpha hardly notices
    }));

  it("renamed pages stay while the new ones wait for their turn; a broken file changes that only once all had one", () =>
    clocked(async (forward) => {
      await syncAll(env);
      const src = sources.get("alpha")!;
      const kb = parseKbs(KBS).get("alpha")!;
      const step = (budget: number) => syncKb(env.DB, kb, src, budget, false, true);
      const old = async () => ((await catalogPages()) as string[]).filter((p) => /articles\/.*-note-[0-5]\.md$/.test(p)).length;
      src.put("wiki/a-broken.md", "x");
      fail(src, (p) => (p.includes("broken") ? answered(500) : null));
      const listing = src.list.bind(src);
      src.list = async () => (await listing()).sort((a, b) => Number(b.path.includes("broken")) - Number(a.path.includes("broken")));
      rename(src, 6);
      const first = await step(1); // reads the broken one and nothing else
      expect(first).toMatchObject({ removed: 0, failure: expect.stringContaining("6 pages deleted from the storage still shown until the files waiting to be read have had their turn") });
      for (let i = 0; i < 6; i++) {
        forward(20);
        expect(await old()).toBe(6);
        await step(1);
      }
      // Each had its turn, and what is still missing has failed for more than ten minutes.
      expect(await old()).toBe(0);
      expect(((await catalogPages()) as string[]).filter((p) => p.startsWith("wiki/moved/"))).toHaveLength(6);
      expect(heldNotes()).toBe(0);
    }));

  it("the ten minutes begin with the first failure, not while files only wait; a day is the end in any case", () =>
    clocked(async (forward) => {
      await syncAll(env);
      const src = sources.get("alpha")!;
      const kb = parseKbs(KBS).get("alpha")!;
      rename(src, 3);
      const nothing = async () => expect(await syncKb(env.DB, kb, src, 0, false, true)).toMatchObject({ removed: 0, pending: 3 });
      await nothing();
      forward(60);
      await nothing();
      const waits = await syncKb(env.DB, kb, src, 0, false, true);
      expect(waits.failure).toBeUndefined(); // nothing is wrong
      expect(waits.detail).toContain("3 pages deleted from the storage still shown until");
      // Now they are tried, and fail.
      fail(src, (p) => (p.startsWith("wiki/moved/") ? answered(500) : null));
      expect((await syncAll(env))[0].removed).toBe(0);
      forward(9);
      expect((await syncAll(env))[0].removed).toBe(0);
      forward(1);
      expect((await syncAll(env))[0].removed).toBe(3);
      src.files.delete(note(9));
      src.put("wiki/moved/other.md", "x");
      forward(1);
      await syncKb(env.DB, kb, src, 0);
      forward(23 * 60);
      expect((await syncKb(env.DB, kb, src, 0)).removed).toBe(0);
      forward(60);
      expect((await syncKb(env.DB, kb, src, 0)).removed).toBe(1);
    }));

  it("a page that came back starts anew; nothing goes while the listing fails; an admin need not wait", () =>
    clocked(async (forward) => {
      await syncAll(env);
      const src = sources.get("alpha")!;
      const { content, sig } = src.files.get(note(3))!;
      src.files.delete(note(3));
      src.put("wiki/articles/broken.md", "x");
      fail(src, (p) => (p.includes("broken") ? timedOut : null));
      await syncAll(env);
      expect(heldNotes()).toBe(1);
      src.files.set(note(3), { content, sig });
      await syncAll(env);
      expect(heldNotes()).toBe(0);
      // Also when it came back with another text that was not read before it went again.
      src.files.delete(note(3));
      await syncAll(env);
      src.put(note(3), "other");
      await syncKb(env.DB, parseKbs(KBS).get("alpha")!, src, 0);
      expect(heldNotes()).toBe(0);
      forward(60);
      src.files.delete(note(3));
      await syncAll(env);
      expect(await catalogPages()).toContain(note(3));
      src.list = async () => {
        throw new Error("storage answered 503");
      };
      for (let i = 0; i < 3; i++) {
        forward(60);
        await syncAll(env);
        expect(await catalogPages()).toHaveLength(34);
      }
      src.list = MemorySource.prototype.list;
      src.files.set(note(3), { content, sig });
      await syncAll(env);
      src.files.delete(note(3));
      expect(await adminSync("?allow_removals=alpha")).toMatchObject({ removed: 1 });
      expect(await catalogPages()).not.toContain(note(3));
    }));

  it("a KB that changes a lot during its first sync says how to go on", async () => {
    const src = sources.get("alpha")!;
    for (let i = 30; i < 100; i++) src.put(note(i), md({ title: `Note ${i}` }, "x"));
    await syncAll(env, 60);
    for (let i = 0; i < 40; i++) {
      src.put(`wiki/moved/note-${i}.md`, "x");
      src.files.delete(note(i));
    }
    await syncAll(env);
    const res = await call("/api/kbs/alpha/catalog", { cookie: await signIn("ann") });
    expect(res.status).toBe(503);
    expect((await res.json()).error.message).toContain("POST /api/admin/sync?allow_removals=alpha");
    expect((await adminSync("?allow_removals=alpha")).failure).toBeUndefined();
    expect(await catalogPages()).toHaveLength(104);
  });

  it("a page the parser cannot take is shown as plain text and named, by every step until it is repaired", async () => {
    const src = sources.get("alpha")!;
    src.put("wiki/articles/odd.md", "---\ntitle: Odd\ntags: [{toString: 1}]\n---\nIts text.\n");
    src.put(note(5), md({ title: '\'a title with "unparsed":true in it\'' }, "x"));
    const problem = "shown as plain text, because the frontmatter or the links cannot be understood: wiki/articles/odd.md";
    expect((await syncAll(env))[0]).toMatchObject({ pending: 0, changed: true, failure: problem });
    expect(await catalogPages()).toHaveLength(35);
    const again = await adminSync();
    expect(again).toMatchObject({ read: 0, changed: false, failure: problem });
    expect(again.detail).toContain("shown as plain text: wiki/articles/odd.md");
    expect((await (await call("/api/kbs/alpha/page?path=wiki/articles/odd.md", { cookie: await signIn("ann") })).json()).content).toContain("Its text.");
    src.put("wiki/articles/odd.md", "repaired");
    expect((await syncAll(env))[0].failure).toBeUndefined();
  });

  it("names three files in the app and up to fifty for an admin", async () => {
    await syncAll(env);
    const src = sources.get("alpha")!;
    for (let i = 0; i < 60; i++) src.put(`wiki/new/n${i}.md`, "x");
    fail(src, (p) => (p.startsWith("wiki/new/") ? answered(403) : null));
    const r = await adminSync();
    expect(r.failure).toBe("60 of 60 files could not be read: storage answered 403 (wiki/new/n0.md, wiki/new/n1.md, wiki/new/n10.md and 57 more; see `detail` in the answer to POST /api/admin/sync)");
    expect(r.detail.match(/to be tried again: wiki\/new/g)).toHaveLength(50);
    expect(r.detail).toContain("and 10 more to be tried again");
  });

  it("rows D1 never takes do not hold up the good ones behind them", async () => {
    await syncAll(env);
    env.DB.raw.exec("CREATE TEMP TRIGGER odd BEFORE INSERT ON pages WHEN NEW.path LIKE '%odd%' BEGIN SELECT RAISE(ABORT, 'D1_ERROR: malformed something'); END");
    const src = sources.get("alpha")!;
    for (let i = 0; i < 40; i++) src.put(`wiki/articles/odd-${i}.md`, md({ title: "Odd" }, "x"));
    for (let i = 0; i < 40; i++) src.put(`wiki/articles/tidy-${i}.md`, md({ title: "Tidy" }, "x"));
    await syncAll(env);
    await syncAll(env);
    await syncAll(env);
    expect(((await catalogPages()) as string[]).filter((p) => p.includes("tidy-"))).toHaveLength(40);
  });
});

describe("an answer whose saving is not confirmed", () => {
  it("is tried again under the same name, in any isolate, and never stored twice", async () => {
    await syncAll(env);
    const kb = parseKbs(KBS).get("alpha")!;
    const src = sources.get("alpha")!;
    const create = src.create.bind(src);
    const names: string[] = [];
    let mode: "lost" | "kept" | "ok" = "lost";
    src.create = async (path, content) => {
      names.push(path);
      if (src.files.get(path)?.content !== content && mode !== "lost") await create(path, content);
      if (mode !== "ok") throw new Unconfirmed();
    };
    // Longer than the 50 bytes D1 allows in a LIKE pattern.
    const input = { question: "What is 檢索增強生成, and why does everybody talk about it these days_%?", answer: "a [1]", sources: [{ n: 1, path: "wiki/concepts/retrieval.md", title: "" }] };
    const at = (s: number) => new Date(2026, 10, 18, 9, 5, s);
    await expect(saveAnswer(env.DB, kb, src, input, at(1))).rejects.toBeInstanceOf(Unconfirmed);
    mode = "kept";
    await expect(saveAnswer(env.DB, kb, src, input, at(2))).rejects.toBeInstanceOf(Unconfirmed);
    mode = "ok";
    expect((await saveAnswer(env.DB, kb, src, input, at(3))).path).toBe(names[0]);
    expect(new Set(names).size).toBe(1);
    // Indexed now: known from its text, and another answer is another file.
    await syncAll(env);
    expect((await saveAnswer(env.DB, kb, src, input, at(9))).path).toBe(names[0]);
    expect((await saveAnswer(env.DB, kb, src, { ...input, answer: "b" }, at(10))).path).not.toBe(names[0]);
    expect([...src.files.keys()].filter((p) => /^outputs\/\d{8}-/.test(p))).toHaveLength(2);
    expect(env.DB.raw.prepare("SELECT count(*) AS n FROM skipped WHERE reason IS NOT NULL").get()).toEqual({ n: 0 });
  });

  it("is told apart from a refusal; the next sync finds the file or drops the note", async () => {
    await syncAll(env);
    const src = sources.get("alpha")!;
    const create = src.create.bind(src);
    const cookie = await signIn("ann");
    const post = (question: string) => call("/api/kbs/alpha/answers", { method: "POST", cookie, headers: { "content-type": "application/json" }, body: JSON.stringify({ question, answer: "a" }) });
    src.create = async () => {
      throw new Unconfirmed();
    };
    const lost = await post("Lost");
    expect(lost.status).toBe(422);
    expect((await lost.json()).error).toMatchObject({ code: "save_unconfirmed", message: expect.stringContaining("may have been saved") });
    src.create = async (path, content) => {
      await create(path, content);
      throw new Unconfirmed();
    };
    expect((await post("Kept")).status).toBe(422);
    expect((await syncAll(env))[0]).toMatchObject({ read: 1, pending: 0 });
    expect(env.DB.raw.prepare("SELECT count(*) AS n FROM skipped WHERE reason IS NOT NULL").get()).toEqual({ n: 0 });
    src.create = create;
    expect((await post("Kept")).status).toBe(200);
    expect(src.created).toHaveLength(1);
  });
});

describe("limits by bytes", () => {
  it("a step reads a bounded amount of text, not only a number of files", async () => {
    const saved = { ...limits };
    limits.stepBytes = 100_000;
    try {
      const src = sources.get("alpha")!;
      for (let i = 0; i < 10; i++) src.put(`wiki/articles/20261120-big-${i}.md`, md({ title: `Big ${i}` }, "x".repeat(40_000)));
      const kb = parseKbs(KBS).get("alpha")!;
      let most = 0;
      let steps = 0;
      for (let pending = 1; pending; steps++) {
        const before = (env.DB.raw.prepare("SELECT coalesce(sum(size), 0) AS n FROM pages").get() as { n: number }).n;
        pending = (await syncKb(env.DB, kb, src)).pending;
        most = Math.max(most, (env.DB.raw.prepare("SELECT sum(size) AS n FROM pages").get() as { n: number }).n - before);
      }
      expect(most).toBeLessThanOrEqual(100_000);
      expect(steps).toBeGreaterThanOrEqual(4);
      expect((env.DB.raw.prepare("SELECT count(*) AS n FROM pages").get() as { n: number }).n).toBe(44);
    } finally {
      Object.assign(limits, saved);
    }
  });

  it("a batch loads no more pages than it returns, and defers the rest", async () => {
    await syncAll(env);
    const paths = ["wiki/concepts/retrieval.md", "nope.md", ...Array.from({ length: 10 }, (_, i) => `wiki/articles/2026110${i}-note-${i}.md`)];
    const { pages, deferred } = await pagesWithin(env.DB, "alpha", paths, 250);
    expect(pages.size + deferred.size).toBe(11);
    expect([...pages.values()].slice(0, -1).reduce((n, p) => n + p.size, 0)).toBeLessThan(250);
    expect(deferred.has(paths.at(-1)!)).toBe(true);
  });
});

describe("search folds text and query the same way", () => {
  const hits = async (q: string) =>
    ((await (await call(`/api/kbs/alpha/search?q=${encodeURIComponent(q)}`, { cookie: await signIn("ann") })).json()).hits as { path: string }[]).map((h) => h.path);
  const toFold = () => (env.DB.raw.prepare("SELECT count(*) AS n FROM pages WHERE folded = 0").get() as { n: number }).n;
  const accents = "wiki/articles/20261105-accents.md";
  const useOld = () => {
    env.DB = sqliteD1(2);
    env.DB.raw.prepare("INSERT INTO users (name, role, kbs, password_hash) VALUES (?, ?, ?, ?)").run("ann", "admin", null, HASHES.ann);
  };

  it("finds an accented or Cyrillic word whatever its case", async () => {
    sources.get("alpha")!.put(accents, md({ title: "A name" }, "Letters by Émile Zola; Москва too."));
    await syncAll(env);
    for (const q of ["émile", "Émile", "москва", "zola"]) expect(await hits(q)).toEqual([accents]);
    expect(toFold()).toBe(0);
  });

  it("rewrites rows from before the migration through the normal sync, a budget at a time", async () => {
    useOld();
    // Rows as the version before wrote them: folded by SQLite.
    const files: Record<string, string> = { ...alphaFiles(), [accents]: md({ title: "A name" }, "Letters by Émile Zola.") };
    const gateway = new PageStore({ name: "alpha", source: new MemorySource(files), preset: "agent2kb", refreshSeconds: 0 });
    await gateway.refresh(true);
    const src = sources.get("alpha")!;
    src.files.clear();
    for (const p of gateway.all()) {
      src.files.set(p.path, { content: p.content, sig: p.sig });
      env.DB.raw
        .prepare("INSERT INTO pages (kb, path, sig, size, meta, content, lc) VALUES ('alpha', ?, ?, ?, ?, ?, lower(?))")
        .run(p.path, p.sig, p.size, JSON.stringify({ entry: p.entry, aliases: p.aliases, targets: p.targets }), p.content, p.content);
    }
    env.DB.upgrade();
    const total = toFold();
    expect(total).toBe(35);
    const kb = parseKbs(KBS).get("alpha")!;
    // No budget: published, nothing rewritten yet, and searched as before.
    await syncKb(env.DB, kb, src, 0);
    expect(toFold()).toBe(total);
    expect(await hits("zola")).toEqual([accents]);
    // The KB after it has new pages: they come first, the old text gets what is left.
    const beta = sources.get("beta")!;
    for (let i = 0; i < 4; i++) beta.put(`wiki/concepts/new-${i}.md`, md({ title: `New ${i}` }, "x"));
    const [first, second] = await syncAll(env, 20);
    expect(second).toMatchObject({ kb: "beta", read: 5, pending: 0, changed: true });
    expect(first).toMatchObject({ read: 0, refolded: 15, changed: false });
    expect(toFold()).toBe(total - 15);
    await syncAll(env, 20);
    expect(toFold()).toBe(0);
    expect(src.reads).toBe(0); // from the index, not from the storage
    expect(await hits("émile")).toEqual([accents]);
    expect((await syncAll(env, 20))[0].refolded).toBeUndefined();
  });

  it("keeps a page whose rewritten text no longer fits a row", async () => {
    useOld();
    const path = "wiki/articles/20261101-full.md";
    // "İ" grows when folded: 2 bytes become 3.
    const content = "İ".repeat(490_000);
    const meta = JSON.stringify({ entry: { path, title: "Full", date: "", tags: [], kind: "article", trust: "", source: "", original_link: "", etag: "s", size: 1, modified: null }, aliases: [], targets: [] });
    env.DB.raw.prepare("INSERT INTO pages (kb, path, sig, size, meta, content, lc) VALUES ('alpha', ?, 's', 980000, ?, ?, lower(?))").run(path, meta, content, content);
    env.DB.upgrade();
    const src = sources.get("alpha")!;
    src.files.clear();
    src.files.set(path, { content, sig: "s" });
    expect((await syncAll(env))[0].failure).toBeUndefined();
    expect(toFold()).toBe(0);
    expect((env.DB.raw.prepare("SELECT count(*) AS n FROM pages").get() as { n: number }).n).toBeGreaterThan(0);
    expect(env.DB.raw.prepare("SELECT length(content) AS n FROM pages WHERE path = ?").get(path)).toEqual({ n: 490_000 });
  });
});

describe("pages stored by a version that read them otherwise", () => {
  const files = {
    "concepts.md": "# All concepts\n\n[one](notes/one.md)\n",
    "notes/one.md": "# One thing\n\n**Date:** 2026-02-03\n",
    "notes/2026_01_05.md": "[x](one.md)\n",
  };
  const kb = parseKbs(JSON.stringify({ gamma: { s3: { endpoint: "https://s3.example.org", bucket: "b", access_key: "a", secret_key: "b" } } })).get("gamma")!;
  const rows = () => env.DB.raw.prepare("SELECT path, meta FROM pages WHERE kb = 'gamma' ORDER BY path").all() as { path: string; meta: string }[];
  const titles = async () => {
    const row = env.DB.raw.prepare("SELECT version FROM kbs WHERE name = 'gamma'").get() as { version: string };
    const body = JSON.parse((await catalog(env.DB, "gamma", row.version))!) as { layout?: string; pages: { title: string; date: string; links: number[] }[] };
    return { version: row.version, layout: body.layout, pages: body.pages.map((p) => [p.title, p.date, p.links.length]) };
  };
  /** As stored before pages had rules: the file name as the title, no rules, a version of paths and signatures. */
  const asBefore = () => {
    for (const r of rows()) {
      const { entry } = JSON.parse(r.meta) as { entry: Record<string, unknown> };
      const old = { entry: { ...entry, title: r.path.split("/").pop()!.slice(0, -3), date: "" }, aliases: [], targets: [] };
      env.DB.raw.prepare("UPDATE pages SET meta = ? WHERE kb = 'gamma' AND path = ?").run(JSON.stringify(old), r.path);
    }
    env.DB.raw.prepare("UPDATE kbs SET version = 'old' WHERE name = 'gamma'").run();
  };
  const now = [["All concepts", "", 1], ["2026-01-05", "2026-01-05", 1], ["One thing", "2026-02-03", 0]];

  it("are worked out again from the stored text by the next sync, and the catalogue gets a new version", async () => {
    const src = new MemorySource(files);
    await syncKb(env.DB, kb, src);
    const fresh = await titles();
    expect(fresh).toMatchObject({ layout: "markdown", pages: now });
    asBefore();
    src.reads = 0;
    expect(await syncKb(env.DB, kb, src)).toMatchObject({ read: 0, changed: true, pending: 0 });
    expect(src.reads).toBe(0);
    expect(await titles()).toEqual(fresh);
    expect(await syncKb(env.DB, kb, src)).toMatchObject({ changed: false });
  });

  it("a step does part of a large KB, and every step gives a new version", async () => {
    const src = new MemorySource(files);
    await syncKb(env.DB, kb, src);
    const { version } = await titles();
    asBefore();
    const all = limits.stepBytes;
    const seen = new Set<string>();
    try {
      limits.stepBytes = 1;
      for (let i = 0; i < 3; i++) {
        expect((await syncKb(env.DB, kb, src)).changed).toBe(true);
        seen.add((await titles()).version);
      }
      expect((await syncKb(env.DB, kb, src)).changed).toBe(false);
    } finally {
      limits.stepBytes = all;
    }
    expect(seen.size).toBe(3);
    expect(await titles()).toMatchObject({ version, pages: now });
  });

  it("another layout in the configuration takes effect without reindexing", async () => {
    const src = new MemorySource(files);
    await syncKb(env.DB, kb, src);
    await syncKb(env.DB, { ...kb, layout: "obsidian" }, src);
    expect(await titles()).toMatchObject({ layout: "obsidian", pages: [["concepts", "", 1], ["2026_01_05", "2026-01-05", 1], ["one", "2026-02-03", 0]] });
  });

  it("agent2kb rows hold what they always held, and are not touched", async () => {
    const src = new MemorySource(alphaFiles());
    const a2kb = { ...kb, layout: "agent2kb" as const };
    await syncKb(env.DB, a2kb, src);
    expect(rows().every((r) => Object.keys(JSON.parse(r.meta) as object).join() === "entry,aliases,targets")).toBe(true);
    const gateway = new PageStore({ name: "gamma", source: src, preset: "agent2kb", refreshSeconds: 0 });
    await gateway.refresh(true);
    expect((await titles()).version).toBe(gateway.version);
    expect(await syncKb(env.DB, a2kb, src)).toMatchObject({ changed: false });
  });

  it("pages that fill their rows do not keep the others from their turn, and are named", async () => {
    // Many of them, first by name, with more links than there is room for beside their text.
    const full: Record<string, string> = {};
    for (let i = 0; i < 30; i++) full[`a${String(i).padStart(2, "0")}.md`] = `# ${"A long heading ".repeat(6)}${i}\n${"x".repeat(960_000)}`;
    const src = new MemorySource({ ...full, ...files });
    for (let i = 0; i < 6; i++) await syncKb(env.DB, kb, src);
    asBefore();
    const names = Object.keys(full);
    env.DB.raw.exec("CREATE TEMP TRIGGER no_room BEFORE UPDATE ON pages WHEN OLD.path LIKE 'a%' AND length(NEW.meta) > length(OLD.meta) + 60 BEGIN SELECT RAISE(ABORT, 'D1_ERROR: string or blob too big: SQLITE_TOOBIG'); END");
    src.reads = 0;
    await syncKb(env.DB, kb, src);
    // The small ones are done in the first step.
    const small = rows().filter((r) => !names.includes(r.path));
    expect(small.map((r) => (JSON.parse(r.meta) as { rules?: string }).rules)).toEqual(["markdown/4", "markdown/4", "markdown/4"]);
    let last = await syncKb(env.DB, kb, src, undefined, false, true);
    for (let i = 0; i < 8 && last.changed; i++) last = await syncKb(env.DB, kb, src, undefined, false, true);
    expect(last.changed).toBe(false);
    expect(src.reads).toBe(0);
    expect(rows().every((r) => (JSON.parse(r.meta) as { rules?: string }).rules === "markdown/4")).toBe(true);
    expect(rows().filter((r) => (JSON.parse(r.meta) as { kept?: boolean }).kept).map((r) => r.path)).toEqual(names);
    expect(last.failure).toContain("30 page(s) keep the title, date and links an earlier version gave them");
    expect(last.detail).toContain("as an earlier version read it: a00.md");
  });

  it("an exclude rule that matches nothing is named in the answer to a sync", async () => {
    const src = new MemorySource(files);
    expect((await syncKb(env.DB, { ...kb, exclude: ["notes", "nots"] }, src, undefined, false, true)).detail).toContain('exclude leaves nothing out for "nots"');
  });

  it("exclude leaves files out here too", async () => {
    const src = new MemorySource(files);
    await syncKb(env.DB, { ...kb, exclude: ["notes"] }, src);
    expect(rows().map((r) => r.path)).toEqual(["concepts.md"]);
    expect(() => parseKbs(JSON.stringify({ gamma: { exclude: "notes", s3: { endpoint: "https://s3.example.org", bucket: "b", access_key: "a", secret_key: "b" } } }))).toThrow(/exclude must be a list/);
  });
});

describe("Ask finds the same pages here, on the gateway and on the device", () => {
  // More pages than are read in full, terms at the very ends of a file, words inside words.
  const files: Record<string, string> = {
    "wiki/rag.md": md({ title: "RAG", tags: "[retrieval]" }, "Retrieval, then generation."),
    "wiki/start.md": "rag first",
    "wiki/end.md": md({ title: "End" }, "At the end: LLMs and RAG").trimEnd(),
    "wiki/storage.md": md({ title: "Storage" }, "Fragments in storage, ragged. Said again: c++ and node.js, v0.3.4."),
    "wiki/vector.md": md({ title: "向量搜尋" }, "用RAG做向量搜尋。Émile wrote it."),
    "wiki/concepts/cache.md": md({ title: "Cache" }, "Caches and caching. [[RAG]]"),
    "raw/cache.md": md({ title: "Cache, the source" }, "cached ".repeat(30)),
    "wiki/index.md": md({ title: "Index" }, "rag cache storage"),
  };
  for (let i = 0; i < 120; i++) files[`wiki/n${String(i).padStart(3, "0")}.md`] = md({ title: `Note ${i}`, date: "2026-11-01" }, `How does it work? ${"cache ".repeat(i % 14)}${i % 3 ? "storage" : "vector"} ${i % 40 ? "" : "kafka"}`);

  it.each([
    "How does caching work?", "What is RAG?", "What are LLMs?", "Is it C++ or node.js?", "What changed in v0.3.4?", "What did ÉMILE write?", "向量搜尋係點運作?", "什麼是向量搜尋？", "點樣用 RAG 做 cache?",
    "Kafka vs storage, for caching?", "How do I grow tomatoes?", "What is it?", "%_*[a-z]?", "'; DROP TABLE pages; --", "???",
  ])("%s", async (q) => {
    const src = new MemorySource(files);
    sources.set("alpha", src);
    await syncAll(env);
    const gateway = new PageStore({ name: "alpha", source: src, preset: "auto", refreshSeconds: 0 });
    await gateway.refresh(true);
    const expected = new Searcher(gateway).searchQuestion(q, 50);
    const res = await call(`/api/kbs/alpha/search?for=question&limit=50&q=${encodeURIComponent(q)}`, { cookie: await signIn("ann") });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(expected);
    const kb = new KbIndex(JSON.parse(gateway.catalog().body) as Catalog);
    const device = questionSearch(kb, new Map([...gateway.all()].map((p) => [p.path, { path: p.path, etag: p.sig, content: p.content }])), q, 50);
    expect(device.map((h) => kb.pages[h.index].path)).toEqual(expected.hits.map((h) => h.path));
    if (q === "What is RAG?") expect(expected.hits.map((h) => h.path)).toEqual(expect.not.arrayContaining(["wiki/storage.md", "wiki/index.md"]));
    if (q === "How does caching work?") expect(expected.hits).toHaveLength(50);
  });

  // In four parts: a statement for each word, over a page for each word, is the most work there is here.
  it.each([0, 1, 2, 3])("about any word, in any layout, with the page of that name first (part %i)", async (part) => {
    const pages: Record<string, string> = { "wiki/changes.md": md({ title: "Release notes" }, "log map run tag stop plan size rose case tax box bus start. ".repeat(12)) };
    WORDS.forEach((word, i) => (pages[`wiki/w${i}.md`] = md({ title: JSON.stringify(word) }, "Some text.")));
    const src = new MemorySource(pages);
    sources.set("alpha", src);
    for (let i = 0; i < 40 && (await syncAll(env))[0].pending; i++);
    const gateway = new PageStore({ name: "alpha", source: src, preset: "auto", refreshSeconds: 0 });
    await gateway.refresh(true);
    const searcher = new Searcher(gateway);
    const { version } = env.DB.raw.prepare("SELECT version FROM kbs WHERE name = 'alpha'").get() as { version: string };
    const wrong: string[] = [];
    for (const word of WORDS.filter((_, i) => i % 4 === part)) {
      const found = await searchQuestion(env.DB, "alpha", version, `How does ${word} work?`, 8);
      if (found.hits[0]?.title !== word) wrong.push(word);
      expect(found).toEqual(searcher.searchQuestion(`How does ${word} work?`, 8));
    }
    expect(wrong).toEqual([]);
    // Several words at once, in forms of their own.
    for (let i = part; i < 100; i += 4) {
      const q = Array.from({ length: 2 + (i % 5) }, (_, n) => WORDS[(i * 7919 + n * 104729) % WORDS.length]).join(" and ");
      expect(await searchQuestion(env.DB, "alpha", version, q, 50)).toEqual(searcher.searchQuestion(q, 50));
    }
  });

  it("a note is found by the name of its file on both servers", async () => {
    const src = new MemorySource({ "log/2026-01-10-day.md": "# Day 0\n\nA meeting.", "b.md": "# B\n\nA meeting." });
    const kb = { ...parseKbs(JSON.stringify({ gamma: { s3: { endpoint: "https://s3.example.org", bucket: "b", access_key: "a", secret_key: "b" } } })).get("gamma")!, layout: "markdown" as const };
    await syncKb(env.DB, kb, src);
    const { version } = env.DB.raw.prepare("SELECT version FROM kbs WHERE name = 'gamma'").get() as { version: string };
    const gateway = new PageStore({ name: "gamma", source: src, preset: "markdown", refreshSeconds: 0 });
    await gateway.refresh(true);
    for (const q of ["2026-01", "2026-01 meeting", "-day", "meeting"]) {
      const found = await search(env.DB, "gamma", version, q, 8);
      expect(found).toEqual(new Searcher(gateway).search(q, 8));
      expect(found.hits.map((h) => h.path)).toContain("log/2026-01-10-day.md");
    }
  });

  it("the longest question stays within what D1 binds to one statement (100)", async () => {
    await syncAll(env);
    const bound: number[] = [];
    const prepare = env.DB.prepare.bind(env.DB);
    vi.spyOn(env.DB, "prepare").mockImplementation((sql) => (bound.push(sql.split("?").length - 1), prepare(sql)));
    // Those with the most forms first: as many as are looked for at all.
    const forms = (w: string) => new Set([w, ...formsOf(w)]).size;
    const q = [...WORDS].sort((a, b) => forms(b) - forms(a)).slice(0, MAX_QUESTION_TERMS).join(" ");
    expect(q.length).toBeLessThan(500);
    expect((await call(`/api/kbs/alpha/search?for=question&q=${encodeURIComponent(q)}`, { cookie: await signIn("ann") })).status).toBe(200);
    expect(Math.max(...bound)).toBeGreaterThan(80);
    expect(Math.max(...bound)).toBeLessThanOrEqual(100);
  });

  it("without `for`, search still wants every word as typed", async () => {
    await syncAll(env);
    const cookie = await signIn("ann");
    const hits = async (q: string) => ((await (await call(`/api/kbs/alpha/search?q=${encodeURIComponent(q)}`, { cookie })).json()) as { hits: unknown[] }).hits.length;
    expect([await hits("vector database"), await hits("what is a vector database?")]).toEqual([expect.any(Number), 0]);
    expect(await hits("vector database")).toBeGreaterThan(0);
  });
});

describe("pictures and other attachments", () => {
  const latin1 = (b: Uint8Array) => String.fromCharCode(...b);
  const files = (more: Record<string, string> = {}) => ({
    "wiki/concepts/plans.md": md({ title: "Plans" }, "![](../../img/plan.png) and [the spec](../../files/spec.pdf), ![](fake.png), ![](_x/y.png)"),
    "wiki/concepts/other.md": md({ title: "Other" }, "None."),
    "img/plan.png": latin1(PNG),
    "files/spec.pdf": latin1(PDF),
    "wiki/concepts/fake.png": "<html>",
    "wiki/concepts/_x/y.png": latin1(PNG),
    ...more,
  });
  const file = (cookie: string, page: string, wanted: string, init: RequestInit = {}) =>
    call(`/api/kbs/alpha/file?page=${encodeURIComponent(page)}&file=${encodeURIComponent(wanted)}`, { cookie, ...init });
  const code = async (r: Response) => `${r.status} ${(await r.json()).error.code}`;
  const rows = (where = "") => (env.DB.raw.prepare(`SELECT count(*) AS n FROM catalog_parts WHERE kb = 'alpha' ${where}`).get() as { n: number }).n;
  beforeEach(() => {
    sources.set("alpha", new MemorySource(files()));
  });

  it("are read from the bucket when somebody looks, and never while syncing", async () => {
    await syncAll(env);
    const src = sources.get("alpha")!;
    expect(src.opened).toEqual([]);
    expect(src.reads).toBe(2); // the two pages
    const ann = await signIn("ann");
    const res = await file(ann, "wiki/concepts/plans.md", "/img/plan.png");
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
    expect(Object.fromEntries(res.headers)).toMatchObject({ "content-type": "image/png", "content-disposition": "inline", "x-content-type-options": "nosniff", "cache-control": "private, no-cache", "cross-origin-resource-policy": "same-origin" });
    expect(res.headers.get("content-security-policy")).toContain("sandbox");
    const pdf = await file(ann, "wiki/concepts/plans.md", "/files/spec.pdf");
    expect(pdf.headers.get("content-disposition")).toMatch(/^attachment/);
    const known = await file(ann, "wiki/concepts/plans.md", "/img/plan.png", { headers: { "if-none-match": res.headers.get("etag")! } });
    expect([known.status, await known.text()]).toEqual([304, ""]);
  });

  it("are not given for a link that nobody sees", async () => {
    const page = (open: string, close: string) => md({ title: "Draft" }, `<details>\n<summary>Draft\n${open}\n\n[pay](../../files/spec.pdf)\n\n${close}\n</details>`);
    sources.set("alpha", new MemorySource(files({ "wiki/concepts/hid.md": page("<!--", "-->"), "wiki/concepts/gone.md": page("<template>", "</template>"), "wiki/concepts/seen.md": page("</summary>", "") })));
    await syncAll(env);
    const ann = await signIn("ann");
    const status = async (name: string) => {
      const res = await file(ann, `wiki/concepts/${name}.md`, "/files/spec.pdf");
      await res.arrayBuffer(); // gives the turn back
      return res.status;
    };
    expect([await status("hid"), await status("gone"), await status("seen")]).toEqual([404, 404, 200]);
  });

  it("a person who has very much read waits for more of it, and nobody else does", async () => {
    // Too many brackets to be looked through, so that they cost this test nothing; they count all the same.
    const long = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`wiki/concepts/long${i}.md`, md({ title: `Long ${i}` }, `![](../../img/plan.png)\n\n${"[ ".repeat(450_000)}`)]));
    sources.set("alpha", new MemorySource(files({ ...long, "wiki/concepts/new.md": md({ title: "New" }, "![](../../img/plan.png)"), "wiki/concepts/newer.md": md({ title: "Newer" }, "![](../../img/plan.png)") })));
    await syncAll(env);
    env.DB.raw.prepare("UPDATE users SET kbs = ? WHERE name = 'bob'").run('["alpha"]');
    // Some time ago, so that later tests find nothing of it.
    let then = Date.now() - 3_600_000;
    const now = vi.spyOn(Date, "now").mockImplementation(() => then);
    try {
      const ann = await signIn("ann");
      const get = async (who: string, page: string) => {
        const res = await file(who, `wiki/concepts/${page}.md`, "/img/plan.png");
        await res.arrayBuffer();
        return res.status;
      };
      expect(await get(ann, "plans")).toBe(200);
      for (let i = 0; i < 9; i++) expect(await get(ann, `long${i}`)).toBe(404);
      expect([await get(ann, "new"), await get(ann, "plans")]).toEqual([429, 200]);
      expect([await get(await signIn("bob"), "newer"), await get(ann, "new")]).toEqual([200, 429]);
      then += 60_000;
      expect(await get(ann, "new")).toBe(200);
    } finally {
      now.mockRestore();
    }
  }, 120_000);

  it("costs a few statements and one request to the bucket for each picture, and a sync that finds nothing new no more than with none", async () => {
    const src = sources.get("alpha")!;
    await syncAll(env);
    const ann = await signIn("ann");
    const cost = async (run: () => Promise<unknown>) => {
      const before = env.DB.statements;
      await run();
      return env.DB.statements - before;
    };
    const one = () => file(ann, "wiki/concepts/plans.md", "/img/plan.png");
    await one(); // the list is read into this isolate
    src.opened = [];
    const page = await cost(() => call("/api/kbs/alpha/page?path=wiki/concepts/plans.md", { cookie: ann }));
    expect(await cost(one)).toBeLessThanOrEqual(page + 1);
    expect(src.opened).toHaveLength(1);
    const kb = parseKbs(KBS).get("alpha")!;
    const idle = await cost(() => syncKb(env.DB, kb, src));
    const off = { ...kb, attachments: false as const };
    await syncKb(env.DB, off, src); // takes the list away
    expect(idle).toBe(await cost(() => syncKb(env.DB, off, src)));
    expect(idle).toBeLessThan(8);
  });

  it("only what a page names, only for whoever may read the KB", async () => {
    await syncAll(env);
    const ann = await signIn("ann");
    expect(await code(await file(ann, "wiki/concepts/other.md", "/img/plan.png"))).toBe("404 not_found");
    expect(await code(await file(ann, "wiki/concepts/none.md", "/img/plan.png"))).toBe("404 not_found");
    expect(await code(await file(ann, "wiki/concepts/plans.md", "/wiki/concepts/_x/y.png"))).toBe("404 not_found"); // agent2kb hides `_` folders
    expect(sources.get("alpha")!.opened).toEqual([]); // none of that was asked of the bucket
    expect(await code(await file(ann, "wiki/concepts/plans.md", "/wiki/concepts/fake.png"))).toBe("415 wrong_type");
    expect(await code(await file(await signIn("bob"), "wiki/concepts/plans.md", "/img/plan.png"))).toBe("404 unknown_kb");
    expect((await file("", "wiki/concepts/plans.md", "/img/plan.png")).status).toBe(401);
  });

  it("not another file of a name the page shows, nor one it only writes about", async () => {
    const other = `${latin1(PNG)}\0`;
    const src = new MemorySource(files({
      "other/plan.png": other,
      "wiki/concepts/second.md": md({ title: "Second" }, "![](../../other/plan.png)"),
      "wiki/concepts/bare.md": md({ title: "Bare" }, "![[plan.png]]"),
      "wiki/concepts/prose.md": md({ title: "Prose" }, "img/plan.png, `![](../../img/plan.png)`\n\n```\n![[plan.png]]\n```"),
    }));
    sources.set("alpha", src);
    await syncAll(env);
    const ann = await signIn("ann");
    const at = (name: string) => `wiki/concepts/${name}.md`;
    const size = async (page: string, wanted: string) => (await (await file(ann, at(page), wanted)).arrayBuffer()).byteLength;
    expect(await size("plans", "/img/plan.png")).toBe(PNG.length);
    expect(await size("second", "/other/plan.png")).toBe(PNG.length + 1);
    expect(await size("bare", "plan.png")).toBe(PNG.length);
    src.opened = [];
    for (const [page, wanted] of [
      ["plans", "/other/plan.png"], ["plans", "plan.png"], ["plans", "other/plan.png"], ["second", "/img/plan.png"], ["second", "plan.png"], ["bare", "/other/plan.png"], ["bare", "/img/plan.png"],
      ["prose", "/img/plan.png"], ["prose", "plan.png"],
    ]) expect(await code(await file(ann, at(page), wanted)), `${page} ${wanted}`).toBe("404 not_found");
    expect(src.opened).toEqual([]);
  });

  it("a bucket that refuses is said to have, and pages stay as they are", async () => {
    await syncAll(env);
    sources.get("alpha")!.refuseFiles = true;
    const ann = await signIn("ann");
    expect(await code(await file(ann, "wiki/concepts/plans.md", "/img/plan.png"))).toBe("502 storage_error");
    expect((await call("/api/kbs/alpha/catalog", { cookie: ann })).status).toBe(200);
  });

  it("an answer saved from Ask names no files", async () => {
    await syncAll(env);
    const src = sources.get("alpha")!;
    const ann = await signIn("ann");
    const saved = await call("/api/kbs/alpha/answers", { method: "POST", cookie: ann, headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "q", answer: "![](/files/spec.pdf) spec.pdf", sources: [] }) });
    expect(saved.status).toBe(200);
    expect(await code(await file(ann, (await saved.json()).path, "/files/spec.pdf"))).toBe("404 not_found");
    expect(src.opened).toEqual([]);
  });

  it("the list stands beside the catalogue: written when it changes, kept when a new catalogue is published, and changes no version", async () => {
    await syncAll(env);
    const version = () => (env.DB.raw.prepare("SELECT version FROM kbs WHERE name = 'alpha'").get() as { version: string }).version;
    const before = version();
    expect(rows("AND version LIKE 'files:%'")).toBe(1);
    const list = () => (env.DB.raw.prepare("SELECT version, data FROM catalog_parts WHERE version LIKE 'files:%'").all() as { version: string; data: string }[]);
    const first = list();
    expect(first[0].data.split("\n")).toEqual(["files/spec.pdf", "img/plan.png", "wiki/concepts/fake.png"]);
    await syncAll(env);
    expect(list()).toEqual(first);
    const src = sources.get("alpha")!;
    src.put("img/new.png", latin1(PNG));
    expect((await syncAll(env))[0]).toMatchObject({ read: 0, changed: false });
    expect(version()).toBe(before);
    expect(list()).toHaveLength(1);
    expect(list()[0].data).toContain("img/new.png");
    src.put("wiki/concepts/plans.md", md({ title: "Plans" }, "![[new.png]]"));
    await syncAll(env);
    expect(version()).not.toBe(before);
    expect(rows("AND version LIKE 'files:%'")).toBe(1);
    const ann = await signIn("ann");
    expect((await file(ann, "wiki/concepts/plans.md", "new.png")).status).toBe(200);
    expect((await (await call("/api/kbs/alpha/catalog", { cookie: ann })).text())).not.toContain("new.png");
  });

  it("a list in several parts is one list", async () => {
    limits.catalogPartChars = 300;
    try {
      const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`img/p${i}.png`, latin1(PNG)]));
      sources.set("alpha", new MemorySource(files({ ...many, "wiki/concepts/last.md": md({ title: "L" }, "![[p0.png]] ![[p31.png]] ![[p59.png]]") })));
      await syncAll(env);
      expect(rows("AND version LIKE 'files:%'")).toBeGreaterThan(2);
      const ann = await signIn("ann");
      for (const n of ["p0.png", "p31.png", "p59.png"]) expect((await file(ann, "wiki/concepts/last.md", n)).status, n).toBe(200);
    } finally {
      limits.catalogPartChars = 500_000;
    }
  });

  it("a list that cannot be stored does not keep pages from being served", async () => {
    const db = env.DB;
    const batch = db.batch.bind(db);
    const failing = Object.assign(Object.create(db), { batch, prepare: (q: string) => {
      if (q.includes("SELECT DISTINCT version FROM catalog_parts")) throw new Error("D1_ERROR: too large");
      return db.prepare(q);
    } });
    const r = await syncKb(failing, parseKbs(KBS).get("alpha")!, sources.get("alpha")!, 100, false, true);
    expect(r.pending).toBe(0);
    const ann = await signIn("ann");
    expect((await call("/api/kbs/alpha/catalog", { cookie: ann })).status).toBe(200);
    expect(await code(await file(ann, "wiki/concepts/plans.md", "/img/plan.png"))).toBe("404 not_found");
    expect(r.detail).toContain("the list of attachments was not stored");
    await syncAll(env); // the next step
    expect((await file(ann, "wiki/concepts/plans.md", "/img/plan.png")).status).toBe(200);
  });

  it("`attachments: false` takes the list away and answers as for no attachments at all", async () => {
    await syncAll(env);
    env.READER_KBS = JSON.stringify({ ...JSON.parse(KBS), alpha: { ...JSON.parse(KBS).alpha, attachments: false } });
    const ann = await signIn("ann");
    expect(await code(await file(ann, "wiki/concepts/plans.md", "/img/plan.png"))).toBe("404 attachments_off");
    await syncAll(env);
    expect(rows("AND version LIKE 'files:%'")).toBe(0);
    const { kbs } = await (await call("/api/kbs", { cookie: ann })).json();
    expect(kbs.map((k: { name: string; attachments: boolean }) => [k.name, k.attachments])).toEqual([["alpha", false], ["beta", true]]);
    expect(() => parseKbs(JSON.stringify({ a: { ...JSON.parse(KBS).alpha, attachments: "no" } }))).toThrow(/attachments must be true or false/);
  });
});
