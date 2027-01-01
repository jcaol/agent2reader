import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { once } from "node:events";
import { extname, join, normalize, sep } from "node:path";
import { timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { pipeline, Readable } from "node:stream";
import type { ReadableStream as NodeWebStream } from "node:stream/web";
import { gzip } from "node:zlib";
import { LOGIN_HEADERS } from "../../shared/login-header";
import { Login, sameOrigin } from "./login.js";
import { type AnswerInput, parseAnswerBody, SAVE_UNCONFIRMED, SAVED_NOT_LISTED } from "./answers.js";
import { Unconfirmed } from "./entry.js";
import { MAX_SEND_MS, sendFile, Turns } from "./files.js";
import { Searcher } from "./search.js";
import { canRead, canSave, type Principal } from "./users.js";

/** The bearer token, or a loopback gateway with no sign-in: the owner, who sees everything. */
const OWNER: Principal = { name: "(owner)", role: "admin", kbs: null };
import { API_VERSION, type PageStore } from "./store.js";

export const MAX_BATCH_PATHS = 200;
/** A batch response stops adding pages past this size and defers the rest. */
export const MAX_BATCH_BYTES = 8_000_000;
const MAX_BODY_BYTES = 256_000;
const MAX_QUERY_CHARS = 500;
const MAX_SEARCH_LIMIT = 50;
export const MIN_TOKEN_CHARS = 16;
/** The longest a request waits for a storage to answer when there is something to serve already. */
export const REFRESH_WAIT_MS = 4_000;
/** A connection that takes nothing of a file for this long is closed. */
const IDLE_MS = 60_000;
const GATEWAY_HAS_NO_SIGN_IN = 'the Worker is set to SIGN_IN "gateway", but this gateway has no users; give it a users file or remove SIGN_IN from the Worker';

/**
 * The app shell is static and holds no data, but it renders web-derived Markdown and
 * keeps the bearer token: scripts only from this origin, no framing, no form posts.
 * `connect-src` allows the reader's own LLM calls (their key, their provider).
 */
export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob: https:; font-src 'self' data:; " +
  "connect-src 'self' https: http://localhost:* http://127.0.0.1:*; " +
  "worker-src 'self'; manifest-src 'self'; " +
  "object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";

/** Off the event loop: a large catalogue takes tens of milliseconds, in which nobody else is served. */
const compress = promisify(gzip) as (data: Buffer | string) => Promise<Buffer>;
/** Not worth it below this size. */
const MIN_GZIP_BYTES = 1024;
const acceptsGzip = (req: IncomingMessage) => /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
const varyOn = (vary: string | undefined, name: string) => (vary ? `${vary}, ${name}` : name);
/** Static files that shrink; images and fonts are compressed already. */
const TEXT_TYPES = new Set([".html", ".js", ".css", ".json", ".webmanifest", ".svg", ".txt"]);

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

export interface GatewayOptions {
  stores: PageStore[];
  /** Bearer token for `/api/*`; null only on a loopback bind. */
  token: string | null;
  /** Host header values to accept besides the bind address itself. */
  allowedHosts: string[];
  /** Foreign browser origins allowed to call the API (CORS). */
  allowedOrigins: string[];
  /** The built app to serve at `/`, or null for an API-only gateway. */
  webDir: string | null;
  /** The site's own sign-in (name + password, session cookie), or null. */
  login: Login | null;
  /** Take the client address from the last X-Forwarded-For entry (behind a reverse proxy). */
  trustProxy: boolean;
  /** Default REFRESH_WAIT_MS. */
  refreshWaitMs?: number;
  /** How long a file may take, and how long its connection may take nothing of it. Default MAX_SEND_MS and IDLE_MS. */
  fileLimits?: { sendMs?: number; idleMs?: number };
  log: (message: string) => void;
}

export function isLoopback(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  return h === "localhost" || h === "::1" || /^127\./.test(h);
}

export function allowedHostHeaders(host: string, port: number, extra: string[]): Set<string> {
  const fmt = (h: string) => (h.includes(":") ? `[${h}]:${port}` : `${h}:${port}`);
  const names = [host, "localhost", "127.0.0.1", "::1"].map((h) => fmt(h.replace(/^\[|\]$/g, "")).toLowerCase());
  return new Set([...names, ...extra.map((h) => h.trim().toLowerCase()).filter(Boolean)]);
}

const normOrigin = (origin: string) => origin.trim().replace(/\/+$/, "").toLowerCase();

class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

function sameToken(supplied: string, expected: Buffer): boolean {
  const got = Buffer.from(supplied, "utf8");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** The body of POST .../answers, checked field by field. */
function parseAnswer(body: string): AnswerInput {
  try {
    return parseAnswerBody(body);
  } catch (e) {
    throw new ApiError(400, "bad_request", e instanceof Error ? e.message : "bad request");
  }
}

function addressOf(req: IncomingMessage): URL {
  try {
    return new URL(req.url ?? "/", "http://gateway.invalid");
  } catch {
    throw new ApiError(400, "bad_request", "bad address"); // `//`, for one
  }
}

async function readBody(req: IncomingMessage): Promise<string> {
  const declared = Number(req.headers["content-length"] ?? "0");
  if (declared > MAX_BODY_BYTES) throw new ApiError(413, "too_large", "request body is too large");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    // A chunked body declares no length: count while reading and stop at the cap.
    if (size > MAX_BODY_BYTES) throw new ApiError(413, "too_large", "request body is too large");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * The reader gateway: one API (v1) for every layout.
 *
 * Guard, in order: the Host header must be expected (421, against DNS rebinding); a
 * browser Origin must be this server or an allowed one (403); `/api/*` except
 * `/api/health` needs the bearer token or, when sign-in is on, a session cookie (401). Every response carries `nosniff` and
 * `no-referrer`; the app shell also gets the content security policy.
 */
export function createGateway(opts: GatewayOptions, bind: { host: string; port: number }): Server {
  const stores = new Map(opts.stores.map((s) => [s.name, s]));
  const searchers = new Map(opts.stores.map((s) => [s.name, new Searcher(s)]));
  const hosts = allowedHostHeaders(bind.host, bind.port, opts.allowedHosts);
  const origins = new Set(opts.allowedOrigins.map(normOrigin));
  const token = opts.token ? Buffer.from(opts.token, "utf8") : null;
  const turns = new Turns();
  const waitMs = opts.refreshWaitMs ?? REFRESH_WAIT_MS;
  // Compressed once each: a KB's catalogue until its next version, an asset until it changes.
  const catalogs = new Map<string, { version: string; gz: Promise<Buffer> }>();
  const assets = new Map<string, { stamp: string; gz: Promise<Buffer> }>();

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const started = performance.now();
    const host = String(req.headers.host ?? "").trim().toLowerCase();
    const url = addressOf(req);
    const path = url.pathname;
    const headers: Record<string, string> = {
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      // Private notes: never in a search engine, even if the address leaks.
      "x-robots-tag": "noindex, nofollow",
    };
    // Tells the app this site has its own sign-in, so it asks for a name and password.
    if (opts.login) for (const name of LOGIN_HEADERS) headers[name] = "1";
    const forwarded = String(req.headers["x-forwarded-for"] ?? "").split(",").map((a) => a.trim()).filter(Boolean);
    const address = (opts.trustProxy && forwarded.length ? forwarded[forwarded.length - 1] : req.socket.remoteAddress) ?? "unknown";
    /** `compressed`: the body gzipped already (or on its way), when the caller keeps it. */
    const send = async (
      status: number,
      body: string,
      type = "application/json",
      extra: Record<string, string> = {},
      compressed?: () => Promise<Buffer>,
    ) => {
      let payload: Buffer;
      const out: Record<string, string> = { ...headers, ...extra };
      if (acceptsGzip(req) && Buffer.byteLength(body) >= MIN_GZIP_BYTES) {
        payload = await (compressed ? compressed() : compress(body));
        out["content-encoding"] = "gzip";
        out.vary = varyOn(out.vary, "accept-encoding");
      } else payload = Buffer.from(body, "utf8");
      if (status !== 304) {
        out["content-type"] = type;
        out["content-length"] = String(payload.length);
      }
      res.writeHead(status, out);
      res.end(status === 304 || req.method === "HEAD" ? undefined : payload);
      if (path.startsWith("/api/") && path !== "/api/health") {
        opts.log(`${req.method} ${path} ${status} ${Math.round(performance.now() - started)}ms`);
      }
    };
    const fail = (status: number, code: string, message: string, extra: Record<string, string> = {}) =>
      send(status, JSON.stringify({ error: { code, message } }), "application/json", { "cache-control": "no-store", ...extra });

    if (!hosts.has(host)) {
      opts.log(`rejected Host ${JSON.stringify(host.slice(0, 80))}`);
      return fail(421, "invalid_host", "invalid host");
    }
    const origin = req.headers.origin;
    if (origin !== undefined) {
      const o = normOrigin(origin);
      if (origins.has(o)) {
        headers["access-control-allow-origin"] = origin;
        headers["access-control-expose-headers"] = "etag";
        headers.vary = "origin";
        if (req.method === "OPTIONS" && req.headers["access-control-request-method"]) {
          res.writeHead(204, {
            ...headers,
            "access-control-allow-methods": "GET, POST, OPTIONS",
            "access-control-allow-headers": "authorization, content-type, if-none-match",
            "access-control-max-age": "600",
          });
          return res.end();
        }
      } else if (o.split("://")[1] !== host) {
        opts.log(`rejected Origin ${JSON.stringify(o.slice(0, 80))}`);
        return fail(403, "origin_not_allowed", "origin not allowed");
      }
    }

    if (path === "/robots.txt") return send(200, "User-agent: *\nDisallow: /\n", "text/plain; charset=utf-8");

    // The bearer token: an API client, or the bundled Worker. The Worker in "gateway
    // sign-in" mode also sends `x-reader-proxy: 1`, the browser's session cookie value
    // (`x-reader-session`) and the browser's address (`x-reader-client`).
    const [scheme, ...rest] = String(req.headers.authorization ?? "").split(" ");
    const supplied = scheme.toLowerCase() === "bearer" ? rest.join(" ").trim() : "";
    const byToken = !!token && !!supplied && sameToken(supplied, token);
    const viaProxy = req.headers["x-reader-proxy"] === "1";
    // The Worker left the sign-in to this gateway, which has none: nobody would check who the
    // person is, and the token alone means the owner. Refuse instead of serving every KB.
    // (Without a token of its own the gateway cannot tell who sent the header: refuse too.)
    if (viaProxy && !opts.login && (byToken || !token) && (path.startsWith("/auth/") || (path.startsWith("/api/") && path !== "/api/health"))) {
      opts.log("refused a request from a Worker with SIGN_IN=gateway: this gateway has no sign-in (start it with --users, or remove SIGN_IN from the Worker)");
      return fail(503, "gateway_has_no_sign_in", GATEWAY_HAS_NO_SIGN_IN);
    }
    const proxied = byToken && viaProxy
      ? { session: String(req.headers["x-reader-session"] ?? "") || undefined, client: String(req.headers["x-reader-client"] ?? "").slice(0, 64) }
      : null;
    const who = proxied?.client ? proxied.client : address;

    if (path.startsWith("/auth/")) {
      if (!opts.login) return fail(404, "not_found", "this gateway has no sign-in");
      const reply = await opts.login.handle(req, path, who, () => readBody(req), proxied);
      return send(reply.status, JSON.stringify(reply.body), "application/json", { "cache-control": "no-store", ...reply.headers });
    }
    if (!path.startsWith("/api/")) return serveStatic(path, req, res, headers, fail);

    if (path === "/api/health") return send(200, JSON.stringify({ ok: true, api: API_VERSION }), "application/json", { "cache-control": "no-store" });
    // Who this request acts for. Without a token or sign-in (loopback only), everyone is admin.
    let principal: Principal = OWNER;
    if (token || opts.login) {
      if (proxied && opts.login) {
        // Through the Worker: the person signed in, as the users file says now.
        const p = await opts.login.principal(proxied.session);
        if (!p) return fail(401, "login_required", "not signed in");
        principal = p;
      } else if (!byToken) {
        const p = opts.login ? await opts.login.session(req) : null;
        if (!p) {
          return opts.login
            ? fail(401, "login_required", "not signed in")
            : fail(401, "unauthorized", "missing or wrong bearer token", { "www-authenticate": "Bearer" });
        }
        // A cookie is sent automatically, so a POST must prove it comes from this site's pages.
        if (req.method === "POST" && !sameOrigin(req)) return fail(403, "bad_origin", "cross-site request refused");
        principal = p;
      }
      if (principal !== OWNER && !opts.login!.allowApi(principal, who)) {
        return fail(429, "rate_limited", "too many requests; try again in a minute", { "retry-after": "60" });
      }
    }

    const noStore = { "cache-control": "no-store" };
    if (path === "/api/kbs" && req.method === "GET") {
      const kbs = await Promise.all(
        [...stores.values()].filter((store) => canRead(principal, store.name)).map(async (store) => {
          // One KB whose storage refuses us, or does not answer, must not take the list down.
          await store.settle(waitMs);
          const info = store.info();
          if (store.loaded) return { ...info, can_save: info.can_save && canSave(principal, store.name), available: true };
          opts.log(`KB '${store.name}' is unavailable: ${info.problem ?? "still being read for the first time"}`);
          return { name: store.name, available: false, ...(info.problem ? { problem: info.problem, checked_at: null } : {}) };
        }),
      );
      return send(200, JSON.stringify({ api: API_VERSION, kbs }), "application/json", noStore);
    }

    const m = path.match(/^\/api\/kbs\/([^/]+)\/(catalog|page|pages|search|answers|file)$/);
    if (!m) return fail(404, "not_found", "no such endpoint");
    let name: string;
    try {
      name = decodeURIComponent(m[1]);
    } catch {
      throw new ApiError(400, "bad_request", "bad KB name in the address");
    }
    const store = stores.get(name);
    // A KB this person may not see answers exactly like one that does not exist.
    if (!store || !canRead(principal, store.name)) return fail(404, "unknown_kb", "no such KB");
    const action = m[2];
    const method = action === "pages" || action === "answers" ? "POST" : "GET";
    if (req.method !== method && !(method === "GET" && req.method === "HEAD")) {
      return fail(405, "method_not_allowed", `use ${method}`);
    }
    await store.settle(waitMs);
    if (!store.loaded) {
      // As the Cloudflare-only site says it. An error, never a part of the KB: the app would
      // take what is not in the catalogue for deleted.
      const { problem } = store.info();
      const why = problem ? `it could not be read completely (${problem}), and is tried again by itself` : "it is large, or its storage does not answer";
      return fail(503, "not_indexed", `this KB has not been read yet: ${why}; try again in a minute`, { "retry-after": "30" });
    }

    if (action === "catalog") {
      const { version, body } = store.catalog();
      const etag = `"${version}"`;
      const cache = { etag, "cache-control": "private, no-cache" };
      if (String(req.headers["if-none-match"] ?? "").replace(/^W\//, "") === etag) return send(304, "", "", cache);
      return send(200, body, "application/json", cache, () => {
        let hit = catalogs.get(store.name);
        if (hit?.version !== version) catalogs.set(store.name, (hit = { version, gz: compress(body) }));
        return hit.gz;
      });
    }
    if (action === "page") {
      const page = store.get(url.searchParams.get("path") ?? "");
      if (!page) return fail(404, "not_found", "no such page");
      return send(200, JSON.stringify({ path: page.path, etag: page.sig, content: page.content }), "application/json", noStore);
    }
    if (action === "file") {
      if (!store.servesFiles) return fail(404, "attachments_off", "this KB's attachments are not served");
      // Without a sign-in everybody is the owner: then by address.
      const person = principal === OWNER ? `@${who}` : principal.name;
      const wanted = () => store.attachment(url.searchParams.get("page") ?? "", url.searchParams.get("file") ?? "", turns.reading(person));
      const turn = turns.take(person);
      const reply = await sendFile(wanted, req.headers["if-none-match"], (file, sig) => store.openFile(file, sig), turn);
      if (reply.code) return fail(reply.status, reply.code, reply.message ?? "", reply.headers);
      const out: Record<string, string> = { ...headers, ...reply.headers, vary: varyOn(headers.vary, reply.headers.vary) };
      if (!reply.body) return send(reply.status, "", "", out);
      if (reply.size !== null) out["content-length"] = String(reply.size);
      res.writeHead(reply.status, out);
      opts.log(`${req.method} ${path} ${reply.status} ${Math.round(performance.now() - started)}ms`);
      if (req.method === "HEAD") {
        await reply.body.cancel();
        return res.end();
      }
      // A browser that takes nothing, or next to nothing, would keep the file open and its turn.
      const over = setTimeout(() => res.destroy(), opts.fileLimits?.sendMs ?? MAX_SEND_MS);
      res.setTimeout(opts.fileLimits?.idleMs ?? IDLE_MS, () => res.destroy());
      return pipeline(Readable.fromWeb(reply.body as NodeWebStream<Uint8Array>), res, (e) => {
        clearTimeout(over);
        if (e && (e as NodeJS.ErrnoException).code !== "ERR_STREAM_PREMATURE_CLOSE") opts.log(`KB '${store.name}': a file could not be sent: ${e.name === "TimeoutError" ? "the storage stopped sending" : ((e as NodeJS.ErrnoException).code ?? "it was cut short")}`);
      });
    }
    if (action === "pages") {
      let wanted: unknown;
      try {
        wanted = (JSON.parse((await readBody(req)) || "{}") as { paths?: unknown }).paths;
      } catch (e) {
        if (e instanceof ApiError) throw e;
        throw new ApiError(400, "bad_request", 'body must be JSON like {"paths": ["wiki/a.md"]}');
      }
      if (!Array.isArray(wanted) || !wanted.length || !wanted.every((p) => typeof p === "string")) throw new ApiError(400, "bad_request", '"paths" must be a non-empty list of page paths');
      if (wanted.length > MAX_BATCH_PATHS) throw new ApiError(400, "bad_request", `at most ${MAX_BATCH_PATHS} paths per request`);
      const pages = [];
      const missing: string[] = [];
      const deferred: string[] = [];
      let size = 0;
      for (const p of wanted as string[]) {
        const page = store.get(p);
        if (!page) missing.push(p);
        else if (size >= MAX_BATCH_BYTES) deferred.push(p);
        else {
          pages.push({ path: page.path, etag: page.sig, content: page.content });
          size += page.size;
        }
      }
      return send(200, JSON.stringify({ pages, missing, deferred }), "application/json", noStore);
    }
    if (action === "answers") {
      // Not "forbidden": the Worker passes 404 through, and the app reads it as "not here".
      if (!store.info().can_save || !canSave(principal, store.name)) {
        return fail(404, "saving_disabled", "this KB does not accept saved answers from you");
      }
      const input = parseAnswer(await readBody(req));
      let saved: string;
      try {
        saved = await store.saveAnswer(input);
      } catch (e) {
        opts.log(`KB '${store.name}': could not save an answer (${e instanceof Error ? e.message : "error"})`);
        if (e instanceof Unconfirmed) return fail(422, "save_unconfirmed", SAVE_UNCONFIRMED);
        return fail(422, "storage_refused", "the KB's storage did not accept the file (is its key read-only?)");
      }
      // Written, but not in the catalogue yet: still a success, or it would be saved again.
      const warning = store.get(saved) ? {} : { warning: SAVED_NOT_LISTED };
      return send(200, JSON.stringify({ path: saved, version: store.version, ...warning }), "application/json", noStore);
    }
    const q = (url.searchParams.get("q") ?? "").trim();
    if (!q) throw new ApiError(400, "bad_request", "q must not be empty");
    if (q.length > MAX_QUERY_CHARS) throw new ApiError(400, "bad_request", `q is too long (max ${MAX_QUERY_CHARS} characters)`);
    const limit = Math.max(1, Math.min(Number(url.searchParams.get("limit") ?? "20") || 20, MAX_SEARCH_LIMIT));
    const searcher = searchers.get(store.name)!;
    const found = url.searchParams.get("for") === "question" ? searcher.searchQuestion(q, limit) : searcher.search(q, limit);
    return send(200, JSON.stringify(found), "application/json", noStore);
  };

  const serveStatic = async (
    path: string,
    req: IncomingMessage,
    res: ServerResponse,
    headers: Record<string, string>,
    fail: (status: number, code: string, message: string) => Promise<void>,
  ) => {
    if (!opts.webDir) return fail(404, "not_found", "this gateway serves the API only");
    if (req.method !== "GET" && req.method !== "HEAD") return fail(405, "method_not_allowed", "use GET");
    let rel: string;
    try {
      rel = decodeURIComponent(path);
    } catch {
      return fail(400, "bad_request", "bad path");
    }
    if (rel.endsWith("/")) rel += "index.html";
    const root = normalize(opts.webDir);
    const file = normalize(join(root, rel));
    if (!file.startsWith(root + sep)) return fail(404, "not_found", "not found");
    const st = await stat(file).catch(() => null);
    if (!st?.isFile()) return fail(404, "not_found", "not found");
    const ext = extname(file).toLowerCase();
    const shell: Record<string, string> = {
      ...headers,
      "content-security-policy": CONTENT_SECURITY_POLICY,
      "x-frame-options": "DENY",
      "content-type": MIME[ext] ?? "application/octet-stream",
      "content-length": String(st.size),
      // Hashed asset names never change; the shell and service worker must be revalidated.
      "cache-control": rel.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
    };
    // The file can go away after stat (a new build put in place): that is a 404, not a crash.
    const gone = () => {
      assets.delete(file);
      return fail(404, "not_found", "not found");
    };
    if (TEXT_TYPES.has(ext) && st.size >= MIN_GZIP_BYTES) {
      shell.vary = varyOn(shell.vary, "accept-encoding");
      if (acceptsGzip(req)) {
        const stamp = `${st.size}-${st.mtimeMs}`;
        let hit = assets.get(file);
        if (hit?.stamp !== stamp) assets.set(file, (hit = { stamp, gz: readFile(file).then(compress) }));
        let body: Buffer;
        try {
          body = await hit.gz;
        } catch {
          return gone();
        }
        res.writeHead(200, { ...shell, "content-encoding": "gzip", "content-length": String(body.length) });
        return res.end(req.method === "HEAD" ? undefined : body);
      }
    }
    if (req.method === "HEAD") {
      res.writeHead(200, shell);
      return res.end();
    }
    const stream = createReadStream(file);
    try {
      await once(stream, "open");
    } catch {
      return gone();
    }
    res.writeHead(200, shell);
    // Closes the file when the browser goes away, and the connection when reading fails.
    pipeline(stream, res, (e) => {
      if (e && (e as NodeJS.ErrnoException).code !== "ERR_STREAM_PREMATURE_CLOSE") opts.log(`could not send ${rel}: ${(e as NodeJS.ErrnoException).code ?? "error"}`);
    });
  };

  return createServer((req, res) => {
    handle(req, res).catch((e: unknown) => {
      const status = e instanceof ApiError ? e.status : 502;
      const code = e instanceof ApiError ? e.code : "storage_error";
      const message = e instanceof ApiError ? e.message : "the KB's storage could not be read";
      if (!(e instanceof ApiError)) opts.log(`error: ${e instanceof Error ? e.message : String(e)}`);
      if (res.headersSent) return res.destroy();
      const body = JSON.stringify({ error: { code, message } });
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" });
      res.end(body);
    });
  });
}
