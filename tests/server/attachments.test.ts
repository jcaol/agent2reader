// @vitest-environment node
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { createServer, request, type Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword } from "../../shared/auth";
import { createGateway } from "../../server/src/http";
import { Login, loginFromEnv } from "../../server/src/login";
import { S3Source } from "../../server/src/s3";
import { FolderSource } from "../../server/src/source";
import { PageStore } from "../../server/src/store";
import { openUsersDoc, saveUsersDoc, setUser, UserFile } from "../../server/src/users";
import { MAX_FILE_BYTES } from "../../src/lib/attachments";
import { PDF, PNG, ZIP } from "../files";

const work = mkdtempSync(join(tmpdir(), "reader-files-"));
/** Another picture: a byte more. */
const PNG2 = Buffer.concat([PNG, Buffer.from([0])]);
const TOKEN = "f".repeat(32);
const servers: Server[] = [];
afterAll(() => {
  for (const s of servers) {
    s.closeAllConnections();
    s.close();
  }
  rmSync(work, { recursive: true, force: true });
});

const listen = async (server: Server, port = 0) => {
  servers.push(server);
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  return (server.address() as AddressInfo).port;
};
const freePort = async () => {
  const probe = createServer();
  await new Promise<void>((r) => probe.listen(0, "127.0.0.1", r));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((r) => probe.close(() => r()));
  return port;
};
const put = (root: string, path: string, content: string | Uint8Array) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};
const ask = (base: string, kb: string, page: string, file: string, init: RequestInit = {}) =>
  fetch(`${base}/api/kbs/${kb}/file?page=${encodeURIComponent(page)}&file=${encodeURIComponent(file)}`, { headers: { authorization: `Bearer ${TOKEN}` }, ...init });
/** What hides Markdown from who reads the page. */
const UNSEEN = [["<!--", "-->"], ["<template>", "</template>"], ["<script>", "</script>"], ["<style>", "</style>"], ["<iframe>", "</iframe>"], ["<div hidden>", "</div>"]];
const codeOf = async (res: Response) => `${res.status} ${(await res.json()).error.code}`;

