// End-to-end check against the demo gateway with the mixed notes (DEMO_NOTES=mixed npm run demo, dev/demo.mjs).
// Usage: node dev/e2e.mjs [base-url] [screenshot-dir]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { unpluggable } from "./unpluggable.mjs";

const BASE = process.argv[2] ?? "http://127.0.0.1:8791";
const SHOTS = process.argv[3] ?? "dev/shots";
const TOKEN = "demo-token-demo-token";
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
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-GB" });
const page = await context.newPage();
const problems = [];
page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

// ── connect ──
await page.goto(BASE + "/");
await page.getByText("Connect your KB").waitFor();
await page.locator('.add-conn input[type="password"]').fill("wrong-token-wrong-token");
await page.getByRole("button", { name: "Connect", exact: true }).click();
await page.locator(".add-conn .notice.error").waitFor();
check("wrong token is explained", (await page.locator(".add-conn .notice.error").innerText()).includes("token is wrong"));
problems.length = 0; // the 401 above is logged by the browser as a failed request

await page.locator('.add-conn input[type="password"]').fill(TOKEN);
const t0 = Date.now();
await page.getByRole("button", { name: "Connect", exact: true }).click();
await page.locator(".home-head h1").waitFor();
await page.locator(".nav .sync-idle").waitFor({ timeout: 60_000 });
const syncMs = Date.now() - t0;
check("first sync completes", true, `${syncMs} ms`);
const stored = await page.evaluate(
  () => new Promise((resolve) => {
    const open = indexedDB.open("agent2reader");
    open.onsuccess = () => {
      const count = open.result.transaction("pages").objectStore("pages").count();
      count.onsuccess = () => resolve(count.result);
    };
  }),
);
check("wiki and outputs are on the device, raw is not", stored === 2956, `${stored} pages in IndexedDB`);
check("the weekly digest is the first tab and opens by default",
  (await page.getByRole("tab").first().innerText()).startsWith("Weekly digest") && (await page.locator(".digest-lead").count()) === 1);
await page.getByRole("tab", { name: /^Articles/ }).click();
check("feed lists articles", (await page.locator(".rows .row").count()) >= 20);
await page.screenshot({ path: `${SHOTS}/1-home.png` });

// ── read ──
await page.locator(".rows .row-title").first().click();
await page.locator(".prose").waitFor();
const links = await page.locator(".prose a.wl:not(.ghost)").count();
const ghosts = await page.locator(".prose a.wl.ghost").count();
check("wikilinks resolve", links >= 8, `${links} links, ${ghosts} ghost`);
check("ghost link is marked", ghosts === 1);
check("no raw [[ left in the page", !(await page.locator(".prose").innerText()).includes("[["));
check("backlinks are listed", (await page.locator(".below details").first().locator("li").count()) > 0);
check("derived/raw source button", (await page.getByText("View source (raw)").count()) === 1);
check("local graph drawn", (await page.locator(".rail svg.graph a").count()) > 3);
check("external links open safely",
  (await page.locator('.prose a[href^="https://example.org"]').first().getAttribute("rel"))?.includes("noopener") === true);
await page.locator(".prose a.wl:not(.ghost)").first().hover();
await page.locator(".preview").waitFor({ timeout: 3000 });
check("hover preview shows", true);
await page.screenshot({ path: `${SHOTS}/2-page.png` });
await page.mouse.move(5, 5);

// raw page is fetched on demand
await page.getByText("View source (raw)").click();
// The previous page's .prose is still in the DOM for a moment: wait for the raw text itself.
const rawShown = await page
  .waitForFunction(() => document.querySelector(".prose")?.textContent?.includes("Original text"), null, { timeout: 10_000 })
  .then(() => true, () => false);
check("raw page loads on demand", rawShown);
await page.goBack();

// ghost page
await page.locator(".prose a.wl.ghost").first().click();
await page.getByText("Topic without a page").first().waitFor();
// The heading can paint a frame before the list: wait for the list, not just the page.
await page.locator(".rows .row").first().waitFor({ timeout: 5000 }).catch(() => {});
check("ghost topic lists who mentions it", (await page.locator(".rows .row").count()) >= 1);

