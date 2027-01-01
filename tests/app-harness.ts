// The whole app in jsdom, against a site made of a few canned answers: for what only shows
// when the parts work together (sign-out, a KB that goes away, storage that will not open).
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App } from "../src/App";
import { DEFAULT_SETTINGS, type Settings } from "../src/lib/settings";
import type { Catalog, Connection, PagePayload } from "../src/lib/types";
import { catalog } from "./fixtures";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia ??= ((media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} })) as never;
window.scrollTo = (() => undefined) as never;
Element.prototype.scrollIntoView ??= () => undefined; // jsdom has none

export const SETTINGS_KEY = "agent2reader.settings.v1";

/** `body`: text is sent as it is, anything else as JSON. `redirected`: comes from where the request was sent on to. */
export type Answer = { status?: number; body?: unknown; bytes?: Uint8Array; headers?: Record<string, string>; redirected?: boolean } | "offline";
export type Site = (path: string, init: RequestInit) => Answer | undefined | Promise<Answer | undefined>;

export const session = (kb: string): Connection => ({ id: `id-${kb}`, label: kb, url: "", token: "", kb, session: true });

/** Settings as an earlier visit left them. */
export function saved(patch: Partial<Settings>): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, lang: "en", ...patch }));
}
export const stored = (): Settings => JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null");

/** Every request the app made, "METHOD /path". */
export const requests: string[] = [];

/** A site with a login, `user` signed in, and the KBs given. `extra` answers first. */
export function serve(opts: { user?: string | null; login?: boolean; kbs?: unknown[]; catalog?: Catalog }, extra?: Site): void {
  const cat = opts.catalog ?? catalog();
  requests.length = 0;
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input instanceof Request ? input.url : input), window.location.href);
    const path = url.pathname + url.search;
    requests.push(`${init.method ?? "GET"} ${path}`);
    let a = await extra?.(path, init);
    // An abort is not honoured here: an answer already on its way arrives anyway.
    if (!a) {
      const login: Record<string, string> = opts.login === false ? {} : { "x-agent2reader-login": "1" };
      if (path === "/api/health") a = { body: { ok: true }, headers: login };
      else if (path === "/auth/me") a = opts.user ? { body: { user: opts.user } } : { status: 401, body: { error: { code: "login_required" } } };
      else if (path === "/auth/challenge") a = { body: { t: "t", min_age_ms: 0 } };
      else if (path === "/auth/logout") a = { body: { ok: true } };
      else if (path === "/api/kbs") a = { body: { kbs: opts.kbs ?? [] } };
      else if (path.endsWith("/catalog")) {
        const known = new Headers(init.headers).get("if-none-match");
        a = known === `"${cat.version}"` ? { status: 304 } : { body: cat };
      } else if (path.endsWith("/pages")) {
        const { paths } = JSON.parse(String(init.body)) as { paths: string[] };
        const pages: PagePayload[] = paths.map((p) => ({ path: p, etag: `e-${p}`, content: `Body of ${p}` }));
        a = { body: { pages, missing: [], deferred: [] } };
      } else a = { status: 404, body: { error: { code: "not_found", message: path } } };
    }
    if (a === "offline" || (a.redirected && init.redirect === "error")) throw new TypeError("Failed to fetch");
    const status = a.status ?? 200;
    const body = a.bytes ? a.bytes.slice().buffer : typeof a.body === "string" ? a.body : JSON.stringify(a.body ?? {});
    return new Response(status === 304 || status === 204 ? null : body, { status, headers: { "content-type": "application/json", ...a.headers } });
  }) as typeof fetch;
}

let root: Root | null = null;

export async function start(hash = "#/"): Promise<void> {
  window.location.hash = hash;
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById("root")!);
  await act(async () => root!.render(createElement(App)));
}

export async function stop(): Promise<void> {
  await act(async () => root?.unmount());
  root = null;
}

export const text = () => document.body.textContent ?? "";

/** Let the app work until `ok` holds; fails with what is on screen when it never does. */
export async function until(ok: () => unknown, what = "condition", ms = 30_000): Promise<void> {
  const limit = Date.now() + ms;
  for (;;) {
    let good = false;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
      good = !!(await ok());
    });
    if (good) return;
    if (Date.now() > limit) throw new Error(`timed out waiting for ${what}; on screen: ${text().slice(0, 600)}`);
  }
}

export async function click(label: string | RegExp): Promise<void> {
  const el = [...document.querySelectorAll<HTMLElement>("button, a")].find((b) => {
    const own = (b.textContent ?? "").trim();
    return typeof label === "string" ? own === label : label.test(own);
  });
  if (!el) throw new Error(`no button "${label}"; on screen: ${text().slice(0, 600)}`);
  await act(async () => el.click());
}
