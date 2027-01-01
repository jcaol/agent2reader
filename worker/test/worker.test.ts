// @vitest-environment node
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker, {
  checkFormToken, COOKIE, type Env, FORM_MIN_AGE_MS, formToken, hashPassword, readSession, signSession, verifyPassword,
} from "../src/app";

const SITE = "https://reader.example.org";
const SECRET = "s".repeat(48);
const PASSWORD = "correct horse battery staple";
let HASH = "";

beforeAll(async () => {
  HASH = await hashPassword(PASSWORD, 1000); // few iterations: this is a test, not a deployment
});

/** A limiter that allows `limit` calls per key, like the binding within one window. */
function limiter(limit = 1000) {
  const seen = new Map<string, number>();
  return {
    seen,
    async limit({ key }: { key: string }) {
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      return { success: n <= limit };
    },
  };
}

function env(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: { fetch: async () => new Response("<!doctype html><title>app</title>", { headers: { "content-type": "text/html" } }) },
    LOGIN_IP: limiter(), LOGIN_GLOBAL: limiter(), API_LIMIT: limiter(), PUBLIC_LIMIT: limiter(),
    LOGIN_USER: "reader", LOGIN_PASSWORD_HASH: HASH, SESSION_SECRET: SECRET,
    GATEWAY_ORIGIN: "https://gateway.example.net", GATEWAY_TOKEN: "gateway-token-gateway-token",
    ...overrides,
  };
}

const call = (e: Env, path: string, init: RequestInit = {}) => worker.fetch(new Request(SITE + path, init), e);

/** A request body that never ends, in 1 KB pieces, and how many were taken. */
function endless() {
  let n = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      n += 1;
      if (n > 10_000) controller.close();
      else controller.enqueue(new Uint8Array(1024).fill(32));
    },
  });
  return { body, pulled: () => n };
}

async function oldEnoughToken(): Promise<string> {
  return formToken(SECRET, Date.now() - FORM_MIN_AGE_MS - 50);
}

async function post(e: Env, body: Record<string, unknown>, headers: Record<string, string> = {}) {
  return call(e, "/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", origin: SITE, "cf-connecting-ip": "203.0.113.7", ...headers },
    body: JSON.stringify(body),
  });
}

async function sessionCookie(e: Env): Promise<string> {
  const res = await post(e, { username: "reader", password: PASSWORD, website: "", t: await oldEnoughToken() });
  expect(res.status).toBe(200);
  return res.headers.get("set-cookie")!.split(";")[0];
}

describe("password and tokens", () => {
  it("verifies the right password only", async () => {
    expect(await verifyPassword(PASSWORD, HASH)).toBe(true);
    expect(await verifyPassword(PASSWORD + "x", HASH)).toBe(false);
    expect(await verifyPassword(PASSWORD, "plain-text")).toBe(false);
    expect(await verifyPassword(PASSWORD, HASH.replace("$1000$", "$999999999$"))).toBe(false);
  });
  it("salts every hash", async () => {
    expect(await hashPassword(PASSWORD, 1000)).not.toBe(await hashPassword(PASSWORD, 1000));
  });
  it("rejects a session that is forged, altered or expired", async () => {
    const now = Date.now();
    const good = await signSession(SECRET, { u: "reader", exp: Math.floor(now / 1000) + 60 });
    expect((await readSession(SECRET, good))?.u).toBe("reader");
    expect(await readSession("another-secret".repeat(4), good)).toBeNull();
    const [payload, sig] = good.split(".");
    const forged = btoa(JSON.stringify({ u: "admin", exp: 9_999_999_999 })).replace(/=+$/, "");
    expect(await readSession(SECRET, `${forged}.${sig}`)).toBeNull();
    expect(await readSession(SECRET, `${payload}.AAAA`)).toBeNull();
    expect(await readSession(SECRET, good, now + 120_000)).toBeNull();
    expect(await readSession(SECRET, "garbage")).toBeNull();
    expect(await readSession(SECRET, undefined)).toBeNull();
  });
  it("accepts a form token only inside its window", async () => {
    const now = Date.now();
    expect(await checkFormToken(SECRET, await formToken(SECRET, now), now + 10)).toBe("too_fast");
    expect(await checkFormToken(SECRET, await formToken(SECRET, now), now + FORM_MIN_AGE_MS + 1)).toBe("ok");
    expect(await checkFormToken(SECRET, await formToken(SECRET, now), now + 30 * 60_000)).toBe("expired");
    expect(await checkFormToken(SECRET, `${now - 5000}.forged`, now)).toBe("invalid");
    expect(await checkFormToken(SECRET, 42, now)).toBe("invalid");
  });
});

