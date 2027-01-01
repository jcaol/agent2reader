import {
  COOKIE,
  FORM_MIN_AGE_MS,
  checkFormToken,
  formToken,
  jsonObject,
  passwordStamp,
  readSession,
  sameBytes,
  signSession,
  verifyPassword,
  type Session,
} from "../../../shared/auth";
import { type Principal, type Role, USER_NAME } from "../../../server/src/roles";
import { MAX_LOGIN_BODY, allowLogin, clientAddress, cookieValue, fail, json, readText, sameOrigin, sessionCookie, tooMany, type RateLimit } from "../app";
import type { D1Database } from "./d1";

/**
 * Sign-in against the `users` table: the same rules as the gateway (server/src/login.ts)
 * and the same cookie, so the app cannot tell the two apart. A session carries a
 * fingerprint of the password hash, so a new password or a removed user ends it at once.
 */

export interface AuthEnv {
  DB: D1Database;
  SESSION_SECRET?: string;
  SESSION_DAYS?: string;
  SESSION_REMEMBER_DAYS?: string;
  SESSION_MAX_DAYS?: string;
  LOGIN_IP: RateLimit;
  LOGIN_GLOBAL: RateLimit;
  PUBLIC_LIMIT: RateLimit;
}

interface UserRow {
  name: string;
  role: Role;
  kbs: string | null;
  password_hash: string;
}

const DAY = 86_400;

/**
 * How long a sign-in lasts. Without "remember me": a browser-session cookie, at most
 * SESSION_DAYS (default 7) even if the browser stays open. With it: SESSION_REMEMBER_DAYS
 * (default 30, at most 90) counted from the last time the app was opened, because /auth/me
 * renews the session (at most once a day). A new password or a removed user still ends it
 * at once, and no renewal goes past SESSION_MAX_DAYS.
 */
function sessionDays(env: AuthEnv, remember: boolean): number {
  return remember
    ? Math.min(Math.max(Number(env.SESSION_REMEMBER_DAYS) || 30, 1), 90)
    : Math.min(Math.max(Number(env.SESSION_DAYS) || 7, 1), 30);
}

/**
 * The last moment of a session begun at `start`, however often it is renewed: SESSION_MAX_DAYS
 * (default 90, 1-365) after the sign-in. Without it a stolen cookie could be renewed for ever.
 */
function lastMoment(env: AuthEnv, start: number): number {
  return start + Math.min(Math.max(Number(env.SESSION_MAX_DAYS) || 90, 1), 365) * DAY;
}

/** `start`: when the person signed in, in seconds. */
function expiry(env: AuthEnv, remember: boolean, start: number, now: number): number {
  return Math.min(now + sessionDays(env, remember) * DAY, lastMoment(env, start));
}

const seconds = () => Math.floor(Date.now() / 1000);

async function issue(env: AuthEnv, secret: string, row: UserRow, remember: boolean, start = seconds()) {
  const now = seconds();
  const exp = expiry(env, remember, start, now);
  const value = await signSession(secret, { u: row.name, exp, p: await passwordStamp(row.password_hash), s: start, ...(remember ? { r: 1 as const } : {}) });
  return { exp, cookie: sessionCookie(value, remember ? exp - now : null) };
}

/** The session in the browser's cookie, unless it is over. */
async function currentSession(env: AuthEnv, secret: string, request: Request): Promise<Session | null> {
  const session = await readSession(secret, cookieValue(request));
  // `exp` never passes the last moment; asked again here for when SESSION_MAX_DAYS is lowered.
  return session?.s !== undefined && lastMoment(env, session.s) <= seconds() ? null : session;
}

/** Compared against when the user name is unknown, so that case takes as long as a wrong password. */
const DECOY_HASH = "pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const encoder = new TextEncoder();

async function userRow(db: D1Database, name: string): Promise<UserRow | null> {
  if (!USER_NAME.test(name)) return null;
  return db.prepare("SELECT name, role, kbs, password_hash FROM users WHERE name = ?").bind(name).first<UserRow>();
}

