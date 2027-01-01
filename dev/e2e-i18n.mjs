// Browser check of the English interface against the demo gateway with the mixed notes:
// every main screen must show no Chinese, the button for the language leads where it says, the
// version is shown, the answer-language setting exists, and the key check reports a refused key.
// Then every other language: each screen, states of error and an empty KB's included, on a
// desktop and on a phone. No English text of the source may be left, nor a Cantonese one where
// the interface is not Cantonese, and nothing may be cut off or wider than the screen.
// Usage: (DEMO_NOTES=mixed npm run demo, on 8791) node dev/e2e-i18n.mjs [base-url]
//   LANGS=ja,de   only these languages (English can be walked this way as well)
//   SHOTS=dir     a picture of each screen as well, light and dark
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { LANGS, langTag } from "../src/lib/i18n.ts";
import { calls } from "../tests/i18n-source.ts";
import { PDF, png } from "./files.mjs";

const BASE = process.argv[2] ?? "http://127.0.0.1:8791";
const TOKEN = "demo-token-demo-token";
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const CJK = /[㐀-鿿，：（）]/;
// Chinese that is meant to stay: the language names in the pickers and the toggle.
const ALLOWED = LANGS.map((l) => l.label);
const SHORT = LANGS.map((l) => l.short);
/** What a browser in that language asks for, where it is not the locale of its dates. */
const BROWSER = { yue: "yue-HK", "zh-Hant": "zh-TW" };
const dictionaryOf = async (lang) => (lang === "en" ? {} : (await import(`../src/lang/${lang}.ts`)).default);
const forms = (entry) => (typeof entry === "string" ? [entry] : Object.values(entry));
/** Always wider than its field on a phone, in Cantonese: those texts stay as their readers know them. */
const WIDE = (await dictionaryOf("yue"))["The gateway's bearer token (may be empty on this machine)"];

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true,
  // No name but this machine's resolves: Chrome's own services stay quiet too.
  args: ["--no-sandbox", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost"],
});
const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-GB" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
// Nothing here leaves the machine: the provider's answer to a bad key is a canned one, and
// any other address fails the check at the end.
const outside = [];
await context.route((url) => !["127.0.0.1", "localhost"].includes(url.hostname), (route) => {
  outside.push(route.request().url());
  return route.abort();
});
let keyTests = 0;
await context.route("https://api.anthropic.com/v1/messages*", (route) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  keyTests++;
  return route.fulfill({ status: 401, headers: cors, json: { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } } });
});

// The KB's own text (titles and bodies), which may be in any language: what is left on
// screen after taking it away is interface text.
let kbText = "";
/** The smallest KB: every language walks through it, and it has all the screens a large one has. */
let small = {};
async function loadKbText() {
  const h = { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };
  const { kbs } = await (await fetch(`${BASE}/api/kbs`, { headers: h })).json();
  for (const { name: kb } of kbs) {
    const cat = await (await fetch(`${BASE}/api/kbs/${kb}/catalog`, { headers: h })).json();
    const paths = cat.pages.map((p) => p.path);
    let text = cat.pages.map((p) => `${p.title} ${p.tags.join(" ")} ${(p.ghosts ?? []).join(" ")}`).join(" ");
    for (let i = 0; i < paths.length; i += 200) {
      const res = await (await fetch(`${BASE}/api/kbs/${kb}/pages`, { method: "POST", headers: h, body: JSON.stringify({ paths: paths.slice(i, i + 200) }) })).json();
      text += res.pages.map((p) => p.content).join(" ");
    }
    kbText ||= text;
    if (!small.name || paths.length < small.pages.length) small = { name: kb, pages: cat.pages, text };
  }
}

async function chineseOnScreen() {
  const text = await page.evaluate(() => {
    // Notes are the reader's own content, in any language: look at the interface only.
    const clone = document.body.cloneNode(true);
    clone.querySelectorAll(".prose, .row-title, .row-summary, .snippet, option, .kb-switch, .map-canvas, .graph, .lang-toggle").forEach((n) => n.remove());
    return clone.innerText + " " + [...document.querySelectorAll("[aria-label],[title],[placeholder]")].map((e) => `${e.getAttribute("aria-label") ?? ""} ${e.getAttribute("title") ?? ""} ${e.getAttribute("placeholder") ?? ""}`).join(" ");
  });
  let rest = text;
  for (const a of ALLOWED) rest = rest.split(a).join("");
  // Each run of Chinese characters on screen must come from the KB.
  const runs = rest.match(/[\u3400-\u9fff\uff0c\uff1a\uff08\uff09]+/g) ?? [];
  return [...new Set(runs.filter((r) => !kbText.includes(r)))].slice(0, 6);
}