describe("attachments from a folder", () => {
  let base = "";
  const root = join(work, "alpha");
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    put(work, "outside/secret.png", PNG);
    put(root, "Notes/a.md", [
      "![](../img/plan.png) ![[deep.png]] [spec](../files/spec.pdf) ![[draw.svg]] [[page.html]] ![](fake.png) ![](huge.png)",
      "![[link.png]] ![](../linked/secret.png) ![[secret.png]] ![](../.hidden/h.png) ![](../private/p.png) ![[gone.png]] ![[later.png]] ![[sheet.xlsx]]",
    ].join("\n"));
    put(root, "Notes/b.md", "Nothing here.");
    // Links nobody sees: markdown-it goes on with Markdown at the empty line, the browser with the comment.
    for (const [i, [open, close]] of UNSEEN.entries()) put(root, `Notes/draft${i}.md`, `<details>\n<summary>Draft\n${open}\n\n[pay](../files/spec.pdf) ![[deep.png]] <img src="../img/plan.png">\n\n${close}\n</details>\n`);
    put(root, "Notes/seen.md", "<details>\n<summary>Draft</summary>\n\n[pay](../files/spec.pdf)\n\n</details>\n");
    put(root, "img/plan.png", PNG);
    // The same name elsewhere, each with its own bytes and its own page.
    put(root, "other/plan.png", PNG2);
    put(root, "other/o.md", "![](plan.png)");
    put(root, "Notes/prose.md", "See img/plan.png or `![](../img/plan.png)`.\n\n```\n![[plan.png]]\n![](../other/plan.png)\n```");
    put(root, "Notes/bare.md", "![[plan.png]]");
    put(root, "other/bare.md", "![[plan.png]]");
    put(root, "x/y/deep.png", PNG);
    put(root, "files/spec.pdf", PDF);
    put(root, "files/sheet.xlsx", ZIP);
    put(root, "draw.svg", "<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>");
    put(root, "page.html", "<script>alert(1)</script>");
    put(root, "Notes/fake.png", "<!doctype html><script>alert(1)</script>");
    put(root, "Notes/huge.png", PNG);
    truncateSync(join(root, "Notes/huge.png"), MAX_FILE_BYTES + 1);
    put(root, ".hidden/h.png", PNG);
    put(root, "private/p.png", PNG);
    put(root, "gone.png", PNG);
    put(root, "swap/later.png", PNG);
    put(work, "swapped/later.png", PNG);
    symlinkSync(join(work, "outside/secret.png"), join(root, "link.png"));
    symlinkSync(join(work, "outside"), join(root, "linked"));
    put(join(work, "beta"), "b.md", "![[plan.png]]");
    put(join(work, "beta"), "plan.png", PNG);

    const usersFile = join(work, "users.yaml");
    const doc = openUsersDoc(usersFile);
    const hash = await hashPassword("a-password-0123456789", 1000);
    setUser(doc, "ann", { role: "admin", password_hash: hash });
    setUser(doc, "bob", { role: "reader", kbs: ["beta"], password_hash: hash });
    saveUsersDoc(usersFile, doc);
    const login = new Login(loginFromEnv({ READER_SESSION_SECRET: "s".repeat(48) }, new UserFile(usersFile, () => {}, 0))!);
    const store = (name: string, source: string, more = {}) => new PageStore({ name, source: new FolderSource(source), preset: "obsidian", refreshSeconds: 600, ...more });
    const port = await freePort();
    base = `http://127.0.0.1:${port}`;
    await listen(createGateway(
      { stores: [store("alpha", root, { exclude: ["private"] }), store("beta", join(work, "beta")), store("off", root, { attachments: false })], token: TOKEN, allowedHosts: [], allowedOrigins: [], webDir: null, login, trustProxy: false, log: () => {} },
      { host: "127.0.0.1", port },
    ), port);
    const { t } = await (await fetch(`${base}/auth/challenge`)).json();
    await new Promise((r) => setTimeout(r, 1300));
    for (const username of ["ann", "bob"]) {
      const res = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: base }, body: JSON.stringify({ username, password: "a-password-0123456789", t }) });
      cookies[username] = res.headers.get("set-cookie")!.split(";")[0];
    }
  });

  it("sends a picture as a picture and a document as a download, with headers of its own", async () => {
    const res = await ask(base, "alpha", "Notes/a.md", "/img/plan.png");
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
    const headers: Record<string, string> = {};
    res.headers.forEach((value, name) => (headers[name] = value));
    expect(headers).toMatchObject({
      "content-type": "image/png", "content-disposition": "inline", "content-length": String(PNG.length), "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox; frame-ancestors 'none'", "cross-origin-resource-policy": "same-origin", "cache-control": "private, no-cache",
    });
    expect(res.headers.get("vary")).toMatch(/authorization, cookie/);
    expect((await ask(base, "alpha", "Notes/a.md", "deep.png")).status).toBe(200);
    const pdf = await ask(base, "alpha", "Notes/a.md", "/files/spec.pdf");
    expect([pdf.status, pdf.headers.get("content-type"), pdf.headers.get("content-disposition")]).toEqual([200, "application/pdf", "attachment; filename*=UTF-8''spec.pdf"]);
    expect((await ask(base, "alpha", "Notes/a.md", "sheet.xlsx")).headers.get("content-disposition")).toMatch(/^attachment/);
  });

  it("answers a known copy without the bytes, and HEAD without a body", async () => {
    const etag = (await ask(base, "alpha", "Notes/a.md", "/img/plan.png")).headers.get("etag")!;
    const again = await ask(base, "alpha", "Notes/a.md", "/img/plan.png", { headers: { authorization: `Bearer ${TOKEN}`, "if-none-match": etag } });
    expect([again.status, await again.text(), again.headers.get("cache-control")]).toEqual([304, "", "private, no-cache"]);
    const head = await ask(base, "alpha", "Notes/a.md", "/img/plan.png", { method: "HEAD", headers: { authorization: `Bearer ${TOKEN}` } });
    expect([head.status, await head.text()]).toEqual([200, ""]);
  });

  it.each([
    ["an SVG", "draw.svg"], ["an HTML file", "page.html"], ["a symbolic link", "link.png"], ["a file behind a linked folder", "/linked/secret.png"], ["the same by its name", "secret.png"],
    ["a dot folder", "/.hidden/h.png"], ["an excluded folder", "/private/p.png"], ["one that is not there", "/img/none.png"], ["a note", "/Notes/b.md"],
    ["a way out", "/../outside/secret.png"], ["a way out, below", "../outside/secret.png"], ["an encoded way out", "/%2e%2e/outside/secret.png"], ["backslashes", "..\\outside\\secret.png"],
    ["an absolute path", join(work, "outside/secret.png")], ["a NUL", "/img/plan.png\0.md"], ["nothing", ""], ["a very long name", `${"a/".repeat(3000)}plan.png`],
  ])("not %s: the same answer as for no file", async (_, file) => {
    const res = await ask(base, "alpha", "Notes/a.md", file);
    const body = await res.text();
    expect([res.status, body]).toEqual([404, await (await ask(base, "alpha", "Notes/a.md", "none.png")).text()]);
  });

  it("not for a page that does not name it, or no page", async () => {
    for (const page of ["Notes/b.md", "Notes/none.md", "", "../alpha/Notes/a.md", "img/plan.png"]) expect(await codeOf(await ask(base, "alpha", page, "/img/plan.png")), page).toBe("404 not_found");
  });

  it("not one whose link nobody sees", async () => {
    for (const i of UNSEEN.keys()) for (const file of ["/files/spec.pdf", "deep.png", "/img/plan.png"]) expect((await ask(base, "alpha", `Notes/draft${i}.md`, file)).status, `${UNSEEN[i][0]} ${file}`).toBe(404);
    expect((await ask(base, "alpha", "Notes/seen.md", "/files/spec.pdf")).status).toBe(200); // one can open it
  });
  it("not another file of a name the page shows, nor one it only writes about", async () => {
    const got = async (page: string, file: string) => {
      const res = await ask(base, "alpha", page, file);
      const body = new Uint8Array(await res.arrayBuffer());
      return res.status === 200 ? (Buffer.from(body).equals(PNG2) ? "other/plan.png" : "img/plan.png") : res.status;
    };
    expect(await got("Notes/a.md", "/img/plan.png")).toBe("img/plan.png");
    expect(await got("other/o.md", "/other/plan.png")).toBe("other/plan.png");
    expect(await got("Notes/bare.md", "plan.png")).toBe("img/plan.png");
    expect(await got("other/bare.md", "plan.png")).toBe("other/plan.png");
    for (const [page, file] of [
      ["Notes/a.md", "/other/plan.png"], ["Notes/a.md", "plan.png"], ["Notes/a.md", "other/plan.png"], ["other/o.md", "/img/plan.png"], ["other/o.md", "plan.png"],
      ["Notes/bare.md", "/other/plan.png"], ["Notes/bare.md", "/img/plan.png"], ["Notes/bare.md", "other/plan.png"], ["other/bare.md", "/img/plan.png"],
      ["Notes/prose.md", "/img/plan.png"], ["Notes/prose.md", "/other/plan.png"], ["Notes/prose.md", "plan.png"],
    ]) expect(await got(page, file), `${page} ${file}`).toBe(404);
  });

  it("not what its name does not say, nor a file over the limit", async () => {
    expect(await codeOf(await ask(base, "alpha", "Notes/a.md", "/Notes/fake.png"))).toBe("415 wrong_type");
    expect(await codeOf(await ask(base, "alpha", "Notes/a.md", "/Notes/huge.png"))).toBe("413 too_large");
  });

  it("not once the file has gone, or its folder has become a link since the listing", async () => {
    rmSync(join(root, "gone.png"));
    expect(await codeOf(await ask(base, "alpha", "Notes/a.md", "gone.png"))).toBe("404 not_found");
    expect((await ask(base, "alpha", "Notes/a.md", "later.png")).status).toBe(200);
    renameSync(join(root, "swap"), join(root, "swap-old"));
    symlinkSync(join(work, "swapped"), join(root, "swap"));
    expect(await codeOf(await ask(base, "alpha", "Notes/a.md", "later.png"))).toBe("404 not_found");
  });

  it("only for whoever may read the KB", async () => {
    const as = (who: string, kb: string, page: string, file: string) => ask(base, kb, page, file, { headers: { cookie: cookies[who] ?? "" } });
    expect((await as("ann", "alpha", "Notes/a.md", "/img/plan.png")).status).toBe(200);
    expect(await codeOf(await as("bob", "alpha", "Notes/a.md", "/img/plan.png"))).toBe("404 unknown_kb");
    expect((await as("bob", "beta", "b.md", "plan.png")).status).toBe(200);
    expect((await as("nobody", "beta", "b.md", "plan.png")).status).toBe(401);
    expect((await ask(base, "alpha", "Notes/a.md", "/img/plan.png", { headers: { authorization: "Bearer wrong" } })).status).toBe(401);
  });

  it("not at all with `attachments: false`, which the list of KBs says", async () => {
    expect(await codeOf(await ask(base, "off", "Notes/a.md", "/img/plan.png"))).toBe("404 attachments_off");
    const { kbs } = await (await fetch(`${base}/api/kbs`, { headers: { authorization: `Bearer ${TOKEN}` } })).json();
    expect(kbs.map((k: { name: string; attachments: boolean }) => [k.name, k.attachments])).toEqual([["alpha", true], ["beta", true], ["off", false]]);
  });

  it("takes GET and HEAD only", async () => {
    expect((await ask(base, "alpha", "Notes/a.md", "/img/plan.png", { method: "POST", headers: { authorization: `Bearer ${TOKEN}` } })).status).toBeGreaterThanOrEqual(400);
  });
});

