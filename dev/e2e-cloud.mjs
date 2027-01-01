// Browser check of the Cloudflare-only reader (worker/src/cloud) running in `wrangler dev`
// with a local D1 and a fake S3 over throwaway demo KBs: sync by cron, sign-in with
// roles, reading, search, saving an answer. Nothing here touches a real KB or account.
// Usage: npm run build && node dev/e2e-cloud.mjs
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const PORT = 8796;
const S3_PORT = 9911;
const BASE = `http://localhost:${PORT}`;
const CONFIG = "worker/wrangler.cloud.jsonc";
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const work = mkdtempSync(join(tmpdir(), "reader-cloud-e2e-"));
const bucket = join(work, "bucket");
const state = join(work, "state");
for (const [name, n] of [["alpha", 40], ["beta", 6]]) {
  execFileSync("python3", ["dev/demo_folder.py", join(bucket, name), "--notes", "mixed", "--articles", String(n), "--concepts", "30"], { stdio: "ignore" });
}
writeFileSync(join(bucket, "alpha/wiki/files/unnamed.png"), readFileSync(join(bucket, "alpha/wiki/files/latency.png")));
const procs = [];
const s3 = spawn("node", ["dev/fake-s3.mjs", String(S3_PORT), bucket], { stdio: ["ignore", "ignore", "pipe"] });
procs.push(s3);