// --- every other language --------------------------------------------------------------------

/** How a text of the source looks on screen: values are filled in, an element ends a piece of text. */
const pieces = (text) => text.replace(/##.*$/s, "").split(/<\/?\w+>/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pattern = (piece) => new RegExp(`^${piece.split(/\{\w+\}/).map(literal).join(".+?")}$`);
/** Without its values, is there a word left to tell it by? */
const telling = (piece) => /\p{L}{2}|\p{Script=Han}/u.test(piece.replace(/\{\w+\}/g, ""));

const SOURCE = calls().calls;
/** The texts that must be gone in `lang`, and those that take their place. */
async function textsFor(lang) {
  const [dictionary, cantonese] = [await dictionaryOf(lang), await dictionaryOf("yue")];
  const mine = new Set(), others = new Set();
  for (const c of SOURCE) {
    const own = lang === "en" ? [c.en, c.one] : forms(dictionary[c.en]);
    for (const text of own) if (text) for (const p of pieces(text)) mine.add(p);
    for (const text of [...(lang === "yue" ? [] : forms(cantonese[c.en])), lang !== "en" && c.en, lang !== "en" && c.one]) if (text) for (const p of pieces(text)) if (telling(p)) others.add(p);
  }
  return {
    mine: [...mine].filter(telling).map(pattern),
    others: [...others].filter((p) => !mine.has(p)).map((p) => ({ whole: pattern(p), parts: p.split(/\{\w+\}/).map((x) => x.trim()).filter((x) => x.length >= (CJK.test(x) ? 5 : 14)) })),
  };
}

/** What a person can read: each text, label, tip and placeholder that is not a note's own. */
const readable = (page) =>
  page.evaluate(() => {
    const own = ".prose, .row-title, .row-summary, .snippet, .kb-switch, .map-canvas, .map-labels, .graph, .trap, script, style, code";
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (!walker.currentNode.parentElement.closest(own)) out.push(walker.currentNode.data);
    for (const el of document.querySelectorAll("[aria-label], [title], [placeholder]")) for (const a of ["aria-label", "title", "placeholder"]) out.push(el.getAttribute(a) ?? "");
    return [...new Set(out.map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean))];
  });

/** Text that is cut off, or makes the page wider than the screen. A list or table that scrolls by itself is fine. */
const cutOff = (page) =>
  page.evaluate(() => {
    const out = [];
    const say = (el, why) => out.push(`${why}: ${el.tagName.toLowerCase()}.${el.className} "${(el.textContent || el.placeholder || "").trim().slice(0, 50)}"`);
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`the page is ${document.documentElement.scrollWidth} px wide on ${innerWidth}`);
    for (const el of document.querySelectorAll("body *")) {
      if (el.closest("svg, .prose, .row-title, .row-summary, .snippet, .kb-switch, .map-canvas, .map-labels, .trap, select, .sr-only")) continue;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height || ![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.opacity === "0") continue;
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth && style.display !== "inline" && !/auto|scroll/.test(style.overflowX)) say(el, "cut off");
      let scrolls = false;
      for (let up = el; up; up = up.parentElement) if (/auto|scroll/.test(getComputedStyle(up).overflowX) && up !== document.body) scrolls = true;
      if (!scrolls && box.right > innerWidth + 1) say(el, "over the edge");
    }
    // A button's text must stay inside the button, on its lines.
    for (const el of document.querySelectorAll("button, .btn, .badge, .tabs a, .chips a, select")) if (el.clientWidth && el.scrollWidth > el.clientWidth + 1 && el.tagName !== "SELECT") say(el, "text wider than its button");
    const pen = document.createElement("canvas").getContext("2d");
    for (const el of document.querySelectorAll("input[placeholder]")) {
      const style = getComputedStyle(el);
      pen.font = style.font;
      const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (el.clientWidth && pen.measureText(el.placeholder).width > room + 1) say(el, "placeholder cut off");
    }
    return [...new Set(out)];
  });

