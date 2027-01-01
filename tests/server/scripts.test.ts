// @vitest-environment node
import { build } from "esbuild";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { verifyPassword } from "../../shared/auth";
import { openUsersDoc, saveUsersDoc, setUser } from "../../server/src/users";

/* The commands as people run them. Nothing here reads ~/.secrets or reaches Cloudflare: HOME is
   a temporary folder, and `npx` and `node` are stand-ins where the real ones would go out. */

// Nearly every test here starts programs, one of them 25 times, and how long a start takes is
// the machine's (and a dependency's) matter: vitest's 5 s are for tests that do not.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const work = mkdtempSync(join(tmpdir(), "reader-scripts-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));

let home = "";
let n = 0;
beforeEach(() => {
  home = join(work, `home-${++n}`);
  mkdirSync(join(home, "bin"), { recursive: true });
});

function run(command: string, args: string[], env: Record<string, string> = {}) {
  const r = spawnSync(command, args, { cwd: home, encoding: "utf8", env: { PATH: `${join(home, "bin")}:${process.env.PATH}`, HOME: home, ...env } });
  return { status: r.status, out: r.stdout, err: r.stderr };
}
const tool = (name: string, text: string) => {
  writeFileSync(join(home, "bin", name), text);
  chmodSync(join(home, "bin", name), 0o755);
};
const HASH_A = `pbkdf2-sha256$1000$${"a".repeat(22)}$${"A".repeat(43)}`;
const HASH_B = `pbkdf2-sha256$1000$${"b".repeat(22)}$${"B".repeat(43)}`;