describe("login", () => {
  it("signs in with the right user and password", async () => {
    const res = await post(env(), { username: "reader", password: PASSWORD, website: "", t: await oldEnoughToken() });
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(new RegExp(`^${COOKIE}=[^;]+; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Lax$`));
    expect(await res.json()).toMatchObject({ user: "reader" });
  });
  it("gives the same answer for a wrong password, a wrong user and a tripped honeypot", async () => {
    const t = await oldEnoughToken();
    const answers = await Promise.all([
      post(env(), { username: "reader", password: "nope", website: "", t }),
      post(env(), { username: "someone", password: PASSWORD, website: "", t }),
      post(env(), { username: "reader", password: PASSWORD, website: "https://spam.example", t }),
    ]);
    for (const res of answers) {
      expect(res.status).toBe(401);
      expect(res.headers.get("set-cookie")).toBeNull();
      expect((await res.json()).error.code).toBe("bad_credentials");
    }
  });
  it("refuses a form that was never fetched, is too fresh, or is forged", async () => {
    const e = env();
    expect((await post(e, { username: "reader", password: PASSWORD })).status).toBe(400);
    expect((await post(e, { username: "reader", password: PASSWORD, t: await formToken(SECRET) })).status).toBe(400);
    expect((await post(e, { username: "reader", password: PASSWORD, t: `${Date.now() - 5000}.x` })).status).toBe(400);
  });
  it("refuses a cross-site or non-JSON post", async () => {
    const t = await oldEnoughToken();
    const body = { username: "reader", password: PASSWORD, t };
    expect((await post(env(), body, { origin: "https://evil.example.org" })).status).toBe(403);
    expect((await call(env(), "/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(403);
    expect((await post(env(), body, { "content-type": "application/x-www-form-urlencoded" })).status).toBe(415);
    expect((await post(env(), { username: "reader", password: "x".repeat(4000), t })).status).toBe(413);
  });
  it("limits attempts per address, counting bad requests too", async () => {
    const e = env({ LOGIN_IP: limiter(3) });
    const t = await oldEnoughToken();
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await post(e, { username: "reader", password: "nope", t })).status);
    expect(codes).toEqual([401, 401, 401, 429, 429]);
    // Even the right password is refused while limited, and another address is not.
    expect((await post(e, { username: "reader", password: PASSWORD, t })).status).toBe(429);
    expect((await post(e, { username: "reader", password: PASSWORD, t }, { "cf-connecting-ip": "198.51.100.9" })).status).toBe(200);
  });
  it("one address cannot use up the limit everybody shares", async () => {
    for (const e of [env({ LOGIN_IP: limiter(5), LOGIN_GLOBAL: limiter(30) }), env({ LOGIN_IP: limiter(5), LOGIN_GLOBAL: limiter(30), SIGN_IN: "gateway" })]) {
      vi.stubGlobal("fetch", async () => new Response('{"error":{"code":"stale_form"}}', { status: 400 }));
      const codes: number[] = [];
      for (let i = 0; i < 40; i++) codes.push((await post(e, {})).status);
      expect(codes.filter((c) => c === 429)).toHaveLength(35);
      expect((await post(e, {}, { "cf-connecting-ip": "198.51.100.9" })).status).toBe(400);
    }
  });
  it("answers 400 to JSON that is not an object", async () => {
    for (const body of ["null", "[]", "{"]) {
      const res = await call(env(), "/auth/login", { method: "POST", headers: { "content-type": "application/json", origin: SITE }, body });
      expect(res.status).toBe(400);
    }
  });
  it("stops reading a body at the limit, declared or not", async () => {
    for (const e of [env(), env({ SIGN_IN: "gateway" })]) {
      const { body, pulled } = endless();
      const headers = { "content-type": "application/json", origin: SITE };
      expect((await call(e, "/auth/login", { method: "POST", headers, body, duplex: "half" } as RequestInit)).status).toBe(413);
      expect(pulled()).toBeLessThan(20);
      const declared = endless();
      const res = await call(e, "/auth/login", { method: "POST", headers: { ...headers, "content-length": "5000" }, body: declared.body, duplex: "half" } as RequestInit);
      expect(res.status).toBe(413);
      expect(declared.pulled()).toBeLessThan(3); // refused on the header alone
    }
  });
  it("limits attempts from everywhere together", async () => {
    const e = env({ LOGIN_GLOBAL: limiter(2) });
    const t = await oldEnoughToken();
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) {
      codes.push((await post(e, { username: "reader", password: "nope", t }, { "cf-connecting-ip": `203.0.113.${i}` })).status);
    }
    expect(codes).toEqual([401, 401, 429, 429]);
    expect((await post(e, { username: "reader", password: "nope", t })).headers.get("retry-after")).toBe("60");
  });
  it("says so when no login is configured, instead of letting anyone in", async () => {
    const res = await post(env({ LOGIN_PASSWORD_HASH: undefined }), { username: "reader", password: PASSWORD, t: await oldEnoughToken() });
    expect(res.status).toBe(503);
    expect((await call(env({ SESSION_SECRET: undefined }), "/api/kbs")).status).toBe(401);
  });
  it("reports the session and ends it", async () => {
    const e = env();
    expect((await call(e, "/auth/me")).status).toBe(401);
    const cookie = await sessionCookie(e);
    expect(await (await call(e, "/auth/me", { headers: { cookie } })).json()).toMatchObject({ user: "reader" });
    const out = await call(e, "/auth/logout", { method: "POST", headers: { origin: SITE, cookie } });
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await call(e, "/auth/logout", { method: "POST", headers: { origin: "https://evil.example.org" } })).status).toBe(403);
  });
  it("issues form tokens, rate-limited", async () => {
    const e = env({ PUBLIC_LIMIT: limiter(1) });
    const first = await call(e, "/auth/challenge");
    expect((await first.json()).t).toMatch(/^\d+\.[\w-]+$/);
    expect((await call(e, "/auth/challenge")).status).toBe(429);
  });
});

