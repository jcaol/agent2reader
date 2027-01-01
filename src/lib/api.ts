import { isServedType } from "./attachments";
import type { Catalog, Connection, KbInfo, PagePayload, SearchHit } from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** The server could not be reached at all (offline, wrong address, blocked by CORS), or stopped answering. */
export class NetworkError extends Error {}

/**
 * The longest one request may take, body included. Without a limit a connection that stalls
 * (a dropped mobile link, a hung edge) leaves a sync "running" for ever: the sync button stays
 * disabled and no later sync starts until the page is reloaded. A pages batch is a few MB, so
 * this leaves room for a slow link; anything slower fails, shows "offline" and is retried.
 */
export const REQUEST_TIMEOUT_MS = 120_000;

/** A file is larger than a batch of pages, and nothing waits for it. */
const FILE_TIMEOUT_MS = 5 * 60_000;

/** The caller's signal (if any) plus the time limit. */
function withTimeout(signal: AbortSignal | null | undefined, ms: number): AbortSignal {
  const limit = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, limit]) : limit;
}

/** An error's name. Compared instead of `instanceof DOMException`, which differs between realms. */
const nameOf = (e: unknown): string => (e as { name?: string } | null)?.name ?? "";

/**
 * The gateway's address. Without one it is where this app is served from, its folder included
 * (`https://host/reader/`), the same base the sign-in calls use (lib/session.ts).
 */
export function baseUrl(conn: Pick<Connection, "url">): string {
  return (conn.url || new URL(".", document.baseURI).href).replace(/\/+$/, "");
}

/** Thin client for the reader gateway API. Read-only by construction: GET, plus one POST that reads. */
export class Gateway {
  constructor(
    private readonly conn: Connection,
    private readonly timeoutMs = REQUEST_TIMEOUT_MS,
  ) {}

  private kbPath(rest: string): string {
    return `/api/kbs/${encodeURIComponent(this.conn.kb)}${rest}`;
  }

  private async request(path: string, init: RequestInit = {}, timeoutMs = this.timeoutMs): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.conn.token) headers.set("Authorization", `Bearer ${this.conn.token}`);
    let res: Response;
    try {
      res = await fetch(baseUrl(this.conn) + path, { ...init, headers, cache: "no-store", signal: withTimeout(init.signal, timeoutMs) });
    } catch (e) {
      throw new NetworkError(nameOf(e) === "TimeoutError" ? "gateway did not answer in time" : "gateway unreachable");
    }
    if (res.ok || res.status === 304) return res;
    let code = "http_error";
    let message = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      code = body?.error?.code ?? code;
      message = body?.error?.message ?? message;
    } catch {
      /* not JSON: keep the status line */
    }
    throw new ApiError(res.status, code, message);
  }

  /** The body as JSON; a body cut off by the time limit or a dropped link counts as a network error. */
  private json<T>(res: Response): Promise<T> {
    return this.whole(() => res.json() as Promise<T>);
  }

  private async whole<T>(read: () => Promise<T>): Promise<T> {
    try {
      return await read();
    } catch (e) {
      if (e instanceof TypeError || ["AbortError", "TimeoutError", "NetworkError"].includes(nameOf(e))) throw new NetworkError("the connection dropped while reading the answer");
      throw e;
    }
  }

  /** Every KB this person may see, including ones the server cannot read now (`available: false`). */
  async allKbs(): Promise<KbInfo[]> {
    return (await this.json<{ kbs: KbInfo[] }>(await this.request("/api/kbs"))).kbs;
  }

  /** `null` when the catalogue still has the version the caller holds. */
  async catalog(knownVersion?: string, signal?: AbortSignal): Promise<Catalog | null> {
    const headers: Record<string, string> = {};
    if (knownVersion) headers["If-None-Match"] = `"${knownVersion}"`;
    const res = await this.request(this.kbPath("/catalog"), { headers, signal });
    return res.status === 304 ? null : this.json<Catalog>(res);
  }

  async pages(paths: string[], signal?: AbortSignal): Promise<{ pages: PagePayload[]; missing: string[]; deferred: string[] }> {
    const res = await this.request(this.kbPath("/pages"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paths }),
      signal,
    });
    return this.json(res);
  }

  async page(path: string): Promise<PagePayload> {
    return this.json(await this.request(this.kbPath(`/page?path=${encodeURIComponent(path)}`)));
  }

  /**
   * A picture or another file that a page names (attachments.ts); `null` when it is still the one
   * the device has. Never through the browser's own cache: that would keep it after a sign-out.
   */
  async file(page: string, file: string, etag?: string): Promise<{ type: string; etag: string; bytes: ArrayBuffer } | null> {
    const headers: Record<string, string> = etag ? { "If-None-Match": etag } : {};
    const res = await this.request(this.kbPath(`/file?page=${encodeURIComponent(page)}&file=${encodeURIComponent(file)}`), { headers }, FILE_TIMEOUT_MS);
    if (res.status === 304) return null;
    const type = (res.headers.get("content-type") ?? "").split(";", 1)[0].trim();
    if (!isServedType(type)) throw new ApiError(502, "storage_error", "the answer is not a file");
    return { type, etag: res.headers.get("etag") ?? "", bytes: await this.whole(() => res.arrayBuffer()) };
  }

  async search(query: string, limit = 20): Promise<{ mode: string; hits: SearchHit[] }> {
    const q = `?q=${encodeURIComponent(query)}&limit=${limit}`;
    return this.json(await this.request(this.kbPath(`/search${q}`)));
  }

  /** Pages for a question in words. A gateway that does not know `for` searches for every word. */
  async searchQuestion(question: string, limit: number): Promise<{ mode: string; hits: SearchHit[] }> {
    return this.json(await this.request(this.kbPath(`/search?q=${encodeURIComponent(question)}&limit=${limit}&for=question`)));
  }

  /** Save an answer from Ask as a new page; returns where it went. Needs a gateway with saving on. */
  async saveAnswer(body: { question: string; answer: string; sources: { n: number; path: string }[]; model?: string }): Promise<{ path: string }> {
    const res = await this.request(this.kbPath("/answers"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.json();
  }

  // ── people (admins only; the Cloudflare-only site) ──

  /** `null` when this site has no user management (a gateway: users are a file there). */
  async users(): Promise<{ users: ManagedUser[]; kbs: string[] } | null> {
    try {
      return await (await this.request("/api/admin/users")).json();
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }

  private async send(path: string, method: string, body?: unknown) {
    const res = await this.request(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return res.json();
  }

  addUser(user: ManagedUser): Promise<{ user: ManagedUser; password: string }> {
    return this.send("/api/admin/users", "POST", user);
  }

  changeUser(name: string, patch: Partial<Pick<ManagedUser, "role" | "kbs">>): Promise<{ user: ManagedUser }> {
    return this.send(`/api/admin/users/${encodeURIComponent(name)}`, "POST", patch);
  }

  newPassword(name: string): Promise<{ user: ManagedUser; password: string }> {
    return this.send(`/api/admin/users/${encodeURIComponent(name)}/password`, "POST", {});
  }

  removeUser(name: string): Promise<{ ok: true }> {
    return this.send(`/api/admin/users/${encodeURIComponent(name)}`, "DELETE");
  }
}

export type Role = "admin" | "editor" | "reader";

export interface ManagedUser {
  name: string;
  role: Role;
  /** null for an admin: every KB. */
  kbs: string[] | null;
}