/** Menu and map buttons with their text on two lines. */
const broken = (page) =>
  page.evaluate(() => [...document.querySelectorAll(".seg button, .nav-links span")].filter((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return el.offsetParent && new Set([...range.getClientRects()].filter((r) => r.width).map((r) => Math.round(r.top))).size > 1;
  }).map((el) => el.textContent));

const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const DEVICES = {
  desktop: { viewport: { width: 1280, height: 860 } },
  phone: { viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const SETTINGS_KEY = "agent2reader.settings.v1";
const FAKE_KEY = "sk-ant-demo-not-a-real-key";

/** The provider: refuses the first question, answers the next. */
function fakeProvider() {
  let asked = 0;
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const ev = (type, fields) => `event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`;
  return (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (!asked++) return route.fulfill({ status: 401, headers: cors, json: { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } } });
    return route.fulfill({
      status: 200, headers: { ...cors, "content-type": "text/event-stream" },
      body: ev("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }) +
        ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }) +
        ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "**123** [1]" } }) +
        ev("content_block_stop", { index: 0 }) +
        ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 20 } }) + ev("message_stop", {}),
    });
  };
}

/** What the walk finds on a page beside its text: a picture, one that fails, a file, one from elsewhere. */
const BESIDE = "\n\n![Aaa](files/walk.png)\n\n![Bbb](files/walk-failed.png)\n\n[Ccc](files/walk.pdf)\n\n![Ddd](https://pictures.example.org/walk.png)\n";
/** Why a file is not opened: what the site answers, one after the other. */
const REFUSED = [[404, "not_found", "no such file"], [413, "too_large", "the file is over 25 MB"], [415, "wrong_type", "the file is not what its name says"], [502, "storage_error", "timed out"], [429, "busy", "too many files at once; try again in a moment"], [429, "busy", "too many long pages at once; try again in a minute"]];