// Users with throwaway passwords, hashed by the gateway's own command.
const users = join(work, "users.yaml");
const pw = {};
for (const [who, role, kbs] of [["ann", "admin"], ["bob", "reader", "beta"]]) {
  const out = join(work, `${who}.txt`);
  execFileSync("node", ["server/dist/gateway.mjs", "users", "add", who, "--role", role, ...(kbs ? ["--kbs", kbs] : []), "--file", users, "--password-out", out], { stdio: "ignore" });
  pw[who] = readFileSync(out, "utf8").match(/^# Password: (.+)$/m)[1];
}
const { parse } = await import("yaml");
const doc = parse(readFileSync(users, "utf8"));
const q = (v) => (v === null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const sql = Object.entries(doc.users).map(([n, u]) => `INSERT INTO users VALUES (${q(n)}, ${q(u.role)}, ${q(u.kbs ? JSON.stringify(u.kbs) : null)}, ${q(u.password_hash)});`).join("\n");
writeFileSync(join(work, "users.sql"), sql, { mode: 0o600 });

const wr = (args) => execFileSync("npx", ["wrangler", ...args, "-c", CONFIG, "--persist-to", state], { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
wr(["d1", "migrations", "apply", "agent2reader", "--local"]);
wr(["d1", "execute", "agent2reader", "--local", "--file", join(work, "users.sql")]);

const kbsJson = JSON.stringify(Object.fromEntries(["alpha", "beta"].map((n) => [n, {
  layout: "auto", save_answers: true,
  s3: { endpoint: `http://127.0.0.1:${S3_PORT}`, bucket: "kb", prefix: `${n}/`, access_key: "demo", secret_key: "demo" },
}])));
const dev = spawn("npx", ["wrangler", "dev", "-c", CONFIG, "--port", String(PORT), "--persist-to", state, "--test-scheduled",
  "--var", `READER_KBS:${kbsJson}`, "--var", `SESSION_SECRET:${"e2e-session-secret-".repeat(3)}`], { stdio: ["ignore", "pipe", "pipe"], detached: true });
procs.push(dev);
let log = "";
dev.stdout.on("data", (d) => (log += d));
dev.stderr.on("data", (d) => (log += d));
for (let i = 0; i < 150; i++) {
  try {
    if ((await fetch(`${BASE}/api/health`)).ok) break;
  } catch {
    /* starting */
  }
  await new Promise((r) => setTimeout(r, 200));
}

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
async function session(user, remember = false) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-GB" });
  const page = await context.newPage();
  await page.goto(BASE + "/");
  await page.locator(".login form").waitFor();
  await page.locator('input[autocomplete="username"]').fill(user);
  await page.locator('input[type="password"]').fill(pw[user]);
  if (remember) await page.locator(".login .remember input").check();
  await page.waitForTimeout(1400); // the form refuses instant posts
  await page.locator(".login form button[type=submit]").click();
  await page.locator(".home-head h1").waitFor({ timeout: 30_000 });
  await page.locator(".nav .sync-idle").waitFor({ timeout: 60_000 });
  return { context, page };
}

try {
  const before = await (await fetch(`${BASE}/api/kbs`)).status;
  check("the API needs a sign-in", before === 401);
  const cron = await fetch(`${BASE}/__scheduled?cron=*/5+*+*+*+*`);
  check("a cron step runs", cron.ok, `HTTP ${cron.status}`);

  const ann = await session("ann", true);
  const days = (c) => (c.expires - Date.now() / 1000) / 86400;
  const annCookie = (await ann.context.cookies()).find((c) => c.name.startsWith("__Host-"));
  check("remember me keeps the sign-in for 30 days", !!annCookie && Math.round(days(annCookie)) === 30, annCookie ? `${days(annCookie).toFixed(1)} days` : "no cookie");
  const kbs = await ann.page.evaluate(async () => (await (await fetch("api/kbs")).json()).kbs);
  check("an admin sees both KBs, indexed, may save", kbs.map((k) => `${k.name}:${k.available}:${k.can_save}`).join(",") === "alpha:true:true,beta:true:true", JSON.stringify(kbs.map((k) => k.name)));
  const stored = await ann.page.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open("agent2reader");
    open.onsuccess = () => {
      const c = open.result.transaction("pages").objectStore("pages").count();
      c.onsuccess = () => resolve(c.result);
    };
  }));
  const expected = kbs.find((k) => k.name === "alpha");
  check("the app synced the KB onto the device", stored > 40, `${stored} pages on the device`);
  await ann.page.locator(".rows .row-title").first().click();
  await ann.page.locator(".prose").waitFor({ timeout: 20_000 });
  check("a page opens with its links", (await ann.page.locator(".prose a.wl").count()) > 0);

  // ── a picture, read from the bucket when the page is opened ──
  const wiki = join(bucket, "alpha/wiki");
  const from = `wiki/${readdirSync(wiki).find((f) => f.endsWith(".md") && readFileSync(join(wiki, f), "utf8").includes("latency.png"))}`;
  await ann.page.goto(`${BASE}/#/p/${encodeURIComponent(from)}`);
  const picture = ann.page.locator(".prose .wl-file.shown img");
  await picture.first().waitFor({ timeout: 20_000 }).catch(() => undefined);
  check("a picture of the KB is drawn", (await picture.count()) === 1 && (await picture.evaluate((img) => img.decode().then(() => img.naturalWidth))) === 640);
  const [download] = await Promise.all([ann.page.waitForEvent("download"), ann.page.locator(".prose .opens").click()]);
  check("a PDF of the KB is downloaded", download.suggestedFilename() === "measurements.pdf" && readFileSync(await download.path(), "latin1").startsWith("%PDF-"));
  const file = (page, kb, name, headers = {}) => page.evaluate(async ([k, f, n, h]) => {
    const r = await fetch(`api/kbs/${k}/file?page=${encodeURIComponent(f)}&file=${encodeURIComponent(n)}`, { headers: h, cache: "no-store" });
    return { status: r.status, bytes: (await r.arrayBuffer()).byteLength, ...Object.fromEntries(r.headers) };
  }, [kb, from, name, headers]);
  const sent = await file(ann.page, "alpha", "/wiki/files/latency.png");
  check("...as a picture, whatever the bucket calls it, in a sandbox", sent.status === 200 && sent["content-type"] === "image/png" && sent["content-security-policy"].includes("sandbox") && sent["cache-control"] === "private, no-cache", `${sent["content-type"]}, ${sent.bytes} bytes`);
  const known = await file(ann.page, "alpha", "/wiki/files/latency.png", { "if-none-match": sent.etag });
  check("...and not sent again when the device has it", known.status === 304 && known.bytes === 0, `HTTP ${known.status}`);
  check("a file no page names does not exist", (await file(ann.page, "alpha", "/wiki/files/unnamed.png")).status === 404);
  const search = await ann.page.evaluate(async () => (await (await fetch("api/kbs/alpha/search?q=retrieval&limit=5")).json()).hits.length);
  check("server search answers", search > 0, `${search} hits`);
  const saved = await ann.page.evaluate(async () => {
    const r = await fetch("api/kbs/alpha/answers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "What links the demo notes?", answer: "Test answer.", sources: [] }) });
    return { status: r.status, body: await r.json() };
  });
  check("an admin saves an answer into the KB", saved.status === 200 && /^outputs\//.test(saved.body.path), saved.body.path ?? JSON.stringify(saved.body));
  const onDisk = saved.body.path && readFileSync(join(bucket, "alpha", ...saved.body.path.split("/")), "utf8");
  check("...it is in storage, with agent2kb's frontmatter", !!onDisk && onDisk.includes("source_kind: query_output"));
  void expected;

  const bob = await session("bob");
  const bobCookie = (await bob.context.cookies()).find((c) => c.name.startsWith("__Host-"));
  check("without it the sign-in ends with the browser", !!bobCookie && bobCookie.expires === -1);
  const bobKbs = await bob.page.evaluate(async () => (await (await fetch("api/kbs")).json()).kbs.map((k) => `${k.name}:${k.can_save}`));
  check("a reader sees only their KB, read-only", JSON.stringify(bobKbs) === '["beta:false"]', bobKbs.join(","));
  check("...nor does a picture in it", (await file(bob.page, "alpha", "/wiki/files/latency.png")).status === 404);
  check("another KB does not exist for them", (await bob.page.evaluate(async () => (await fetch("api/kbs/alpha/catalog")).status)) === 404);

  // ── user management in the app ──
  await ann.page.goto(BASE + "/#/settings");
  await ann.page.locator(".users-panel").waitFor({ timeout: 15_000 });
  check("an admin sees the users panel", (await ann.page.locator(".users-panel .user-row").count()) === 2);
  check("a reader does not", await bob.page.goto(BASE + "/#/settings").then(() => bob.page.waitForTimeout(1500)).then(() => bob.page.locator(".users-panel").count()) === 0);
  await ann.page.locator(".add-user input").first().fill("cara");
  await ann.page.locator(".add-user select").selectOption("reader");
  await ann.page.locator(".add-user .kb-checks label", { hasText: "alpha" }).locator("input").check();
  await ann.page.locator(".add-user button[type=submit]").click();
  await ann.page.locator(".password-once code").waitFor({ timeout: 15_000 });
  pw.cara = (await ann.page.locator(".password-once code").innerText()).trim();
  check("adding a user shows a password once", /^[A-Za-z0-9]{20}$/.test(pw.cara));
  const cara = await session("cara");
  const caraKbs = await cara.page.evaluate(async () => (await (await fetch("api/kbs")).json()).kbs.map((k) => `${k.name}:${k.can_save}`));
  check("the new user signs in and sees only the KB granted", JSON.stringify(caraKbs) === '["alpha:false"]', caraKbs.join(","));
  ann.page.once("dialog", (d) => void d.accept());
  await ann.page.locator(".user-row", { hasText: "cara" }).locator(".link-btn.danger").click();
  await ann.page.locator(".user-row", { hasText: "cara" }).waitFor({ state: "detached", timeout: 15_000 });
  const after = await cara.page.evaluate(async () => (await fetch("api/kbs")).status);
  check("removing them in the app signs them out at once", after === 401, `HTTP ${after}`);
} catch (e) {
  check("run finished", false, e instanceof Error ? e.message.split("\n")[0] : String(e));
} finally {
  await browser.close();
  for (const p of procs) {
    try {
      process.kill(p === dev ? -p.pid : p.pid);
    } catch {
      /* gone */
    }
  }
  rmSync(work, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) console.log(log.split("\n").slice(-25).join("\n"));
process.exit(failed ? 1 : 0);