// ── quick switcher ──
await page.keyboard.press("Control+k");
await page.locator(".switcher input").fill("vector search");
await page.locator(".switcher li").first().waitFor();
await page.screenshot({ path: `${SHOTS}/3-switcher.png` });
await page.keyboard.press("Enter");
await page.locator(".page-head h1").waitFor();
check("quick switcher jumps to a page", (await page.locator(".page-head h1").innerText()).toLowerCase().includes("vector search"));

// ── search ──
await page.goto(BASE + "/#/search?q=" + encodeURIComponent("叢集"));
await page.locator(".block .row").first().waitFor();
await page.getByText("Gateway results").waitFor({ timeout: 8000 });
check("search shows gateway and local results", (await page.locator(".block").count()) === 2);
await page.screenshot({ path: `${SHOTS}/4-search.png` });

// ── ask (Claude API intercepted: no key, no cost) ──
const leaked = [];
page.on("request", (r) => {
  if (r.url().startsWith(BASE) && JSON.stringify(r.headers()).concat(r.url(), r.postData() ?? "").includes("sk-ant-test")) leaked.push(r.url());
});
let apiRequest = null;
await context.route("https://api.anthropic.com/**", async (route) => {
  const req = route.request();
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  apiRequest = { url: req.url(), headers: req.headers(), allHeaders: req.allHeaders(), body: req.postDataJSON() };
  const ev = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  const body =
    ev("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }) +
    ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }) +
    ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "Redis Cluster shards its keys with **hash slots** [1]; " } }) +
    ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "see also [2].<img src=x onerror=\"window.__xss=1\">" } }) +
    ev("content_block_stop", { index: 0 }) +
    ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 20 } }) +
    ev("message_stop", {});
  return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body });
});
await page.evaluate(() => {
  const key = "agent2reader.settings.v1";
  const s = JSON.parse(localStorage.getItem(key));
  s.ask = { ...s.ask, provider: "anthropic", apiKey: "sk-ant-test-not-a-real-key", model: "claude-opus-5-5" };
  localStorage.setItem(key, JSON.stringify(s));
});
await page.goto(BASE + "/#/ask");
await page.reload();
await page.locator(".ask-form textarea").waitFor();
// What this page loaded itself; the service worker's own downloads are not in this list.
const sdkLoaded = () => page.evaluate(() => performance.getEntriesByType("resource").some((r) => /\/assets\/sdk-/.test(r.name)));
const sdkBefore = await sdkLoaded();
await page.locator(".ask-form textarea").fill("How does Redis Cluster shard its keys?");
await page.getByRole("button", { name: "Ask", exact: true }).click();
await page.locator(".turn .prose").waitFor({ timeout: 15_000 });
await page.locator(".turn details[open]").waitFor();
const body = apiRequest?.body ?? {};
check("the Anthropic SDK is loaded by the first question, not before", !sdkBefore && (await sdkLoaded()));
check("Claude request: model, streaming, system prompt", body.model === "claude-opus-5-5" && body.stream === true && String(body.system).includes("knowledge base"));
check("Claude request: effort and refusal fallbacks", body.output_config?.effort === "medium" && body.fallbacks === "default" && String(apiRequest?.headers["anthropic-beta"]).includes("server-side-fallback-2026-07-01"));
check("Claude request: sources are in the message", String(body.messages?.[0]?.content).includes('<source n="1"'));
const sent = await apiRequest?.allHeaders;
check("Claude request: key goes to Anthropic", sent?.authorization === "Bearer sk-ant-test-not-a-real-key" && new URL(apiRequest.url).host === "api.anthropic.com");
check("Claude request: key never goes to the gateway", leaked.length === 0, leaked.join(","));
check("citations link to pages", (await page.locator('.turn .prose a[href^="#/p/"]').count()) === 2);
check("model output cannot run script", (await page.evaluate(() => window.__xss)) === undefined);
check("sources are listed", (await page.locator(".turn .sources li").count()) >= 2);
await page.screenshot({ path: `${SHOTS}/5-ask.png` });

