// Browser check of several users on one gateway: who sees which KB, who may save answers,
// and that removing someone ends their session. Users are made with the gateway's own
// `users` command. Throwaway KBs and users in a temporary folder.
// Usage: npm run build && node dev/e2e-users.mjs
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { unpluggable } from "./unpluggable.mjs";

const PORT = 8797;
const BASE = `http://localhost:${PORT}`;
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const work = mkdtempSync(join(tmpdir(), "reader-users-e2e-"));
const gateway = (...args) => execFileSync("node", ["server/dist/gateway.mjs", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
for (const [name, n] of [["alpha", 8], ["beta", 6]]) {
  execFileSync("python3", ["dev/demo_folder.py", join(work, name), "--notes", "mixed", "--articles", String(n), "--concepts", "20"], { stdio: "ignore" });
}
const users = join(work, "users.yaml");
gateway("users", "add", "ann", "--role", "admin", "--file", users, "--password-out", join(work, "ann.txt"));
gateway("users", "add", "bob", "--role", "reader", "--kbs", "beta", "--file", users, "--password-out", join(work, "bob.txt"));
const list = gateway("users", "list", "--file", users);
check("users list shows names and roles, no hashes", list.includes("ann\tadmin") && list.includes("bob\treader\tbeta") && !list.includes("pbkdf2"));
check("the users file and password files are owner-only", [users, join(work, "bob.txt")].every((f) => (statSync(f).mode & 0o077) === 0));
const passwordOf = (who) => readFileSync(join(work, `${who}.txt`), "utf8").match(/^# Password: (.+)$/m)[1];

const proc = spawn("node", ["server/dist/gateway.mjs", "--listen", `127.0.0.1:${PORT}`, "--allow-host", "localhost", "--users", users, "--save-answers", join(work, "alpha"), join(work, "beta")], {
  env: { ...process.env, READER_SESSION_SECRET: "e2e-session-secret-".repeat(3) },
  stdio: ["ignore", "ignore", "pipe"],
});
let log = "";
proc.stderr.on("data", (d) => (log += d));
for (let i = 0; i < 100; i++) {
  try {
    if ((await fetch(`${BASE}/api/health`)).status) break;
  } catch {
    /* starting */
  }
  await new Promise((r) => setTimeout(r, 100));
}

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
async function session(user) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-GB" });
  const page = await context.newPage();
  await page.goto(BASE + "/");
  await signIn(page, user);
  return { context, page };
}
async function signIn(page, user) {
  await page.locator(".login form").waitFor();
  await page.locator('input[autocomplete="username"]').fill(user);
  await page.locator('input[type="password"]').fill(passwordOf(user));
  await page.waitForTimeout(1400); // the form refuses instant posts
  await page.locator(".login form button[type=submit]").click();
  await page.locator(".home-head h1").waitFor({ timeout: 30_000 });
  await page.locator(".nav .sync-idle").waitFor({ timeout: 60_000 });
}

try {
  const bob = await session("bob");
  const bobKbs = await bob.page.evaluate(async () => (await (await fetch("api/kbs")).json()).kbs.map((k) => `${k.name}:${k.can_save}`));
  check("a reader sees only their KB, without saving", JSON.stringify(bobKbs) === '["beta:false"]', bobKbs.join(","));
  check("...and only that KB is in the app", (await bob.page.locator(".kb-switch").count()) === 0 && (await bob.page.locator(".phone-bar strong, .home-head h1").first().innerText()).includes("beta"));
  const hidden = await bob.page.evaluate(async () => (await fetch("api/kbs/alpha/catalog")).status);
  check("another KB answers as if it did not exist", hidden === 404, `HTTP ${hidden}`);
  await bob.page.goto(BASE + "/#/settings");
  // Both of these wait: the app learns the role, and who may save, from the server's answer.
  const seen = (selector, options) => bob.page.locator(selector, options).first().waitFor({ timeout: 30_000 }).then(() => true, () => false);
  check("settings name the role", await seen(".badge", { hasText: "Read only" }));
  await bob.page.goto(BASE + "/#/ask");
  check("a reader cannot save answers", await seen(".save-toggle input:disabled"));

  const ann = await session("ann");
  const annKbs = await ann.page.evaluate(async () => (await (await fetch("api/kbs")).json()).kbs.map((k) => `${k.name}:${k.can_save}`));
  check("an admin sees every KB and may save", JSON.stringify(annKbs) === '["alpha:true","beta:true"]', annKbs.join(","));
  check("...and can switch between them", (await ann.page.locator(".kb-switch option").count()) === 2);

  gateway("users", "remove", "bob", "--file", users);
  await new Promise((r) => setTimeout(r, 2200)); // the gateway looks at the file every 2 s
  const after = await bob.page.evaluate(async () => (await fetch("api/kbs")).status);
  check("removing a user ends their session at once", after === 401, `HTTP ${after}`);
  const annStill = await ann.page.evaluate(async () => (await fetch("api/kbs")).status);
  check("...and nobody else's", annStill === 200);

  // Two tabs, one of them still waiting for its list of KBs when the other signs out.
  const settingsOf = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("agent2reader.settings.v1")));
  await ann.page.evaluate(() => {
    const key = "agent2reader.settings.v1", s = JSON.parse(localStorage.getItem(key));
    Object.assign(s.ask, { provider: "openai-compatible", baseUrl: "https://llm.example.org/v1", apiKey: "not-a-key", model: "m", sources: 5 });
    localStorage.setItem(key, JSON.stringify(s));
  });
  const second = await ann.context.newPage();
  let answer, asked;
  const held = new Promise((r) => (answer = r));
  const waiting = new Promise((r) => (asked = r));
  await second.route("**/api/kbs", async (route) => {
    const res = await route.fetch(); // the site answers while the session is good...
    asked();
    await held; // ...and the answer arrives after the sign-out
    await route.fulfill({ response: res }).catch(() => {});
  });
  await second.goto(BASE + "/");
  await waiting;
  await ann.page.goto(BASE + "/#/settings");
  ann.page.once("dialog", (d) => void d.accept());
  await ann.page.getByRole("button", { name: "Sign out", exact: true }).click();
  await ann.page.locator(".login form").waitFor({ timeout: 15_000 });
  answer();
  await second.locator(".login form").waitFor({ timeout: 15_000 });
  await second.waitForTimeout(500);
  const left = await settingsOf(second);
  check("signing out signs the other tab out, and its late KB list brings nothing back", left.connections.length === 0, `${left.connections.length} connections`);
  check("...nor does the device keep where questions went", left.ask.provider === "anthropic" && !left.ask.apiKey && !left.ask.baseUrl.includes("llm.example") && left.ask.sources === 5);
  await second.unroute("**/api/kbs");
  await signIn(second, "ann");
  await ann.page.bringToFront();
  await ann.page.waitForTimeout(500);
  const again = await second.evaluate(async () => (await fetch("api/kbs")).status);
  check("signing in again in one tab is not undone by the other", again === 200 && (await settingsOf(second)).connections.length === 2, `HTTP ${again}`);

  // A proxy in front answers 502 for the gateway: "could not ask" is not "has no sign-in".
  const line = await unpluggable(BASE);
  const tokenForm = (page) => page.locator(".add-conn").evaluateAll((forms) => forms.some((f) => !f.closest("details")));
  const visitor = await (await browser.newContext({ locale: "en-GB" })).newPage();
  line.fail(502, /\/(api|auth)\//); // the page itself still comes: nothing is on this device yet
  await visitor.goto(line.url + "/");
  await visitor.getByText("This site can't be reached right now").waitFor({ timeout: 15_000 });
  check("a first visit during a 502 is not asked for a gateway token", !(await tokenForm(visitor)));
  line.fail(0);
  await signIn(visitor, "ann"); // waits for the form: no reload, no click
  check("...and gets the sign-in form by itself once the site is back", true);
  await visitor.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 15_000 });
  line.fail(502);
  await visitor.goto(line.url + "/?again");
  await visitor.locator(".home-head h1").waitFor({ timeout: 20_000 });
  await visitor.goto(line.url + "/?again#/settings");
  const signOut = visitor.getByRole("button", { name: "Sign out", exact: true });
  await signOut.waitFor({ timeout: 10_000 });
  check("someone signed in finds Sign out during a 502", !(await tokenForm(visitor)));
  line.fail(0);
  await visitor.getByText("Signed in:").waitFor({ timeout: 20_000 });
  check("...and their account is back without a reload", (await visitor.locator(".settings .conn strong").first().innerText()) === "ann");
  line.fail(502);
  visitor.once("dialog", (d) => void d.accept());
  await signOut.click();
  await visitor.getByText("Sign-out is not finished").waitFor({ timeout: 15_000 });
  check("signing out during a 502 clears the device and says it is unfinished", (await settingsOf(visitor)).connections.length === 0);
  // A page in place of the site's answer, with a 200 or after a redirect, ends no session.
  const still = [];
  for (const status of [200, 302]) {
    line.fail(status, /\/auth\/logout/);
    const retry = visitor.getByRole("button", { name: "Try again now" });
    if (await retry.count()) await Promise.all([visitor.waitForRequest((r) => r.url().endsWith("/auth/logout")), retry.click()]);
    await visitor.waitForTimeout(700);
    const me = await visitor.evaluate(async () => (await fetch("auth/me")).status);
    still.push(`${status}: ${await visitor.getByText("Sign-out is not finished").count()} warning, HTTP ${me}`);
  }
  check("...a proxy's page is not taken for the end of the session", still.join() === "200: 1 warning, HTTP 200,302: 1 warning, HTTP 200", still.join("; "));
  line.fail(0);
  await visitor.getByRole("button", { name: "Try again now" }).click();
  await visitor.getByText("Sign-out is not finished").waitFor({ state: "detached", timeout: 15_000 });
  const ended = await visitor.evaluate(async () => (await fetch("auth/me")).status);
  check("...and the session ends once the site is back", ended === 401 && (await visitor.locator(".login form").count()) === 1, `HTTP ${ended}`);
  await line.close();
} catch (e) {
  check("run finished", false, e instanceof Error ? e.message.split("\n")[0] : String(e));
} finally {
  await browser.close();
  proc.kill();
  rmSync(work, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) console.log(log.split("\n").slice(-12).join("\n"));
process.exit(failed ? 1 : 0);
