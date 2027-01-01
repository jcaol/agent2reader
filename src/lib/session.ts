import { LOGIN_HEADERS } from "../../shared/login-header";
import { keyOf } from "./legacy";
import type { Connection } from "./types";

/**
 * The hosting site's own login, when there is one.
 *
 * Served by a gateway with a token only, the app has no /auth/ endpoints and the user pastes a gateway
 * token. Served by the Cloudflare Worker, the Worker owns the gateway token and the user
 * signs in with a name and password; the browser then only holds a session cookie it
 * cannot read.
 */
export type SessionState =
  | { mode: "checking" }
  /** This site has no login of its own. */
  | { mode: "none" }
  /**
   * The site could not be asked: use the copy on this device, and ask again. `login`: whether
   * it has a login, from the last time it answered; null when it never did.
   */
  | { mode: "offline"; login: boolean | null }
  | { mode: "anon" }
  /** `role`: set by a gateway with several users (admin, editor or reader). */
  | { mode: "user"; user: string; role?: string };

export class LoginError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const url = (path: string) => new URL(path, document.baseURI).toString();

async function body(res: Response): Promise<{ ok?: boolean; user?: string; role?: string; t?: string; min_age_ms?: number; error?: { code?: string } } | null> {
  if (!(res.headers.get("content-type") ?? "").includes("application/json")) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** The app waits for this before it shows anything: a server that hangs counts as offline. */
const PROBE_TIMEOUT_MS = 8_000;

/** "1" when this site has its own login, "0" when not. About the site, not about anyone. */
const SITE_LOGIN_KEY = "site-login";

function rememberedLogin(): boolean | null {
  try {
    const value = localStorage.getItem(keyOf(SITE_LOGIN_KEY));
    return value === null ? null : value === "1";
  } catch {
    return null;
  }
}

function rememberLogin(login: boolean): void {
  try {
    localStorage.setItem(keyOf(SITE_LOGIN_KEY), login ? "1" : "0");
  } catch {
    // asked again next time
  }
}

/**
 * Whether this site has a login, for a site that cannot be asked now too. A device that has
 * not noted it yet is judged by its connections; null: no way to tell.
 */
export function siteHasLogin(session: SessionState, connections: Connection[]): boolean | null {
  if (session.mode === "none") return false;
  if (session.mode !== "offline") return true;
  if (session.login !== null) return session.login;
  if (connections.some((c) => c.session)) return true;
  return connections.some((c) => !c.url) ? false : null;
}

/**
 * Only the site itself can say that it has no login: a proxy's error page, a hotel's sign-in
 * page or no answer at all say nothing about it. `signedIn`: this device has KBs of the
 * site's login.
 */
export async function probeSession(signedIn = false): Promise<SessionState> {
  let login = rememberedLogin();
  try {
    // /api/health exists on every host: a gateway answers it itself, the Worker answers
    // for it. Asking a plain gateway for /auth/me would log a 404 on every start.
    const health = await fetch(url("api/health"), { cache: "no-store", signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    if (LOGIN_HEADERS.some((name) => health.headers.get(name))) login = true;
    else {
      const data = await body(health);
      // A gateway from before /api/health. A proxy whose service is down may say 404 too, so
      // it never outweighs what is known of a login, and is not noted.
      if (health.status === 404 && data?.error?.code === "not_found" && !login && !signedIn) return { mode: "none" };
      if (!health.ok || data?.ok !== true) return { mode: "offline", login };
      login = false;
    }
    rememberLogin(login);
    if (!login) return { mode: "none" };
    const res = await fetch(url("auth/me"), { cache: "no-store", signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    const data = await body(res);
    if (res.status === 200 && data?.user) return { mode: "user", user: data.user, role: data.role };
    if (res.status === 401 && data) return { mode: "anon" };
  } catch {
    // no answer
  }
  return { mode: "offline", login };
}

export interface Challenge {
  t: string;
  /** Do not submit before this time (ms since the epoch): the site refuses instant posts. */
  readyAt: number;
}

export async function getChallenge(): Promise<Challenge> {
  let res: Response;
  try {
    res = await fetch(url("auth/challenge"), { cache: "no-store", signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
  } catch {
    throw new LoginError("offline");
  }
  const data = await body(res);
  if (!res.ok || !data?.t) throw new LoginError(data?.error?.code ?? "unavailable");
  return { t: data.t, readyAt: Date.now() + (data.min_age_ms ?? 1200) + 150 };
}

/** `remember`: stay signed in on this device (renewed while used) instead of until the browser closes. */
export async function signIn(username: string, password: string, website: string, challenge: Challenge, remember = false): Promise<string> {
  // A sign-out still on its way would end the new session when it arrives.
  await leaving;
  const wait = challenge.readyAt - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  let res: Response;
  try {
    res = await fetch(url("auth/login"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password, website, t: challenge.t, remember }),
    });
  } catch {
    throw new LoginError("offline");
  }
  const data = await body(res);
  if (res.ok && data?.user) {
    setPending(false); // the new session took the place of the old one
    return data.user;
  }
  throw new LoginError(data?.error?.code ?? `http_${res.status}`);
}

/** "1" while a sign-out has not reached the site: its cookie is still good. "0" once settled. */
const PENDING_KEY = "signout-pending";
const SIGN_OUT_TIMEOUT_MS = 10_000;

/** The same in memory, for a browser that will not store it; `stored`: the "1" was written or read. */
let unsettled = false;
let stored = false;

/**
 * Whether the site may still have a session that was signed out here. Storage that cannot be
 * read, or was emptied, settles nothing. Only a "0" in place of this tab's "1" does: another
 * tab got the site's answer, or someone has signed in there since, and signing out again
 * would end their session.
 */
export function signOutPending(): boolean {
  try {
    const value = localStorage.getItem(keyOf(PENDING_KEY));
    if (value === "1") unsettled = stored = true;
    else if (value === "0" && stored) unsettled = stored = false;
  } catch {
    // what this tab remembers stands
  }
  return unsettled;
}

function setPending(pending: boolean): void {
  unsettled = pending;
  stored = false;
  try {
    localStorage.setItem(keyOf(PENDING_KEY), pending ? "1" : "0");
    stored = pending;
  } catch {
    // a private window, or full: this tab remembers
  }
}

/** Say that a sign-out begins, to the other tabs too, before anything else is done about it. */
export const announceSignOut = () => setPending(true);

/** Tell `begun` when another tab starts to sign out. Returns the way to stop. */
export function onSignOutElsewhere(begun: () => void): () => void {
  const listen = (e: StorageEvent) => {
    if (e.key === keyOf(PENDING_KEY) && e.newValue === "1") begun();
  };
  window.addEventListener("storage", listen);
  return () => window.removeEventListener("storage", listen);
}

let leaving: Promise<boolean> | null = null;

/**
 * End the session on the site. False when the site did not confirm it: only the site can end
 * the session (the page cannot touch the cookie), so until then the next person at this
 * browser would be signed in as the last one. That is remembered, and tried again when the
 * app next starts or the browser comes back online.
 */
export function signOut(): Promise<boolean> {
  setPending(true);
  leaving ??= (async () => {
    let done = false;
    try {
      // Every server says 200 {"ok": true}, also when there was no session any more. A page from
      // a proxy or a hotel, whatever its status, or another address answering, ended nothing.
      const res = await fetch(url("auth/logout"), { method: "POST", redirect: "error", signal: AbortSignal.timeout(SIGN_OUT_TIMEOUT_MS) });
      done = res.status === 200 && (await body(res))?.ok === true;
    } catch {
      /* offline, or no answer */
    }
    if (done) setPending(false);
    return done;
  })().finally(() => {
    leaving = null;
  });
  return leaving;
}

/** Who is signed in, after finishing a sign-out that did not get through last time. */
export async function openSession(signedIn: boolean): Promise<SessionState> {
  if (signOutPending() && !(await signOut())) return { mode: "anon" };
  return probeSession(signedIn);
}
