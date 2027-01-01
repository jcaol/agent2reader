/**
 * agent2reader on Cloudflare Workers: the app shell, a login, and a guarded proxy to a
 * reader gateway (`npm run gateway`, or any server with the same API).
 *
 *   browser ──cookie──► this Worker ──bearer token──► gateway ──► S3
 *
 * The app shell is static and holds no data, so it is public. Everything under /api/
 * needs a session and is passed to the gateway with the gateway's bearer token, which
 * never reaches the browser. The gateway is read-only by default; with `save_answers` on for
 * a KB, editors and admins can add answer files, never overwrite or delete.
 *
 * Secrets (wrangler secret put): LOGIN_USER, LOGIN_PASSWORD_HASH, SESSION_SECRET,
 * GATEWAY_ORIGIN, GATEWAY_TOKEN. Without the first three nobody can log in; without the
 * last two a logged-in user sees "gateway not connected".
 *
 * SIGN_IN = "gateway" (a var): the agent2reader gateway keeps the users instead (several
 * people, roles, KBs per person; see server/src/users.ts). This Worker then checks the
 * origin and rate limits, forwards sign-in to the gateway, and hands every API request
 * on with the browser's session for the gateway to verify. Only GATEWAY_ORIGIN and
 * GATEWAY_TOKEN are needed; the LOGIN_* secrets and SESSION_SECRET are not used. The gateway
 * must have users of its own: one with only a token refuses these requests.
 */

import {
  COOKIE,
  FORM_MIN_AGE_MS,
  checkFormToken,
  formToken,
  jsonObject,
  readSession,
  sameBytes,
  signSession,
  verifyPassword,
  type Session,
} from "../../shared/auth";
import { LOGIN_HEADERS } from "../../shared/login-header";
import { FILE_CACHE, fileHeaders, isServedType } from "../../src/lib/attachments";

export {
  COOKIE,
  FORM_MAX_AGE_MS,
  FORM_MIN_AGE_MS,
  b64url,
  checkFormToken,
  formToken,
  hashPassword,
  readSession,
  sameBytes,
  signSession,
  unb64url,
  verifyPassword,
  type Session,
} from "../../shared/auth";

const encoder = new TextEncoder();

export interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** Login attempts per address. */
  LOGIN_IP: RateLimit;
  /** Login attempts from everywhere together: blunts an attack spread over many addresses. */
  LOGIN_GLOBAL: RateLimit;
  /** API requests per signed-in user and address. */
  API_LIMIT: RateLimit;
  /** Unauthenticated endpoints (the form token, session check) per address. */
  PUBLIC_LIMIT: RateLimit;
  LOGIN_USER?: string;
  LOGIN_PASSWORD_HASH?: string;
  SESSION_SECRET?: string;
  GATEWAY_ORIGIN?: string;
  GATEWAY_TOKEN?: string;
  SESSION_DAYS?: string;
  /** "worker" (default): this Worker's own single login. "gateway": the gateway's users. */
  SIGN_IN?: string;
}

const gatewaySignIn = (env: Env) => env.SIGN_IN === "gateway";

export const MAX_LOGIN_BODY = 2048;
export const MAX_API_BODY = 256_000;

export const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob: https:; font-src 'self' data:; " +
  "connect-src 'self' https: http://localhost:* http://127.0.0.1:*; " +
  "worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; " +
  "form-action 'none'; frame-ancestors 'none'";

// ─── small helpers ──────────────────────────────────────────────────────

export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

export const fail = (status: number, code: string, message: string, headers: Record<string, string> = {}) =>
  json(status, { error: { code, message } }, headers);

export const tooMany = () => fail(429, "rate_limited", "too many requests; try again in a minute", { "retry-after": "60" });

export function clientAddress(request: Request): string {
  return request.headers.get("cf-connecting-ip") ?? "unknown";
}

/**
 * One sign-in attempt, counted. The address first: what its own limit refuses must not use
 * up the limit everybody shares, or one address could keep everyone out.
 */
export async function allowLogin(env: Pick<Env, "LOGIN_IP" | "LOGIN_GLOBAL">, request: Request): Promise<boolean> {
  return (await env.LOGIN_IP.limit({ key: clientAddress(request) })).success && (await env.LOGIN_GLOBAL.limit({ key: "all" })).success;
}

/**
 * The request body, or null when it is over `max` bytes. The declared length is checked
 * first; it can be absent or wrong, so the bytes are counted too, and reading stops at the
 * limit instead of holding a body of any size in memory.
 */
export async function readCapped(request: Request | Response, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > max) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

export async function readText(request: Request | Response, max: number): Promise<string | null> {
  const bytes = await readCapped(request, max);
  return bytes && new TextDecoder().decode(bytes);
}

