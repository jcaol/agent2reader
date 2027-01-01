/**
 * Sign-in primitives shared by the gateway and the Cloudflare Worker: password hashes,
 * signed session cookies and the login form token. WebCrypto only, so the same code runs
 * in Node and in Workers.
 */

/** `kbr` is from the app's earlier name. It stays: under another name everyone would be signed out. */
export const COOKIE = "__Host-kbr";
/** A login form must be at least this old when submitted: scripts that post blindly are not. */
export const FORM_MIN_AGE_MS = 1200;
export const FORM_MAX_AGE_MS = 20 * 60_000;
const PBKDF2_MAX_ITERATIONS = 100_000; // the Workers runtime refuses more

const encoder = new TextEncoder();

export function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of view) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function unb64url(text: string): Uint8Array<ArrayBuffer> {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(data)));
}

/** Compare without stopping at the first difference. Lengths are not secret here. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** A JSON object from a request body, or null for anything else (`null`, a list, broken JSON). */
export function jsonObject(raw: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// ─── password ───────────────────────────────────────────────────────────

/** `pbkdf2-sha256$<iterations>$<salt>$<hash>`, salt and hash in base64url. */
export async function hashPassword(
  password: string,
  iterations = PBKDF2_MAX_ITERATIONS,
  salt?: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const s = salt ?? crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: s, iterations }, key, 256);
  return `pbkdf2-sha256$${iterations}$${b64url(s)}$${b64url(bits)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iter, salt, hash] = stored.split("$");
  const iterations = Number(iter);
  if (
    scheme !== "pbkdf2-sha256" || !Number.isInteger(iterations) || iterations < 1 ||
    iterations > PBKDF2_MAX_ITERATIONS || !salt || !hash
  ) {
    return false;
  }
  const again = await hashPassword(password, iterations, unb64url(salt));
  return sameBytes(encoder.encode(again), encoder.encode(stored));
}

export interface Session {
  u: string;
  /** Expiry, seconds since the epoch. */
  exp: number;
  /**
   * A fingerprint of the user's password hash when the session began (gateway users only).
   * A new password changes it, which ends every session made with the old one.
   */
  p?: string;
  /**
   * "Remember me": the session is renewed while it is used (Cloudflare-only site; the gateway
   * and the Worker's own login never renew one, so theirs ends at `exp`).
   */
  r?: 1;
  /**
   * When the person signed in, seconds since the epoch; a renewal keeps it, so renewing can
   * be limited. Absent in sessions from before it was kept: their first renewal counts as the start.
   */
  s?: number;
}

/** Short, one-way fingerprint of a stored password hash, for `Session.p`. */
export async function passwordStamp(passwordHash: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`stamp:${passwordHash}`));
  return b64url(new Uint8Array(digest).slice(0, 9));
}

export async function signSession(secret: string, session: Session): Promise<string> {
  const payload = b64url(encoder.encode(JSON.stringify(session)));
  return `${payload}.${b64url(await hmac(secret, `session:${payload}`))}`;
}

export async function readSession(secret: string, value: string | undefined, now = Date.now()): Promise<Session | null> {
  if (!value) return null;
  const [payload, sig] = value.split(".");
  if (!payload || !sig) return null;
  try {
    if (!sameBytes(unb64url(sig), await hmac(secret, `session:${payload}`))) return null;
    const session = JSON.parse(new TextDecoder().decode(unb64url(payload))) as Session;
    if (typeof session.u !== "string" || typeof session.exp !== "number" || session.exp * 1000 <= now) return null;
    return session;
  } catch {
    return null;
  }
}

export async function formToken(secret: string, now = Date.now()): Promise<string> {
  return `${now}.${b64url(await hmac(secret, `form:${now}`))}`;
}

/** "ok", or why not: a token that is forged, too fresh (a script) or too old (a stale tab). */
export async function checkFormToken(
  secret: string,
  token: unknown,
  now = Date.now(),
): Promise<"ok" | "invalid" | "too_fast" | "expired"> {
  if (typeof token !== "string") return "invalid";
  const [ts, sig] = token.split(".");
  const issued = Number(ts);
  if (!sig || !Number.isFinite(issued)) return "invalid";
  try {
    if (!sameBytes(unb64url(sig), await hmac(secret, `form:${ts}`))) return "invalid";
  } catch {
    return "invalid";
  }
  if (now - issued < FORM_MIN_AGE_MS) return "too_fast";
  if (now - issued > FORM_MAX_AGE_MS) return "expired";
  return "ok";
}

