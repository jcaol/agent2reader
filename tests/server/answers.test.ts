// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { answerFile, answerPath, answerSlug } from "../../server/src/answers";
import { parseArgs } from "../../server/src/config";
import { createGateway } from "../../server/src/http";
import { splitFrontmatter } from "../../server/src/store";
import { FolderSource, S3Source } from "../../server/src/source";
import { Unconfirmed } from "../../server/src/entry";
import { PageStore } from "../../server/src/store";

const roots: string[] = [];
function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "reader-ans-"));
  roots.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}
const servers: Server[] = [];
afterAll(() => {
  roots.forEach((r) => rmSync(r, { recursive: true, force: true }));
  servers.forEach((s) => s.close());
});

const now = new Date(2026, 10, 18, 9, 5, 7);

describe("answer files", () => {
  it("names them like a2kb query --save, by layout", () => {
    expect(answerSlug("What is Redis? (caching)")).toBe("What-is-Redis-caching");
    expect(answerSlug("快取點樣運作?")).toBe("快取點樣運作");
    expect(answerSlug("???")).toBe("untitled");
    expect(answerPath("agent2kb", "What is Redis?", now)).toBe("outputs/20261118-090507-What-is-Redis.md");
    expect(answerPath("llm-wiki", "x", now)).toBe("wiki/answers/20261118-090507-x.md");
    expect(answerPath("obsidian", "x", now)).toBe("answers/20261118-090507-x.md");
  });

  it("writes frontmatter the layout reads, the answer verbatim and the cited pages", () => {
    const input = {
      question: 'Why "cache": now?',
      answer: "Because [1].\n\n---\n\nmore",
      sources: [{ n: 1, path: "wiki/concepts/redis.md", title: "Redis | store" }],
      model: "claude-opus-5-5",
    };
    const file = answerFile("agent2kb", input, now);
    const { fm, body } = splitFrontmatter(file);
    expect(fm).toMatchObject({ title: 'Why "cache": now?', source_kind: "query_output", date: "2026-11-18" });
    expect(fm.source_meta).toMatchObject({ actor: "user", via: "agent2reader", model: "claude-opus-5-5", sources: ["wiki/concepts/redis.md"] });
    expect(body).toContain("Because [1].\n\n---\n\nmore");
    expect(body).toContain("1. [[concepts/redis|Redis   store]]");
    expect(splitFrontmatter(answerFile("llm-wiki", input, now)).fm.type).toBe("answer");
  });
});

