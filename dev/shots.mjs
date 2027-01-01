// The README's screenshots, taken from the English demo into docs/assets/. Run after a change
// to the interface or to dev/demo_english.py, look at every picture, and commit them:
//   npm run build && node dev/shots.mjs [out-dir]
//
// Starts its own gateway on a fresh copy of the demo KB. Nothing leaves the machine: the
// answer on the Ask screen is written below and stands in for the provider's.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { LANGS } from "../src/lib/i18n.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.argv[2] ?? join(ROOT, "docs/assets");
const PORT = process.env.SHOTS_PORT ?? "8794";
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = "demo-token-demo-token"; // dev/demo.mjs: fixed and public
// The heights below, here and in SHOTS, are such that no line of text is cut at the lower edge.
const DESKTOP = { viewport: { width: 1280, height: 780 }, deviceScaleFactor: 1.5 };
// Four pictures stand two by two in the README, about 410 pixels wide each. A whole window would be
// unreadable there, so they show a part of it, beside the menu, at a size that keeps the text legible.
const PART = { width: 680, height: 500 };
// This one shows one thing, and is no taller than that thing.
const SHORT = { width: 680, height: 350 };
const PHONE = { viewport: { width: 390, height: 596 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
mkdirSync(OUT, { recursive: true });

const data = mkdtempSync(join(tmpdir(), "reader-shots-"));
const demo = spawn(process.execPath, [join(ROOT, "dev/demo.mjs")], {
  env: { ...process.env, DEMO_NOTES: "english", DEMO_PORT: PORT, DEMO_DIR: data }, stdio: ["ignore", "ignore", "pipe"],
});
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit(130));
process.on("exit", () => {
  demo.kill("SIGTERM");
  rmSync(data, { recursive: true, force: true });
});
let log = "";
demo.stderr.on("data", (d) => (log += d));
for (let i = 0; !log.includes("KB 'notes': ") || !/KB 'notes': \d+ pages/.test(log); i++) {
  if (demo.exitCode !== null || i > 300) throw new Error(`the demo did not start:\n${log}`);
  await new Promise((r) => setTimeout(r, 100));
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--hide-scrollbars", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost"],
});

const FOCUS = "Reranking";
const QUESTION = "How much context is too much?";
/** The canned answer, citing the pages the app really sent: `at` gives a page's number by its title. */
const answer = (at) => `**When the extra pages no longer answer the question.**

- Eight good pages gave better answers than forty mediocre ones. The extra pages were not ignored: they were quoted ${at("How much context is too much")}.
- To find a page that is missing, follow the links of a good one: that worked more often than a second search ${at("Links are the cheapest index")}.
- With a number on each claim, wrong answers became quick to spot ${at("An answer without a citation is a draft")}.

The notes do not name a limit in words or tokens.`;

const missing = [];
/** Stands in for Anthropic's API: a stream with the answer above. */
async function fakeProvider(context) {
  await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  await context.route("https://api.anthropic.com/**", (route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const sent = String(req.postDataJSON().messages.at(-1).content);
    const at = (title) => {
      const n = sent.match(new RegExp(`<source n="(\\d+)"[^>]*title="${title}"`))?.[1];
      if (!n) missing.push(`${title} (sent: ${[...sent.matchAll(/title="([^"]*)"/g)].map((m) => m[1]).join(", ")})`);
      return `[${n ?? "?"}]`;
    };
    const ev = (type, fields) => `event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`;
    return route.fulfill({
      status: 200, headers: { ...cors, "content-type": "text/event-stream" },
      body: ev("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }) +
        ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }) +
        ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: answer(at) } }) +
        ev("content_block_stop", { index: 0 }) +
        ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 20 } }) +
        ev("message_stop", {}),
    });
  });
}

/** A browser that is connected, in English, with the KB copied; `theme` is light or dark. */
async function open(device, theme) {
  const context = await browser.newContext({ ...device, locale: "en-GB" });
  await fakeProvider(context);
  const page = await context.newPage();
  await page.goto(BASE + "/");
  await page.locator('.add-conn input[type="password"]').fill(TOKEN);
  await page.locator(".add-conn button[type=submit]").click();
  await page.locator(".home-head h1").waitFor();
  await page.locator(".sync-idle").first().waitFor({ state: "attached", timeout: 60_000 });
  await page.evaluate((chosen) => {
    const key = "agent2reader.settings.v1";
    const s = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...s, theme: chosen, ask: { ...s.ask, apiKey: "sk-ant-demo-not-a-real-key" } }));
  }, theme);
  await page.reload();
  await page.locator(".home-head h1").waitFor();
  // The build's version would date every picture.
  await page.addStyleTag({ content: ".app-version { visibility: hidden }" });
  return page;
}

/**
 * WebP straight from the browser: about a third of a PNG's size, sharp text, no metadata.
 * `part` is the element a picture of `size` starts at, `above` pixels higher; without it, the window.
 */
async function shoot(page, name, part, size = PART, above = part === ".map-stage" ? 0 : 20) {
  await page.mouse.move(2, 2);
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(900); // fonts, the map's labels, transitions
  const cdp = await page.context().newCDPSession(page);
  // Without a clip the picture comes in CSS pixels, half as sharp as the page.
  const clip = await page.evaluate(() => ({ x: scrollX, y: scrollY, width: innerWidth, height: innerHeight, scale: devicePixelRatio }));
  if (part) {
    const main = await page.locator(".main").boundingBox();
    const at = await page.locator(part).first().boundingBox();
    Object.assign(clip, size, { x: clip.x + main.x, y: clip.y + Math.max(0, at.y - above) });
  }
  await save(cdp, name, clip);
}

