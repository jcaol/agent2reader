#!/usr/bin/env node
// Copy a users file (the gateway's format, docs/users.md) into the Cloudflare D1 `users`
// table, replacing what is there. Edit the file with
//   node server/dist/gateway.mjs users add|set|passwd|remove --file FILE ...
// then push it:
//   CF_ENV_PREFIX=WORK_ node scripts/cloud-users.mjs push ~/.secrets/reader-users.yaml
//   CF_ENV_PREFIX=WORK_ node scripts/cloud-users.mjs list      (names, roles, KBs; never a hash)
//
// Admins can also manage users in the app (Settings → Users), which makes D1 the master
// copy. A push only adds people: when it would remove someone, or change the role, the KBs or
// the password of someone who is in D1 already, it stops and names them, because the change
// may have been made in the app after the file was written. `push FILE --replace` makes D1
// exactly what the file says.
//
// The SQL holds password hashes, so it is written to an owner-only temporary folder,
// handed to wrangler as a file and deleted; it is never printed or put on a command line.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// Your deployment's copy (gitignored) when there is one, else the template.
const CONFIG = [join(ROOT, "worker", "wrangler.cloud.local.jsonc"), join(ROOT, "worker", "wrangler.cloud.jsonc")].find((p) => existsSync(p));
const DB = "agent2reader";
const USER_NAME = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,63}$/;
const KB_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const HASH = /^pbkdf2-sha256\$\d+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/;

const die = (m) => {
  // Whatever a message quotes (a user name, a line from wrangler), a hash in it is not shown.
  console.error(`cloud-users: ${String(m).replace(/pbkdf2[^\s'",;)]*/gi, "(hash)")}`);
  process.exit(1);
};
// Node prints an error it was not expecting whole, with what the failed command had put out
// or the line of the file it could not parse: here that can be password hashes.
process.on("uncaughtException", (e) => die(`stopped by an unexpected ${e?.name ?? "error"}${e?.code ? ` (${e.code})` : ""}`));

/** The folder with the SQL file, while there is one. */
let temporary = null;
let child = null;
const cleanUp = () => {
  if (temporary) rmSync(temporary, { recursive: true, force: true });
  temporary = null;
};
process.on("exit", cleanUp); // die(), an unexpected error, the normal end
// A signal ends Node without "exit". wrangler runs beside this process, not in its place
// (execFileSync), or the handler would have to wait for it.
const SIGNALS = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };
function stopped(signal) {
  const writing = temporary !== null;
  cleanUp();
  child?.kill(signal);
  console.error(`cloud-users: stopped by ${signal}${writing ? "; D1 may or may not have the new users: see `cloud-users.mjs list`" : ""}`);
  process.exit(SIGNALS[signal]);
}
for (const signal of Object.keys(SIGNALS)) process.on(signal, () => stopped(signal));

