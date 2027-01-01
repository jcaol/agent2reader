import { hashPassword, jsonObject } from "../../../shared/auth";
import { KB_NAME, ROLES, type Principal, type Role, USER_NAME } from "../../../server/src/roles";
import { fail, json, readText } from "../app";
import type { D1Database } from "./d1";

/**
 * Admins manage people from the app (Settings → Users): list, add with a role and the KBs
 * they may see, change role or KBs, give a new password, remove. D1 is the master copy of
 * the users from then on (scripts/cloud-users.mjs refuses to overwrite people it does not
 * know about).
 *
 * Passwords are made here, random, shown to the admin once in the response and stored only
 * as a hash. A new password, a removal or a narrower KB list takes effect on the person's
 * next request, because every request reads the users table.
 *
 * Guards: nobody removes or demotes themselves, and the last admin cannot be removed or
 * demoted, so the site always has someone who can manage it. The second one is part of the
 * writing statement itself: two admins removing each other at the same moment would both
 * pass a check made before it.
 *
 *   GET    /api/admin/users                 -> { users: [{name, role, kbs}], kbs: [all KB names] }
 *   POST   /api/admin/users                 {name, role, kbs}  -> { user, password }
 *   POST   /api/admin/users/<name>          {role?, kbs?}      -> { user }
 *   POST   /api/admin/users/<name>/password                    -> { user, password }
 *   DELETE /api/admin/users/<name>                             -> { ok }
 */

interface Row {
  name: string;
  role: Role;
  kbs: string | null;
}

const MAX_BODY = 4096;

class Bad extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

/** 20 characters from a 56-letter alphabet without look-alikes: about 116 bits. */
export function newPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(40));
  let out = "";
  for (const b of bytes) {
    // Rejection sampling keeps every letter equally likely.
    if (b < 224) out += alphabet[b % 56];
    if (out.length === 20) break;
  }
  return out.length === 20 ? out : newPassword();
}

const view = (r: Row) => ({ name: r.name, role: r.role, kbs: r.role === "admin" ? null : (JSON.parse(r.kbs ?? "[]") as string[]) });

async function rows(db: D1Database): Promise<Row[]> {
  return (await db.prepare("SELECT name, role, kbs FROM users ORDER BY name").all<Row>()).results;
}

function checkRole(v: unknown): Role {
  if (typeof v !== "string" || !(ROLES as readonly string[]).includes(v)) throw new Bad(400, "bad_request", "role must be admin, editor or reader");
  return v as Role;
}

function checkKbs(v: unknown, known: Set<string>): string[] {
  if (!Array.isArray(v) || !v.every((k) => typeof k === "string" && KB_NAME.test(k))) throw new Bad(400, "bad_request", "kbs must be a list of KB names");
  const unknown = v.filter((k) => !known.has(k));
  if (unknown.length) throw new Bad(400, "unknown_kb", `no such KB: ${unknown.slice(0, 3).join(", ")}`);
  return [...new Set(v as string[])].sort();
}

async function body(request: Request): Promise<Record<string, unknown>> {
  const raw = await readText(request, MAX_BODY);
  if (raw === null) throw new Bad(413, "too_large", "request too large");
  const v = jsonObject(raw || "{}");
  if (!v) throw new Bad(400, "bad_request", "body must be a JSON object");
  return v;
}

/** True for a row that may stop being an admin: it is none, or there is another. Binds the name. */
const NOT_THE_LAST_ADMIN = "(role != 'admin' OR EXISTS (SELECT 1 FROM users AS other WHERE other.role = 'admin' AND other.name != ?))";

/** Why a guarded statement changed nothing: the guard, or the user went away meanwhile. */
async function notChanged(db: D1Database, name: string, guard: string): Promise<Bad> {
  const still = await db.prepare("SELECT 1 AS x FROM users WHERE name = ?").bind(name).first();
  return still ? new Bad(409, "last_admin", guard) : new Bad(404, "no_user", "no such user");
}

