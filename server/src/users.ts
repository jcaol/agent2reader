import { renameSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { isMap, parseDocument, type Document } from "yaml";

/**
 * People who may sign in, what each may do, and which KBs each may see. Kept in a YAML
 * file (mode 600) that the gateway re-reads when it changes, so adding a teammate or
 * taking a KB away needs no restart:
 *
 *   users:
 *     alice:
 *       role: admin                    # every KB; may save answers; may manage users
 *       password_hash: pbkdf2-sha256$...
 *     bob:
 *       role: reader                   # read only
 *       kbs: [research, handbook]      # these KBs and no others
 *       password_hash: pbkdf2-sha256$...
 *
 * Roles: `admin` (all KBs, saves), `editor` (its KBs, saves where the KB allows),
 * `reader` (its KBs, read only). A KB a user may not see does not exist for them: it is
 * left out of the list and every request for it answers "no such KB".
 */

export { ROLES, type Role, type User, type Principal, USER_NAME, KB_NAME, canRead, canSave, principalOf } from "./roles.js";
import { ROLES, type Role, type User, USER_NAME, KB_NAME } from "./roles.js";

/** The users in a parsed file, checked. Errors name the user and the field, never a hash. */
export function parseUsers(doc: unknown): Map<string, User> {
  const raw = (doc as { users?: unknown } | null)?.users ?? {};
  if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("users file: `users:` must be a mapping");
  const out = new Map<string, User>();
  for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!USER_NAME.test(name)) throw new Error(`users file: bad user name ${JSON.stringify(name)}`);
    const u = (value ?? {}) as Record<string, unknown>;
    const role = String(u.role ?? "");
    if (!(ROLES as readonly string[]).includes(role)) throw new Error(`users file: '${name}': role must be admin, editor or reader`);
    const hash = typeof u.password_hash === "string" ? u.password_hash : "";
    if (!hash.startsWith("pbkdf2-sha256$")) throw new Error(`users file: '${name}': password_hash must be a pbkdf2-sha256$... hash`);
    let kbs: string[] | null = null;
    if (role !== "admin") {
      if (!Array.isArray(u.kbs) || !u.kbs.every((k) => typeof k === "string" && KB_NAME.test(k))) {
        throw new Error(`users file: '${name}': kbs must be a list of KB names`);
      }
      kbs = u.kbs as string[];
    }
    out.set(name, { name, role: role as Role, kbs, passwordHash: hash });
  }
  return out;
}

/** The file, re-read when its modification time changes (checked at most every two seconds). */
export class UserFile {
  private users = new Map<string, User>();
  private stamp = "";
  private checked = 0;

  constructor(
    readonly path: string,
    private readonly log: (m: string) => void = () => {},
    private readonly recheckMs = 2000,
  ) {
    this.load(true);
  }

  private load(first: boolean): void {
    const st = statSync(this.path);
    // mtime alone can miss a quick rewrite on a coarse clock: compare more than that.
    const stamp = `${st.ino}:${st.size}:${st.mtimeMs}:${st.ctimeMs}`;
    if (stamp === this.stamp) return;
    if (first && (st.mode & 0o077) !== 0) this.log(`warning: ${this.path} is readable by other accounts; chmod 600 it`);
    try {
      this.users = parseUsers(parseDocument(readFileSync(this.path, "utf8")).toJS());
      this.stamp = stamp;
      if (!first) this.log(`users file changed: ${this.users.size} user(s)`);
    } catch (e) {
      // At start a broken file stops the gateway. Later, fail closed: nobody is signed in
      // until the file is fixed (keeping the old list could keep a removed user in), and
      // the stamp is not recorded, so the next check tries again.
      if (first) throw e;
      this.users = new Map();
      this.log(`users file not loaded, nobody can sign in until it is fixed: ${e instanceof Error ? e.message : "error"}`);
    }
  }

  get(name: string, now = Date.now()): User | undefined {
    if (now - this.checked >= this.recheckMs) {
      this.checked = now;
      try {
        this.load(false);
      } catch {
        // The file went away: nobody can sign in until it is back.
        this.users = new Map();
        this.stamp = "";
      }
    }
    return this.users.get(name);
  }

  get size(): number {
    return this.users.size;
  }
}

// ── editing the file (the `users` command) ──

export function openUsersDoc(path: string): Document {
  try {
    return parseDocument(readFileSync(path, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    return parseDocument("# agent2reader users. Keep this file private (chmod 600).\nusers: {}\n");
  }
}

/** Write next to the old file and rename over it: a reader never sees half a file. */
export function saveUsersDoc(path: string, doc: Document): void {
  parseUsers(doc.toJS()); // never write a file the gateway would refuse
  const tmp = join(dirname(path), `.${basename(path)}.${process.pid}.tmp`);
  writeFileSync(tmp, doc.toString(), { mode: 0o600 });
  renameSync(tmp, path);
}

export function setUser(doc: Document, name: string, fields: { role?: Role; kbs?: string[]; password_hash?: string }): void {
  if (!USER_NAME.test(name)) throw new Error(`bad user name ${JSON.stringify(name)}`);
  if (!isMap(doc.get("users"))) doc.set("users", doc.createNode({}));
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    doc.setIn(["users", name, key], key === "kbs" ? doc.createNode(value, { flow: true }) : value);
  }
  if (fields.role === "admin") doc.deleteIn(["users", name, "kbs"]);
}

export function removeUser(doc: Document, name: string): boolean {
  return doc.deleteIn(["users", name]);
}
