// A reload keeps the reader where they were: the home tab, the rows a list showed and the
// scroll position, on the feed and on a page. Against the demo gateway with the mixed notes
// (DEMO_NOTES=mixed npm run demo).
// Usage: node dev/e2e-place.mjs [base-url]
import { chromium } from "playwright-core";

const BASE = process.argv[2] ?? "http://127.0.0.1:8791";
const TOKEN = "demo-token-demo-token";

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
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-GB" });
const page = await context.newPage();
const problems = [];
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
const near = (a, b) => Math.abs(a - b) <= 4;
// Scroll the way a reader does, so the app sees scroll events
async function scrollTo(y) {
  await page.evaluate((to) => window.scrollTo(0, to), y);
  await page.waitForTimeout(300);
}
async function reload() {
  await page.reload();
  await page.locator(".nav .sync").first().waitFor();
  await page.waitForTimeout(2500); // the copy on the device is read, the view drawn and restored
}

await page.goto(BASE + "/");
await page.locator('.add-conn input[type="password"]').fill(TOKEN);
await page.getByRole("button", { name: "Connect", exact: true }).click();
await page.locator(".home-head h1").waitFor();
await page.locator(".nav .sync-idle").waitFor({ timeout: 120_000 });

// ── a home tab ──
await page.getByRole("tab", { name: /^Concepts/ }).click();
check("the tab is in the address", (await page.evaluate(() => location.hash)) === "#/?tab=concepts");
const before = await page.evaluate(() => history.length);
await page.getByRole("tab", { name: /^Articles/ }).click();
await page.getByRole("tab", { name: /^Concepts/ }).click();
check("switching tabs adds no history entries", (await page.evaluate(() => history.length)) === before);
await scrollTo(1500);
await reload();
check("a reload keeps the tab", (await page.getByRole("tab", { selected: true }).innerText()).startsWith("Concepts"));
check("a reload keeps the scroll position on the tab", near(await scrollY(), 1500), `y=${await scrollY()}`);

// ── deep in a long list ("Show more") ──
await page.getByRole("tab", { name: /^Articles/ }).click();
await page.getByRole("button", { name: /^Show more/ }).click();
await page.getByRole("button", { name: /^Show more/ }).click();
const rows = await page.locator(".rows .row").count();
const deep = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight - 300);
await scrollTo(deep);
await reload();
check("a reload shows as many rows", (await page.locator(".rows .row").count()) === rows, `${rows} rows`);
check("a reload keeps a deep scroll position", near(await scrollY(), deep), `y=${await scrollY()} want ${deep}`);

// ── a page ──
const link = page.locator(".rows .row a").first();
const title = (await link.innerText()).trim();
await link.click();
await page.locator(".page-view, article").first().waitFor();
const pageHash = await page.evaluate(() => location.hash);
const tall = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
const y = Math.min(600, Math.max(0, tall - 10));
await scrollTo(y);
await reload();
check("a reload stays on the page", (await page.evaluate(() => location.hash)) === pageHash, pageHash);
check("the page is shown", (await page.locator("main").innerText()).includes(title.slice(0, 20)));
check("a reload keeps the scroll position on the page", near(await scrollY(), y), `y=${await scrollY()} want ${y}`);

// ── a new view still starts at the top ──
await page.goto(BASE + "/#/search");
await page.waitForTimeout(800);
check("a new view starts at the top", (await scrollY()) === 0);

check("no page errors", problems.length === 0, problems.join("; "));
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