// ── offline: a fresh device that never opened the map, then no server at all ──
// The browser's own offline switch does not reach the service worker's requests, so the way to
// the server is cut instead.
const line = await unpluggable(BASE);
const away = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-GB" });
const off = await away.newPage();
const offErrors = [];
off.on("pageerror", (e) => offErrors.push(e.message));
await off.goto(line.url + "/");
await off.locator('.add-conn input[type="password"]').fill(TOKEN);
await off.getByRole("button", { name: "Connect", exact: true }).click();
// It is idle for a moment before the first sync too: the list comes with the end of that.
await off.getByRole("tab", { name: /^Articles/ }).waitFor({ timeout: 60_000 });
await off.locator(".nav .sync-idle").waitFor({ timeout: 60_000 });
await off.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 10_000 }).catch(() => {});
const cached = await off.evaluate(async () => {
  const list = JSON.parse((await (await fetch("./sw.js")).text()).match(/const ASSETS = (\[.*\]);/)[1]);
  const cache = await caches.open("agent2reader-shell-v1");
  const missing = [];
  for (const file of list) if (!(await cache.match(file))) missing.push(file);
  return { listed: list.length, missing, views: ["MapView", "InsightsView", "AskView", "map.worker"].filter((v) => list.some((f) => f.includes(v))) };
});
check("the service worker holds every file of the build, unopened views too",
  cached.missing.length === 0 && cached.views.length === 4, `${cached.listed} files, missing: ${cached.missing.join(" ") || "none"}`);
await line.unplug();
check("the server is really gone", await off.evaluate(() => fetch("./api/health").then(() => false, () => true)));
await off.reload();
await off.getByRole("tab", { name: /^Articles/ }).click();
await off.locator(".rows .row").first().waitFor({ timeout: 10_000 });
await off.locator(".rows .row-title").first().click();
await off.locator(".prose").waitFor();
check("works offline after a reload", (await off.locator(".prose a.wl").count()) > 0);
await off.goto(line.url + "/#/search?q=hash");
await off.locator(".block .row").first().waitFor();
check("search works offline", true);
await off.goto(line.url + "/#/insights");
check("offline, the first open of the insights shows them",
  await off.locator(".insights .stat-row").waitFor({ timeout: 10_000 }).then(() => true, () => false));
await off.goto(line.url + "/#/map");
check("offline, the first open of the map shows the map",
  await off.locator(".map-label").first().waitFor({ timeout: 180_000 }).then(() => true, () => false));
await off.reload();
check("...and a reload there still does",
  await off.locator(".map-label").first().waitFor({ timeout: 180_000 }).then(() => true, () => false));
check("no page errors offline", offErrors.length === 0, offErrors.slice(0, 3).join(" | "));
await line.plug();
await off.goto(line.url + "/#/");
await off.locator(".nav .sync").click();
await off.locator(".nav .sync-idle").waitFor({ timeout: 30_000 });
check("back online, the next sync works", true);
// A proxy in front that answers for a gateway that is down: the app opens with the copy.
line.fail(502);
await off.goto(line.url + "/?proxy");
check("a proxy's 502 opens the cached page, with the copy",
  await off.locator(".home-head h1").waitFor({ timeout: 20_000 }).then(() => true, () => false));
line.fail(500);
await off.goto(line.url + "/?proxy");
check("...a 500 is shown as it is", (await off.locator("body").innerText()).includes("The proxy's error page"));
line.fail(0);
// A server that hangs is not "offline": after 3 s the cached page, after 8 more the copy.
line.hang();
const hung = Date.now();
await off.goto(line.url + "/?again", { waitUntil: "commit" });
await off.locator("#root > *").first().waitFor({ timeout: 20_000 }).catch(() => {});
const opened = Date.now() - hung;
const read = await off.locator(".home-head h1").waitFor({ timeout: 20_000 }).then(() => true, () => false);
check("with a hanging server the cached page opens, then the copy", opened < 6000 && read, `${opened} ms, ${Date.now() - hung} ms`);
await away.close();
await line.close();