let last = "";
async function walk({ id, label, locale }) {
  const { mine, others } = await textsFor(id);
  const dictionary = await dictionaryOf(id);
  for (const [device, options] of Object.entries(DEVICES)) {
    // No service worker: it would answer in place of the site that is acted here.
    const context = await browser.newContext({ ...options, locale: BROWSER[id] ?? locale, serviceWorkers: "block" });
    const page = await context.newPage();
    const wrong = [];
    page.on("pageerror", (e) => wrong.push(`page error: ${e.message}`));
    await context.route((url) => !["127.0.0.1", "localhost"].includes(url.hostname), (route) => (outside.push(route.request().url()), route.abort()));
    await context.route("https://api.anthropic.com/v1/messages*", fakeProvider());
    let screens = 0;
    page.setDefaultTimeout(30_000);
    const { pages } = small;
    const linked = (p) => (p.links?.length ?? 0) * (p.ghosts?.length ? 3 : 1);
    const first = (test) => pages.filter(test).sort((a, b) => linked(b) - linked(a))[0]?.path;
    const alpha = {
      title: pages[0].title, article: first((p) => /articles|summaries/.test(p.path)) ?? pages[0].path,
      concept: first((p) => /concepts/.test(p.path)) ?? pages[1].path, ghost: pages.flatMap((p) => p.ghosts ?? [])[0] ?? "nothing",
    };
    // One page has pictures and files as well.
    await context.route("**/api/kbs/*/pages", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      for (const p of body.pages ?? []) if (p.path === alpha.article) p.content += BESIDE;
      await route.fulfill({ response, json: body });
    });

    async function look(name) {
      screens++;
      last = `${label}, ${device}, after ${name}`;
      const texts = await readable(page);
      for (const text of texts) {
        if (ALLOWED.includes(text) || SHORT.includes(text) || small.text.includes(text) || mine.some((p) => p.test(text))) continue;
        const left = others.find((o) => o.whole.test(text) || o.parts.some((part) => text.includes(part)));
        if (left) wrong.push(`${name}: "${text.slice(0, 80)}" is not translated`);
        // Whatever it comes from: these languages have no Chinese characters, or none but their own.
        else if (!["yue", "zh-Hant", "ja"].includes(id) && (text.match(/\p{Script=Han}+/gu) ?? []).some((run) => !small.text.includes(run) && !ALLOWED.some((a) => a.includes(run)))) wrong.push(`${name}: Chinese in "${text.slice(0, 80)}"`);
      }
      const lang = await page.evaluate(() => document.documentElement.lang);
      if (lang !== langTag(id)) wrong.push(`${name}: lang="${lang}"`);
      for (const problem of await cutOff(page)) if (!(id === "yue" && device === "phone" && problem.includes(`"${WIDE}"`)) && !small.text.includes(problem.match(/"(.*)"$/)?.[1] ?? "-")) wrong.push(`${name}: ${problem}`);
      // Cantonese and English are as they were before the others came.
      if (device === "phone" && !["yue", "en"].includes(id)) {
        for (const width of [360, 390]) {
          await page.setViewportSize({ width, height: 740 });
          for (const text of await broken(page)) wrong.push(`${name}: "${text}" on two lines at ${width} px`);
        }
        await page.setViewportSize(options.viewport);
      }
      if (!SHOTS) return;
      for (const theme of ["light", "dark"]) {
        await page.evaluate((x) => (document.documentElement.dataset.theme = x), theme);
        await page.waitForTimeout(150);
        await page.screenshot({ path: join(SHOTS, `${id}-${device}-${theme}-${String(screens).padStart(2, "0")}-${name}.png`), fullPage: !name.startsWith("map") });
      }
      await page.evaluate(() => (document.documentElement.dataset.theme = "light"));
    }
    const at = async (hash, selector) => {
      await page.goto(`${BASE}/${hash}`);
      await page.locator(selector).first().waitFor({ timeout: 90_000 });
      await page.waitForTimeout(250);
    };
    const settings = (change) =>
      page.evaluate(([key, more]) => {
        const s = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(key, JSON.stringify({ ...s, ...more, ask: { ...s.ask, ...more.ask } }));
      }, [SETTINGS_KEY, change]);

    // The browser's language chooses: nothing else has been said yet.
    await at("#/settings", ".add-conn");
    await look("first-visit");
    await page.locator('.add-conn input[type="password"]').first().fill("wrong-token-wrong-token");
    await page.locator(".add-conn button[type=submit]").click();
    await page.locator(".add-conn .error, .settings .error").first().waitFor();
    await look("refused-token");
    await page.locator('.add-conn input[type="password"]').first().fill(TOKEN);
    await page.locator(".add-conn button[type=submit]").click();
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) ?? "{}").connections?.length, SETTINGS_KEY, { timeout: 30_000 });
    await page.evaluate(([key, name]) => {
      const s = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({ ...s, activeId: s.connections.find((c) => c.label === name || c.kb === name).id }));
    }, [SETTINGS_KEY, small.name]);
    await page.reload();
    await page.locator(".home-head h1", { hasText: small.name }).waitFor({ timeout: 60_000 });
    await page.locator(".sync-idle").first().waitFor({ state: "attached", timeout: 90_000 });
    await look("home");
    // The menu may have only a short word for Ask: then its whole name is there for a screen reader and on hover.
    const [name, tip] = await page.locator('.nav-links a[href="#/ask"]').evaluate((el) => [el.getAttribute("aria-label") ?? el.textContent.trim(), el.title]);
    const [full, menu] = ["Ask AI", "Ask AI##menu"].map((key) => dictionary[key] ?? "Ask AI");
    if (name !== full || tip !== (menu === full ? "" : full)) wrong.push(`the menu calls Ask "${name}", with the tip "${tip}"`);
    const tabs = page.locator(".tabs button, .tabs a");
    for (let i = 1; i < (await tabs.count()); i++) {
      await tabs.nth(i).click();
      await page.waitForTimeout(200);
      await look(`home-tab${i + 1}`);
    }
    if (await page.locator(".filter").count()) {
      await page.locator(".filter").first().fill("zzzz");
      await page.waitForTimeout(300);
      await look("home-nothing-found");
    }

    // A page: what surrounds it, a highlight with its bubble.
    await at(`#/p/${encodeURIComponent(alpha.concept)}`, ".prose");
    await look("concept");
    await at(`#/p/${encodeURIComponent(alpha.article)}`, ".prose p");
    await look("article");
    await page.evaluate(() => {
      const node = document.createTreeWalker(document.querySelector(".prose p"), NodeFilter.SHOW_TEXT).nextNode();
      const range = document.createRange();
      range.setStart(node, 0);
      range.setEnd(node, Math.min(12, node.length));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
      document.querySelector(".prose").dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      document.querySelector(".prose").dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    });
    const pop = page.locator(".mark-pop .btn");
    if (await pop.first().waitFor({ timeout: 4000 }).then(() => true, () => false)) {
      await pop.first().click();
      await page.locator(".mark-pop textarea").fill("123");
      await look("article-highlight");
      await page.locator(".mark-pop .btn").first().click();
      await page.waitForTimeout(200);
    } else wrong.push("no highlight bubble");
    // A page with pictures and files: shown, failed, from elsewhere, larger, and each reason not to open one.
    const article = new RegExp(`/file\\?page=${literal(encodeURIComponent(alpha.article))}&`);
    let refused = REFUSED[0];
    const error = (route, [status, code, message]) => route.fulfill({ status, json: { error: { code, message } } });
    await context.route(article, (route) => {
      const file = new URL(route.request().url()).searchParams.get("file");
      if (file.endsWith("walk.png")) return route.fulfill({ contentType: "image/png", body: png(300, 200) });
      return file.endsWith(".pdf") ? (refused ? error(route, refused) : route.fulfill({ contentType: "application/pdf", body: PDF })) : error(route, [503, "busy", "x"]);
    });
    await settings({ images: false });
    await page.reload();
    await page.locator(".prose .shown img").waitFor();
    await page.locator(".prose .failed").waitFor();
    await page.locator(".prose .opens", { hasText: "Ccc" }).waitFor();
    await page.locator(".prose .failed").scrollIntoViewIfNeeded();
    await look("article-files");
    const source = (en) => dictionary[en] ?? en;
    const [hint, tap] = [await page.locator(".prose .failed").getAttribute("title"), await page.locator(".prose .img-blocked").evaluate((el) => getComputedStyle(el, "::after").content)];
    if (hint !== source("Could not be loaded; click to try again")) wrong.push(`the tip of a picture that failed: "${hint}"`);
    if (tap !== JSON.stringify(source("Tap to load the image"))) wrong.push(`a picture from elsewhere says ${tap}`);
    await page.locator(".prose .shown img").click();
    await page.locator(".viewer img").waitFor();
    await look("article-picture");
    await page.keyboard.press("Escape");
    for (const [i, why] of REFUSED.entries()) {
      refused = why;
      await page.locator(".prose .opens", { hasText: "Ccc" }).click();
      await page.locator(".notice", { hasText: "walk.pdf" }).waitFor();
      await look(`article-refused${i + 1}`);
      await page.locator(".notice .link-btn").click();
    }
    refused = null;
    const [saved] = await Promise.all([page.waitForEvent("download"), page.locator(".prose .opens", { hasText: "Ccc" }).click()]);
    if (saved.suggestedFilename() !== "walk.pdf") wrong.push(`the file is saved as ${saved.suggestedFilename()}`);
    await context.unroute(article);
    await at("#/marks", ".page-col, .marks, main h1");
    await look("marks");
    await at("#/p/no%2Fsuch%2Fpage.md", "main");
    await look("no-such-page");
    await at(`#/ghost/${encodeURIComponent(alpha.ghost)}`, "main h1, main h2");
    await look("ghost");
    await at("#/tag/no-such-tag", "main");
    await look("no-such-tag");

    await at("#/map", ".map-label");
    await page.waitForTimeout(800);
    await look("map");
    const row = page.locator(".map-panel .map-row").first();
    if (await row.count()) {
      await row.click({ force: true });
      await page.waitForTimeout(800);
      await look("map-cluster");
    }
    await at(`#/map?n=${encodeURIComponent(alpha.concept)}`, ".map-panel");
    await page.waitForTimeout(800);
    await look("map-page");
    if (device === "desktop") {
      await page.locator(".map-time button").last().click();
      await page.waitForTimeout(300);
      await look("map-timeline");
    }

    await at("#/insights", ".stat-row .stat");
    await look("insights");
    await page.locator(".tabs a, .tabs button").nth(1).click();
    await page.waitForTimeout(600); // a KB without entities has nothing here, and says so
    await look("insights-radar");

    await at("#/search?q=a", "main input");
    await page.waitForTimeout(500);
    await look("search");
    await at("#/search?q=zzzzqqqq", "main input");
    await page.waitForTimeout(500);
    await look("search-nothing");
    if (device === "desktop") {
      await page.keyboard.press("Control+k");
      await page.waitForTimeout(300);
      await look("switcher");
      await page.keyboard.press("Escape");
    }

    await at("#/ask", ".ask-form");
    await look("ask-no-key");
    await settings({ ask: { apiKey: FAKE_KEY } });
    await page.reload();
    await page.locator(".ask-form textarea").fill(alpha.title);
    await page.locator(".ask-form button[type=submit]").click();
    await page.locator(".ask > .error").waitFor({ timeout: 30_000 });
    await look("ask-refused");
    await page.locator(".ask-form textarea").fill(alpha.title);
    await page.locator(".ask-form button[type=submit]").click();
    await page.locator(".turn details[open]").first().waitFor({ timeout: 30_000 });
    await look("ask-answer");

    await at("#/settings", ".settings");
    await page.locator("details").evaluateAll((all) => all.forEach((d) => (d.open = true)));
    await look("settings");
    const pickers = await page.locator("select").evaluateAll((all) => all.map((s) => [...s.options].map((o) => `${o.value}=${o.text}`)));
    const inOwnName = LANGS.map((l) => `${l.id}=${l.label}`);
    if (!pickers.some((p) => p.join() === inOwnName.join())) wrong.push("settings do not offer every language in its own name");
    await settings({ ask: { provider: "openai-compatible" } });
    await page.reload();
    await page.locator(".settings").waitFor();
    await look("settings-other-provider");

    // The site is gone; then it has a login of its own.
    await context.route("**/api/**", (route) => route.abort());
    await page.locator(".sync button, button.sync-idle, .sync-idle").first().click({ force: true }).catch(() => undefined);
    await page.waitForTimeout(800);
    await look("offline");
    await context.unroute("**/api/**");
    const json = (route, body, status = 200) => route.fulfill({ status, json: body, headers: { "x-agent2reader-login": "1" } });
    await context.route("**/api/health", (route) => json(route, { ok: true }));
    let who = null;
    await context.route("**/auth/me", (route) => (who ? json(route, who) : json(route, { error: { code: "unauthorized" } }, 401)));
    await context.route("**/auth/challenge", (route) => json(route, { t: "x", min_age_ms: 0 }));
    await context.route("**/auth/login", (route) => json(route, { error: { code: "bad_credentials" } }, 401));
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), connections: [], activeId: "" })), SETTINGS_KEY);
    await page.goto(`${BASE}/?login#/`);
    await page.locator(".login form").waitFor();
    await look("sign-in");
    await page.locator(".login input").nth(0).fill("ann");
    await page.locator('.login input[type="password"]').fill("not-the-password");
    await page.locator(".login button[type=submit]").click();
    await page.locator(".login .error").waitFor({ timeout: 15_000 });
    await look("sign-in-refused");
    who = { user: "ann", role: "admin" };
    await context.route("**/api/kbs**", (route) => route.continue({ headers: { ...route.request().headers(), authorization: `Bearer ${TOKEN}` } }));
    await context.route("**/api/admin/users", (route) => json(route, { users: [{ name: "ann", role: "admin", kbs: [] }, { name: "bob", role: "editor", kbs: ["notes"] }, { name: "eve", role: "reader", kbs: ["notes"] }], kbs: ["notes", "alpha"] }));
    await page.goto(`${BASE}/?signed-in#/`);
    await page.locator(".home-head h1").waitFor({ timeout: 60_000 });
    await page.goto(`${BASE}/?signed-in#/settings`);
    await page.locator(".users-panel").waitFor({ timeout: 30_000 });
    await look("settings-users");

    // By hand to another language and back.
    if (device === "desktop") {
      const select = page.locator("select").filter({ has: page.locator('option[value="ko"]') }).first();
      const other = id === "ko" ? "de" : "ko";
      await select.selectOption(other);
      await page.waitForFunction((x) => document.documentElement.lang === x, other, { timeout: 10_000 });
      await page.locator(".tools .lang-toggle").first().click();
      await page.waitForFunction((x) => document.documentElement.lang === x, langTag(id), { timeout: 10_000 });
    }
    check(`${label}, ${device}: ${screens} screens, all translated and nothing cut off`, wrong.length === 0, [...new Set(wrong)].slice(0, 40).join("\n        "));
    await context.close();
  }
}

