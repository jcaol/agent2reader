import { randomBytes } from "node:crypto";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { HelpRequested, TOKEN_ENV, USAGE, parseArgs } from "./config.js";
import { b64url, hashPassword } from "../../shared/auth";
import { MIN_TOKEN_CHARS, createGateway, isLoopback } from "./http.js";
import { Login, loginFromEnv } from "./login.js";
import { openUsersDoc, removeUser, ROLES, type Role, saveUsersDoc, setUser, UserFile, USER_NAME } from "./users.js";
import { PageStore } from "./store.js";

/** Everything goes to stderr; nothing the gateway logs contains a page or a secret. */
const log = (message: string) => process.stderr.write(`[reader] ${message}\n`);

function defaultWebDir(): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const candidate of [join(here, "..", "dist"), join(here, "..", "..", "dist")]) {
    if (existsSync(join(candidate, "index.html"))) return candidate;
  }
  return null;
}

/**
 * Create a sign-in: a random password (or $READER_PASSWORD), its PBKDF2 hash and a
 * session secret, written to a new file that only the owner can read. Nothing secret is
 * printed. The file doubles as an env file for Docker (comment lines are ignored).
 */
async function setupLogin(args: string[]): Promise<number> {
  const opt = (name: string) => {
    const at = args.indexOf(`--${name}`);
    return at >= 0 ? args[at + 1] : undefined;
  };
  const out = opt("out");
  const user = opt("user") ?? "reader";
  if (!out) {
    log("setup-login needs --out FILE (a new file; it will hold the password hash and session secret)");
    return 2;
  }
  if (!/^[A-Za-z0-9._@-]{1,64}$/.test(user)) {
    log("--user: letters, digits and . _ @ - only");
    return 2;
  }
  // 24 characters from a 57-letter alphabet without look-alikes: about 140 bits.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const password = process.env.READER_PASSWORD || Array.from(randomBytes(24), (b) => alphabet[b % alphabet.length]).join("");
  const lines = [
    "# Sign-in for the reader gateway. Keep this file private (mode 600).",
    `# User: ${user}`,
    `# Password: ${password}`,
    "# Move the password to your password manager, then delete the line above.",
    // Single quotes: the hash contains "$", which a shell or Compose would otherwise expand.
    `READER_LOGIN_USER='${user}'`,
    `READER_PASSWORD_HASH='${await hashPassword(password)}'`,
    `READER_SESSION_SECRET='${b64url(randomBytes(48))}'`,
    "",
  ];
  try {
    // "wx": never overwrite. A new file means every device signs in again; do it on purpose.
    writeFileSync(out, lines.join("\n"), { mode: 0o600, flag: "wx" });
  } catch (e) {
    log(`could not write ${out}: ${(e as NodeJS.ErrnoException).code === "EEXIST" ? "it already exists (remove it first to replace the sign-in)" : (e as Error).message}`);
    return 1;
  }
  log(`sign-in for '${user}' written to ${out} (mode 600). The password is in that file, not on screen.`);
  return 0;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const randomPassword = () => process.env.READER_PASSWORD || Array.from(randomBytes(24), (b) => ALPHABET[b % ALPHABET.length]).join("");

/** A new file, owner-only, holding a password for someone to pass on. Never printed. */
function writePasswordFile(out: string, user: string, password: string): void {
  const text = [
    "# Sign-in for agent2reader. Give it to the person over a private channel, then delete this file.",
    `# User: ${user}`,
    `# Password: ${password}`,
    "",
  ].join("\n");
  try {
    writeFileSync(out, text, { mode: 0o600, flag: "wx" });
  } catch (e) {
    throw new Error(`could not write ${out} (${(e as NodeJS.ErrnoException).code === "EEXIST" ? "it already exists; give a new file" : (e as Error).message}); no user was changed`);
  }
}

/**
 * The password file first, then the users file: the other way round, a password file that
 * cannot be written leaves a new password that nobody knows.
 */
function savePassword(file: string, doc: ReturnType<typeof openUsersDoc>, out: string, name: string, password: string): void {
  writePasswordFile(out, name, password);
  try {
    saveUsersDoc(file, doc);
  } catch (e) {
    rmSync(out, { force: true }); // made just now, and its password is not in use
    throw e;
  }
}

/** `users add|set|passwd|remove|list`: edit the users file. Prints names and roles, never a password or hash. */
async function users(args: string[]): Promise<number> {
  const opt = (name: string) => {
    const at = args.indexOf(`--${name}`);
    return at >= 0 ? args[at + 1] : undefined;
  };
  const [command, name] = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
  const file = opt("file");
  if (!file) {
    log("users: --file users.yaml is required");
    return 2;
  }
  const doc = openUsersDoc(file);
  const current = (doc.toJS()?.users ?? {}) as Record<string, { role?: string; kbs?: string[] }>;
  if (command === "list") {
    const names = Object.keys(current).sort();
    if (!names.length) log("no users yet");
    for (const n of names) process.stdout.write(`${n}\t${current[n].role}\t${current[n].role === "admin" ? "(all KBs)" : (current[n].kbs ?? []).join(",")}\n`);
    return 0;
  }
  if (!name || !USER_NAME.test(name)) {
    log("users: give a user name (letters, digits and . _ @ -)");
    return 2;
  }
  const roleArg = opt("role");
  if (roleArg !== undefined && !(ROLES as readonly string[]).includes(roleArg)) {
    log("--role must be admin, editor or reader");
    return 2;
  }
  const role = roleArg as Role | undefined;
  const kbsArg = opt("kbs");
  const kbs = kbsArg === undefined ? undefined : kbsArg.split(",").map((k) => k.trim()).filter(Boolean);
  try {
    if (command === "add") {
      if (current[name]) throw new Error(`'${name}' already exists (use set or passwd)`);
      if (!role) throw new Error("add needs --role admin|editor|reader");
      if (role !== "admin" && !kbs?.length) throw new Error("add needs --kbs a,b for an editor or reader");
      const out = opt("password-out");
      if (!out) throw new Error("add needs --password-out FILE (a new file; the password goes there, not on screen)");
      const password = randomPassword();
      setUser(doc, name, { role, kbs: role === "admin" ? undefined : kbs, password_hash: await hashPassword(password) });
      savePassword(file, doc, out, name, password);
      log(`added '${name}' (${role}); the password is in ${out} (mode 600)`);
    } else if (command === "set") {
      if (!current[name]) throw new Error(`no user '${name}'`);
      if (!role && !kbs) throw new Error("set needs --role or --kbs");
      const finalRole = role ?? (current[name].role as Role);
      if (finalRole !== "admin" && !(kbs ?? current[name].kbs)?.length) throw new Error("an editor or reader needs --kbs");
      setUser(doc, name, { role, kbs });
      saveUsersDoc(file, doc);
      log(`updated '${name}'`);
    } else if (command === "passwd") {
      if (!current[name]) throw new Error(`no user '${name}'`);
      const out = opt("password-out");
      if (!out) throw new Error("passwd needs --password-out FILE");
      const password = randomPassword();
      setUser(doc, name, { password_hash: await hashPassword(password) });
      savePassword(file, doc, out, name, password);
      log(`new password for '${name}' in ${out}; their old sessions have ended`);
    } else if (command === "remove") {
      if (!removeUser(doc, name)) throw new Error(`no user '${name}'`);
      saveUsersDoc(file, doc);
      log(`removed '${name}'; their sessions have ended`);
    } else {
      log("users: add | set | passwd | remove | list");
      return 2;
    }
  } catch (e) {
    log(e instanceof Error ? e.message : String(e));
    return 1;
  }
  return 0;
}

async function main(): Promise<number> {
  // Anywhere on the line: the Docker image puts its --listen/--web-dir defaults first.
  const sub = process.argv.indexOf("setup-login", 2);
  if (sub >= 0) return setupLogin(process.argv.slice(sub + 1));
  const usersAt = process.argv.indexOf("users", 2);
  if (usersAt >= 0 && process.argv[usersAt - 1] !== "--users") return users(process.argv.slice(usersAt + 1));
  let config;
  try {
    config = parseArgs(process.argv.slice(2), process.env, defaultWebDir());
  } catch (e) {
    if (e instanceof HelpRequested) {
      process.stdout.write(`${USAGE}\n`);
      return 0;
    }
    log(e instanceof Error ? e.message : String(e));
    log("run with --help for usage");
    return 2;
  }
  let login: Login | null = null;
  try {
    const userFile = config.usersFile ? new UserFile(config.usersFile, log) : null;
    if (userFile) log(`users from ${config.usersFile}: ${userFile.size}`);
    const loginConfig = loginFromEnv(config.env, userFile);
    login = loginConfig ? new Login(loginConfig) : null;
  } catch (e) {
    log(e instanceof Error ? e.message : String(e));
    return 2;
  }
  if (!config.token && !login && !isLoopback(config.host)) {
    log(`refusing to listen on ${config.host}: set ${TOKEN_ENV} or a sign-in (or listen on 127.0.0.1 only)`);
    return 2;
  }
  if (config.token && config.token.length < MIN_TOKEN_CHARS) {
    log(`${TOKEN_ENV} must be at least ${MIN_TOKEN_CHARS} characters`);
    return 2;
  }

  const stores = config.kbs.map(
    (kb) => new PageStore({ name: kb.name, source: kb.source, preset: kb.layout, refreshSeconds: config.refreshSeconds, exclude: kb.exclude, canSave: kb.saveAnswers, attachments: kb.attachments, log }),
  );
  for (const kb of config.kbs) log(`KB '${kb.name}': ${kb.source.describe()}${kb.saveAnswers ? " (answers can be saved into it)" : ""}`);
  const server = createGateway(
    {
      stores,
      token: config.token,
      allowedHosts: config.allowedHosts,
      allowedOrigins: config.allowedOrigins,
      webDir: config.webDir,
      login,
      trustProxy: config.trustProxy,
      log,
    },
    { host: config.host, port: config.port },
  );
  await new Promise<void>((done, fail) => {
    server.once("error", fail);
    server.listen(config.port, config.host, done);
  });
  const shown = config.host.includes(":") ? `[${config.host}]` : config.host;
  log(`listening on http://${shown}:${config.port}${config.webDir ? "" : " (API only: no app build found)"}`);
  if (login) log("sign-in is on (the browser only sends its cookie over HTTPS)");
  if (!config.token && !login) log("no token and no sign-in: anyone who can reach this address can read the KBs (loopback only)");

  // Warm up in the background: the first request should not be the slow one.
  for (const store of stores) void store.warmUp();
  const stop = () => server.close(() => process.exit(0));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  return -1;
}

main().then(
  (code) => {
    if (code >= 0) process.exit(code);
  },
  (e: unknown) => {
    log(`could not start: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  },
);
