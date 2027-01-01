// End-to-end check of: new since the last visit, highlights, the map's time filter and
// timeline, the path between two pages, and saving an Ask answer into the KB. Everything
// runs on a throwaway KB in a temporary folder and a fake OpenAI-compatible model on
// loopback; nothing real is read or written. Usage: npm run build && node dev/e2e-features.mjs
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const TOKEN = "features-token-features";
const PORT = 8795;
const LLM_PORT = 8796;
const BASE = `http://127.0.0.1:${PORT}`;

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

/** Read until `ok` holds, and return what was read last: an effect may follow the click by a moment. */
async function settled(read, ok, ms = 10_000) {
  const limit = Date.now() + ms;
  for (;;) {
    const value = await read();
    if (ok(value) || Date.now() > limit) return value;
    await new Promise((r) => setTimeout(r, 50));
  }
}

const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n`;

/** An agent2kb-layout KB: a chain of concepts, a hub that links everything, articles spread over months. */
function build(root) {
  const files = { "raw/.gitkeep": "", "outputs/.gitkeep": "" };
  const chain = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"];
  chain.forEach((name, i) => {
    const next = chain[i + 1] ? `[[${chain[i + 1]}]]` : "";
    files[`wiki/concepts/${name.toLowerCase()}.md`] = fm({ title: name, source_kind: "concept" }) + `${name} is a concept. ${next}\n`;
  });
  const hubLinks = [];
  for (let i = 0; i < 60; i++) {
    const age = i < 3 ? 2 : i < 10 ? 20 : 40 + i * 6; // a few recent, more over the past year
    const name = `Article ${String(i).padStart(2, "0")}`;
    hubLinks.push(`[[${name}]]`);
    files[`wiki/2026-${String(i).padStart(2, "0")}-article.md`] =
      fm({
        title: name, date: day(age), source_kind: "web",
        tags: i < 6 ? "[agents, caching]" : "[caching]",
        // Claude Code: often and lately (hot); NewTool: only lately (rising); OldLib: long ago (fading).
        entities: `[${[i < 8 || i === 55 ? "Claude Code" : "", i < 2 ? "NewTool" : "", i >= 50 ? "OldLib" : "", "Redis"].filter(Boolean).join(", ")}]`,
      }) +
      `This article explains the subject in some depth, with the passage worth keeping: caching trades memory for speed.\n\nSee [[Alpha]] and [[${name === "Article 00" ? "Epsilon" : "Hub"}]].\n`;
  }
  files["wiki/concepts/hub.md"] = fm({ title: "Hub", source_kind: "concept" }) + `Everything: [[Alpha]] [[Epsilon]] ${hubLinks.join(" ")}\n`;
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

/** A fake OpenAI-compatible endpoint: streams a fixed answer that cites source 1. */
function fakeModel() {
  const server = createServer((req, res) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" };
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      return res.end();
    }
    req.resume();
    req.on("end", () => {
      res.writeHead(200, { ...cors, "content-type": "text/event-stream" });
      for (const part of ["Caching trades ", "memory for speed [1]."]) {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: part } }] })}\n\n`);
      }
      res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\n`);
      res.end("data: [DONE]\n\n");
    });
  });
  return new Promise((r) => server.listen(LLM_PORT, "127.0.0.1", () => r(server)));
}

const work = mkdtempSync(join(tmpdir(), "reader-features-"));
const kb = join(work, "notes");
build(kb);
const llm = await fakeModel();
const gw = spawn("node", ["server/dist/gateway.mjs", "--listen", `127.0.0.1:${PORT}`, "--refresh", "0", "--save-answers", kb], {
  env: { ...process.env, READER_TOKEN: TOKEN },
  stdio: ["ignore", "ignore", "pipe"],
});
let log = "";
gw.stderr.on("data", (d) => (log += d));
for (let i = 0; i < 100; i++) {
  try {
    if ((await fetch(`${BASE}/api/health`)).ok) break;
  } catch {
    /* not up yet */
  }
  await new Promise((r) => setTimeout(r, 100));
}

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-GB" });
const page = await context.newPage();
const problems = [];
page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(e.message));

try {
  await page.goto(BASE + "/");
  await page.locator('.add-conn input[type="password"]').fill(TOKEN);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.locator(".home-head h1").waitFor();
  await page.locator(".nav .sync-idle").waitFor({ timeout: 60_000 });

  // ── new since the last visit ──
  check("first visit announces nothing as new", (await page.locator(".fresh-bar").count()) === 0);
  writeFileSync(join(kb, "wiki/2026-99-fresh.md"), fm({ title: "A fresh article", date: day(0), source_kind: "web" }) + "Brand new. [[Alpha]]\n");
  // End the visit an hour ago, as if the reader had closed the app.
  await page.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open("agent2reader");
    open.onsuccess = () => {
      const store = open.result.transaction("visits", "readwrite").objectStore("visits");
      const all = store.getAll();
      all.onsuccess = () => {
        for (const v of all.result) store.put({ ...v, lastActive: v.lastActive - 3_600_000 });
        store.transaction.oncomplete = resolve;
      };
    };
  }));
  await page.reload();
  await page.locator(".fresh-bar").waitFor({ timeout: 30_000 });
  check("the next visit shows the page that arrived in between", /1 new page since last visit/.test(await page.locator(".fresh-bar").innerText()));
  await page.getByRole("button", { name: "Show new pages" }).click();
  const freshRows = await settled(() => page.locator(".rows .row-title").allInnerTexts(), (rows) => rows.length === 1);
  check("the New tab lists it, marked", freshRows.length === 1 && freshRows[0].includes("A fresh article") && freshRows[0].includes("New"), freshRows.join(" | "));
  await page.getByRole("button", { name: "Mark all as seen" }).click();
  check("marking everything as seen clears the list", (await settled(() => page.locator(".fresh-bar").count(), (n) => n === 0)) === 0);

  // ── highlights ──
  const target = "wiki/2026-05-article.md";
  await page.goto(`${BASE}/#/p/${encodeURIComponent(target)}`);
  await page.locator(".prose p").first().waitFor();
  await page.evaluate(() => {
    const p = document.querySelector(".prose p");
    const text = p.firstChild;
    const at = text.data.indexOf("caching trades");
    const range = document.createRange();
    range.setStart(text, at);
    range.setEnd(text, at + "caching trades memory for speed".length);
    const sel = document.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  });
  await page.locator(".mark-pop .btn").waitFor();
  await page.locator(".mark-pop .btn").click();
  await page.locator(".mark-pop textarea").fill("the trade-off in one line");
  await page.locator(".mark-pop").getByRole("button", { name: "Save" }).click();
  const painted = await settled(() => page.locator("mark.hl").allInnerTexts(), (marks) => marks.length > 0);
  check("a selection becomes a highlight on the page", painted.join("") === "caching trades memory for speed", painted.join("|"));
  // The highlight was painted before its note was saved, and a reload at once would drop what is still being written.
  await settled(() => page.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open("agent2reader");
    open.onsuccess = () => {
      const all = open.result.transaction("marks").objectStore("marks").getAll();
      all.onsuccess = () => (open.result.close(), resolve(all.result.some((m) => m.note)));
    };
  })), (saved) => saved);
  await page.reload();
  await page.locator("mark.hl").first().waitFor();
  check("the highlight and its note survive a reload", (await page.locator(".mark-note").first().innerText()) === "the trade-off in one line");
  await page.goto(`${BASE}/#/marks`);
  check("My marks lists it with the note", (await settled(() => page.locator(".mark-list blockquote").count(), (n) => n > 0)) === 1 && (await page.locator(".mark-note").innerText()).includes("trade-off"));

  // ── map: time filter, timeline, path ──
  await page.goto(`${BASE}/#/map`);
  await page.locator(".map-time").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector(".map-progress"), null, { timeout: 60_000 });
  await page.locator(".map-time").getByRole("button", { name: "30 days" }).click();
  // The count is worked out after the filter is drawn: for a moment it is still the old one.
  const fewer = (text) => {
    const m = text.match(/Showing (\d+) \/ (\d+)/);
    return !!m && Number(m[1]) > 0 && Number(m[1]) < Number(m[2]);
  };
  const shown30 = await settled(() => page.locator(".map-time > .muted").innerText(), fewer);
  check("the last 30 days shows only recent pages", fewer(shown30), shown30);
  await page.locator(".map-time").getByRole("button", { name: /Timeline/ }).click();
  const first = await page.locator(".map-timeline b").innerText();
  const later = await settled(() => page.locator(".map-timeline b").innerText(), (month) => month !== first);
  check("the timeline plays month by month", first !== later, `${first} → ${later}`);
  await page.locator(".map-time").getByRole("button", { name: "All", exact: true }).click();

  const alpha = "wiki/concepts/alpha.md";
  const epsilon = "wiki/concepts/epsilon.md";
  await page.goto(`${BASE}/#/map?n=${encodeURIComponent(alpha)}`);
  await page.locator(".map-panel input[aria-label='Other page']").fill("Epsilon");
  await page.locator(".map-panel .map-find li a").first().click();
  await page.locator(".path-chain li").first().waitFor();
  const chain = await page.locator(".path-chain li").allInnerTexts();
  // Two routes avoid the hub: the five-step chain, and Article 00, which links both ends.
  check("the path between two pages avoids the hub", chain[0] === "Alpha" && chain.at(-1) === "Epsilon" && !chain.includes("Hub"), chain.join(" → "));
  check("the address holds both ends", page.url().includes(`to=${encodeURIComponent(epsilon)}`));

  // ── Ask, saved into the KB by default ──
  await page.goto(`${BASE}/#/settings`);
  await page.evaluate(({ port }) => {
    const key = "agent2reader.settings.v1";
    const s = JSON.parse(localStorage.getItem(key));
    s.ask = { ...s.ask, provider: "openai-compatible", baseUrl: `http://127.0.0.1:${port}/v1`, model: "fake-model", apiKey: "" };
    localStorage.setItem(key, JSON.stringify(s));
  }, { port: LLM_PORT });
  await page.goto(`${BASE}/#/ask`);
  await page.reload();
  await page.locator(".save-toggle input:not([disabled])").waitFor();
  check("saving is on by default when the gateway allows it", await page.locator(".save-toggle input").isChecked());
  await page.locator(".ask-form textarea").fill("What does caching trade?");
  await page.locator(".ask-form textarea").press("Enter");
  await page.locator(".save-line .muted").waitFor({ timeout: 30_000 });
  const savedPath = (await page.locator(".save-line a").innerText()).trim();
  check("the finished answer is saved into outputs/", /^outputs\/\d{8}-\d{6}-What-does-caching-trade\.md$/.test(savedPath), savedPath);
  const file = existsSync(join(kb, savedPath)) ? readFileSync(join(kb, savedPath), "utf8") : "";
  check("the file has agent2kb frontmatter, the answer and its sources", file.includes("source_kind: query_output") && file.includes("memory for speed [1].") && file.includes("## Sources"));

  // Ad hoc: untick, ask, nothing new is written.
  const before = readdirSync(join(kb, "outputs")).length;
  await page.locator(".save-toggle input").uncheck();
  await page.locator(".ask-form textarea").fill("Just checking something");
  await page.locator(".ask-form textarea").press("Enter");
  await page.locator(".turn").nth(1).locator(".save-line").waitFor({ timeout: 30_000 });
  await page.waitForTimeout(500);
  check("an ad-hoc question is not saved", readdirSync(join(kb, "outputs")).length === before);
  check("...but can still be added afterwards", (await settled(() => page.locator(".turn").nth(1).getByRole("button", { name: "Add to KB" }).count(), (n) => n > 0)) === 1);

  // ── insights: trends and the tool radar ──
  await page.goto(`${BASE}/#/insights`);
  await page.locator(".stat-row .stat").first().waitFor({ timeout: 30_000 });
  const tiles = await page.locator(".stat-value").allInnerTexts();
  check("trends: articles in the last 30 days", Number(tiles[0]) >= 10, tiles.join(" | "));
  const heatRows = await page.locator(".heat tbody th").allInnerTexts();
  check("trends: tag × month heat map, busiest tag first", heatRows[0] === "caching" && heatRows.includes("agents"), heatRows.join(","));
  check("trends: twelve monthly bars", (await page.locator(".bars .bar-col").count()) === 12);
  await page.getByLabel("Show numbers").check();
  check("trends: numbers can be shown in the cells", (await settled(() => page.locator(".heat.with-numbers").count(), (n) => n > 0)) === 1);
  await page.locator(".tabs a", { hasText: "Tool radar" }).click();
  await page.locator(".radar .ring").first().waitFor();
  const ringOf = async (name) => page.locator(".ring", { has: page.locator(".grow", { hasText: new RegExp(`^${name}$`) }) }).locator("h2").innerText();
  check("radar: a tool seen only lately is rising", (await ringOf("NewTool")).startsWith("Emerging"));
  check("radar: a tool mentioned often lately is hot", (await ringOf("Claude Code")).startsWith("Hot"));
  check("radar: a tool not seen for 90 days is fading", (await ringOf("OldLib")).startsWith("Fading"));
  await page.locator(".ring .grow", { hasText: /^Claude Code$/ }).click();
  await page.locator(".entity-name").waitFor();
  check("radar: a tool opens with the articles that mention it", (await settled(() => page.locator(".rows .row").count(), (n) => n === 9)) === 9);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/#/insights`);
  await page.locator(".heat").waitFor();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("insights fit a phone screen (the heat map scrolls inside itself)", overflow <= 0, `${overflow}px`);
  await page.setViewportSize({ width: 1280, height: 860 });

  check("no console errors", problems.length === 0, problems.slice(0, 3).join(" | "));
} catch (e) {
  check("run finished", false, e instanceof Error ? e.message.split("\n")[0] : String(e));
} finally {
  await browser.close();
  gw.kill();
  llm.close();
  rmSync(work, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) console.log(log.split("\n").slice(-15).join("\n"));
process.exit(failed ? 1 : 0);