/** A browser request that changes or reveals something must come from this site's own pages. */
export function sameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === url.host;
  } catch {
    return false;
  }
}

// ─── session cookie and form token ──────────────────────────────────────

export function cookieValue(request: Request): string | undefined {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === COOKIE) return rest.join("=");
  }
  return undefined;
}

export function sessionCookie(value: string, maxAge: number | null): string {
  // __Host-: only this exact host, only over HTTPS, never readable by page script.
  // No Max-Age (null): a browser-session cookie, gone when the browser is closed.
  const age = maxAge === null ? "" : `; Max-Age=${maxAge}`;
  return `${COOKIE}=${value}; Path=/${age}; HttpOnly; Secure; SameSite=Lax`;
}

// ─── handlers ───────────────────────────────────────────────────────────

async function login(request: Request, env: Env, url: URL): Promise<Response> {
  if (!env.LOGIN_USER || !env.LOGIN_PASSWORD_HASH || !env.SESSION_SECRET) {
    return fail(503, "login_not_configured", "no login has been set up for this site");
  }
  if (!sameOrigin(request, url)) return fail(403, "bad_origin", "login must come from this site");
  if (!(request.headers.get("content-type") ?? "").includes("application/json")) {
    return fail(415, "bad_request", "expected JSON");
  }
  // Count the attempt before looking at it, so a flood of malformed posts is limited too.
  if (!(await allowLogin(env, request))) return tooMany();

  const raw = await readText(request, MAX_LOGIN_BODY);
  if (raw === null) return fail(413, "bad_request", "request too large");
  const body = jsonObject(raw);
  if (!body) return fail(400, "bad_request", "expected JSON");
  const form = await checkFormToken(env.SESSION_SECRET, body.t);
  if (form !== "ok") return fail(400, "stale_form", "the form expired or was sent too quickly; try again");

  const username = typeof body.username === "string" ? body.username : "";
  const password = typeof body.password === "string" ? body.password : "";
  // The hidden "website" field is invisible to people; a script that fills every field
  // trips it. It gets the same answer as a wrong password, so it learns nothing.
  const trapped = typeof body.website === "string" && body.website !== "";
  // Always do the full password check, so a wrong user name takes as long as a wrong password.
  const passwordOk = await verifyPassword(password, env.LOGIN_PASSWORD_HASH);
  const userOk = sameBytes(encoder.encode(username), encoder.encode(env.LOGIN_USER));
  if (trapped || !passwordOk || !userOk) return fail(401, "bad_credentials", "wrong user name or password");

  const days = Math.min(Math.max(Number(env.SESSION_DAYS) || 7, 1), 30);
  const exp = Math.floor(Date.now() / 1000) + days * 86_400;
  const value = await signSession(env.SESSION_SECRET, { u: username, exp });
  return json(200, { user: username, exp }, { "set-cookie": sessionCookie(value, days * 86_400) });
}

async function proxy(request: Request, env: Env, url: URL, session: Session | null): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") return fail(405, "method_not_allowed", "use GET or POST");
  // A cookie is sent automatically, so a POST must prove it comes from this site's pages.
  if (request.method === "POST" && !sameOrigin(request, url)) {
    return fail(403, "bad_origin", "cross-site request refused");
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_API_BODY) {
    return fail(413, "too_large", "request too large");
  }
  // With gateway sign-in the user is known only to the gateway: count per address here.
  const limited = await env.API_LIMIT.limit({ key: session ? `${session.u}:${clientAddress(request)}` : `gw:${clientAddress(request)}` });
  if (!limited.success) return tooMany();
  let payload: Uint8Array<ArrayBuffer> | undefined;
  if (request.method === "POST") {
    const body = await readCapped(request, MAX_API_BODY);
    if (!body) return fail(413, "too_large", "request too large");
    payload = body;
  }
  if (/^\/api\/kbs\/[^/]+\/file$/.test(url.pathname)) return attachment(await toGateway(request, env, url, undefined, [200, 304, 400, 404, 413, 415, 429]));
  return toGateway(request, env, url, payload, [200, 304, 400, 404, 413, 422]);
}

const decoded = (name: string): string => {
  try {
    return decodeURIComponent(name);
  } catch {
    return "file";
  }
};

/** What an answer about a file has at most to say about itself. */
const MAX_REASON = 10_000;

/**
 * A picture or another file of a KB, or why there is none. What keeps it from being taken for a page of
 * this site is set here again, for every status, and not left to whatever answers at the gateway's
 * address: of its answer only the file, its ETag and an error's code and words go on.
 */