export async function handleAdmin(request: Request, db: D1Database, who: Principal, path: string, kbNames: string[]): Promise<Response> {
  // Not "forbidden": for anyone else these endpoints do not exist.
  if (who.role !== "admin") return fail(404, "not_found", "no such endpoint");
  const known = new Set(kbNames);
  try {
    if (path === "/api/admin/users") {
      if (request.method === "GET") return json(200, { users: (await rows(db)).map(view), kbs: kbNames });
      if (request.method !== "POST") return fail(405, "method_not_allowed", "use GET or POST");
      const b = await body(request);
      const name = typeof b.name === "string" ? b.name.trim() : "";
      if (!USER_NAME.test(name)) throw new Bad(400, "bad_name", "a user name is 1-64 letters, digits or . _ @ -, starting with a letter or digit");
      const role = checkRole(b.role);
      const kbs = role === "admin" ? null : checkKbs(b.kbs ?? [], known);
      if (kbs && !kbs.length) throw new Bad(400, "no_kbs", "an editor or reader needs at least one KB");
      const exists = await db.prepare("SELECT 1 AS x FROM users WHERE name = ?").bind(name).first();
      if (exists) throw new Bad(409, "exists", "that user name is taken");
      const password = newPassword();
      await db
        .prepare("INSERT INTO users (name, role, kbs, password_hash) VALUES (?, ?, ?, ?)")
        .bind(name, role, kbs ? JSON.stringify(kbs) : null, await hashPassword(password))
        .run();
      return json(200, { user: { name, role, kbs }, password });
    }

    const m = path.match(/^\/api\/admin\/users\/([^/]+)(\/password)?$/);
    if (!m) return fail(404, "not_found", "no such endpoint");
    let name: string;
    try {
      name = decodeURIComponent(m[1]);
    } catch {
      throw new Bad(404, "no_user", "no such user");
    }
    const all = await rows(db);
    const target = all.find((r) => r.name === name);
    if (!target) throw new Bad(404, "no_user", "no such user");

    if (m[2]) {
      if (request.method !== "POST") return fail(405, "method_not_allowed", "use POST");
      const password = newPassword();
      await db.prepare("UPDATE users SET password_hash = ? WHERE name = ?").bind(await hashPassword(password), name).run();
      return json(200, { user: view(target), password });
    }
    if (request.method === "DELETE") {
      if (name === who.name) throw new Bad(409, "self", "you cannot remove yourself");
      const removed = await db.prepare(`DELETE FROM users WHERE name = ? AND ${NOT_THE_LAST_ADMIN} RETURNING name`).bind(name, name).first();
      if (!removed) throw await notChanged(db, name, "the last admin cannot be removed");
      return json(200, { ok: true });
    }
    if (request.method !== "POST") return fail(405, "method_not_allowed", "use POST or DELETE");
    const b = await body(request);
    const role = b.role === undefined ? target.role : checkRole(b.role);
    if (target.role === "admin" && role !== "admin" && name === who.name) throw new Bad(409, "self", "you cannot take away your own admin role");
    let kbs: string[] | null = null;
    if (role !== "admin") {
      kbs = b.kbs === undefined ? (JSON.parse(target.kbs ?? "[]") as string[]) : checkKbs(b.kbs, known);
      if (!kbs.length) throw new Bad(400, "no_kbs", "an editor or reader needs at least one KB");
    }
    const changed = await db
      .prepare(`UPDATE users SET role = ?, kbs = ? WHERE name = ? AND (? = 'admin' OR ${NOT_THE_LAST_ADMIN}) RETURNING name`)
      .bind(role, kbs ? JSON.stringify(kbs) : null, name, role, name)
      .first();
    if (!changed) throw await notChanged(db, name, "the last admin must stay an admin");
    return json(200, { user: { name, role, kbs } });
  } catch (e) {
    if (e instanceof Bad) return fail(e.status, e.code, e.message);
    throw e;
  }
}