describe("reader-gateway users", () => {
  const gateway = join(work, "gateway.mjs");
  beforeAll(async () => {
    await build({
      entryPoints: [join(ROOT, "server/src/main.ts")],
      bundle: true,
      platform: "node",
      format: "esm",
      outfile: gateway,
      logLevel: "warning",
      banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
    });
  });
  const users = (...args: string[]) => run(process.execPath, [gateway, "users", ...args, "--file", join(home, "users.yaml")]);

  it("changes nothing when the password file cannot be written", () => {
    expect(users("add", "bob", "--role", "reader", "--kbs", "alpha", "--password-out", "bob.txt").status).toBe(0);
    const before = readFileSync(join(home, "users.yaml"), "utf8");
    const again = users("passwd", "bob", "--password-out", "bob.txt");
    expect(again.status).toBe(1);
    expect(again.err).toMatch(/bob\.txt \(it already exists.*no user was changed/);
    expect(users("add", "cat", "--role", "admin", "--password-out", "bob.txt").status).toBe(1);
    expect(users("passwd", "bob", "--password-out", "nowhere/bob.txt").status).toBe(1);
    expect(readFileSync(join(home, "users.yaml"), "utf8")).toBe(before);
  });

  it("writes the new password that the file then accepts, and leaves none behind when saving fails", async () => {
    users("add", "bob", "--role", "reader", "--kbs", "alpha", "--password-out", "bob.txt");
    expect(users("passwd", "bob", "--password-out", "new.txt").status).toBe(0);
    const password = readFileSync(join(home, "new.txt"), "utf8").match(/# Password: (.+)/)![1];
    const hash = (openUsersDoc(join(home, "users.yaml")).toJS() as { users: { bob: { password_hash: string } } }).users.bob.password_hash;
    expect(await verifyPassword(password, hash)).toBe(true);
    // The gateway would refuse this file, so it is not saved.
    writeFileSync(join(home, "users.yaml"), `users:\n  bob: {role: reader, kbs: [alpha], password_hash: "${HASH_A}"}\n  eve: {role: boss}\n`);
    expect(users("passwd", "bob", "--password-out", "third.txt").status).toBe(1);
    expect(existsSync(join(home, "third.txt"))).toBe(false);
  });
});

describe("cloud-users.mjs push", () => {
  /** `wrangler` as the script calls it: answers the SELECT from a file, keeps the SQL it is given. */
  function setup(inD1: unknown[], file: Record<string, { role: "admin" | "editor" | "reader"; kbs?: string[]; password_hash: string }>) {
    writeFileSync(join(home, "cloudflare.env"), "CLOUDFLARE_API_TOKEN=x\nCLOUDFLARE_ACCOUNT_ID=y\n");
    writeFileSync(join(home, "d1.json"), JSON.stringify([{ results: inD1 }]));
    tool("npx", `#!/bin/sh\nfor a in "$@"; do case "$a" in *.sql) cp "$a" "${home}/pushed.sql";; esac; done\ncat "${home}/d1.json"\n`);
    const doc = openUsersDoc(join(home, "users.yaml"));
    for (const [name, fields] of Object.entries(file)) setUser(doc, name, fields);
    saveUsersDoc(join(home, "users.yaml"), doc);
    return (...extra: string[]) =>
      run(process.execPath, [join(ROOT, "scripts/cloud-users.mjs"), "push", join(home, "users.yaml"), ...extra], { CF_ENV_FILE: join(home, "cloudflare.env") });
  }
  /** wrangler as it fails: what it printed first, its error line, its exit code. */
  const failing = (out: string, err: string) =>
    tool("npx", `#!/bin/sh\nfor a in "$@"; do case "$a" in *.sql) echo "$a" > "${home}/sql-path";; esac; done\ncat <<'OUT'\n${out}\nOUT\ncat >&2 <<'ERR'\n${err}\nERR\nexit 1\n`);
  const pushed = () => existsSync(join(home, "pushed.sql"));
  const ann = { name: "ann", role: "admin", kbs: null, password_hash: HASH_A };

  it("stops when a push would undo a change made in the app, naming people and never a hash", () => {
    const push = setup(
      [ann, { name: "bob", role: "reader", kbs: '["alpha"]', password_hash: HASH_B }, { name: "cat", role: "editor", kbs: '["alpha","beta"]', password_hash: HASH_A }, { name: "dan", role: "editor", kbs: '["alpha"]', password_hash: HASH_A }, { name: "eve", role: "reader", kbs: '["alpha"]', password_hash: HASH_A }],
      {
        ann: { role: "admin", password_hash: HASH_A },
        bob: { role: "reader", kbs: ["alpha"], password_hash: HASH_A },
        cat: { role: "editor", kbs: ["alpha"], password_hash: HASH_A },
        dan: { role: "reader", kbs: ["alpha"], password_hash: HASH_A },
      },
    );
    const r = push();
    expect(r.status).toBe(1);
    expect(pushed()).toBe(false);
    expect(r.err).toContain("would be removed: eve");
    expect(r.err).toContain("bob (password), cat (KBs), dan (role)");
    expect(r.err).not.toContain("ann");
    expect(r.err + r.out).not.toContain("pbkdf2");
    expect(push("--replace").status).toBe(0);
    expect(readFileSync(join(home, "pushed.sql"), "utf8")).toContain("'bob'");
  });

  it("never prints a hash, whatever fails", () => {
    const push = setup([], { ann: { role: "admin", password_hash: HASH_A } });
    const users = join(home, "users.yaml");
    const good = readFileSync(users, "utf8");
    const rows = JSON.stringify([{ results: [ann] }]);
    const expectQuiet = (r: ReturnType<typeof push>, line: RegExp) => {
      expect(r.status).toBe(1);
      expect(r.err.trim().split("\n")).toHaveLength(1);
      expect(r.err).toMatch(line);
      for (const secret of ["pbkdf2", "a".repeat(22), "A".repeat(43)]) expect(r.err + r.out).not.toContain(secret);
    };
    failing(rows, "warning: x\nERROR: the connection was lost");
    expectQuiet(push(), /^cloud-users: wrangler failed \(ERROR: the connection was lost\)/);
    failing(rows, `ERROR near '${HASH_A}': syntax error`);
    expectQuiet(push(), /wrangler failed \(ERROR near '\(hash\)'/);
    failing(rows, "");
    expectQuiet(push(), /wrangler failed \(exit code 1\)/);
    tool("npx", `#!/bin/sh\ncat <<'OUT'\n${HASH_A} is not JSON\nOUT\n`);
    expectQuiet(push(), /could not read the users in D1/);
    tool("npx", "#!/bin/sh\nkill -9 $$\n");
    expectQuiet(push(), /wrangler failed \(ended by SIGKILL\)/);
    // The SELECT works, the write does not: the file with the hashes is removed all the same.
    failing("", `ERROR: INSERT INTO users VALUES ('ann','admin',NULL,'${HASH_A}')`);
    writeFileSync(join(home, "bin", "npx"), readFileSync(join(home, "bin", "npx"), "utf8").replace("#!/bin/sh\n", `#!/bin/sh\ncase "$*" in *SELECT*) echo '[{"results": []}]'; exit 0;; esac\n`));
    expectQuiet(push(), /wrangler failed \(ERROR: INSERT INTO users/);
    expect(existsSync(readFileSync(join(home, "sql-path"), "utf8").trim())).toBe(false);
    // A users file that is not YAML, or that YAML only warns about: both messages quote the line.
    for (const [text, line] of [[good.replace(HASH_A, `"${HASH_A}`), /is not valid YAML \(line \d+\)/], [good.replace(HASH_A, `!odd ${HASH_A}`), /wrangler failed/]] as const) {
      writeFileSync(users, text);
      expectQuiet(push(), line);
    }
  });

  it("changes nothing when D1's users cannot be read for certain", () => {
    const push = setup([], { ann: { role: "admin", password_hash: HASH_A } });
    const odd = [
      '{"error": {"text": "x"}}', "null", "[]", "{}", '[{"success": true}]', '[{"results": null}]', '[{"results": {}}]', '[{"results": [], "success": false}]',
      '[{"results": []}, {"results": []}]', '[{"results": [{"name": "bob"}]}]', `[{"results": [{"name": "bob", "role": "reader", "kbs": "alpha", "password_hash": "${HASH_B}"}]}]`, "",
    ];
    for (const answer of odd) {
      writeFileSync(join(home, "d1.json"), answer);
      for (const extra of [[], ["--replace"]]) {
        const r = push(...extra);
        expect([answer, r.status, pushed()]).toEqual([answer, 1, false]);
        expect(r.err).toContain("Nothing was changed");
        expect(r.err).not.toContain("pbkdf2");
      }
    }
    writeFileSync(join(home, "d1.json"), '[{"results": [], "success": true, "meta": {}}]');
    expect(push().status).toBe(0);
    expect(pushed()).toBe(true);
  });

  // Ctrl-C reaches wrangler too, and on a busy machine its end can be heard of first.
  it.each([["by the signal", "kill -INT $$", 130], ["with the signal's exit code", "exit 143", 143]] as const)("says it was stopped, not that wrangler failed, when wrangler ended %s first", (_how, end, code) => {
    const push = setup([], { ann: { role: "admin", password_hash: HASH_A } });
    tool("npx", `#!/bin/sh\ncase "$*" in *SELECT*) echo '[{"results": []}]'; exit 0;; esac\n${end}\n`);
    const r = push();
    expect(r.status).toBe(code);
    expect(r.err).toMatch(/stopped by SIG(INT|TERM); D1 may or may not have the new users/);
    expect(r.err).not.toContain("wrangler failed");
  });

  // To the whole group, as Ctrl-C and a closed terminal do, or to the script alone.
  it.each([["SIGINT", true, 130], ["SIGTERM", false, 143], ["SIGHUP", true, 129]] as const)("removes the file with the hashes on %s (group: %s)", async (signal, group, code) => {
    setup([], { ann: { role: "admin", password_hash: HASH_A } });
    const tmp = join(home, "tmp");
    mkdirSync(tmp);
    // The write never ends by itself. It says when it has the file.
    tool("npx", `#!/bin/sh\ncase "$*" in *SELECT*) echo '[{"results": []}]'; exit 0;; esac\necho started > "${home}/started"\nexec sleep 60\n`);
    const child = spawn(process.execPath, [join(ROOT, "scripts/cloud-users.mjs"), "push", join(home, "users.yaml")], {
      cwd: home,
      detached: true,
      env: { PATH: `${join(home, "bin")}:${process.env.PATH}`, HOME: home, TMPDIR: tmp, CF_ENV_FILE: join(home, "cloudflare.env") },
    });
    let text = "";
    child.stdout.on("data", (d) => (text += d));
    child.stderr.on("data", (d) => (text += d));
    const ended = new Promise<number | null>((r) => child.on("close", (c) => r(c)));
    await vi.waitFor(() => expect(existsSync(join(home, "started"))).toBe(true), { timeout: 30_000 });
    expect(readdirSync(tmp)).toHaveLength(1);
    process.kill(group ? -child.pid! : child.pid!, signal);
    expect(await ended).toBe(code);
    expect(readdirSync(tmp)).toEqual([]);
    expect(text).toMatch(new RegExp(`stopped by ${signal}; D1 may or may not have the new users`));
    expect(text).not.toContain("pbkdf2");
  });

  it("adds new people when the others are the same, whatever the order of their KBs", () => {
    const push = setup([ann, { name: "bob", role: "reader", kbs: '["beta","alpha"]', password_hash: HASH_B }], {
      ann: { role: "admin", password_hash: HASH_A },
      bob: { role: "reader", kbs: ["alpha", "beta"], password_hash: HASH_B },
      cat: { role: "reader", kbs: ["alpha"], password_hash: HASH_A },
    });
    expect(push()).toMatchObject({ status: 0 });
    expect(readFileSync(join(home, "pushed.sql"), "utf8")).toContain("'cat'");
  });
});

describe("the image's build context", () => {
  // The part of .dockerignore's rules this file uses: `*`, `**/`, and a folder covers what is in it.
  const rules = readFileSync(join(ROOT, ".dockerignore"), "utf8").split("\n").filter((l) => l && !l.startsWith("#"));
  const patterns = rules.map((r) => new RegExp(`^${r.replace(/[.+]/g, "\\$&").replace(/\*\*\//g, "(.+/)?").replace(/(?<!\.)\*/g, "[^/]*")}(/|$)`));
  const ignored = (path: string) => patterns.some((p) => p.test(path));

  it("leaves out secrets and local configuration, and keeps the source", () => {
    for (const path of [
      "docker/login.env", "docker/s3.env", "docker/reader.yaml", "docker/users.yaml", "docker/alice.txt", "login.env", ".env", ".env.local",
      "worker/.dev.vars", "worker/wrangler.cloud.local.jsonc", "worker/wrangler.local.jsonc", "worker/.wrangler/state/v3/d1/x.sqlite", ".wrangler/x", "reader.yaml", "node_modules/x/index.js", ".git/config",
    ]) expect([path, ignored(path)]).toEqual([path, true]);
    for (const path of ["package.json", "package-lock.json", "LICENSE", "index.html", "server/src/config.ts", "src/main.tsx", "public/sw.js", "worker/src/app.ts", "worker/wrangler.jsonc", "shared/auth.ts", "vite.config.ts"]) {
      expect([path, ignored(path)]).toEqual([path, false]);
    }
  });
});

describe("docker/compose.yml", () => {
  const text = readFileSync(join(ROOT, "docker/compose.yml"), "utf8");
  const { services } = parse(text) as { services: Record<string, { command?: string[]; environment?: Record<string, string> }> };

  it("needs no variable for the commands that do not use it", () => {
    // Compose fills in the whole file first, services of an inactive profile included.
    const used = text.replace(/^\s*#.*$/gm, "").match(/(?<!\$)\$\{[^}]*\}/g)!;
    expect(used.length).toBeGreaterThan(0);
    for (const v of used) expect(v).toMatch(/^\$\{\w+:-[^}]*\}$/);
  });

  it("caddy says what is missing without DOMAIN, and starts with it", () => {
    tool("caddy", '#!/bin/sh\necho "caddy $* for $DOMAIN"\n');
    const [command, ...args] = services.caddy.command!.map((a) => a.replace(/\$\$/g, "$$"));
    const without = run(command, args, { DOMAIN: "" });
    expect(without).toMatchObject({ status: 1, out: "", err: expect.stringContaining("set DOMAIN") });
    expect(run(command, args, { DOMAIN: "read.example.org" })).toMatchObject({ status: 0, out: "caddy run --config /etc/caddy/Caddyfile --adapter caddyfile for read.example.org\n" });
  });
});

describe("scripts around the gateway and the Worker", () => {
  it("setup-login.mjs refuses more iterations than a Worker can check", () => {
    const login = (iterations: string) => run(process.execPath, [join(ROOT, "worker/setup-login.mjs"), "--dry-run", "--out", join(home, "login.txt"), "--iterations", iterations]);
    for (const bad of ["100001", "0", "many"]) {
      expect(login(bad)).toMatchObject({ status: 2, err: expect.stringContaining("100000") });
      expect(existsSync(join(home, "login.txt"))).toBe(false);
    }
    expect(login("1000").status).toBe(0);
  });

  describe("setup-login.mjs and the app's earlier name, kb-reader", () => {
    const files = { now: () => join(home, ".secrets", "agent2reader-login.txt"), earlier: () => join(home, ".secrets", "kb-reader-login.txt") };
    const login = (env: Record<string, string> = {}, ...args: string[]) => run(process.execPath, [join(ROOT, "worker/setup-login.mjs"), "--dry-run", "--iterations", "1000", ...args], env);
    beforeEach(() => mkdirSync(join(home, ".secrets")));

    it("writes the file under the new name, for its owner only", () => {
      expect(login()).toMatchObject({ status: 0, out: expect.stringContaining(files.now()) });
      expect(statSync(files.now()).mode & 0o777).toBe(0o600);
      expect(existsSync(files.earlier())).toBe(false);
    });

    it("goes on writing the file somebody has under the earlier name, and says which it is", () => {
      writeFileSync(files.earlier(), "user: reader\npassword: gone-after-this\n", { mode: 0o600 });
      const r = login({ AGENT2READER_PASSWORD: "the-next-one" });
      expect(r).toMatchObject({ status: 0, out: expect.stringContaining(files.earlier()) });
      expect(readFileSync(files.earlier(), "utf8")).toMatch(/^password: the-next-one$/m);
      expect(existsSync(files.now())).toBe(false);
    });

    it("writes the new one where there are both, and --out wherever it says", () => {
      for (const file of [files.now(), files.earlier()]) writeFileSync(file, "as it was");
      expect(login({}, "--out", join(home, "x.txt")).status).toBe(0);
      expect([files.now(), files.earlier()].map((f) => readFileSync(f, "utf8"))).toEqual(["as it was", "as it was"]);
      expect(login().status).toBe(0);
      expect(readFileSync(files.now(), "utf8")).toMatch(/^password: .{24}$/m);
      expect(readFileSync(files.earlier(), "utf8")).toBe("as it was");
    });

    it("takes the password from the earlier variable too; the new one counts when there are both", () => {
      const password = (env: Record<string, string>) => (login(env), readFileSync(files.now(), "utf8").match(/^password: (.+)$/m)![1]);
      expect(password({ KB_READER_PASSWORD: "earlier" })).toBe("earlier");
      expect(password({ AGENT2READER_PASSWORD: "new", KB_READER_PASSWORD: "earlier" })).toBe("new");
    });
  });

  describe("up.sh and the app's earlier name, kb-reader", () => {
    /** `tmux` with its sessions in a file, one a line. Without "=" a name also finds longer ones, as the real one does. */
    const TMUX = `#!/bin/bash
sessions="$HOME/sessions"; touch "$sessions"
echo "$*" >> "$HOME/calls"
command="$1"; shift
while [ $# -gt 0 ]; do case "$1" in -t|-s) name="$2"; shift;; esac; shift; done
find() { case "$name" in =*) grep -x -- "\${name#=}" "$sessions";; *) grep -- "^$name" "$sessions";; esac | head -1; }
case "$command" in
  has-session) [ -n "$(find)" ];;
  kill-session) it="$(find)"; [ -n "$it" ] && { grep -vx -- "$it" "$sessions" > "$sessions.new"; mv "$sessions.new" "$sessions"; };;
  new-session) echo "$name" >> "$sessions";;
esac
`;
    const sessions = () => (existsSync(join(home, "sessions")) ? readFileSync(join(home, "sessions"), "utf8").split("\n").filter(Boolean) : []);
    const started = () => (existsSync(join(home, "calls")) ? readFileSync(join(home, "calls"), "utf8").match(/^new-session .*$/gm)?.length ?? 0 : 0);
    const up = (args: string[], env: Record<string, string> = {}) => run("bash", [join(ROOT, "scripts/up.sh"), ...args], env);
    beforeEach(() => tool("tmux", TMUX));

    it("starts one session under the new name, and stops it", () => {
      expect(up(["/srv/notes"])).toMatchObject({ status: 0, out: expect.stringContaining("'agent2reader'") });
      expect(sessions()).toEqual(["agent2reader"]);
      expect(up(["/srv/notes"]).status).toBe(1);
      expect(started()).toBe(1);
      expect(up(["--down"]).out).toBe("stopped\n");
      expect(sessions()).toEqual([]);
      expect(up(["--down"])).toMatchObject({ status: 0, out: "not running\n" });
    });

    it.each<[string, Record<string, string>]>([["", {}], ["also when another name is asked for", { AGENT2READER_TMUX: "mine" }], ["also by the earlier variable", { KB_READER_TMUX: "mine" }]])(
      "starts no second copy while one of the earlier name is up, and --down stops that one %s", (_what, env) => {
        writeFileSync(join(home, "sessions"), "kb-reader\n");
        const r = up(["/srv/notes"], env);
        expect(r).toMatchObject({ status: 1, err: expect.stringContaining("'kb-reader'") });
        expect(started()).toBe(0);
        expect(up(["--down"], env).out).toBe("stopped\n");
        expect(sessions()).toEqual([]);
        expect(up(["/srv/notes"], env).status).toBe(0);
        expect(sessions()).toEqual([env.AGENT2READER_TMUX ?? env.KB_READER_TMUX ?? "agent2reader"]);
      });

    it("reads the earlier variable too; the new one counts when there are both", () => {
      expect(up(["/srv/notes"], { KB_READER_TMUX: "earlier" }).status).toBe(0);
      expect(sessions()).toEqual(["earlier"]);
      expect(up(["/srv/notes"], { AGENT2READER_TMUX: "new", KB_READER_TMUX: "earlier" })).toMatchObject({ status: 1, err: expect.stringContaining("'earlier'") });
      up(["--down"], { KB_READER_TMUX: "earlier" });
      expect(up(["/srv/notes"], { AGENT2READER_TMUX: "new", KB_READER_TMUX: "earlier" }).status).toBe(0);
      expect(sessions()).toEqual(["new"]);
    });

    it("leaves sessions alone whose names only begin like its own", () => {
      writeFileSync(join(home, "sessions"), "agent2reader-notes\nkb-reader-notes\n");
      expect(up(["--down"]).out).toBe("not running\n");
      expect(up(["/srv/notes"]).status).toBe(0);
      up(["--down"]);
      expect(sessions()).toEqual(["agent2reader-notes", "kb-reader-notes"]);
    });
  });

  it("set-gateway.sh says what to do when there is no token", () => {
    const r = run("bash", [join(ROOT, "worker/set-gateway.sh"), "https://gateway.example.net"]);
    expect(r.status).toBe(1);
    expect(r.err.trim().split("\n")).toHaveLength(1);
    expect(r.err).toContain("READER_TOKEN_FILE");
  });

  it("serve-reader.py makes the token it needs, readable by its owner only, and keeps it", () => {
    mkdirSync(join(home, "stub"));
    writeFileSync(
      join(home, "stub", "config.py"),
      `from types import SimpleNamespace
ENV_PREFIX = "KB_"
def autodetect_profile(_): return "alpha"
def resolve_profile(*_): return SimpleNamespace(name="alpha", is_super=False, access_key="AK", secret_key="SK", s3_endpoint="https://s3.example.org", bucket="kb", prefix="alpha/", region="")
`,
    );
    writeFileSync(join(home, "stub", "__init__.py"), "");
    tool("node", `#!/bin/sh\nprintf "%s" "$READER_TOKEN"\nprintf "%s" "\${READER_SESSION_SECRET-none}" > "${home}/session-secret"\n`);
    const serve = () => run("python3", [join(ROOT, "scripts/serve-reader.py"), home], { A2KB_PATH: home, READER_KB_PACKAGE: "stub", PYTHONDONTWRITEBYTECODE: "1" });
    const token = join(home, ".secrets", "reader-gateway-token");
    const first = serve();
    expect(first).toMatchObject({ status: 0 });
    expect(statSync(token).mode & 0o777).toBe(0o600);
    expect(first.out.length).toBeGreaterThanOrEqual(32);
    expect(first.err).not.toContain(first.out);
    expect(serve().out).toBe(first.out);
    // The session secret means a sign-in, and without users there is none to set up.
    const sessionSecret = () => readFileSync(join(home, "session-secret"), "utf8");
    expect(sessionSecret()).toBe("none");
    writeFileSync(join(home, ".secrets", "reader-users.yaml"), "users: {}\n");
    serve();
    expect(sessionSecret().length).toBeGreaterThanOrEqual(32);
    chmodSync(token, 0o644);
    const open = serve();
    expect(open.status).toBe(2);
    expect(open.err).not.toContain("Traceback");
  });
});
