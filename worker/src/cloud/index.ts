/**
 * agent2reader on Cloudflare alone: no gateway, no tunnel.
 *
 *   browser ──cookie──► this Worker ──► D1 (index: pages, catalogue, users)
 *                           │
 *                           └── SigV4 ──► S3 (the KBs; the source of truth)
 *
 * A cron step lists each KB's storage, reads new and changed files and rebuilds the
 * catalogue in D1 (kbindex.ts); requests are answered from D1, except for pictures and other
 * attachments, which are read from the storage when somebody looks at them. The API is the gateway's
 * (server/src/http.ts) and the sign-in the gateway's (users with roles and KBs), so the
 * same app runs unchanged.
 *
 * Bindings: DB (D1), ASSETS, the four rate limits. Secrets: READER_KBS (config.ts),
 * SESSION_SECRET. Vars: SESSION_DAYS, SESSION_REMEMBER_DAYS, SESSION_MAX_DAYS (auth.ts).
 */
import { API_VERSION } from "../../../server/src/store";
import { parseAnswerBody, SAVE_UNCONFIRMED } from "../../../server/src/answers";
import { Unconfirmed } from "../../../server/src/entry";
import { type FileReply, sendFile, Turns } from "../../../server/src/files";
import { reason } from "../../../server/src/reason";
import { canRead, canSave } from "../../../server/src/roles";
import { MAX_API_BODY, clientAddress, fail, hardened, json, readText, sameOrigin, tooMany, type RateLimit } from "../app";
import { handleAdmin } from "./admin";
import { type AuthEnv, handleAuth, principal } from "./auth";
import { type KbConfig, kbsOf } from "./config";
import type { D1Database } from "./d1";
import { attachment, catalog, kbRow, type KbRow, openFile, page, pagesWithin, pendingByKb, READS_PER_STEP, refold, s3Source, saveAnswer, type SourceFactory, type SyncResult, syncKb } from "./kbindex";
import { search, searchQuestion } from "./search";

export interface CloudEnv extends AuthEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  API_LIMIT: RateLimit;
  DB: D1Database;
  READER_KBS?: string;
}

export const MAX_BATCH_PATHS = 200;
export const MAX_BATCH_BYTES = 8_000_000;
const MAX_QUERY_CHARS = 500;
const MAX_SEARCH_LIMIT = 50;

/** In this isolate; Cloudflare's own rate limit counts across all of them. */
const turns = new Turns();

let sourceFactory: SourceFactory = s3Source;
/** Tests read from memory instead of S3. */
export function useSource(factory: SourceFactory): void {
  sourceFactory = factory;
}

function kbInfo(cfg: KbConfig, row: KbRow | null, mayWrite: boolean) {
  // Available once a catalogue exists: a storage hiccup later does not hide what is indexed.
  // A failing storage is reported, not hidden: the app warns that what it shows may be stale.
  const problem = row?.failure ? { problem: row.failure, checked_at: row.checked_at } : {};
  if (!row?.version) return { name: cfg.name, available: false, ...(row?.pending ? { indexing: row.pending } : {}), ...problem };
  return {
    name: cfg.name,
    layout: row.layout,
    language: "",
    privacy_mode: false,
    search: "keyword" as const,
    version: row.version,
    counts: row.counts ? JSON.parse(row.counts) : { wiki: 0, raw: 0, outputs: 0 },
    updated: row.updated,
    can_save: cfg.saveAnswers && mayWrite,
    attachments: cfg.attachments !== false,
    available: true,
    ...(row.pending ? { indexing: row.pending } : {}),
    ...problem,
  };
}

