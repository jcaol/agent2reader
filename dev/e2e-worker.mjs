// Browser check of the Worker front: login, rate limit, KB switching, logout.
// Local:    node dev/e2e-worker.mjs http://localhost:8799 <shots-dir>      (wrangler dev + demo gateway with the mixed notes)
// Deployed: AGENT2READER_USER=.. AGENT2READER_PASSWORD=.. node dev/e2e-worker.mjs https://<worker-url> <shots-dir> --login-only
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const BASE = process.argv[2] ?? "http://localhost:8799";
const SHOTS = process.argv[3] ?? "dev/shots";
const loginOnly = process.argv.includes("--login-only");
// --real: a deployed site in front of real KBs. Reports counts only: no titles, no screenshots.
const real = process.argv.includes("--real");
// KB_READER_*: these from when the app was called kb-reader.
const USER = process.env.AGENT2READER_USER ?? process.env.KB_READER_USER ?? "reader";
const PASSWORD = process.env.AGENT2READER_PASSWORD ?? process.env.KB_READER_PASSWORD ?? "demo-password-123";
mkdirSync(SHOTS, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox"],
});
const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-GB" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

// ── nothing without a login ──
const anon = await context.request.get(BASE + "/api/kbs");
check("API refuses a visitor who is not signed in", anon.status() === 401, `HTTP ${anon.status()}`);
const shell = await context.request.get(BASE + "/");
check("shell is served with a CSP and noindex", (shell.headers()["content-security-policy"] ?? "").includes("script-src 'self'") && (shell.headers()["x-robots-tag"] ?? "").includes("noindex"));

await page.goto(BASE + "/");
await page.locator(".login form").waitFor();
check("a visitor sees only the login form", (await page.locator(".nav").count()) === 0);
if (!real) await page.screenshot({ path: `${SHOTS}/w1-login.png` });

// ── wrong password ──
await page.locator('.login input[autocomplete="username"]').fill(USER);
await page.locator('.login input[type="password"]').fill("definitely-not-the-password");
await page.getByRole("button", { name: "Sign in", exact: true }).click();
await page.locator(".login .notice.error").waitFor({ timeout: 15_000 });
check("wrong password is refused with a plain message", (await page.locator(".login .notice.error").innerText()).includes("Wrong username or password"));
check("no session cookie after a failed login", (await context.cookies()).every((c) => !c.name.includes("kbr")));

// ── right password ──
await page.locator('.login input[type="password"]').fill(PASSWORD);
await page.getByRole("button", { name: "Sign in", exact: true }).click();
await page.locator(".login").waitFor({ state: "detached", timeout: 20_000 });
const cookie = (await context.cookies()).find((c) => c.name.includes("kbr"));
check("signed in: cookie is HttpOnly, Secure, SameSite=Lax", !!cookie && cookie.httpOnly && cookie.secure && cookie.sameSite === "Lax");
check("page script cannot read the session", !(await page.evaluate(() => document.cookie)).includes("kbr"));