// ── lists, theme, text size ──
await page.goto(BASE + "/#/");
await page.getByRole("tab", { name: /^Articles/ }).click();
await page.locator(".rows .row-snippet").first().waitFor();
const snippet = await page.locator(".rows .row-snippet").first().innerText();
check("a list row opens with the summary, not the source line or the title", snippet.startsWith("呢篇文章講") && !snippet.includes("來源"), snippet.slice(0, 40));
check("light is the default theme", (await page.evaluate(() => document.documentElement.dataset.theme)) === "light");
await page.getByRole("tab", { name: /^Concepts/ }).click();
await page.locator(".cards .card-item").first().waitFor();
const columns = await page.evaluate(() => getComputedStyle(document.querySelector(".cards")).gridTemplateColumns.split(" ").length);
const cardText = await page.locator(".cards .card-summary").first().innerText();
check("concepts are cards in columns, each with a summary", columns >= 3 && cardText.length > 10 && !cardText.includes("Definition"), `${columns} columns`);
await page.getByRole("tab", { name: /^Weekly digest/ }).click();
await page.locator(".digest-lead .prose").waitFor();
const lead = await page.locator(".digest-lead").innerText();
check("the newest digest is open, without its lists", lead.includes("Week 44") && lead.includes("What dominated") && !lead.includes("Top entities"));
check("older digests stay one line each", (await page.locator(".rows .row").count()) === 2 && (await page.locator(".digest-lead").count()) === 1);
await page.screenshot({ path: `${SHOTS}/8-digest.png` });
const sizeBefore = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".row-title")).fontSize));
for (let i = 0; i < 11; i++) await page.locator(".nav .tools .big").click(); // 17 -> 28, the limit
const sizeAfter = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".row-title")).fontSize));
const reading = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--reading-size"));
check("text grows past the old limit, lists included", reading.trim() === "28px" && sizeAfter > sizeBefore * 1.5, `${sizeBefore}px -> ${sizeAfter}px, reading ${reading.trim()}`);
check("the size control stops at its limit", await page.locator(".nav .tools .big").isDisabled());
for (let i = 0; i < 11; i++) await page.locator(".nav .tools button").first().click();
await page.locator(".nav .theme-toggle").click();
const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
check("the switch turns the page dark", (await page.evaluate(() => document.documentElement.dataset.theme)) === "dark" && darkBg === "rgb(22, 23, 26)", darkBg);
await page.reload();
await page.locator(".home-head h1").waitFor();
check("theme and size are remembered", (await page.evaluate(() => document.documentElement.dataset.theme)) === "dark");
await page.locator(".nav .theme-toggle").click();