async function attachment(res: Response): Promise<Response> {
  const passed = (names: string[]) => Object.fromEntries(names.flatMap((name) => (res.headers.has(name) ? [[name, res.headers.get(name)!]] : [])));
  const { "content-security-policy": csp } = fileHeaders("", "");
  if (res.status === 304) return new Response(null, { status: 304, headers: { ...FILE_CACHE, ...passed(["etag"]), "content-security-policy": csp } });
  const refused = (status: number, code: string, message: string) => fail(status, code, message, { ...passed(["retry-after"]), "content-security-policy": csp });
  if (res.status !== 200) {
    const text = res.body && /^application\/json\b/.test(res.headers.get("content-type") ?? "") ? await readText(res, MAX_REASON) : (void res.body?.cancel(), null);
    let error: { code?: unknown; message?: unknown } | undefined;
    try {
      error = (JSON.parse(text ?? "null") as { error?: typeof error } | null)?.error;
    } catch {
      // Not the gateway's own answer.
    }
    if (typeof error?.code === "string" && /^[a-z_]{1,40}$/.test(error.code)) return refused(res.status, error.code, String(error.message ?? "").slice(0, 500));
    return refused(res.status, "gateway_error", `the knowledge base gateway answered ${res.status}`);
  }
  const type = res.headers.get("content-type") ?? "";
  if (!isServedType(type)) {
    void res.body?.cancel();
    return refused(502, "gateway_unreachable", "the knowledge base gateway sent something other than a file");
  }
  const name = /filename\*=UTF-8''([\w.~!$&+%-]+)$/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "file";
  return new Response(res.body, { status: 200, headers: { ...passed(["etag"]), ...fileHeaders(type, decoded(name)) } });
}

/**
 * One request on to the gateway, with this Worker's token. Only what the gateway needs:
 * no cookie, no Origin (the gateway would refuse a foreign one). With gateway sign-in,
 * the session cookie's value and the browser's address go along in their own headers.
 */