async function api(request: Request, env: CloudEnv, url: URL): Promise<Response> {
  const path = url.pathname;
  if (path === "/api/health") return json(200, { ok: true, api: API_VERSION });
  const who = await principal(env, request);
  if (!who) return fail(401, "login_required", "not signed in");
  if ((request.method === "POST" || request.method === "DELETE") && !sameOrigin(request, url)) return fail(403, "bad_origin", "cross-site request refused");
  if (!(await env.API_LIMIT.limit({ key: `${who.name}:${clientAddress(request)}` })).success) return tooMany();
  const kbs = kbsOf(env.READER_KBS);

  if (path === "/api/kbs" && request.method === "GET") {
    const visible = [...kbs.values()].filter((kb) => canRead(who, kb.name));
    const rows = await Promise.all(visible.map((kb) => kbRow(env.DB, kb.name)));
    return json(200, { api: API_VERSION, kbs: visible.map((kb, i) => kbInfo(kb, rows[i], canSave(who, kb.name))) });
  }

  if (path === "/api/admin/users" || path.startsWith("/api/admin/users/")) {
    return handleAdmin(request, env.DB, who, path, [...kbs.keys()]);
  }

  // Admins: run one sync step now instead of waiting for the cron (first sync, after an ingest).
  if (path === "/api/admin/sync" && request.method === "POST") {
    if (who.role !== "admin") return fail(404, "not_found", "no such endpoint");
    // ?allow_removals=<kb>: apply a listing that removes many pages at once (see kbindex.ts).
    return json(200, { results: await syncAll(env, undefined, url.searchParams.get("allow_removals"), true) });
  }

  const m = path.match(/^\/api\/kbs\/([^/]+)\/(catalog|page|pages|search|answers|file)$/);
  if (!m) return fail(404, "not_found", "no such endpoint");
  let name: string;
  try {
    name = decodeURIComponent(m[1]);
  } catch {
    return fail(404, "unknown_kb", "no such KB");
  }
  const cfg = kbs.get(name);
  // A KB this person may not see answers exactly like one that does not exist.
  if (!cfg || !canRead(who, name)) return fail(404, "unknown_kb", "no such KB");
  const action = m[2];
  const method = action === "pages" || action === "answers" ? "POST" : "GET";
  if (request.method !== method && !(method === "GET" && request.method === "HEAD")) return fail(405, "method_not_allowed", `use ${method}`);
  const row = await kbRow(env.DB, name);
  if (!row?.version) {
    const why = [row?.pending ? `${row.pending} files to go` : "", row?.failure ?? ""].filter(Boolean).join("; ");
    return fail(503, "not_indexed", `this KB has not been indexed completely yet${why ? ` (${why})` : ""}; try again in a few minutes`);
  }

  if (action === "catalog") {
    const etag = `"${row.version}"`;
    const cache = { etag, "cache-control": "private, no-cache" };
    if ((request.headers.get("if-none-match") ?? "").replace(/^W\//, "") === etag) return new Response(null, { status: 304, headers: cache });
    const body = await catalog(env.DB, name, row.version);
    if (body === null) return fail(503, "not_indexed", "the catalogue is being rebuilt; try again");
    return new Response(body, { status: 200, headers: { "content-type": "application/json", ...cache } });
  }
  if (action === "page") {
    const p = await page(env.DB, name, url.searchParams.get("path") ?? "");
    if (!p) return fail(404, "not_found", "no such page");
    return json(200, { path: p.path, etag: p.sig, content: p.content });
  }
  if (action === "file") {
    if (cfg.attachments === false) return fail(404, "attachments_off", "this KB's attachments are not served");
    let reply: FileReply;
    let found = false; // until then it is our own database that fails, not the storage
    const wanted = async () => {
      const path = await attachment(env.DB, name, row.layout, url.searchParams.get("page") ?? "", url.searchParams.get("file") ?? "", turns.reading(who.name));
      found = true;
      return path;
    };
    try {
      reply = await sendFile(wanted, request.headers.get("if-none-match"), (path, sig) => openFile(sourceFactory(cfg), path, sig), turns.take(who.name));
    } catch (e) {
      if (!found) throw e;
      return fail(502, "storage_error", reason(e));
    }
    if (reply.code) return fail(reply.status, reply.code, reply.message ?? "", reply.headers);
    if (request.method === "HEAD") await reply.body?.cancel();
    return new Response(request.method === "HEAD" ? null : (reply.body ?? null), { status: reply.status, headers: reply.headers });
  }
  if (action === "pages") {
    const raw = await readText(request, MAX_API_BODY);
    if (raw === null) return fail(413, "too_large", "request too large");
    let wanted: unknown;
    try {
      wanted = (JSON.parse(raw || "{}") as { paths?: unknown }).paths;
    } catch {
      return fail(400, "bad_request", 'body must be JSON like {"paths": ["wiki/a.md"]}');
    }
    if (!Array.isArray(wanted) || !wanted.length || !wanted.every((p) => typeof p === "string")) return fail(400, "bad_request", '"paths" must be a non-empty list of page paths');
    if (wanted.length > MAX_BATCH_PATHS) return fail(400, "bad_request", `at most ${MAX_BATCH_PATHS} paths per request`);
    const { pages: found, deferred: later } = await pagesWithin(env.DB, name, wanted as string[], MAX_BATCH_BYTES);
    const pages = [];
    const missing: string[] = [];
    const deferred: string[] = [];
    let size = 0;
    for (const p of wanted as string[]) {
      const hit = found.get(p);
      if (later.has(p)) deferred.push(p);
      else if (!hit) missing.push(p);
      else if (size >= MAX_BATCH_BYTES) deferred.push(p);
      else {
        pages.push({ path: hit.path, etag: hit.sig, content: hit.content });
        size += hit.size;
      }
    }
    return json(200, { pages, missing, deferred });
  }
  if (action === "answers") {
    // Not "forbidden": the app reads 404 as "not here".
    if (!cfg.saveAnswers || !canSave(who, name)) return fail(404, "saving_disabled", "this KB does not accept saved answers from you");
    const raw = await readText(request, MAX_API_BODY);
    if (raw === null) return fail(413, "too_large", "request too large");
    let input;
    try {
      input = parseAnswerBody(raw);
    } catch (e) {
      return fail(400, "bad_request", e instanceof Error ? e.message : "bad request");
    }
    try {
      return json(200, await saveAnswer(env.DB, cfg, sourceFactory(cfg), input));
    } catch (e) {
      if (e instanceof Unconfirmed) return fail(422, "save_unconfirmed", SAVE_UNCONFIRMED);
      return fail(422, "storage_refused", "the KB's storage did not accept the file (is its key read-only?)");
    }
  }
  const q = (url.searchParams.get("q") ?? "").trim();
  if (!q) return fail(400, "bad_request", "q must not be empty");
  if (q.length > MAX_QUERY_CHARS) return fail(400, "bad_request", `q is too long (max ${MAX_QUERY_CHARS} characters)`);
  const limit = Math.max(1, Math.min(Number(url.searchParams.get("limit") ?? "20") || 20, MAX_SEARCH_LIMIT));
  const find = url.searchParams.get("for") === "question" ? searchQuestion : search;
  return json(200, await find(env.DB, name, row.version, q, limit));
}

export async function handle(request: Request, env: CloudEnv): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain" } });
  if (path.startsWith("/auth/")) return handleAuth(request, env, url);
  if (path.startsWith("/api/")) {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_API_BODY) return fail(413, "too_large", "request too large");
    return api(request, env, url);
  }
  if (request.method !== "GET" && request.method !== "HEAD") return fail(405, "method_not_allowed", "not allowed");
  return env.ASSETS.fetch(request);
}