/** What wrangler printed. When it fails: stop, with one line of its error output, never its normal output. */
function wrangler(args) {
  return new Promise((done) => {
    let out = "";
    let err = "";
    child = spawn(join(ROOT, "worker", "cf-env.sh"), ["npx", "wrangler", ...args, "-c", CONFIG], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
    child.on("error", (e) => die(`wrangler could not be run (${e.code ?? "error"})`));
    child.on("close", (code, signal) => {
      child = null;
      if (code === 0) return done(out);
      // Ctrl-C goes to both processes, and the end of wrangler may be heard of before the signal
      // itself: that is no failure of wrangler. A shell or npx gives the signal as an exit code.
      const by = signal ?? Object.keys(SIGNALS).find((s) => SIGNALS[s] === code);
      if (by in SIGNALS) return stopped(by);
      const lines = err.split("\n").map((l) => l.trim()).filter(Boolean);
      const why = signal ? `ended by ${signal}` : (lines.find((l) => /error/i.test(l)) ?? lines[0] ?? `exit code ${code}`);
      die(`wrangler failed (${why.slice(0, 200)})`);
    });
  });
}

/**
 * The rows of a SELECT in D1: `[{"results": [...], "success": true, ...}]`. Anything else stops
 * the script. Read as "no rows", it would let a push replace users nobody was asked about.
 */
async function select(columns, rest = "") {
  const out = await wrangler(["d1", "execute", DB, "--remote", "--json", "--command", `SELECT ${columns.join(", ")} FROM users${rest}`]);
  let rows;
  try {
    const answer = JSON.parse(out);
    if (Array.isArray(answer) && answer.length === 1 && answer[0]?.success !== false && !answer[0]?.error) rows = answer[0]?.results;
  } catch {
    // Said below; the parser's own message quotes the text.
  }
  const isText = (v) => typeof v === "string";
  const isRow = (r) => r && typeof r === "object" && columns.every((c) => isText(r[c]) || (c === "kbs" && r[c] === null)) && (r.kbs === null || isList(r.kbs));
  if (!Array.isArray(rows) || !rows.every(isRow)) die("could not read the users in D1: wrangler's answer is not what `d1 execute --json` gives. Nothing was changed");
  return rows;
}
const isList = (json) => {
  try {
    return Array.isArray(JSON.parse(json));
  } catch {
    return false;
  }
};

/** The same checks as the gateway (server/src/users.ts parseUsers). Errors name the user, never a hash. */
function usersOf(file) {
  let doc;
  try {
    if (statSync(file).mode & 0o077) die(`${file} is readable by others; chmod 600 it`);
    doc = parse(readFileSync(file, "utf8"), { logLevel: "error" }) ?? {}; // a warning quotes its line too
  } catch (e) {
    // A YAML error quotes the line it is about.
    die(e?.code?.startsWith?.("E") ? `cannot read ${file} (${e.code})` : `${file} is not valid YAML${e?.linePos ? ` (line ${e.linePos[0].line})` : ""}`);
  }
  const out = [];
  for (const [name, u] of Object.entries(doc.users ?? {})) {
    if (!USER_NAME.test(name)) die(`bad user name ${JSON.stringify(name)}`);
    if (!["admin", "editor", "reader"].includes(u?.role)) die(`'${name}': role must be admin, editor or reader`);
    if (typeof u.password_hash !== "string" || !HASH.test(u.password_hash)) die(`'${name}': password_hash must be a pbkdf2-sha256$... hash`);
    let kbs = null;
    if (u.role !== "admin") {
      if (!Array.isArray(u.kbs) || !u.kbs.every((k) => typeof k === "string" && KB_NAME.test(k))) die(`'${name}': kbs must be a list of KB names`);
      kbs = JSON.stringify(u.kbs);
    }
    out.push({ name, role: u.role, kbs, hash: u.password_hash });
  }
  return out;
}

/** A KB list as D1 and the file hold it (JSON or null), comparable whatever its order. */
const kbSet = (json) => (json ? [...new Set(JSON.parse(json))].sort().join(",") : "");

const q = (v) => (v === null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);

const [command, file] = process.argv.slice(2);
if (command === "push") {
  if (!file || file.startsWith("--")) die("usage: cloud-users.mjs push USERS.yaml [--replace]");
  const users = usersOf(file);
  if (!users.some((u) => u.role === "admin")) die("refusing to push a file with no admin: nobody could manage the site");
  // The hashes stay in this process: compared, never printed.
  const inD1 = await select(["name", "role", "kbs", "password_hash"]);
  const problems = [];
  const dropped = inD1.map((r) => r.name).filter((n) => !users.some((u) => u.name === n));
  if (dropped.length) problems.push(`not in the file, would be removed: ${dropped.join(", ")}`);
  const changed = inD1.flatMap((r) => {
    const u = users.find((x) => x.name === r.name);
    if (!u) return [];
    const what = [u.role !== r.role && "role", kbSet(u.kbs) !== kbSet(r.kbs) && "KBs", u.hash !== r.password_hash && "password"].filter(Boolean);
    return what.length ? [`${r.name} (${what.join(", ")})`] : [];
  });
  if (changed.length) problems.push(`different in D1, would be set back to the file: ${changed.join(", ")}`);
  if (problems.length && !process.argv.includes("--replace")) {
    die(`nothing pushed. D1 differs from ${file} (changed in the app?):\n  ${problems.join("\n  ")}\nBring the file up to date, or push with --replace to make D1 what the file says.`);
  }
  // D1 runs a file's statements as one unit: the table is never seen half replaced.
  const sql = ["DELETE FROM users;", ...users.map((u) => `INSERT INTO users (name, role, kbs, password_hash) VALUES (${q(u.name)}, ${q(u.role)}, ${q(u.kbs)}, ${q(u.hash)});`)].join("\n");
  temporary = mkdtempSync(join(tmpdir(), "cloud-users-"));
  const path = join(temporary, "users.sql");
  writeFileSync(path, sql + "\n", { mode: 0o600 });
  await wrangler(["d1", "execute", DB, "--remote", "--yes", "--file", path]);
  cleanUp();
  console.error(`cloud-users: ${users.length} user(s) now in D1 (${users.map((u) => `${u.name}:${u.role}`).join(", ")}); removed users' sessions have ended`);
} else if (command === "list") {
  for (const r of await select(["name", "role", "kbs"], " ORDER BY name")) console.log([r.name, r.role, r.kbs ? JSON.parse(r.kbs).join(",") : "(all)"].join("\t"));
} else {
  die("usage: cloud-users.mjs push USERS.yaml [--replace] | list");
}