if (real) {
  const t0 = Date.now();
  await page.locator(".home-head h1").waitFor({ timeout: 180_000 });
  await page.locator(".nav .sync-idle").waitFor({ timeout: 300_000 });
  const kbCount = await page.locator(".kb-switch option").count();
  check("KBs connect after login", kbCount >= 1, `${kbCount || 1} KB(s), first sync ${Math.round((Date.now() - t0) / 1000)} s`);
  const stored = await page.evaluate(
    () => new Promise((resolve) => {
      const open = indexedDB.open("agent2reader");
      open.onsuccess = () => {
        const count = open.result.transaction("pages").objectStore("pages").count();
        count.onsuccess = () => resolve(count.result);
      };
    }),
  );
  check("pages are on the device", stored > 0, `${stored} pages`);
  check("the gateway token never reaches the browser", !/Bearer|token":"[0-9a-f]{20}/.test(await page.evaluate(() => JSON.stringify(localStorage))));
  const rows = await page.locator(".rows .row").count();
  check("the feed lists articles", rows > 0, `${rows} rows shown`);
  await page.locator(".rows .row-title").first().click();
  await page.locator(".prose").waitFor({ timeout: 30_000 });
  const links = await page.locator(".prose a.wl").count();
  check("a page renders with wikilinks", links > 0, `${links} wikilinks`);
  check("light theme by default", (await page.evaluate(() => document.documentElement.dataset.theme)) === "light");
  await page.goto(BASE + "/#/");
  await page.locator(".rows .row").first().waitFor();
  const snippets = await page.locator(".rows .row-snippet").allInnerTexts();
  check("list rows show summaries", snippets.length > 0 && snippets.every((t) => t.length > 10 && !t.startsWith(">")), `${snippets.length} rows with a summary`);
  const mapStart = Date.now();
  await page.goto(BASE + "/#/map");
  await page.locator(".map-label").first().waitFor({ timeout: 240_000 });
  const stats = (await page.locator(".map-panel-body > p").first().innerText()).replace(/\s+/g, " ");
  check("the map draws under the site's content policy", /^[\d,]+ pages/.test(stats), `${stats}, ${Math.round((Date.now() - mapStart) / 1000)} s`);
  await page.locator(".map-label").first().click();
  await page.locator(".map-panel").getByText("Core pages").waitFor({ timeout: 30_000 });
  check("drill-down works on the deployed site", page.url().includes("c="));
  page.once("dialog", (d) => d.accept());
  await page.goto(BASE + "/#/settings");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.locator(".login form").waitFor();
  check("logout returns to the login form", (await context.request.get(BASE + "/api/kbs")).status() === 401);
} else if (loginOnly) {
  // Deployed without a gateway: the app must say so, not break.
  await page.locator(".waiting").waitFor({ timeout: 20_000 });
  const text = await page.locator(".waiting").innerText();
  check("without a gateway the app explains itself", text.includes("gateway"), text.replace(/\s+/g, " ").slice(0, 80));
  await page.screenshot({ path: `${SHOTS}/w2-no-gateway.png` });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.locator(".login form").waitFor();
  check("logout returns to the login form", true);
} else {
  await page.locator(".home-head h1").waitFor({ timeout: 30_000 });
  await page.locator(".nav .sync-idle").waitFor({ timeout: 60_000 });
  check("after login the KBs connect by themselves (no address, no token)", (await page.locator(".kb-switch option").count()) === 2);
  check("the gateway token never reaches the browser", !(await page.evaluate(() => JSON.stringify(localStorage))).includes("demo-token"));
  await page.screenshot({ path: `${SHOTS}/w2-home.png` });

  await page.locator(".rows .row-title").first().click();
  await page.locator(".prose").waitFor();
  check("pages read through the proxy", (await page.locator(".prose a.wl").count()) > 0);
  await page.goto(BASE + "/#/p/" + encodeURIComponent("wiki/20261128-Vector-Search-notes-0307.md")); // demo_folder.py's page with files
  const picture = page.locator(".prose .wl-file.shown img");
  await picture.first().waitFor({ timeout: 20_000 }).catch(() => undefined);
  check("a picture of the KB is drawn through the proxy", (await picture.count()) === 1 && (await picture.evaluate((img) => img.decode().then(() => img.naturalWidth))) === 640);

  await page.locator(".kb-switch").selectOption({ label: "work" });
  await page.locator(".nav .sync-idle").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => document.querySelector(".home-head p")?.textContent?.includes("12 articles"), null, { timeout: 20_000 });
  check("switching KB shows the other KB", true);

  await page.goto(BASE + "/#/search?q=" + encodeURIComponent("叢集"));
  await page.getByText("Gateway results").waitFor({ timeout: 10_000 });
  check("gateway search works through the proxy", true);

  // A cross-site page cannot use the session for a POST.
  const csrf = await context.request.post(BASE + "/api/kbs/notes/pages", {
    headers: { origin: "https://evil.example.org", "content-type": "application/json" },
    data: { paths: ["wiki/index.md"] },
  });
  check("cross-site POST with the cookie is refused", csrf.status() === 403, `HTTP ${csrf.status()}`);

  // ── logout clears the device ──
  await page.goto(BASE + "/#/settings");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.locator(".login form").waitFor();
  const left = await page.evaluate(
    () => new Promise((resolve) => {
      const open = indexedDB.open("agent2reader");
      open.onsuccess = () => {
        const count = open.result.transaction("pages").objectStore("pages").count();
        count.onsuccess = () => resolve(count.result);
      };
    }),
  );
  check("logout removes the copy from the device", left === 0, `${left} pages left`);
  check("after logout the API refuses again", (await context.request.get(BASE + "/api/kbs")).status() === 401);
}

// ── rate limit: a burst of guesses is cut off ──
if (!loginOnly && !real) {
  const fresh = await browser.newContext();
  const t = (await (await fresh.request.get(BASE + "/auth/challenge")).json()).t;
  await new Promise((r) => setTimeout(r, 1400));
  const codes = [];
  for (let i = 0; i < 8; i++) {
    const res = await fresh.request.post(BASE + "/auth/login", {
      headers: { origin: BASE, "content-type": "application/json" },
      data: { username: USER, password: `guess-${i}`, website: "", t },
    });
    codes.push(res.status());
  }
  check("a burst of password guesses hits the rate limit", codes.includes(429) && !codes.includes(200), codes.join(","));
  await fresh.close();
}

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
