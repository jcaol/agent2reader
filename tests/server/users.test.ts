// @vitest-environment node
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../shared/auth";
import { createGateway } from "../../server/src/http";
import { Login, loginFromEnv } from "../../server/src/login";
import { FolderSource } from "../../server/src/source";
import { PageStore } from "../../server/src/store";
import { openUsersDoc, parseUsers, removeUser, saveUsersDoc, setUser, UserFile } from "../../server/src/users";

const work = mkdtempSync(join(tmpdir(), "reader-users-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));

describe("users file", () => {
  it("checks roles, KB lists and hashes, naming the user but never the hash", () => {
    expect(() => parseUsers({ users: { bob: { role: "boss", password_hash: "pbkdf2-sha256$1$a$b" } } })).toThrow(/bob.*role/);
    expect(() => parseUsers({ users: { bob: { role: "reader", password_hash: "pbkdf2-sha256$1$a$b" } } })).toThrow(/bob.*kbs/);
    expect(() => parseUsers({ users: { bob: { role: "reader", kbs: ["a"], password_hash: "secret-plain" } } })).toThrow(/bob.*pbkdf2/);
    try {
      parseUsers({ users: { bob: { role: "reader", kbs: ["a"], password_hash: "secret-plain" } } });
    } catch (e) {
      expect(String(e)).not.toContain("secret-plain");
    }
    const users = parseUsers({ users: { ann: { role: "admin", password_hash: "pbkdf2-sha256$1$a$b", kbs: ["ignored"] } } });
    expect(users.get("ann")).toMatchObject({ role: "admin", kbs: null });
  });

  it("is edited in place with mode 600, and re-read when it changes", () => {
    const file = join(work, "edit.yaml");
    const doc = openUsersDoc(file);
    setUser(doc, "bob", { role: "reader", kbs: ["alpha"], password_hash: "pbkdf2-sha256$1$a$b" });
    saveUsersDoc(file, doc);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readFileSync(file, "utf8")).toContain("kbs: [ alpha ]");
    const users = new UserFile(file, () => {}, 0);
    expect(users.get("bob")?.kbs).toEqual(["alpha"]);
    const again = openUsersDoc(file);
    setUser(again, "bob", { kbs: ["alpha", "beta"] });
    removeUser(again, "nobody");
    // A different mtime: some file systems keep whole seconds only.
    saveUsersDoc(file, again);
    const later = new Date(Date.now() + 5000);
    utimesSync(file, later, later);
    expect(users.get("bob")?.kbs).toEqual(["alpha", "beta"]);
    // A broken file fails closed, and recovers once fixed.
    const good = readFileSync(file, "utf8");
    writeFileSync(file, "users:\n  bob: {role: boss}\n");
    expect(users.get("bob")).toBeUndefined();
    writeFileSync(file, good);
    expect(users.get("bob")?.kbs).toEqual(["alpha", "beta"]);
  });
});

describe("gateway with several users", () => {
  let server: Server;
  let base = "";
  const token = "w".repeat(32);
  const usersFile = join(work, "users.yaml");
  const pw = { ann: "ann-password-123", bob: "bob-password-123", cat: "cat-password-123" };
  let users: UserFile;
  const hashes: Record<string, string> = {};

  // Hashed once: a new hash (new salt) is a new password, which ends that user's sessions.
  const writeUsers = async (extra: Record<string, unknown> = {}) => {
    for (const [n, p] of Object.entries(pw)) hashes[n] ??= await hashPassword(p, 1000);
    const doc = openUsersDoc(usersFile);
    setUser(doc, "ann", { role: "admin", password_hash: hashes.ann });
    setUser(doc, "bob", { role: "reader", kbs: ["alpha"], password_hash: hashes.bob });
    setUser(doc, "cat", { role: "editor", kbs: ["beta"], password_hash: hashes.cat });
    for (const [name, fields] of Object.entries(extra)) setUser(doc, name, fields as never);
    saveUsersDoc(usersFile, doc);
  };

  beforeAll(async () => {
    await writeUsers();
    const kb = (name: string) => {
      const root = join(work, name);
      mkdirSync(join(root, "wiki"), { recursive: true });
      mkdirSync(join(root, "raw"), { recursive: true });
      mkdirSync(join(root, "outputs"), { recursive: true });
      writeFileSync(join(root, "wiki", `${name}.md`), `---\ntitle: ${name}\n---\nAbout ${name}.\n`);
      return new PageStore({ name, source: new FolderSource(root), preset: "agent2kb", refreshSeconds: 60, canSave: true });
    };
    users = new UserFile(usersFile, () => {}, 0);
    const login = new Login(loginFromEnv({ READER_SESSION_SECRET: "s".repeat(48) }, users)!);
    const probe = createServer();
    await new Promise<void>((r) => probe.listen(0, "127.0.0.1", r));
    const port = (probe.address() as AddressInfo).port;
    await new Promise<void>((r) => probe.close(() => r()));
    server = createGateway(
      { stores: [kb("alpha"), kb("beta")], token, allowedHosts: [], allowedOrigins: [], webDir: null, login, trustProxy: false, log: () => {} },
      { host: "127.0.0.1", port },
    );
    await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
    base = `http://127.0.0.1:${port}`;
  });
  afterAll(() => server.close());

  let form = "";
  const signIn = async (username: string, password: string, headers: Record<string, string> = { origin: base }) => {
    if (!form) {
      form = (await (await fetch(`${base}/auth/challenge`)).json()).t;
      await new Promise((r) => setTimeout(r, 1300));
    }
    const res = await fetch(`${base}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ username, password, t: form }),
    });
    const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
    return { res, cookie, value: cookie.split("=").slice(1).join("=") };
  };
  const api = (path: string, cookie: string, init: RequestInit = {}) =>
    fetch(`${base}${path}`, { ...init, headers: { cookie, origin: base, "content-type": "application/json", ...(init.headers ?? {}) } });
  const kbsOf = async (cookie: string) =>
    ((await (await api("/api/kbs", cookie)).json()).kbs as { name: string; can_save: boolean }[]).map((k) => `${k.name}:${k.can_save}`);

  it("shows each person only their KBs, and lets only admins and editors save", async () => {
    const ann = await signIn("ann", pw.ann);
    const bob = await signIn("bob", pw.bob);
    const cat = await signIn("cat", pw.cat);
    expect([ann.res.status, bob.res.status, cat.res.status]).toEqual([200, 200, 200]);
    expect(await kbsOf(ann.cookie)).toEqual(["alpha:true", "beta:true"]);
    expect(await kbsOf(bob.cookie)).toEqual(["alpha:false"]);
    expect(await kbsOf(cat.cookie)).toEqual(["beta:true"]);
    // Another person's KB does not exist for you.
    expect((await api("/api/kbs/beta/catalog", bob.cookie)).status).toBe(404);
    expect((await api("/api/kbs/beta/search?q=beta", bob.cookie)).status).toBe(404);
    expect((await api("/api/kbs/alpha/catalog", bob.cookie)).status).toBe(200);
    const answer = JSON.stringify({ question: "q", answer: "a", sources: [] });
    expect((await api("/api/kbs/alpha/answers", bob.cookie, { method: "POST", body: answer })).status).toBe(404);
    expect((await api("/api/kbs/beta/answers", cat.cookie, { method: "POST", body: answer })).status).toBe(200);
    const me = await (await api("/auth/me", bob.cookie)).json();
    expect(me).toMatchObject({ user: "bob", role: "reader", kbs: ["alpha"] });
    expect((await signIn("bob", "wrong")).res.status).toBe(401);
    expect((await signIn("nobody", "x")).res.status).toBe(401);
  });

  // Sign-in is limited to 5 a minute per address; later tests sign in "through the Worker"
  // from addresses of their own.
  let n = 0;
  const via = () => ({ authorization: `Bearer ${token}`, "x-reader-proxy": "1", "x-reader-client": `198.51.100.${++n}` });

  it("counts sign-in attempts per address", async () => {
    const statuses = [];
    for (let i = 0; i < 2; i++) statuses.push((await signIn("bob", "wrong")).res.status);
    expect(statuses).toContain(429);
  });

  it("applies changes to the file at once: KBs, a new password, removal", async () => {
    const bob = await signIn("bob", pw.bob, via());
    await writeUsers({ bob: { kbs: ["alpha", "beta"] } });
    expect(await kbsOf(bob.cookie)).toEqual(["alpha:false", "beta:false"]);
    await writeUsers({ bob: { password_hash: await hashPassword("new-password-456", 1000) } });
    expect((await api("/api/kbs", bob.cookie)).status).toBe(401);
    const again = await signIn("bob", "new-password-456", via());
    expect((await api("/api/kbs", again.cookie)).status).toBe(200);
    const doc = openUsersDoc(usersFile);
    removeUser(doc, "bob");
    saveUsersDoc(usersFile, doc);
    expect((await api("/api/kbs", again.cookie)).status).toBe(401);
    await writeUsers();
  });

  it("through the Worker: the token plus the forwarded session decide who it is", async () => {
    const proxy = (session?: string) => ({
      authorization: `Bearer ${token}`,
      "x-reader-proxy": "1",
      "x-reader-client": "203.0.113.9",
      ...(session ? { "x-reader-session": session } : {}),
    });
    // Sign-in arrives without an Origin (the Worker checked it) and still works.
    const { res, value } = await signIn("bob", pw.bob, { ...proxy(), ...via() });
    expect(res.status).toBe(200);
    const kbs = await (await fetch(`${base}/api/kbs`, { headers: proxy(value) })).json();
    expect(kbs.kbs.map((k: { name: string }) => k.name)).toEqual(["alpha"]);
    expect((await fetch(`${base}/api/kbs`, { headers: proxy() })).status).toBe(401);
    expect((await fetch(`${base}/api/kbs/beta/catalog`, { headers: proxy(value) })).status).toBe(404);
    // The proxy headers mean nothing without the token.
    const forged = { "x-reader-proxy": "1", "x-reader-session": value };
    expect((await fetch(`${base}/api/kbs`, { headers: forged })).status).toBe(401);
    expect((await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json", "x-reader-proxy": "1" }, body: "{}" })).status).toBe(403);
    // The token alone is the owner (an API client, or the Worker in its own-login mode).
    expect((await (await fetch(`${base}/api/kbs`, { headers: { authorization: `Bearer ${token}` } })).json()).kbs).toHaveLength(2);
  });
});