describe("attachments from a bucket", () => {
  const objects = new Map<string, Uint8Array | string>([
    ["kb/n/a.md", "![](plan.png) ![[big.png]] ![[slow.png]] ![[no.png]] ![[liar.png]] ![[x.png]] [[a b+c.pdf]] ![[away.png]] ![[drip.png]]"],
    ["kb/n/away.png", PNG], ["kb/n/drip.png", PNG],
    ["kb/n/plan.png", PNG], ["kb/n/a b+c.pdf", PDF], ["kb/n/big.png", PNG], ["kb/n/slow.png", PNG], ["kb/n/no.png", PNG], ["kb/n/liar.png", PNG],
    ["kb/../other/x.png", PNG], ["kb/n//x.png", PNG],
  ]);
  const asked: { key: string; known?: string }[] = [];
  /** Requests to a server that only this machine can reach. */
  let inside = 0;
  let base = "";
  let open = 0;
  let start: (fileLimits?: { sendMs?: number; idleMs?: number }, timeoutMs?: number) => Promise<string>;
  /** Requests for `slow.png` that nobody answered yet. */
  const waiting: ServerResponse[] = [];

  beforeAll(async () => {
    const internal = await listen(createServer((_, res) => void ((inside += 1), res.writeHead(200, { "content-type": "image/png" }).end(PNG))));
    const storage = createServer((req, res) => {
      const url = new URL(req.url!, "http://s");
      if (url.searchParams.has("list-type")) {
        const items = [...objects].map(([k, v]) => `<Contents><Key>${k}</Key><LastModified>2026-11-01T00:00:00.000Z</LastModified><ETag>"e1"</ETag><Size>${v.length}</Size></Contents>`);
        return void res.end(`<ListBucketResult><IsTruncated>false</IsTruncated>${items.join("")}</ListBucketResult>`);
      }
      const key = decodeURIComponent(url.pathname).replace(/^\/bucket\//, "");
      asked.push({ key, known: req.headers["if-none-match"] });
      const body = objects.get(key);
      if (key.endsWith("no.png")) return void res.writeHead(403).end("<Error><Secret>AK</Secret></Error>");
      if (key.endsWith("slow.png")) return void waiting.push(res); // not by itself
      if (key.endsWith("away.png")) return void res.writeHead(302, { location: `http://127.0.0.1:${internal}/admin.png` }).end();
      if (key.endsWith("drip.png")) {
        open += 1;
        const drip = setInterval(() => res.write(new Uint8Array(10)), 20);
        res.on("close", () => (clearInterval(drip), (open -= 1)));
        return void res.writeHead(200).write(PNG);
      }
      if (key.endsWith("big.png")) return void res.writeHead(200, { "content-length": String(MAX_FILE_BYTES + 1) }).write(PNG);
      if (key.endsWith("liar.png")) {
        open += 1;
        res.on("close", () => (open -= 1));
        res.writeHead(200, { "content-type": "text/html" }).write(PNG);
        const more = () => { while (!res.destroyed && res.write(new Uint8Array(1_000_000))); };
        res.on("drain", more);
        return more();
      }
      if (!body) return void res.writeHead(404).end();
      if (req.headers["if-none-match"] === '"e1"') return void res.writeHead(304).end();
      res.writeHead(200, { "content-type": "text/html", "content-disposition": "inline; filename=x.html", etag: '"e1"' }).end(body);
    });
    const at = await listen(storage);
    start = async (fileLimits, timeoutMs = 400) => {
      const source = new S3Source({ endpoint: `http://127.0.0.1:${at}`, bucket: "bucket", prefix: "kb/", accessKeyId: "AK", secretAccessKey: "SK", timeoutMs });
      const stores = [new PageStore({ name: "s", source, preset: "obsidian", refreshSeconds: 600 })];
      const port = await freePort();
      await listen(createGateway({ stores, token: TOKEN, allowedHosts: [], allowedOrigins: [], webDir: null, login: null, trustProxy: true, fileLimits, log: () => {} } as never, { host: "127.0.0.1", port }), port);
      return `http://127.0.0.1:${port}`;
    };
    base = await start();
  });

  it("are sent with our headers, not the bucket's, and only read when somebody asks", async () => {
    await fetch(`${base}/api/kbs/s/catalog`, { headers: { authorization: `Bearer ${TOKEN}` } });
    expect(asked.map((a) => a.key)).toEqual(["kb/n/a.md"]);
    const res = await ask(base, "s", "n/a.md", "/n/plan.png");
    expect([res.status, res.headers.get("content-type"), res.headers.get("content-disposition"), res.headers.get("etag")]).toEqual([200, "image/png", "inline", '"e1"']);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
    expect((await ask(base, "s", "n/a.md", "a b+c.pdf")).headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''a%20b%2Bc.pdf");
    const known = await ask(base, "s", "n/a.md", "/n/plan.png", { headers: { authorization: `Bearer ${TOKEN}`, "if-none-match": '"e1"' } });
    expect(known.status).toBe(304);
    expect(asked.at(-1)).toEqual({ key: "kb/n/plan.png", known: '"e1"' });
  });
  it("not from outside the prefix, nor under a key that is no path", async () => {
    const before = asked.length;
    for (const file of ["x.png", "/../other/x.png", "/n//x.png"]) expect((await ask(base, "s", "n/a.md", file)).status, file).toBe(404);
    expect(asked.length).toBe(before);
  });
  it("a refusal, silence and a file too large are said as such, without the bucket's words", async () => {
    const no = await ask(base, "s", "n/a.md", "no.png");
    expect(no.status).toBeGreaterThanOrEqual(500);
    expect(await no.text()).not.toContain("AK");
    expect((await ask(base, "s", "n/a.md", "slow.png")).status).toBeGreaterThanOrEqual(500);
    expect(await codeOf(await ask(base, "s", "n/a.md", "big.png"))).toBe("413 too_large");
  });
  it("one that never ends is cut off, and a reader who leaves ends the reading", async () => {
    const res = await ask(base, "s", "n/a.md", "liar.png");
    await expect(res.arrayBuffer()).rejects.toThrow();
    await expect.poll(() => open).toBe(0);
    // Leaves after the first piece, eight times over: every turn comes back.
    for (let i = 0; i < 10; i++) {
      await new Promise<void>((done) => {
        const r = request(`${base}/api/kbs/s/file?page=n/a.md&file=liar.png`, { headers: { authorization: `Bearer ${TOKEN}` } }, (m) => {
          expect(m.statusCode).toBe(200);
          m.once("data", () => m.destroy());
          m.once("close", () => done());
        });
        r.on("error", () => done());
        r.end();
      });
      await expect.poll(() => open).toBe(0);
    }
    expect((await ask(base, "s", "n/a.md", "/n/plan.png")).status).toBe(200);
  });
  it("a storage that sends us elsewhere is not followed, for a file, a page or a listing", async () => {
    expect((await ask(base, "s", "n/a.md", "away.png")).status).toBeGreaterThanOrEqual(500);
    const away = createServer((_, res) => void res.writeHead(302, { location: `${base}/api/health` }).end());
    const source = new S3Source({ endpoint: `http://127.0.0.1:${await listen(away)}`, bucket: "bucket", prefix: "", accessKeyId: "AK", secretAccessKey: "SK", timeoutMs: 400 });
    await expect(source.read("a.md")).rejects.toThrow("302");
    await expect(source.list()).rejects.toThrow("302");
    expect(inside).toBe(0);
  });
  it("one that takes too long is ended, and one of which the browser takes nothing", async () => {
    const short = await start({ sendMs: 300 });
    await expect((await ask(short, "s", "n/a.md", "drip.png")).arrayBuffer()).rejects.toThrow();
    await expect.poll(() => open).toBe(0);
    const idle = await start({ idleMs: 300 });
    let ended = false;
    const r = request(`${idle}/api/kbs/s/file?page=n/a.md&file=liar.png`, { headers: { authorization: `Bearer ${TOKEN}` } }, (m) => {
      m.pause(); // and never reads on
      m.on("error", () => {});
    });
    r.on("error", () => {});
    r.on("close", () => (ended = true));
    r.end();
    await expect.poll(() => open).toBe(1);
    await expect.poll(() => open, { timeout: 10_000 }).toBe(0);
    r.destroy();
    await expect.poll(() => ended).toBe(true);
  });
  /** A gateway whose bucket keeps `slow.png` until it is told to go on, however long that takes. */
  const patient = async () => start(undefined, 600_000);
  const next = () => waiting.splice(0).forEach((res) => res.writeHead(200, { etag: '"e1"' }).end(PNG));

  it("all people together have a limit too, and it is given back", async () => {
    const at = await patient();
    waiting.length = 0;
    const from = (i: number) => ({ headers: { authorization: `Bearer ${TOKEN}`, "x-forwarded-for": `192.0.2.${i % 8}` } });
    const got: number[] = [];
    const all = Array.from({ length: 40 }, async (_, i) => void got.push((await ask(at, "s", "n/a.md", "slow.png", from(i))).status));
    await expect.poll(() => [got.length, waiting.length], { timeout: 100_000 }).toEqual([8, 32]);
    expect(new Set(got)).toEqual(new Set([429]));
    next();
    await Promise.all(all);
    expect(got.filter((s) => s === 200)).toHaveLength(32);
    expect((await ask(at, "s", "n/a.md", "/n/plan.png", from(1))).status).toBe(200);
  }, 240_000);
  it("too many at once are asked to come again", async () => {
    const at = await patient();
    waiting.length = 0;
    const busy: Response[] = [];
    const all = Array.from({ length: 12 }, async () => {
      const res = await ask(at, "s", "n/a.md", "slow.png");
      if (res.status === 429) busy.push(res);
    });
    await expect.poll(() => [busy.length, waiting.length], { timeout: 100_000 }).toEqual([4, 8]);
    expect(busy[0].headers.get("retry-after")).toBe("2");
    next();
    await Promise.all(all);
  }, 240_000);
  it("without other limits a file has five minutes, and its connection one minute without taking anything", async () => {
    const at = await start();
    const timers: [number | undefined, () => void][] = [];
    const real = globalThis.setTimeout;
    const spy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void, ms?: number, ...more: unknown[]) => {
      timers.push([ms, run]);
      return (real as (...args: unknown[]) => unknown)(run, ms, ...more);
    }) as never);
    const idle: [number, () => void][] = [];
    const of = ServerResponse.prototype.setTimeout;
    const spy2 = vi.spyOn(ServerResponse.prototype, "setTimeout").mockImplementation(function (this: ServerResponse, ms: number, run?: () => void) {
      idle.push([ms, run!]);
      return of.call(this, ms, run);
    });
    try {
      for (const fire of [() => timers.find(([ms]) => ms === 300_000)?.[1](), () => idle.find(([ms]) => ms === 60_000)?.[1]()]) {
        timers.length = idle.length = 0;
        const res = await ask(at, "s", "n/a.md", "drip.png");
        expect([res.status, open]).toEqual([200, 1]);
        fire();
        await expect(res.arrayBuffer()).rejects.toThrow();
        await expect.poll(() => open).toBe(0);
      }
    } finally {
      spy.mockRestore();
      spy2.mockRestore();
    }
  });
});