describe("saving into a store", () => {
  const files = {
    "wiki/concepts/redis.md": "---\ntitle: Redis\n---\nA store.\n",
    "raw/x.md": "---\ntitle: X\n---\nraw\n",
    "outputs/.gitkeep": "",
  };

  it("is refused unless the KB allows it", async () => {
    const store = new PageStore({ name: "alpha", source: new FolderSource(tree(files)), preset: "auto", refreshSeconds: 0 });
    await store.refresh(true);
    expect(store.info().can_save).toBe(false);
    await expect(store.saveAnswer({ question: "q", answer: "a", sources: [] })).rejects.toThrow("off");
  });

  it("writes a new page, takes titles from the KB, drops unknown sources, never overwrites", async () => {
    const root = tree(files);
    const store = new PageStore({ name: "alpha", source: new FolderSource(root), preset: "auto", refreshSeconds: 0, canSave: true });
    await store.refresh(true);
    const path = await store.saveAnswer(
      { question: "What is Redis?", answer: "A store [1].", sources: [{ n: 1, path: "wiki/concepts/redis.md", title: "forged" }, { n: 2, path: "wiki/nope.md", title: "x" }] },
      now,
    );
    expect(path).toBe("outputs/20261118-090507-What-is-Redis.md");
    const text = readFileSync(join(root, path), "utf8");
    expect(text).toContain("1. [[concepts/redis|Redis]]");
    expect(text).not.toContain("forged");
    expect(text).not.toContain("nope");
    const kinds = Object.fromEntries((JSON.parse(store.catalog().body).pages as { path: string; kind: string }[]).map((p) => [p.path, p.kind]));
    expect(kinds[path]).toBe("query_output");
    await expect(store.saveAnswer({ question: "What is Redis?", answer: "again", sources: [] }, now)).rejects.toThrow();
  });

  it("the same answer again gets the file it has; another answer to the question a new one", async () => {
    const root = tree(files);
    const make = () => new PageStore({ name: "alpha", source: new FolderSource(root), preset: "auto", refreshSeconds: 0, canSave: true });
    const store = make();
    await store.refresh(true);
    const input = { question: "One", answer: "a [1]", sources: [{ n: 1, path: "wiki/concepts/redis.md", title: "" }] };
    const at = (s: number) => new Date(2026, 10, 18, 9, 5, s);
    const path = await store.saveAnswer(input, at(7));
    expect(await store.saveAnswer(input, at(30))).toBe(path);
    expect(await store.saveAnswer(input, new Date(2026, 10, 20))).toBe(path);
    expect(await store.saveAnswer({ ...input, answer: "b" }, at(31))).not.toBe(path);
    // After a restart as well: it is known from the files.
    const later = make();
    await later.refresh(true);
    expect(await later.saveAnswer(input, at(50))).toBe(path);
    expect(readdirSync(join(root, "outputs")).filter((f) => f.endsWith(".md"))).toHaveLength(2);
  });

  it("a save that was not confirmed is tried again under the same name", async () => {
    const root = tree(files);
    const source = new FolderSource(root);
    const create = source.create.bind(source);
    const names: string[] = [];
    let mode: "lost" | "kept" | "ok" = "lost";
    source.create = async (path, content) => {
      names.push(path);
      if (mode !== "lost") await create(path, content);
      if (mode !== "ok") throw new Unconfirmed();
    };
    const store = new PageStore({ name: "alpha", source, preset: "auto", refreshSeconds: 3600, canSave: true });
    await store.refresh(true);
    const input = { question: "One", answer: "a", sources: [] };
    const at = (s: number) => new Date(2026, 10, 18, 9, 5, s);
    await expect(store.saveAnswer(input, at(1))).rejects.toBeInstanceOf(Unconfirmed);
    mode = "kept";
    await expect(store.saveAnswer(input, at(2))).rejects.toBeInstanceOf(Unconfirmed);
    mode = "ok"; // it is there already: the same file, a success
    expect(await store.saveAnswer(input, at(3))).toBe(names[0]);
    expect(new Set(names).size).toBe(1);
    expect(readdirSync(join(root, "outputs")).filter((f) => f.endsWith(".md"))).toHaveLength(1);
  });

  it("is saved once written, even when the refresh after it fails or was already under way", async () => {
    const root = tree(files);
    const source = new FolderSource(root);
    const list = source.list.bind(source);
    const store = new PageStore({ name: "alpha", source, preset: "auto", refreshSeconds: 0, canSave: true });
    await store.refresh(true);
    // A refresh that listed the folder before the answer was in it, and ends after.
    let listed = () => {};
    let slow!: Promise<boolean>;
    await new Promise<void>((underWay) => {
      source.list = async () => {
        const before = await list();
        const end = new Promise<void>((r) => (listed = r));
        underWay();
        await end;
        return before;
      };
      slow = store.refresh(true);
    });
    source.list = list;
    const saving = store.saveAnswer({ question: "One", answer: "a", sources: [] }, now);
    await new Promise((r) => setTimeout(r, 20));
    listed();
    await slow;
    expect(store.get(await saving)).toBeDefined();
    source.list = async () => {
      throw new Error("storage answered 503");
    };
    const path = await store.saveAnswer({ question: "Two", answer: "a", sources: [] }, now);
    expect(existsSync(join(root, path))).toBe(true);
    expect(store.get(path)).toBeUndefined();
  });

  it("will not write through a folder link that leaves the KB", async () => {
    const outside = tree({ "keep.txt": "" });
    const root = tree({ "notes.md": "# n\n" });
    symlinkSync(outside, join(root, "answers"));
    const store = new PageStore({ name: "alpha", source: new FolderSource(root), preset: "markdown", refreshSeconds: 0, canSave: true });
    await store.refresh(true);
    await expect(store.saveAnswer({ question: "q", answer: "a", sources: [] }, now)).rejects.toThrow("outside");
    expect(readdirSync(outside)).toEqual(["keep.txt"]);
  });

  it("is switched on per KB in the config, or with --save-answers for folders", () => {
    const root = tree({ "a.md": "# a\n" });
    expect(parseArgs([root], {}, null).kbs[0].saveAnswers).toBe(false);
    expect(parseArgs(["--save-answers", root], {}, null).kbs[0].saveAnswers).toBe(true);
    const cfg = join(tree({}), "reader.yaml");
    writeFileSync(cfg, `kbs:\n  alpha:\n    folder: ${root}\n    save_answers: true\n  beta:\n    folder: ${root}\n`);
    expect(parseArgs(["--config", cfg], {}, null).kbs.map((k) => k.saveAnswers)).toEqual([true, false]);
    writeFileSync(cfg, `kbs:\n  alpha:\n    folder: ${root}\n    save_answers: "yes"\n`);
    expect(() => parseArgs(["--config", cfg], {}, null)).toThrow("true or false");
  });
});