try {
  await loadKbText();
  await page.goto(BASE + "/#/settings");
  // A fresh browser in English: first-run settings appear in English already.
  await page.locator("h1").waitFor();
  check("a new English browser starts in English", (await page.locator("h1").innerText()).includes("Connect your KB"), await page.locator("h1").innerText());
  await page.locator('input[type="password"]').first().fill(TOKEN);
  await page.locator(".add-conn button[type=submit]").click();
  await page.locator(".home-head h1").waitFor({ timeout: 30_000 });
  await page.locator(".nav .sync-idle").waitFor({ timeout: 60_000 });

  // This browser asks for English only: no other language to name, so the button leads to the choice.
  const toggle = page.locator(".tools .lang-toggle").first();
  const menu = (word) => page.locator(".nav-links", { hasText: word }).waitFor({ timeout: 10_000 }).then(() => true, () => false);
  await toggle.click();
  check("without another language the toggle leads to the settings", (await page.evaluate(() => location.hash)) === "#/settings" && (await menu("Home")), await toggle.getAttribute("title"));
  await page.locator("select").filter({ has: page.locator('option[value="ko"]') }).first().selectOption("de");
  check("a language chosen there is fetched and shown", await menu("Start"));
  await toggle.click();
  check("the toggle goes back to English", await menu("Home"));
  await toggle.click();
  check("...to German again", await menu("Start"));
  await toggle.click();
  check("...and to English", await menu("Home"));

  for (const route of ["#/", "#/map", "#/insights", "#/search?q=retrieval", "#/ask", "#/settings", "#/marks"]) {
    await page.goto(BASE + "/" + route);
    await page.waitForTimeout(route === "#/map" ? 4000 : 1200);
    const left = await chineseOnScreen();
    check(`no Chinese in the interface on ${route}`, left.length === 0, left.join(" "));
  }
  await page.goto(BASE + "/#/");
  await page.locator(".rows .row-title").first().click();
  await page.locator(".prose").waitFor();
  const onPage = await chineseOnScreen();
  check("no Chinese around a page", onPage.length === 0, onPage.join(" "));

  const version = await page.locator(".nav .app-version").innerText();
  check("the side menu shows the version", /agent2reader v\d+\.\d+\.\d+/.test(version), version);

  await page.goto(BASE + "/#/settings");
  const answerLang = page.locator("select").filter({ has: page.locator('option[value="question"]') });
  check("answer language can be chosen", (await answerLang.count()) === 1 && (await answerLang.inputValue()) === "ui");
  await page.locator('input[placeholder="sk-ant-…"]').fill("sk-ant-api03-not-a-real-key");
  await page.locator(".key-check button").click();
  await page.locator(".key-check .key-bad, .key-check .key-ok").waitFor({ timeout: 30_000 });
  const verdict = await page.locator(".key-check").innerText();
  check("the key check reports a refused key, in English", keyTests === 1 && /refused/i.test(verdict) && !CJK.test(verdict), verdict.slice(0, 120));
  await page.locator('input[placeholder="sk-ant-…"]').fill("sk-ant-api03-another");
  check("changing the key clears the old result", (await page.locator(".key-check .key-bad").count()) === 0);
  check("nothing was asked of another machine", outside.length === 0, outside.slice(0, 3).join(" "));
  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));
  await context.close();
  const chosen = process.env.LANGS?.split(",") ?? LANGS.map((l) => l.id).filter((id) => id !== "en");
  for (const id of chosen) await walk(LANGS.find((l) => l.id === id));
} catch (e) {
  check("run finished", false, `${e instanceof Error ? e.message.split("\n").slice(0, 3).join(" ") : e} ${last}`);
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
