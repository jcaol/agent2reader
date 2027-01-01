import type { IncomingMessage } from "node:http";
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
} from "../../shared/auth";
import { type Principal, principalOf, type User } from "./users.js";

/**
 * Sign-in for a gateway that is reached over the internet without Cloudflare in front:
 * the same login as the Worker (name + password, signed `__Host-` cookie, form token,
 * honeypot field, rate limits), so the app behaves the same behind either.
 *
 * Who may sign in comes from a users file (`--users FILE`, see users.ts: several people,
 * each with a role and the KBs they may see) or, for one person, from the environment:
 *   READER_LOGIN_USER       (default "reader"; this one user is an admin)
 *   READER_PASSWORD_HASH    pbkdf2-sha256$... (make one with `reader-gateway setup-login`)
 * Either way:
 *   READER_SESSION_SECRET   random, 32+ characters
 *   READER_SESSION_DAYS     1-30, default 7
 */
export interface UserLookup {
  get(name: string): User | undefined;
}

export interface LoginConfig {
  users: UserLookup;
  sessionSecret: string;
  sessionDays: number;
}

export function loginFromEnv(env: NodeJS.ProcessEnv, users: UserLookup | null = null): LoginConfig | null {
  const passwordHash = env.READER_PASSWORD_HASH ?? "";
  const sessionSecret = env.READER_SESSION_SECRET ?? "";
  if (!users && !passwordHash && !sessionSecret) return null;
  if (users && passwordHash) throw new Error("give either a users file or READER_PASSWORD_HASH, not both");
  if (!users && !passwordHash.startsWith("pbkdf2-sha256$")) throw new Error("READER_PASSWORD_HASH must be a pbkdf2-sha256$... hash");
  if (sessionSecret.length < 32) throw new Error("READER_SESSION_SECRET must be at least 32 characters");
  const days = Number(env.READER_SESSION_DAYS ?? 7);
  let lookup = users;
  if (!lookup) {
    const one: User = { name: env.READER_LOGIN_USER || "reader", role: "admin", kbs: null, passwordHash };
    lookup = { get: (name) => (name === one.name ? one : undefined) };
  }
  return { users: lookup, sessionSecret, sessionDays: Math.min(Math.max(Number.isFinite(days) ? days : 7, 1), 30) };
}

/** A fixed-window counter per key, in memory: one gateway process, a handful of readers. */
export class RateLimiter {
  private windows = new Map<string, { start: number; count: number }>();

  constructor(private readonly limit: number, private readonly windowMs = 60_000) {}

  allow(key: string, now = Date.now()): boolean {
    const w = this.windows.get(key);
    if (!w || now - w.start >= this.windowMs) {
      // Forget old windows now and then, so a scan from many addresses cannot grow memory for ever.
      if (this.windows.size > 10_000) {
        for (const [k, v] of this.windows) if (now - v.start >= this.windowMs) this.windows.delete(k);
      }
      this.windows.set(key, { start: now, count: 1 });
      return true;
    }
    w.count += 1;
    return w.count <= this.limit;
  }
}

/** The numbers the Worker uses (worker/wrangler.jsonc), per minute. */
export const LIMITS = { loginPerAddress: 5, loginOverall: 30, apiPerUser: 600, public: 60 };

const encoder = new TextEncoder();
const MAX_LOGIN_BODY = 2048;

export function cookieValue(req: IncomingMessage): string | undefined {
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === COOKIE) return rest.join("=");
  }
  return undefined;
}

function sessionCookie(value: string, maxAge: number): string {
  // __Host-: only this exact host, only over HTTPS, never readable by page script.
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

/** A browser request that signs in or changes state must come from this site's own pages. */
export function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host.toLowerCase() === String(req.headers.host ?? "").toLowerCase();
  } catch {
    return false;
  }
}

export interface Reply {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

const fail = (status: number, code: string, message: string, headers?: Record<string, string>): Reply => ({
  status,
  body: { error: { code, message } },
  headers,
});
const tooMany = () => fail(429, "rate_limited", "too many requests; try again in a minute", { "retry-after": "60" });

/** Compared against when the user name is unknown, so that case takes as long as a wrong password. */
const DECOY_HASH = "pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export class Login {
  private readonly loginPerAddress = new RateLimiter(LIMITS.loginPerAddress);
  private readonly loginOverall = new RateLimiter(LIMITS.loginOverall);
  private readonly apiPerUser = new RateLimiter(LIMITS.apiPerUser);
  private readonly publicPerAddress = new RateLimiter(LIMITS.public);
  private readonly stamps = new Map<string, string>();