async function toGateway(request: Request, env: Env, url: URL, payload: Uint8Array<ArrayBuffer> | undefined, pass: number[]): Promise<Response> {
  if (!env.GATEWAY_ORIGIN || !env.GATEWAY_TOKEN) {
    return fail(503, "gateway_not_configured", "this site is not connected to a knowledge base gateway yet");
  }
  const headers = new Headers({ authorization: `Bearer ${env.GATEWAY_TOKEN}` });
  for (const name of ["accept", "content-type", "if-none-match"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (gatewaySignIn(env)) {
    headers.set("x-reader-proxy", "1");
    headers.set("x-reader-client", clientAddress(request));
    const session = cookieValue(request);
    if (session) headers.set("x-reader-session", session);
  }
  let upstream: Response;
  try {
    upstream = await fetch(env.GATEWAY_ORIGIN.replace(/\/+$/, "") + url.pathname + url.search, {
      method: request.method,
      headers,
      body: payload,
      redirect: "manual",
    });
  } catch {
    return fail(502, "gateway_unreachable", "the knowledge base gateway did not answer");
  }
  // A 401 passes only when it means "sign in": the gateway refusing this Worker's own
  // token must not send the reader round the login form for ever.
  if (gatewaySignIn(env) && upstream.status === 401) {
    const code = await upstream.json().then((b: { error?: { code?: string } }) => b?.error?.code, () => undefined);
    return code === "login_required" || code === "bad_credentials"
      ? fail(401, code, code === "login_required" ? "not signed in" : "wrong user name or password")
      : fail(502, "gateway_unreachable", "the knowledge base gateway answered 401");
  }
  if (upstream.status === 503) {
    const error = await upstream.json().then((b: { error?: { code?: string; message?: string } }) => b?.error, () => undefined);
    const code = error?.code;
    // The gateway's message says why, in words meant for the app (server/src/reason.ts).
    if (code === "not_indexed") return fail(503, code, String(error?.message || "this KB has not been read yet; try again in a minute").slice(0, 500));
    // The two halves are set up for different sign-ins: say which setting, not "unreachable".
    if (gatewaySignIn(env) && code === "gateway_has_no_sign_in") {
      return fail(503, code, 'this site is set to SIGN_IN "gateway", but the gateway has no users; see docs/cloudflare.md, "Sign-in"');
    }
    return fail(502, "gateway_unreachable", "the knowledge base gateway answered 503");
  }
  // Only answers a reader can act on pass through. Anything else (the gateway refusing
  // this Worker's token or host name, a redirect, a crash, a tunnel error page) becomes
  // one plain "unreachable": the app must not mistake it for "please log in again", and
  // an upstream error page must not reach the browser.
  if (!pass.includes(upstream.status)) {
    return fail(502, "gateway_unreachable", `the knowledge base gateway answered ${upstream.status}`);
  }
  const out = new Headers({ "cache-control": upstream.headers.get("cache-control") ?? "no-store" });
  for (const name of ["content-type", "content-disposition", "etag", "retry-after"]) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  // The gateway's sign-in sets the session cookie; it is for this site, so it passes.
  const cookie = upstream.headers.get("set-cookie");
  if (cookie && gatewaySignIn(env) && cookie.startsWith(`${COOKIE}=`)) out.set("set-cookie", cookie);
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

/** `/auth/*` with gateway sign-in: this Worker guards and counts, the gateway decides. */
async function gatewayAuth(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;
  if (path === "/auth/logout" && request.method === "POST") {
    if (!sameOrigin(request, url)) return fail(403, "bad_origin", "cross-site request refused");
    return json(200, { ok: true }, { "set-cookie": sessionCookie("", 0) });
  }
  if (path === "/auth/login" && request.method === "POST") {
    if (!sameOrigin(request, url)) return fail(403, "bad_origin", "login must come from this site");
    if (!(request.headers.get("content-type") ?? "").includes("application/json")) return fail(415, "bad_request", "expected JSON");
    if (!(await allowLogin(env, request))) return tooMany();
    const payload = await readCapped(request, MAX_LOGIN_BODY);
    if (!payload) return fail(413, "bad_request", "request too large");
    return toGateway(request, env, url, payload, [200, 400, 413, 415, 429]);
  }
  if (request.method !== "GET") return fail(405, "method_not_allowed", "not allowed");
  if (!(await env.PUBLIC_LIMIT.limit({ key: clientAddress(request) })).success) return tooMany();
  if (path === "/auth/me" || path === "/auth/challenge") return toGateway(request, env, url, undefined, [200, 429]);
  return fail(404, "not_found", "no such endpoint");
}

export function hardened(response: Response, isApi: boolean): Response {
  const out = new Response(response.body, response);
  out.headers.set("x-content-type-options", "nosniff");
  out.headers.set("referrer-policy", "no-referrer");
  out.headers.set("strict-transport-security", "max-age=31536000");
  out.headers.set("x-robots-tag", "noindex, nofollow");
  // Tells the app that this site has its own login, so it asks for one instead of a token.
  for (const name of LOGIN_HEADERS) out.headers.set(name, "1");
  if (!isApi) {
    out.headers.set("content-security-policy", CSP);
    out.headers.set("x-frame-options", "DENY");
  }
  return out;
}

export async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === "/robots.txt") {
    return new Response("User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain" } });
  }

  if (path.startsWith("/auth/") && gatewaySignIn(env)) return gatewayAuth(request, env, url);
  if (path.startsWith("/auth/")) {
    if (path === "/auth/login" && request.method === "POST") return login(request, env, url);
    if (path === "/auth/logout" && request.method === "POST") {
      if (!sameOrigin(request, url)) return fail(403, "bad_origin", "cross-site request refused");
      return json(200, { ok: true }, { "set-cookie": sessionCookie("", 0) });
    }
    if (request.method !== "GET") return fail(405, "method_not_allowed", "not allowed");
    if (!(await env.PUBLIC_LIMIT.limit({ key: clientAddress(request) })).success) return tooMany();
    if (path === "/auth/me") {
      const session = env.SESSION_SECRET ? await readSession(env.SESSION_SECRET, cookieValue(request)) : null;
      return session
        ? json(200, { user: session.u, exp: session.exp })
        : fail(401, "login_required", "not signed in");
    }
    if (path === "/auth/challenge") {
      if (!env.SESSION_SECRET) return fail(503, "login_not_configured", "no login has been set up for this site");
      return json(200, { t: await formToken(env.SESSION_SECRET), min_age_ms: FORM_MIN_AGE_MS });
    }
    return fail(404, "not_found", "no such endpoint");
  }

  if (path.startsWith("/api/")) {
    if (gatewaySignIn(env)) {
      // The gateway decides who this is; a request without any cookie need not go that far.
      if (!cookieValue(request)) return fail(401, "login_required", "not signed in");
      return proxy(request, env, url, null);
    }
    const session = env.SESSION_SECRET ? await readSession(env.SESSION_SECRET, cookieValue(request)) : null;
    if (!session) return fail(401, "login_required", "not signed in");
    return proxy(request, env, url, session);
  }

  if (request.method !== "GET" && request.method !== "HEAD") return fail(405, "method_not_allowed", "not allowed");
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const isApi = /^\/(api|auth)\//.test(new URL(request.url).pathname);
    try {
      return hardened(await handle(request, env), isApi);
    } catch {
      // Never echo an internal error: it could carry the gateway address.
      return hardened(fail(500, "internal", "request failed"), isApi);
    }
  },
};