async function save(cdp, name, clip) {
  const { data: image } = await cdp.send("Page.captureScreenshot", { format: "webp", quality: 82, clip });
  const file = join(OUT, `${name}.webp`);
  writeFileSync(file, Buffer.from(image, "base64"));
  console.log(`${file}  ${Math.round(statSync(file).size / 1024)} KB`);
}

const FEATURE = "Compile first, retrieve second";
async function openFeature(page) {
  await feed(page);
  await page.locator(".rows .row-title", { hasText: FEATURE }).first().click();
  await page.locator(".prose h2").first().waitFor();
}

/** The same page, once its picture has arrived: files are fetched when they come near the screen. */
async function openWithPicture(page) {
  await openFeature(page);
  await page.waitForFunction(() => document.querySelector(".prose img")?.naturalWidth > 0);
}

/** What each language calls the choice that is called so in English: no two the same, so it is the sign that the words are there. */
const SIGN = "Same as the interface";
const signOf = async (lang) => (lang === "en" ? SIGN : (await import(`../src/lang/${lang}.ts`)).default[SIGN]);
/** A narrow window, so that eight parts of it fit in one picture; TILE is the part, from the title of Settings down. */
const NARROW = { viewport: { width: 300, height: 800 }, deviceScaleFactor: 2 };
const TILE = { width: 300, height: 196 };

/** The top of Settings once in each language, chosen there as a reader does, laid out as one picture. */
async function languages(name) {
  const page = await open(NARROW, "light");
  await page.goto(BASE + "/#/settings");
  const card = page.locator(".settings .card", { has: page.locator('option[value="ko"]') }).first();
  const choice = card.locator("select").first();
  const tiles = [];
  for (const { id } of LANGS) {
    await choice.selectOption(id);
    await card.locator("option", { hasText: await signOf(id) }).waitFor({ state: "attached" }); // each language is a file of its own
    await page.evaluate(() => document.activeElement?.blur());
    await page.mouse.move(2, 2);
    await page.waitForTimeout(900); // fonts, transitions
    const title = await page.locator(".settings h1").boundingBox();
    const image = await page.screenshot({ clip: { x: 0, y: title.y - 14, ...TILE } });
    tiles.push(`<img src="data:image/png;base64,${image.toString("base64")}">`);
  }
  await page.context().close();

  const width = 4 * TILE.width + 3 * 12;
  const height = 2 * TILE.height + 12;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1.5 });
  const sheet = await context.newPage();
  await sheet.setContent(`<style>
    body { margin: 0; display: flex; flex-wrap: wrap; justify-content: center; gap: 12px }
    img { box-sizing: border-box; width: ${TILE.width}px; height: ${TILE.height}px; border: 1px solid #cfcbc2; border-radius: 10px }
  </style>${tiles.join("")}`);
  await sheet.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
  const cdp = await context.newCDPSession(sheet);
  // See-through between the parts: the README is read on a light and on a dark page.
  await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
  await save(cdp, name, { x: 0, y: 0, width, height, scale: 1.5 });
  await context.close();
}

async function ask(page) {
  await page.goto(BASE + "/#/ask");
  await page.locator(".ask-form textarea").fill(QUESTION);
  await page.locator(".ask-form button[type=submit]").click();
  await page.locator(".turn details[open]").waitFor();
}

async function map(page) {
  await page.goto(BASE + "/#/map");
  await page.locator(".map-label").first().waitFor({ timeout: 180_000 });
}

async function feed(page) {
  await page.goto(BASE + "/#/");
  await page.getByRole("tab", { name: /^Articles/ }).click();
  await page.locator(".rows .row-snippet").first().waitFor();
}

/** A window whose main column is as wide as PART (the menu takes the rest), taller than the longest page. */
const COLUMN = { viewport: { width: 912, height: 1900 }, deviceScaleFactor: 2 };
const SHOTS = [
  ["map-light", DESKTOP, "light", map],
  ["map-dark", DESKTOP, "dark", map],
  ["map-page", { viewport: { width: 1242, height: 500 }, deviceScaleFactor: 2 }, "light", async (page) => {
    await map(page);
    await page.locator(".map-find input").fill(FOCUS);
    await page.locator(".map-find li a").first().click();
    await page.locator(".map-panel .map-summary").waitFor();
    await page.waitForTimeout(1500); // the zoom
    // A little to the left, so that no name is cut off at the right edge.
    await page.mouse.move(330, 420);
    await page.mouse.down();
    await page.mouse.move(250, 420, { steps: 8 });
    await page.waitForTimeout(500); // held still first: let go in motion, the map glides on, how far depends on the machine
    await page.mouse.up();
    await page.waitForTimeout(500);
  }, ".map-stage"],
  ["feed", COLUMN, "light", feed, ".home-head"],
  ["page", COLUMN, "light", openFeature, ".prose h2:nth-of-type(2)", PART, 15], // a missing page's link, and the backlinks
  ["ask", COLUMN, "light", ask, ".turn", PART, 4],
  ["page-files", COLUMN, "light", openWithPicture, ".prose img", SHORT, 16], // a picture, and a link to a PDF
  ["phone-digest", PHONE, "light", (page) => page.goto(BASE + "/#/")],
  ["phone-page", PHONE, "dark", openFeature],
];

try {
  for (const [name, device, theme, go, ...where] of SHOTS) {
    const page = await open(device, theme); // a new one each time: a capture ends the emulated pixel density
    await go(page);
    await shoot(page, name, ...where);
    await page.context().close();
  }
  await languages("language");
} finally {
  await browser.close();
}
if (missing.length) console.error(`the answer cites pages that were not sent: change QUESTION or answer().\n${missing.join("\n")}`);
process.exit(missing.length ? 1 : 0); // the demo is still running: the exit handler stops it
