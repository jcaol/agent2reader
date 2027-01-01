// @vitest-environment node
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { hashPassword } from "../../shared/auth";
import { createGateway } from "../../server/src/http";
import { LIMITS, Login, RateLimiter, loginFromEnv } from "../../server/src/login";
import { FolderSource } from "../../server/src/source";
import { PageStore } from "../../server/src/store";

describe("sign-in configuration", () => {
  it("is off without secrets and refuses half a configuration", () => {
    expect(loginFromEnv({})).toBeNull();
    expect(() => loginFromEnv({ READER_PASSWORD_HASH: "plain" })).toThrow(/pbkdf2/);
    expect(() => loginFromEnv({ READER_PASSWORD_HASH: "pbkdf2-sha256$1$a$b", READER_SESSION_SECRET: "short" })).toThrow(/32/);
    const ok = loginFromEnv({ READER_PASSWORD_HASH: "pbkdf2-sha256$1$a$b", READER_SESSION_SECRET: "s".repeat(40), READER_SESSION_DAYS: "90" });
    expect(ok).toMatchObject({ sessionDays: 30 });
    // The one environment user is an admin.
    expect(ok!.users.get("reader")).toMatchObject({ role: "admin", kbs: null });
    expect(ok!.users.get("someone")).toBeUndefined();
  });

  it("rate limiter counts per key in a window", () => {
    const limiter = new RateLimiter(2, 1000);
    expect([limiter.allow("a", 0), limiter.allow("a", 1), limiter.allow("a", 2), limiter.allow("b", 2)]).toEqual([true, true, false, true]);
    expect(limiter.allow("a", 1001)).toBe(true);
  });
});

describe("sign-in attempts", () => {
  const attempt = (login: Login, address: string, body = "{}") =>
    login.handle(
      { method: "POST", headers: { "content-type": "application/json", origin: "https://read.example.org", host: "read.example.org" } } as IncomingMessage,
      "/auth/login",
      address,
      async () => body,
    );
  const make = () => new Login({ users: { get: () => undefined }, sessionSecret: "x".repeat(48), sessionDays: 7 });

  it("one address cannot use up the limit everybody shares", async () => {
    const login = make();
    const codes: number[] = [];
    for (let i = 0; i < 40; i++) codes.push((await attempt(login, "203.0.113.7")).status);
    expect(codes.filter((c) => c === 429)).toHaveLength(40 - LIMITS.loginPerAddress);
    expect((await attempt(login, "198.51.100.9")).status).toBe(400); // counted and looked at, not refused
  });

  it("a flood from many addresses still meets the overall limit", async () => {
    const login = make();
    const codes: number[] = [];
    for (let i = 0; i < 40; i++) codes.push((await attempt(login, `203.0.113.${i}`)).status);
    expect(codes.filter((c) => c === 429)).toHaveLength(40 - LIMITS.loginOverall);
  });

  it("answers 400 to JSON that is not an object", async () => {
    const login = make();
    for (const [i, body] of ["null", "[]", "3", "{"].entries()) expect((await attempt(login, `203.0.113.${i}`, body)).status).toBe(400);
  });
});

describe("gateway with sign-in", () => {
  let server: Server;
  let base = "";
  let root = "";
  const PASSWORD = "correct horse battery staple";

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "reader-login-"));
    mkdirSync(join(root, "notes"));
    writeFileSync(join(root, "notes", "a.md"), "# A\n");
    const store = new PageStore({ name: "alpha", source: new FolderSource(root), preset: "markdown", refreshSeconds: 60 });
    const one = { name: "reader", role: "admin" as const, kbs: null, passwordHash: await hashPassword(PASSWORD, 1000) };
    const login = new Login({ users: { get: (n: string) => (n === one.name ? one : undefined) }, sessionSecret: "x".repeat(48), sessionDays: 7 });
    const probe = createServer();
    await new Promise<void>((r) => probe.listen(0, "127.0.0.1", r));
    const port = (probe.address() as AddressInfo).port;
    await new Promise<void>((r) => probe.close(() => r()));
    server = createGateway(
      { stores: [store], token: null, allowedHosts: [], allowedOrigins: [], webDir: null, login, trustProxy: false, log: () => {} },
      { host: "127.0.0.1", port },
    );
    await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
    base = `http://127.0.0.1:${port}`;
  });
  afterAll(() => {
    server.close();
    rmSync(root, { recursive: true, force: true });
  });

  const challenge = async () => (await (await fetch(`${base}/auth/challenge`)).json()).t as string;
  const post = (body: unknown, origin = base) =>
    fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body) });

  it("tells the app it has a sign-in and refuses data without one", async () => {
    const health = await fetch(`${base}/api/health`);
    expect(health.headers.get("x-agent2reader-login")).toBe("1");
    expect(health.headers.get("x-kb-reader-login")).toBe("1"); // for an app from before its name changed
    const res = await fetch(`${base}/api/kbs`);
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("login_required");
  });

  it("signs in, reads with the cookie, and keeps cross-site posts out", async () => {
    // The clock stands still: a busy machine would take longer over the first answer than a person.
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    const t = await challenge();
    expect((await post({ username: "reader", password: PASSWORD, website: "", t })).status).toBe(400); // too fast for a person
    vi.setSystemTime(Date.now() + 1400);
    expect((await post({ username: "reader", password: PASSWORD, website: "", t }, "https://evil.example")).status).toBe(403);
    expect((await post({ username: "reader", password: "wrong", website: "", t })).status).toBe(401);
    expect((await post({ username: "reader", password: PASSWORD, website: "http://spam", t })).status).toBe(401);
    const ok = await post({ username: "reader", password: PASSWORD, website: "", t });
    expect(ok.status).toBe(200);
    const setCookie = ok.headers.get("set-cookie")!;
    expect(setCookie).toMatch(/^__Host-kbr=.+; Path=\/; Max-Age=604800; HttpOnly; Secure; SameSite=Lax$/);
    const cookie = setCookie.split(";")[0];

    expect((await (await fetch(`${base}/auth/me`, { headers: { cookie } })).json()).user).toBe("reader");
    expect((await fetch(`${base}/api/kbs/alpha/catalog`, { headers: { cookie } })).status).toBe(200);
    const pages = (origin?: string) =>
      fetch(`${base}/api/kbs/alpha/pages`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json", ...(origin ? { origin } : {}) },
        body: JSON.stringify({ paths: ["notes/a.md"] }),
      });
    expect((await pages()).status).toBe(403);
    expect((await pages(base)).status).toBe(200);
    expect((await fetch(`${base}/api/kbs`, { headers: { cookie: "__Host-kbr=forged.value" } })).status).toBe(401);
  });

  it("limits sign-in attempts per address", async () => {
    let limited = false;
    for (let i = 0; i < LIMITS.loginPerAddress + 2; i++) {
      if ((await post({ username: "x", password: "y", website: "", t: "0.x" })).status === 429) limited = true;
    }
    expect(limited).toBe(true);
  });
});