describe("proxy", () => {
  let upstream: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    upstream = vi.fn(async () => new Response('{"kbs":[]}', { headers: { "content-type": "application/json", etag: '"v1"', server: "uvicorn" } }));
    vi.stubGlobal("fetch", upstream);
  });

  it("refuses the API without a session, and never calls the gateway", async () => {
    const res = await call(env(), "/api/kbs");
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("login_required");
    expect((await call(env(), "/api/kbs", { headers: { cookie: `${COOKIE}=forged.sig` } })).status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("passes a signed-in request on with the gateway token and nothing personal", async () => {
    const e = env();
    const cookie = await sessionCookie(e);
    const res = await call(e, "/api/kbs/notes/catalog?x=1", {
      headers: { cookie, "if-none-match": '"v0"', origin: SITE, "user-agent": "Browser", "x-forwarded-for": "1.2.3.4", authorization: "Bearer from-browser" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).toBe('"v1"');
    expect(res.headers.get("server")).toBeNull();
    const [target, init] = upstream.mock.calls[0];
    expect(target).toBe("https://gateway.example.net/api/kbs/notes/catalog?x=1");
    const sent = init.headers as Headers;
    expect(sent.get("authorization")).toBe("Bearer gateway-token-gateway-token");
    expect(sent.get("if-none-match")).toBe('"v0"');
    for (const name of ["cookie", "origin", "user-agent", "x-forwarded-for"]) expect(sent.get(name)).toBeNull();
  });
  it("never sends the gateway token or address to the browser", async () => {
    const e = env();
    const cookie = await sessionCookie(e);
    upstream.mockRejectedValueOnce(new Error("connect ECONNREFUSED gateway.example.net"));
    const down = await call(e, "/api/kbs", { headers: { cookie } });
    expect(down.status).toBe(502);
    const text = await down.text();
    expect(text).not.toContain("gateway.example.net");
    expect(text).not.toContain("gateway-token");
  });
  it("turns gateway-side refusals into 'unreachable', not 'log in again'", async () => {
    const e = env();
    const cookie = await sessionCookie(e);
    for (const status of [401, 403, 421, 500, 502, 530, 302]) {
      upstream.mockResolvedValueOnce(new Response("upstream page with details", { status }));
      const res = await call(e, "/api/kbs", { headers: { cookie } });
      expect(res.status).toBe(502);
      expect(await res.text()).not.toContain("details");
    }
    upstream.mockResolvedValueOnce(new Response('{"error":{"code":"not_found"}}', { status: 404 }));
    expect((await call(e, "/api/kbs/x/page?path=wiki/a.md", { headers: { cookie } })).status).toBe(404);
    upstream.mockResolvedValueOnce(new Response(null, { status: 304 }));
    expect((await call(e, "/api/kbs/x/catalog", { headers: { cookie } })).status).toBe(304);
  });
  it("is read-only and refuses cross-site posts", async () => {
    const e = env();
    const cookie = await sessionCookie(e);
    for (const method of ["PUT", "DELETE", "PATCH"]) {
      expect((await call(e, "/api/kbs/notes/page", { method, headers: { cookie, origin: SITE } })).status).toBe(405);
    }
    const body = JSON.stringify({ paths: ["wiki/a.md"] });
    const json = { cookie, "content-type": "application/json" };
    expect((await call(e, "/api/kbs/notes/pages", { method: "POST", headers: json, body })).status).toBe(403);
    expect((await call(e, "/api/kbs/notes/pages", { method: "POST", headers: { ...json, origin: "https://evil.example.org" }, body })).status).toBe(403);
    expect((await call(e, "/api/kbs/notes/pages", { method: "POST", headers: { ...json, origin: SITE }, body })).status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it("limits API calls per signed-in user and address", async () => {
    const e = env({ API_LIMIT: limiter(2) });
    const cookie = await sessionCookie(e);
    const codes: number[] = [];
    for (let i = 0; i < 3; i++) codes.push((await call(e, "/api/kbs", { headers: { cookie } })).status);
    expect(codes).toEqual([200, 200, 429]);
  });
  it("says the gateway is not connected when it is not configured", async () => {
    const e = env({ GATEWAY_ORIGIN: undefined });
    const res = await call(e, "/api/kbs", { headers: { cookie: await sessionCookie(e) } });
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("gateway_not_configured");
  });
});

describe("static shell", () => {
  it("is public, hardened, and not indexable", async () => {
    const res = await call(env(), "/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("strict-transport-security")).toContain("max-age");
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
    // The app reads this from /api/health to know the site has a login, signed in or not.
    // An app from before its name changed knows the second one only.
    const health = (await call(env(), "/api/health")).headers;
    expect([health.get("x-agent2reader-login"), health.get("x-kb-reader-login")]).toEqual(["1", "1"]);
    expect(await (await call(env(), "/robots.txt")).text()).toContain("Disallow: /");
    expect((await call(env(), "/", { method: "POST" })).status).toBe(405);
  });
  it("hides internal errors", async () => {
    const res = await call(env({ ASSETS: { fetch: async () => { throw new Error("secret detail"); } } }), "/");
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret detail");
  });
});

describe("gateway sign-in (SIGN_IN=gateway)", () => {
  const seen: { url: string; headers: Headers; body: string }[] = [];
  let reply: () => Response = () => new Response("{}");
  beforeEach(() => {
    seen.length = 0;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      seen.push({ url, headers: new Headers(init.headers), body: init.body ? new TextDecoder().decode(init.body as ArrayBuffer) : "" });
      return reply();
    });
  });
  const gw = () => env({ SIGN_IN: "gateway", LOGIN_USER: undefined, LOGIN_PASSWORD_HASH: undefined, SESSION_SECRET: undefined });

  it("forwards sign-in with its token and the browser's address, and passes the cookie back", async () => {
    reply = () => new Response(JSON.stringify({ user: "bob", role: "reader" }), {
      headers: { "content-type": "application/json", "set-cookie": `${COOKIE}=abc.def; Path=/; HttpOnly; Secure; SameSite=Lax` },
    });
    const res = await post(gw(), { username: "bob", password: "x", t: "1.a" });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(new RegExp(`^${COOKIE}=abc\\.def`));
    expect(seen[0].url).toBe("https://gateway.example.net/auth/login");
    expect(seen[0].headers.get("authorization")).toBe("Bearer gateway-token-gateway-token");
    expect(seen[0].headers.get("x-reader-proxy")).toBe("1");
    expect(seen[0].headers.get("x-reader-client")).toBe("203.0.113.7");
    expect(seen[0].headers.get("cookie")).toBeNull();
    // Still guarded here: a foreign origin never reaches the gateway.
    expect((await post(gw(), { username: "bob" }, { origin: "https://evil.example" })).status).toBe(403);
    expect(seen).toHaveLength(1);
  });

  it("hands API calls on with the session; no cookie, no call", async () => {
    reply = () => new Response(JSON.stringify({ kbs: [] }), { headers: { "content-type": "application/json" } });
    expect((await call(gw(), "/api/kbs")).status).toBe(401);
    expect(seen).toHaveLength(0);
    const res = await call(gw(), "/api/kbs", { headers: { cookie: `${COOKIE}=abc.def` } });
    expect(res.status).toBe(200);
    expect(seen[0].headers.get("x-reader-session")).toBe("abc.def");
  });

  it("passes 'sign in' through but not the gateway refusing this Worker", async () => {
    reply = () => new Response(JSON.stringify({ error: { code: "login_required" } }), { status: 401 });
    expect((await (await call(gw(), "/api/kbs", { headers: { cookie: `${COOKIE}=x.y` } })).json()).error.code).toBe("login_required");
    reply = () => new Response(JSON.stringify({ error: { code: "unauthorized" } }), { status: 401 });
    const res = await call(gw(), "/api/kbs", { headers: { cookie: `${COOKIE}=x.y` } });
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe("gateway_unreachable");
  });

  it("names the setting when the gateway has no sign-in, and hides any other 503", async () => {
    reply = () => new Response(JSON.stringify({ error: { code: "gateway_has_no_sign_in", message: "from upstream" } }), { status: 503 });
    const res = await call(gw(), "/api/kbs", { headers: { cookie: `${COOKIE}=x` } });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatchObject({ code: "gateway_has_no_sign_in", message: expect.stringContaining("SIGN_IN") });
    reply = () => new Response("tunnel error page", { status: 503 });
    const other = await call(gw(), "/api/kbs", { headers: { cookie: `${COOKIE}=x` } });
    expect(other.status).toBe(502);
    expect(await other.text()).not.toContain("tunnel error page");
  });

  it("passes on that a KB has not been read yet, whoever does the sign-in", async () => {
    reply = () => new Response(JSON.stringify({ error: { code: "not_indexed", message: "from upstream" } }), { status: 503 });
    const res = await call(gw(), "/api/kbs/alpha/catalog", { headers: { cookie: `${COOKIE}=x` } });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatchObject({ code: "not_indexed", message: "from upstream" });
    expect((await call(env(), "/api/kbs/alpha/catalog", { headers: { cookie: await sessionCookie(env()) } })).status).toBe(503);
  });

  it("the template leaves sign-in to the Worker", () => {
    // A gateway started as docs/cloudflare.md says has no users to check a session against.
    const template = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
    expect(template).not.toContain("SIGN_IN");
  });

  it("in its own-login mode never sends the proxy headers", async () => {
    reply = () => new Response("{}", { headers: { "content-type": "application/json" } });
    const cookie = await sessionCookie(env());
    await call(env(), "/api/kbs", { headers: { cookie } });
    expect(seen[0].headers.get("x-reader-proxy")).toBeNull();
    expect(seen[0].headers.get("x-reader-session")).toBeNull();
  });
});

describe("attachments through the Worker", () => {
  const FILE = "/api/kbs/alpha/file?page=a.md&file=%2Fimg%2Fplan.png";
  const upstream = (status: number, headers: Record<string, string>, body: BodyInit | null = "bytes") => {
    const seen: { url: string; headers: Headers }[] = [];
    vi.stubGlobal("fetch", async (url: string | URL | Request, init: RequestInit) => {
      seen.push({ url: String(url), headers: new Headers(init.headers) });
      return new Response(body, { status, headers });
    });
    return seen;
  };

  it("passes the question on and sets what protects the answer itself", async () => {
    const e = env();
    const cookie = await sessionCookie(e);
    const seen = upstream(200, { "content-type": "image/png", etag: '"a"', "set-cookie": "x=1", "content-disposition": "inline" });
    const res = await call(e, FILE, { headers: { cookie, "if-none-match": '"b"' } });
    expect(res.status).toBe(200);
    expect(seen[0].url).toContain("page=a.md&file=%2Fimg%2Fplan.png");
    expect(seen[0].headers.get("if-none-match")).toBe('"b"');
    expect(Object.fromEntries(res.headers)).toMatchObject({ "content-type": "image/png", etag: '"a"', "x-content-type-options": "nosniff", "content-security-policy": expect.stringContaining("sandbox"), "cache-control": "private, no-cache", "content-disposition": "inline" });
    expect(res.headers.get("set-cookie")).toBeNull();
    upstream(200, { "content-type": "application/pdf", "content-disposition": "inline; filename=\"x.html\"" });
    expect((await call(e, FILE, { headers: { cookie } })).headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''file");
    upstream(200, { "content-type": "application/pdf", "content-disposition": "attachment; filename*=UTF-8''a%20b.pdf" });
    expect((await call(e, FILE, { headers: { cookie } })).headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''a%20b.pdf");
    upstream(200, { "content-type": "application/pdf", "content-disposition": "attachment; filename*=UTF-8''%E5%ZZ" });
    expect((await call(e, FILE, { headers: { cookie } })).status).toBe(200);
  });

  it.each(["text/html", "image/svg+xml", "text/html; image/png", ""])("refuses %j from whatever is at the gateway's address", async (type) => {
    const e = env();
    const cookie = await sessionCookie(e);
    upstream(200, type ? { "content-type": type } : {}, "<script>alert(1)</script>");
    const res = await call(e, FILE, { headers: { cookie } });
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("script");
  });

  it("passes on why there is none, and nothing without a sign-in", async () => {
    const e = env();
    const cookie = await sessionCookie(e);
    for (const status of [404, 413, 415, 429]) {
      upstream(status, { "content-type": "application/json", "retry-after": "2" }, '{"error":{"code":"c","message":"m"}}');
      const res = await call(e, FILE, { headers: { cookie } });
      expect([res.status, res.headers.get("retry-after")]).toEqual([status, "2"]);
      expect(await res.json()).toEqual({ error: { code: "c", message: "m" } });
    }
    // Something else may answer at that address, with a page of its own.
    for (const status of [304, 400, 404, 413, 415, 429, 500, 302]) for (const type of ["text/html", "application/json", "image/svg+xml", ""]) {
      upstream(status, { ...(type && { "content-type": type }), etag: '"a"', "content-disposition": "inline", "x-other": "1", link: "</x>; rel=preload", location: "https://example.org/" }, status === 304 ? null : "<script>alert(1)</script>");
      const res = await call(e, FILE, { headers: { cookie } });
      expect(res.status).toBe(status >= 500 || status === 302 ? 502 : status);
      expect(res.headers.get("content-security-policy")).toContain("sandbox");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(["x-other", "link", "location", "content-disposition"].filter((h) => res.headers.has(h))).toEqual([]);
      if (status === 304) continue;
      expect(res.headers.get("content-type")).toContain("application/json");
      expect(await res.text()).not.toContain("script");
    }
    const seen = upstream(200, { "content-type": "image/png" });
    expect((await call(e, FILE)).status).toBe(401);
    expect(seen).toHaveLength(0);
  });
});