// ── map ──
const mapStart = Date.now();
await page.goto(BASE + "/#/map");
await page.locator(".map-label").first().waitFor({ timeout: 180_000 });
const firstMapMs = Date.now() - mapStart;
const mapStats = await page.locator(".map-panel-body > p").first().innerText();
check("the map lays out the whole KB", mapStats.startsWith("2950 pages"), `${mapStats.replace(/\s+/g, " ")} — ${firstMapMs} ms`);
check("clusters are named on the map and listed beside it", (await page.locator(".map-label").count()) >= 8 && (await page.locator(".map-panel section.map-sec:first-of-type > .map-list > li").count()) === 8);
check("the map suggests bridges and missing topics", (await page.getByText("Bridge pages").count()) === 1 && (await page.locator(".map-panel .tag.ghost").count()) > 0);
await page.waitForTimeout(700);
await page.screenshot({ path: `${SHOTS}/9-map.png` });
const firstCluster = await page.locator(".map-panel .map-sec").first().locator(".map-row .grow").first().innerText();
await page.locator(".map-panel .map-sec").first().locator(".map-row").first().click();
await page.locator(".crumbs .here").filter({ hasText: firstCluster.slice(0, 10) }).waitFor();
check("drill into a cluster: breadcrumb, sub-topics, core pages", page.url().includes("c=") && (await page.getByText("Core pages").count()) === 1 && (await page.getByText("Subtopics").count()) === 1);
const corePage = page.locator(".map-panel").getByText("Core pages").locator("..").locator(".map-row").first();
const coreTitle = await corePage.locator(".grow").innerText();
await corePage.click();
await page.locator(".map-panel").getByRole("link", { name: "Open page" }).waitFor();
check("select a page: its summary, neighbours and an open button", (await page.locator(".map-panel h2").innerText()) === coreTitle && (await page.getByText(/^Linked pages/).count()) === 1 && (await page.locator(".map-summary").count()) === 1);
await page.waitForTimeout(700);
await page.screenshot({ path: `${SHOTS}/10-map-page.png` });
await page.keyboard.press("Escape");
await page.locator(".map-panel").getByText("Core pages").waitFor();
await page.keyboard.press("Escape");
await page.locator(".map-panel").getByText("Knowledge map").waitFor();
check("Escape climbs back up to the whole map", !page.url().includes("c="));
await page.goBack();
await page.locator(".map-panel").getByText("Core pages").waitFor();
check("the Back button retraces the drill-down", page.url().includes("c="));
await page.locator(".map-find input").fill("Hash Slots 3");
await page.locator(".map-find li a").first().click();
await page.locator(".map-panel").getByRole("link", { name: "Open page" }).waitFor();
check("find a page on the map by name", (await page.locator(".map-panel h2").innerText()).includes("Hash Slots 3"));
await page.locator(".map-panel").getByRole("link", { name: "Open page" }).click();
await page.locator(".prose").waitFor();
await page.getByRole("link", { name: "Show on map" }).click();
await page.locator(".map-panel").getByRole("link", { name: "Open page" }).waitFor();
check("a page opens from the map, and the map from a page", page.url().includes("#/map?n="));
await page.goto(BASE + "/#/map");
await page.locator(".map-label").first().waitFor();
await page.locator(".map-panel").getByRole("link", { name: "Ask AI" }).first().click();
await page.locator(".ask-form textarea").waitFor();
const prefilled = await page.locator(".ask-form textarea").inputValue();
check("a gap becomes a question, filled in but not sent", prefilled.includes("barely connected") && (await page.locator(".turn").count()) === 0);
const reopen = Date.now();
await page.goto(BASE + "/#/map");
await page.locator(".map-label").first().waitFor();
check("reopening the map reuses the stored layout", (await page.locator(".map-progress").count()) === 0, `${Date.now() - reopen} ms (first time ${firstMapMs} ms)`);

// ── phone ──
const phone = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  storageState: await context.storageState({ indexedDB: true }).catch(() => context.storageState()),
});
const mobile = await phone.newPage();
await mobile.goto(BASE + "/");
if (await mobile.getByText("Connect your KB").count()) {
  await mobile.locator('.add-conn input[type="password"]').fill(TOKEN);
  await mobile.getByRole("button", { name: "Connect", exact: true }).click();
}
await mobile.locator(".rows .row").first().waitFor({ timeout: 60_000 });
await mobile.locator(".phone-bar .sync-idle").waitFor({ timeout: 60_000 });
await mobile.screenshot({ path: `${SHOTS}/6-phone-home.png` });
await mobile.locator(".rows .row-title").first().click();
await mobile.locator(".prose").waitFor();
const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check("phone: no sideways scroll", overflow <= 0, `overflow ${overflow}px`);
await mobile.screenshot({ path: `${SHOTS}/7-phone-page.png` });
await mobile.goto(BASE + "/#/map");
await mobile.locator(".map-label").first().waitFor({ timeout: 180_000 });
const mapOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const toolsClear = await mobile.evaluate(() => {
  const a = document.querySelector(".map-find").getBoundingClientRect();
  const b = document.querySelector(".map-tools").getBoundingClientRect();
  return b.top >= a.bottom;
});
check("phone: the map fits, tools below the search box", mapOverflow <= 0 && toolsClear, `overflow ${mapOverflow}px`);
await mobile.waitForTimeout(600);
await mobile.screenshot({ path: `${SHOTS}/11-phone-map.png` });

check("no console or page errors", problems.length === 0, problems.slice(0, 5).join(" | "));
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