describe("S3 writes", () => {
  it("PUTs with If-None-Match and reports a refusal by status", async () => {
    const puts: { url: string; match: string; body: string }[] = [];
    let refuse = false;
    const server = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        puts.push({ url: req.url ?? "", match: String(req.headers["if-none-match"] ?? ""), body });
        res.writeHead(refuse ? 403 : 200);
        res.end(refuse ? "<Error><Message>secret-ish detail</Message></Error>" : "");
      });
    });
    servers.push(server);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const s3 = new S3Source({ endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, bucket: "bucket", prefix: "notes", accessKeyId: "a", secretAccessKey: "b" });
    await s3.create("outputs/x y.md", "hello");
    expect(puts[0]).toMatchObject({ url: "/bucket/notes/outputs/x%20y.md", match: "*", body: "hello" });
    refuse = true;
    await expect(s3.create("outputs/z.md", "x")).rejects.toThrow(/^storage answered 403$/);
    await expect(s3.create("../escape.md", "x")).rejects.toThrow("bad path");
  });
});

describe("POST /api/kbs/<kb>/answers", () => {
  it("saves when allowed, 404 when not, 400 on a bad body, and the catalogue shows the page", async () => {
    const token = "t".repeat(24);
    const open = tree({ "wiki/concepts/redis.md": "---\ntitle: Redis\n---\nA store.\n", "raw/r.md": "x", "outputs/o.md": "o" });
    const shut = tree({ "wiki/concepts/redis.md": "---\ntitle: Redis\n---\nA store.\n", "raw/r.md": "x", "outputs/o.md": "o" });
    const stores = [
      new PageStore({ name: "open", source: new FolderSource(open), preset: "auto", refreshSeconds: 60, canSave: true }),
      new PageStore({ name: "shut", source: new FolderSource(shut), preset: "auto", refreshSeconds: 60 }),
    ];
    const probe = createServer();
    await new Promise<void>((r) => probe.listen(0, "127.0.0.1", r));
    const port = (probe.address() as AddressInfo).port;
    await new Promise<void>((r) => probe.close(() => r()));
    const server = createGateway(
      { stores, token, allowedHosts: [], allowedOrigins: [], webDir: null, login: null, trustProxy: false, log: () => {} },
      { host: "127.0.0.1", port },
    );
    servers.push(server);
    await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
    const base = `http://127.0.0.1:${port}`;
    const post = (kb: string, body: unknown) =>
      fetch(`${base}/api/kbs/${kb}/answers`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(body),
      });

    const kbs = (await (await fetch(`${base}/api/kbs`, { headers: { authorization: `Bearer ${token}` } })).json()).kbs;
    expect(kbs.map((k: { can_save: boolean }) => k.can_save)).toEqual([true, false]);
    const good = { question: "What is Redis?", answer: "A store [1].", sources: [{ n: 1, path: "wiki/concepts/redis.md" }] };
    const shutRes = await post("shut", good);
    expect(shutRes.status).toBe(404);
    expect((await shutRes.json()).error.code).toBe("saving_disabled");
    expect((await post("open", { question: "", answer: "a" })).status).toBe(400);
    const none = await post("open", null);
    expect(none.status).toBe(400);
    expect((await none.json()).error.message).toBe("body must be a JSON object");
    expect((await post("open", { question: "q", answer: "a", sources: [{ path: 1 }] })).status).toBe(400);
    expect((await post("open", { question: "q".repeat(501), answer: "a" })).status).toBe(400);
    const res = await post("open", good);
    expect(res.status).toBe(200);
    const { path } = await res.json();
    expect(path).toMatch(/^outputs\/\d{8}-\d{6}-What-is-Redis\.md$/);
    expect(existsSync(join(open, path))).toBe(true);
    expect(readdirSync(join(shut, "outputs"))).toEqual(["o.md"]);
    const cat = await (await fetch(`${base}/api/kbs/open/catalog`, { headers: { authorization: `Bearer ${token}` } })).json();
    expect(cat.pages.find((p: { path: string }) => p.path === path)?.kind).toBe("query_output");
    // Written, but the folder cannot be listed again: a success with a warning, not a 422.
    stores[0].refresh = async () => {
      throw new Error("storage answered 503");
    };
    const unlisted = await post("open", { ...good, question: "Another" });
    expect(unlisted.status).toBe(200);
    const body = await unlisted.json();
    expect(body.warning).toMatch(/was saved/);
    expect(existsSync(join(open, body.path))).toBe(true);
    // The storage did not say: not "refused", and saving again is safe.
    stores[0].saveAnswer = async () => {
      throw new Unconfirmed();
    };
    const unsure = await post("open", { ...good, question: "Third" });
    expect(unsure.status).toBe(422);
    expect((await unsure.json()).error).toMatchObject({ code: "save_unconfirmed", message: expect.stringMatching(/may have been saved.*not stored twice/) });
    // GET is not a way in.
    expect((await fetch(`${base}/api/kbs/open/answers`, { headers: { authorization: `Bearer ${token}` } })).status).toBe(405);
  });
});