describe("a person who has very much read", () => {
  it("waits for more of it, and nobody else does", async () => {
    const root = join(work, "long");
    // Too many brackets to be looked through, so that they cost this test nothing; they count all the same.
    for (const n of [1, 2, 3, 4, 5]) put(root, `long${n}.md`, `![](a.png)\n\n${"[ ".repeat(950_000)}`);
    for (const n of ["short", "other"]) put(root, `${n}.md`, "![](a.png)");
    put(root, "a.png", PNG);
    const port = await freePort();
    const store = new PageStore({ name: "s", source: new FolderSource(root), preset: "markdown", refreshSeconds: 600 });
    await listen(createGateway({ stores: [store], token: TOKEN, allowedHosts: [], allowedOrigins: [], webDir: null, login: null, trustProxy: true, log: () => {} } as never, { host: "127.0.0.1", port }), port);
    const get = async (who: number, page: string) => {
      const res = await ask(`http://127.0.0.1:${port}`, "s", page, "/a.png", { headers: { authorization: `Bearer ${TOKEN}`, "x-forwarded-for": `192.0.2.${who}` } });
      await res.arrayBuffer();
      return res.status;
    };
    expect(await get(1, "short.md")).toBe(200);
    for (const n of [1, 2, 3, 4, 5]) expect(await get(1, `long${n}.md`)).toBe(404);
    expect([await get(1, "other.md"), await get(1, "short.md"), await get(2, "other.md"), await get(1, "other.md")]).toEqual([429, 200, 200, 200]);
  }, 120_000);
});