/**
 * One sync step for every KB, one after another. The KBs share one budget of file reads,
 * so a step stays within the Worker's subrequest limit. The first takes what it needs, except
 * for what the others were waiting for after the last step, up to an equal share each: a KB
 * with a long queue delays the others by a step and never shuts them out. What is left once every KB had its turn goes to search text from
 * before migration 0003 (refold): new pages of one KB do not wait for old text of another.
 */
export async function syncAll(env: CloudEnv, budget = READS_PER_STEP, allowRemovals: string | null = null, explain = false): Promise<SyncResult[]> {
  const out: SyncResult[] = [];
  let left = budget;
  const kbs = [...kbsOf(env.READER_KBS).values()];
  const pending = await pendingByKb(env.DB).catch(() => new Map<string, number>()); // syncKb says what is wrong with D1
  const share = Math.max(Math.floor(budget / Math.max(kbs.length, 1)), 1);
  for (const [i, kb] of kbs.entries()) {
    const reserved = kbs.slice(i + 1).reduce((n, other) => n + Math.min(pending.get(other.name) ?? 0, share), 0);
    const r = await syncKb(env.DB, kb, sourceFactory(kb), Math.max(left - reserved, 0), allowRemovals === kb.name, explain);
    left -= r.read;
    out.push(r);
  }
  for (const r of out) {
    try {
      const refolded = await refold(env.DB, r.kb, left);
      if (refolded) r.refolded = refolded;
      left -= refolded;
    } catch (e) {
      // Search on those pages works as before; the next step tries again.
      if (explain) r.detail = [r.detail, `search text not rewritten: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`].filter(Boolean).join("; ");
    }
  }
  return out;
}

export default {
  async fetch(request: Request, env: CloudEnv): Promise<Response> {
    const isApi = /^\/(api|auth)\//.test(new URL(request.url).pathname);
    try {
      return hardened(await handle(request, env), isApi);
    } catch {
      // Never echo an internal error: it could carry a storage address.
      return hardened(fail(500, "internal", "request failed"), isApi);
    }
  },
  async scheduled(_event: unknown, env: CloudEnv, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil(syncAll(env).then(() => undefined));
  },
};