  constructor(private readonly config: LoginConfig) {}

  private async stampOf(hash: string): Promise<string> {
    let stamp = this.stamps.get(hash);
    if (!stamp) {
      stamp = await passwordStamp(hash);
      if (this.stamps.size > 1000) this.stamps.clear();
      this.stamps.set(hash, stamp);
    }
    return stamp;
  }

  /**
   * Who a session cookie value belongs to, as the users file says now: a removed user, a
   * changed password or a narrowed KB list takes effect on the next request.
   */
  async principal(value: string | undefined): Promise<(Principal & { session: Session }) | null> {
    const session = await readSession(this.config.sessionSecret, value);
    if (!session) return null;
    const user = this.config.users.get(session.u);
    if (!user || session.p !== (await this.stampOf(user.passwordHash))) return null;
    return { ...principalOf(user), session };
  }

  /** The browser's own cookie. */
  session(req: IncomingMessage): ReturnType<Login["principal"]> {
    return this.principal(cookieValue(req));
  }

  allowApi(who: Principal, address: string): boolean {
    return this.apiPerUser.allow(`${who.name}:${address}`);
  }

  /**
   * `/auth/*`. `body` is read by the caller, capped. `proxied`: the request came through
   * the bundled Worker, which already checked the origin and passes the session along.
   */
  async handle(
    req: IncomingMessage,
    path: string,
    address: string,
    readBody: () => Promise<string>,
    proxied: { session?: string } | null = null,
  ): Promise<Reply> {
    const { sessionSecret } = this.config;
    const fromSite = proxied !== null || sameOrigin(req);
    if (path === "/auth/login" && req.method === "POST") {
      if (!fromSite) return fail(403, "bad_origin", "login must come from this site");
      if (!String(req.headers["content-type"] ?? "").includes("application/json")) return fail(415, "bad_request", "expected JSON");
      // Count the attempt before looking at it, so a flood of malformed posts is limited too.
      // The address first: what its own limit refuses must not use up the limit everybody shares.
      if (!this.loginPerAddress.allow(address) || !this.loginOverall.allow("all")) return tooMany();
      const raw = await readBody();
      if (raw.length > MAX_LOGIN_BODY) return fail(413, "bad_request", "request too large");
      const body = jsonObject(raw);
      if (!body) return fail(400, "bad_request", "expected JSON");
      if ((await checkFormToken(sessionSecret, body.t)) !== "ok") {
        return fail(400, "stale_form", "the form expired or was sent too quickly; try again");
      }
      const username = typeof body.username === "string" ? body.username : "";
      const password = typeof body.password === "string" ? body.password : "";
      // The hidden "website" field is invisible to people; a script that fills every field
      // trips it, and gets the same answer as a wrong password.
      const trapped = typeof body.website === "string" && body.website !== "";
      // Always run the full password check, so a wrong user name takes as long as a wrong password.
      const user = username.length <= 64 ? this.config.users.get(username) : undefined;
      const passwordOk = await verifyPassword(password, user?.passwordHash ?? DECOY_HASH);
      const userOk = !!user && sameBytes(encoder.encode(username), encoder.encode(user.name));
      if (trapped || !passwordOk || !userOk || !user) return fail(401, "bad_credentials", "wrong user name or password");
      const maxAge = this.config.sessionDays * 86_400;
      const exp = Math.floor(Date.now() / 1000) + maxAge;
      const value = await signSession(sessionSecret, { u: user.name, exp, p: await this.stampOf(user.passwordHash) });
      return { status: 200, body: { user: user.name, exp, role: user.role }, headers: { "set-cookie": sessionCookie(value, maxAge) } };
    }
    if (path === "/auth/logout" && req.method === "POST") {
      if (!fromSite) return fail(403, "bad_origin", "cross-site request refused");
      return { status: 200, body: { ok: true }, headers: { "set-cookie": sessionCookie("", 0) } };
    }
    if (req.method !== "GET") return fail(405, "method_not_allowed", "not allowed");
    if (!this.publicPerAddress.allow(address)) return tooMany();
    if (path === "/auth/me") {
      const who = await this.principal(proxied ? proxied.session : cookieValue(req));
      return who
        ? { status: 200, body: { user: who.name, exp: who.session.exp, role: who.role, kbs: who.kbs ? [...who.kbs].sort() : null } }
        : fail(401, "login_required", "not signed in");
    }
    if (path === "/auth/challenge") {
      return { status: 200, body: { t: await formToken(sessionSecret), min_age_ms: FORM_MIN_AGE_MS } };
    }
    return fail(404, "not_found", "no such endpoint");
  }
}