function principalOf(row: UserRow): Principal {
  let kbs: Set<string> | null = null;
  if (row.role !== "admin") {
    // A broken list grants nothing rather than everything.
    try {
      const list = JSON.parse(row.kbs ?? "[]") as unknown;
      kbs = new Set(Array.isArray(list) ? list.filter((k): k is string => typeof k === "string") : []);
    } catch {
      kbs = new Set();
    }
  }
  return { name: row.name, role: row.role, kbs };
}

/** Who the browser's session belongs to, as the users table says now. */
export async function principal(env: AuthEnv, request: Request): Promise<(Principal & { exp: number }) | null> {
  if (!env.SESSION_SECRET) return null;
  const session = await currentSession(env, env.SESSION_SECRET, request);
  if (!session) return null;
  const row = await userRow(env.DB, session.u);
  if (!row || session.p !== (await passwordStamp(row.password_hash))) return null;
  return { ...principalOf(row), exp: session.exp };
}

export async function handleAuth(request: Request, env: AuthEnv, url: URL): Promise<Response> {
  const path = url.pathname;
  const secret = env.SESSION_SECRET;
  if (!secret) return fail(503, "login_not_configured", "no sign-in has been set up for this site");
  if (path === "/auth/login" && request.method === "POST") {
    if (!sameOrigin(request, url)) return fail(403, "bad_origin", "login must come from this site");
    if (!(request.headers.get("content-type") ?? "").includes("application/json")) return fail(415, "bad_request", "expected JSON");
    // Count the attempt before looking at it, so a flood of malformed posts is limited too.
    if (!(await allowLogin(env, request))) return tooMany();
    const raw = await readText(request, MAX_LOGIN_BODY);
    if (raw === null) return fail(413, "bad_request", "request too large");
    const body = jsonObject(raw);
    if (!body) return fail(400, "bad_request", "expected JSON");
    if ((await checkFormToken(secret, body.t)) !== "ok") return fail(400, "stale_form", "the form expired or was sent too quickly; try again");
    const username = typeof body.username === "string" ? body.username : "";
    const password = typeof body.password === "string" ? body.password : "";
    // The hidden "website" field is invisible to people; a script that fills every field trips it.
    const trapped = typeof body.website === "string" && body.website !== "";
    const user = username.length <= 64 ? await userRow(env.DB, username) : null;
    // Always run the full password check, so a wrong user name takes as long as a wrong password.
    const passwordOk = await verifyPassword(password, user?.password_hash ?? DECOY_HASH);
    const userOk = !!user && sameBytes(encoder.encode(username), encoder.encode(user.name));
    if (trapped || !passwordOk || !userOk || !user) return fail(401, "bad_credentials", "wrong user name or password");
    const { exp, cookie } = await issue(env, secret, user, body.remember === true);
    return json(200, { user: user.name, exp, role: user.role }, { "set-cookie": cookie });
  }
  if (path === "/auth/logout" && request.method === "POST") {
    if (!sameOrigin(request, url)) return fail(403, "bad_origin", "cross-site request refused");
    return json(200, { ok: true }, { "set-cookie": sessionCookie("", 0) });
  }
  if (request.method !== "GET") return fail(405, "method_not_allowed", "not allowed");
  if (!(await env.PUBLIC_LIMIT.limit({ key: clientAddress(request) })).success) return tooMany();
  if (path === "/auth/me") {
    const session = await currentSession(env, secret, request);
    const row = session && (await userRow(env.DB, session.u));
    if (!session || !row || session.p !== (await passwordStamp(row.password_hash))) return fail(401, "login_required", "not signed in");
    const who = principalOf(row);
    const out = { user: who.name, exp: session.exp, role: who.role, kbs: who.kbs ? [...who.kbs].sort() : null };
    // "Remember me": opening the app renews the session, at most once a day, and not when it
    // would gain nothing because the last moment is near.
    const start = session.s ?? seconds();
    if (session.r === 1 && expiry(env, true, start, seconds()) - session.exp > DAY) {
      const renewed = await issue(env, secret, row, true, start);
      return json(200, { ...out, exp: renewed.exp }, { "set-cookie": renewed.cookie });
    }
    return json(200, out);
  }
  if (path === "/auth/challenge") return json(200, { t: await formToken(secret), min_age_ms: FORM_MIN_AGE_MS });
  return fail(404, "not_found", "no such endpoint");
}

export { COOKIE };
