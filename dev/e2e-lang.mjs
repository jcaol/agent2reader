// Browser check of what belongs to the KB under every interface language: a Chinese page keeps its
// Chinese glyphs when the interface is Japanese or Korean, a Japanese page has Japanese ones when it
// is Chinese. The font is the one Chrome really draws with (CSS.getPlatformFontsForNode), of every
// piece of KB text on every screen, the words of its pictures and files included; the map's labels are
// read from its canvas. Then: a language file
// that cannot be fetched is asked for again, and the reader is told.
// Needs a build, Chrome, and the Noto Sans CJK fonts. Starts its own gateway on its own pages.
// Usage: node dev/e2e-lang.mjs     PORT=8797
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { chromium } from "playwright-core";
import { PDF, png } from "./files.mjs";

const PORT = Number(process.env.PORT ?? 8797);
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = "lang-token-lang-token";
/** For whatever has to happen in the end. A busy machine takes many times as long as a quiet one, and waiting longer costs nothing when all is well. */
const PATIENCE = 180_000;
const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

// ── the KB: each language has words of its own, so a text on the screen tells which page it is from ──
const TEXTS = {
  zh: { title: "直角海岸與骨架", tag: "潮汐", link: "未寫的海圖", body: "親手測量海岸的角度,今日的誤差很小。骨架要直,角要準。" },
  zh2: { title: "潮汐記錄", tag: "潮汐", link: "未寫的海圖", body: "每日兩次記錄潮水高度,寫入航海日誌。" },
  ja: { title: "直線の海辺を歩く", tag: "さんぽ道", link: "まだ無い写真集", body: "海辺をまっすぐ歩いて、角の店で休んだ。骨の折れる坂道だった。" },
  // Nothing but Han in the title: the page's own word for it decides.
  ja2: { title: "骨董市場案内", tag: "骨董", link: "まだ無い写真集", body: "直売所一覧。海産物、角煮。", lang: "ja" },
  ko: { title: "바닷가 산책 기록", tag: "산책길", link: "아직 없는 사진첩", body: "바닷가를 곧게 걸었다. 직각으로 꺾인 길에서 쉬었다. 直角" },
  en: { title: "Lighthouse log", tag: "coast", link: "Unwritten chart", body: "The lamp was cleaned today." },
};
/** What pages show beside their text: a picture, a file, one that is not there, a picture that fails and one from elsewhere. */
const FILES = {
  zh: { picture: "海岸剖面圖", file: "量角記錄", missing: "遺失角度表.pdf", failed: "骨架草圖", far: "遠方海岸" },
  ja: { picture: "海辺のながめ", file: "歩いた道の角度", missing: "消えた角度の一覧.pdf", failed: "壊れた骨の写真", far: "遠くの海辺" },
  ko: { picture: "바닷가 直角 풍경", file: "걸은 길의 각도", missing: "없는목록直角.pdf", failed: "깨진 사진", far: "먼 바닷가" },
};
/** By itself nothing tells what this is; with its page it is Japanese. In the list of all tags it is as it always was. */
const HAN_ONLY = TEXTS.ja2.tag;
const LANGUAGE = { zh: "TC", zh2: "TC", ja: "JP", ja2: "JP", ko: "KR", en: null };
const dir = mkdtempSync(join(tmpdir(), "reader-lang-"));
const kb = join(dir, "kb");
for (const [name, p] of Object.entries(TEXTS)) {
  const file = join(kb, `${name}.md`);
  mkdirSync(dirname(file), { recursive: true });
  const links = Object.keys(TEXTS).filter((n) => n !== name).map((n) => `[[${n}]]`).join(" ");
  writeFileSync(file, `---\ntitle: ${p.title}\ndate: 2026-11-0${Object.keys(TEXTS).indexOf(name) + 1}\ntags: [${p.tag}]\n${p.lang ? `lang: ${p.lang}\n` : ""}---\n\n## ${p.title}\n\n${p.body}\n\n[[${p.link}]]\n\n${links}\n${beside(FILES[name])}`);
}
function beside(f) {
  return f ? `\n![${f.picture}](files/plan.png)\n\n[${f.file}](files/plan.pdf)\n\n[${f.missing}](<files/${f.missing}>)\n\n![${f.failed}](files/failed.png)\n\n![${f.far}](https://pictures.example.org/far.png)\n` : "";
}
mkdirSync(join(kb, "files"));
writeFileSync(join(kb, "files/plan.png"), png(300, 200, 1));
writeFileSync(join(kb, "files/failed.png"), png(300, 200, 2));
writeFileSync(join(kb, "files/plan.pdf"), PDF);
/** Which font a text of the KB must have, by the pages it is in; null when it is in several or none. */
function wanted(text) {
  const of = new Set(Object.entries(TEXTS).filter(([n, p]) => [p.title, p.tag, p.link, p.body, ...Object.values(FILES[n] ?? {})].some((own) => own.includes(text) || text.includes(own))).map(([n]) => LANGUAGE[n]));
  return of.size === 1 ? [...of][0] : null;
}

const gateway = spawn(process.execPath, ["server/dist/gateway.mjs", "--listen", `127.0.0.1:${PORT}`, "--refresh", "0", "--layout", "markdown", "--save-answers", kb], {
  env: { ...process.env, READER_TOKEN: TOKEN }, stdio: ["ignore", "ignore", "pipe"],
});
let log = "";
gateway.stderr.on("data", (d) => (log += d));
let stopped = false;
gateway.on("exit", () => (stopped = true));
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost"],
});

const SETTINGS = "agent2reader.settings.v1";
async function open(lang, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-GB", serviceWorkers: "block", ...options });
  // What the map writes on its canvas, and with what.
  await context.addInitScript(() => {
    window.drawn = new Map();
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      window.drawn.set(text, this.font);
      return fill.call(this, text, ...rest);
    };
  });
  await context.route("https://api.anthropic.com/v1/messages*", provider);
  // Nothing is written: the KB stays the one described above.
  await context.route("**/api/kbs/*/answers", (route) => route.fulfill({ status: 201, json: { path: `answers/2026-11-09-${TEXTS.zh.title}.md` } }));
  await context.route((url) => url.pathname.endsWith("/file") && url.searchParams.get("file").endsWith("failed.png"), (route) => route.fulfill({ status: 503, json: { error: { code: "busy", message: "x" } } }));
  const page = await context.newPage();
  page.setDefaultTimeout(PATIENCE);
  await page.goto(`${BASE}/#/settings`);
  await page.locator(".add-conn").waitFor();
  await page.locator('.add-conn input[type="password"]').fill(TOKEN);
  await page.locator(".add-conn button[type=submit]").click();
  await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) ?? "{}").connections?.length, SETTINGS);
  await page.evaluate(([key, value]) => {
    const s = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...s, lang: value, images: false, ask: { ...s.ask, apiKey: "sk-ant-demo-not-a-real-key" }, connections: s.connections.map((c) => ({ ...c, label: "潮汐記錄" })) }));
  }, [SETTINGS, lang]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".sync-idle").first().waitFor({ state: "attached" });
  return { context, page };
}

/** Until nothing on the page has changed for a moment. */
const settled = (page) =>
  page.evaluate(() => new Promise((done) => {
    const quiet = () => (watch.disconnect(), clearTimeout(limit), done());
    let timer = setTimeout(quiet, 250);
    const limit = setTimeout(quiet, 3000); // the map never is
    const watch = new MutationObserver(() => (clearTimeout(timer), (timer = setTimeout(quiet, 250))));
    watch.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  }));

/**
 * Each text with Han or Hangul in it that is on the screen, and the fonts it is drawn with. Chrome is
 * asked for one element after the other, and the app may draw anew in between: then all of it is
 * measured again, so that the texts are always those of one moment.
 */
async function fonts(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  try {
    for (let left = 20; ; left--) {
      // What is folded away has no font.
      await page.evaluate(() => document.querySelectorAll("details:not([open])").forEach((d) => (d.open = true)));
      await settled(page);
      try {
        const texts = await measure(page, cdp);
        if (texts) return texts;
        if (!left) throw new Error("the page never stood still");
      } catch (e) {
        if (!left || !/could not find node|no node|node .*not (?:found|belong)/i.test(e.message)) throw e;
      }
    }
  } finally {
    await cdp.detach();
  }
}

/** Null when an element was replaced meanwhile, or hidden (a picture has come in place of its name). */
async function measure(page, cdp) {
  const texts = await page.evaluate(() => {
    const out = [];
    window.measured = [];
    document.querySelectorAll("[data-font]").forEach((e) => e.removeAttribute("data-font"));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement;
      const text = walker.currentNode.data.trim();
      if (!/[\p{Script=Han}\p{Script=Hangul}]/u.test(text) || el.closest("option, textarea, title, script, style") || !el.getClientRects().length) continue;
      window.measured.push([walker.currentNode, walker.currentNode.data]);
      el.dataset.font ??= String(out.length);
      out.push({ text, at: el.dataset.font, own: !!el.closest(".row-meta, .page-head"), where: `${el.tagName.toLowerCase()}.${el.getAttribute("class") ?? ""} in .${el.parentElement?.getAttribute("class") ?? ""}` });
    }
    for (const el of document.querySelectorAll("input, textarea, select")) {
      const text = el.tagName === "SELECT" ? el.selectedOptions[0]?.text ?? "" : el.value;
      if (/\p{Script=Han}/u.test(text)) out.push({ text, where: el.tagName.toLowerCase(), family: getComputedStyle(el).fontFamily });
    }
    return out;
  });
  const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
  for (const item of texts) {
    if (item.family) {
      item.used = [`Noto Sans CJK ${/CJK (\w\w)/.exec(item.family)?.[1]}`];
      continue;
    }
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: `[data-font="${item.at}"]` });
    if (!nodeId) return null;
    item.used = (await cdp.send("CSS.getPlatformFontsForNode", { nodeId })).fonts.map((f) => f.familyName).filter((f) => /CJK/.test(f)).map((f) => f.replace(/ (?:Medium|Bold|Regular|DemiLight|Light|Black)$/, ""));
  }
  return (await page.evaluate(() => window.measured.every(([node, data]) => node.isConnected && node.data === data && node.parentElement.getClientRects().length))) ? texts : null;
}

/** The provider: an answer in Chinese, without a request leaving the machine. */
const ANSWER = `${TEXTS.zh.title} [1]`;
function provider(route) {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  const event = (type, fields) => `event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`;
  return route.fulfill({
    status: 200, headers: { ...cors, "content-type": "text/event-stream" },
    body: event("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }) +
      event("content_block_start", { index: 0, content_block: { type: "text", text: "" } }) +
      event("content_block_delta", { index: 0, delta: { type: "text_delta", text: ANSWER } }) +
      event("content_block_stop", { index: 0 }) +
      event("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 20 } }) + event("message_stop", {}),
  });
}

/**
 * Asks, until the answer is there and saved. A network that comes or goes on the machine (a container
 * that starts) makes Chrome drop what is under way; the app then offers to try again, and that is done here.
 */
async function answered(page) {
  const [form, saved, again, error] = [".ask-form", ".save-line a", ".save-line .btn:not(.ghost)", ".ask > .error"].map((s) => page.locator(s));
  await form.locator("textarea").fill(TEXTS.zh.title);
  await form.locator("button[type=submit]").click();
  for (let left = 5; ; left--) {
    await saved.or(again).or(error).first().waitFor();
    if (await saved.count()) return;
    console.log(`      asked again: ${(await page.locator(".ask .error").allInnerTexts()).join(" ")}`);
    if (!left) throw new Error("no answer that is saved");
    if (await again.count()) await again.click();
    else {
      await form.locator("textarea").fill(TEXTS.zh.title);
      await form.locator("button[type=submit]").click();
      await error.waitFor({ state: "detached" });
    }
    await page.waitForTimeout(1000);
  }
}

const enc = encodeURIComponent;
const SCREENS = {
  "the articles": ["#/?tab=articles", ".row-title"],
  "a Chinese page": [`#/p/${enc("zh.md")}`, ".prose p"],
  "a Japanese page": [`#/p/${enc("ja.md")}`, ".prose p"],
  "a page that says it is Japanese": [`#/p/${enc("ja2.md")}`, ".prose p"],
  "a Korean page": [`#/p/${enc("ko.md")}`, ".prose p"],
  "a tag": [`#/tag/${enc("潮汐")}`, ".row-title"],
  "a topic without a page": [`#/ghost/${enc("未寫的海圖")}`, ".row-title"],
  "a search": [`#/search?q=${enc("海岸")}`, ".row-title"],
  "a search that finds nothing": [`#/search?q=${enc("直角海岸與骨架無")}`, ".empty"],
  "the insights": ["#/insights", ".heat"],
  "the map": ["#/map", ".map-panel li"],
  "a page on the map": [`#/map?n=${enc("zh.md")}`, ".map-panel h2"],
  "a chain on the map": [`#/map?n=${enc("zh.md")}&to=${enc("ja.md")}`, ".path-chain"],
  "a question": [`#/ask?q=${enc("直角海岸與骨架")}`, ".ask-form textarea"],
  "the highlights": ["#/marks", ".mark-list"],
  "the settings": ["#/settings", ".conn strong"],
};

try {
  for (let i = 0; !stopped && !log.includes("6 pages") && i < 600; i++) await new Promise((r) => setTimeout(r, 100));
  // Another program on this port would be looked at instead.
  if (stopped || !log.includes("6 pages")) throw new Error(`the gateway did not start: ${log.slice(-300)}`);
  for (const lang of ["yue", "zh-Hant", "en", "ja", "ko", "de"]) {
    const { context, page } = await open(lang);
    const wrong = [];
    let seen = 0;
    const kinds = new Set();
    const judge = (screen, texts) => {
      for (const { text, where, used, own } of texts) {
        const font = text === HAN_ONLY && !own ? "TC" : wanted(text);
        if (!font) continue;
        if (!used.length) wrong.push(`${screen}: "${text.slice(0, 24)}" (${where}) has no font`);
        seen++;
        kinds.add(font);
        if (used.some((f) => f !== `Noto Sans CJK ${font}`)) wrong.push(`${screen}: "${text.slice(0, 24)}" (${where}) in ${used.join(", ")}, not ${font}`);
      }
    };
    // A highlight with a note, and the last page looked at.
    await page.goto(`${BASE}/#/p/${enc("zh.md")}`);
    await page.locator(".prose p").first().waitFor();
    await page.evaluate(() => {
      const node = [...document.querySelectorAll(".prose p")].flatMap((p) => [...p.childNodes]).find((n) => n.nodeType === 3 && n.data.length > 10);
      getSelection().setBaseAndExtent(node, 0, node, 8);
    });
    await page.locator(".mark-pop .btn").click();
    await page.locator(".mark-pop textarea").fill("潮汐記錄");
    judge("a note", await fonts(page));
    await page.locator(".mark-pop button[type=submit]").click();
    for (const [screen, [hash, selector]] of Object.entries(SCREENS)) {
      await page.goto(`${BASE}/${hash}`);
      await page.locator(selector).first().waitFor();
      judge(screen, await fonts(page));
      // A name in a sentence must not be an item of its own in a flex box: the box would move it away from its words.
      const apart = await page.evaluate(() => [...document.querySelectorAll("body [lang]")].filter((el) => /flex/.test(getComputedStyle(el.parentElement).display) && [...el.parentElement.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((el) => el.parentElement.textContent));
      if (apart.length) wrong.push(`${screen}: a name apart from its sentence: ${apart.join(" | ")}`);
      if (screen !== "a page on the map") continue;
      await page.waitForFunction(() => [...window.drawn.keys()].filter((text) => /[^\x00-\x7f]/.test(text)).length >= 3);
      const drawn = await page.evaluate(() => [...window.drawn]);
      const labels = drawn.map(([text, font]) => ({ text, where: "the canvas", used: [`Noto Sans CJK ${/CJK (\w\w)/.exec(font)?.[1]}`] })).filter((l) => /[^\x00-\x7f]/.test(l.text));
      judge("the map's labels", labels);
    }
    // Pictures and files: their words belong to the page, the buttons and tips to the interface.
    for (const [name, f] of Object.entries(FILES)) {
      const screen = `the files of ${name}.md`;
      await page.goto(`${BASE}/#/p/${enc(`${name}.md`)}`);
      await page.locator(".page-head h1", { hasText: TEXTS[name].title }).waitFor();
      const picture = page.locator(".prose .shown img");
      await picture.waitFor();
      await page.locator(".prose .failed").waitFor();
      await page.locator(".prose .opens", { hasText: f.file }).waitFor();
      const texts = await fonts(page);
      for (const words of [f.file, f.missing, f.failed]) if (!texts.some((x) => x.text === words)) wrong.push(`${screen}: "${words}" is not shown`);
      judge(screen, texts);
      const blocked = await page.locator(".prose img.img-blocked").evaluate((img) => [img.alt, getComputedStyle(img, "::after").fontFamily === getComputedStyle(document.querySelector(".nav-links")).fontFamily]);
      if (blocked[0] !== f.far || !blocked[1]) wrong.push(`${screen}: the picture from elsewhere: ${blocked}`);
      await picture.click();
      const viewer = await page.locator(".viewer").evaluate((el) => {
        const of = (x) => x.closest("[lang]").lang;
        return { label: el.ariaLabel, alt: el.querySelector("img").alt, lang: of(el), fonts: [...el.querySelectorAll("button")].map((b) => getComputedStyle(b).fontFamily), langs: [...el.querySelectorAll("button")].map(of) };
      });
      await page.keyboard.press("Escape");
      // In an English interface a Chinese page is as the interface around it.
      const own = name === "zh" ? (lang === "en" ? "en" : "zh-Hant") : name;
      const root = await page.evaluate(() => [document.documentElement.lang, getComputedStyle(document.querySelector(".nav-links")).fontFamily]);
      if (viewer.label !== f.picture || viewer.alt !== f.picture || viewer.lang !== own || viewer.langs.some((l) => l !== root[0]) || viewer.fonts.some((x) => x !== root[1])) wrong.push(`${screen}: the large picture: ${JSON.stringify(viewer)}`);
      await page.locator(".prose .opens", { hasText: f.missing }).click();
      await page.locator(".notice", { hasText: f.missing }).waitFor();
      judge(`${screen}, the notice`, (await fonts(page)).filter((x) => x.text === f.missing));
      await page.locator(".notice button").click();
    }
    await page.goto(`${BASE}/#/ask`);
    await answered(page);
    const asked = await fonts(page);
    if (!asked.some((x) => x.text.endsWith(".md"))) wrong.push("an answer: the path of the saved file is not shown");
    judge("an answer", asked);
    await page.goto(`${BASE}/#/p/${enc("ja.md")}`);
    await page.locator('.prose a.wl[data-path="zh.md"]').first().hover();
    await page.locator(".preview").waitFor();
    judge("a preview", await fonts(page));
    await page.keyboard.press("Control+k");
    await page.locator(".switcher li").first().waitFor();
    judge("the switcher", await fonts(page));
    await page.locator(".switcher input").fill("潮汐記錄");
    judge("the switcher, searching", await fonts(page));
    check(`${lang}: every text of the KB in the font of its own language`, wrong.length === 0 && seen > 60 && kinds.size === 3, wrong.length ? `\n        ${[...new Set(wrong)].slice(0, 30).join("\n        ")}` : `${seen} texts, ${[...kinds].join(" ")}`);
    // The interface itself does have the glyphs of its language.
    if (lang === "ja" || lang === "ko") {
      await page.goto(`${BASE}/#/settings`);
      const own = await page.evaluate(() => getComputedStyle(document.querySelector(".nav-links")).fontFamily);
      check(`${lang}: the interface in its own font`, own.includes(lang === "ja" ? "CJK JP" : "CJK KR"));
    }
    await context.close();
  }

  // ── a language file that does not come ──
  const { context, page } = await open("de");
  /** What the site answers for it: null as it is, else a function of the route. */
  let instead = (route) => route.abort();
  let asked = 0;
  await context.route(/\/assets\/(ja|ko|fr|es)-[^/]*\.js/, (route) => (asked++, instead ? instead(route) : route.continue()));
  await page.goto(`${BASE}/#/settings`);
  const picker = page.locator("select").filter({ has: page.locator('option[value="ko"]') }).first();
  const comes = (lang) => page.waitForFunction((l) => document.documentElement.lang === l, lang).then(() => true, () => false);
  const notice = (name) => page.locator(".notice", { hasText: name });
  const gone = (name) => notice(name).waitFor({ state: "detached" }).then(() => true, () => false);
  await picker.selectOption("ja");
  await notice("日本語").waitFor();
  const words = await notice("日本語").innerText();
  check("a language that cannot be fetched: the one before stays, and says so", (await page.evaluate(() => document.documentElement.lang)) === "de" && /konnte nicht geladen werden/.test(words) && /neu geladen/.test(words), words);
  const before = asked;
  await notice("日本語").locator("button").first().click();
  for (let i = 0; asked === before && i < 1000; i++) await page.waitForTimeout(50);
  check("...asked for again on request", asked > before && (await notice("日本語").count()) === 1, `${asked - before} request(s)`);
  await picker.selectOption("de");
  check("...the notice goes with another choice", await gone("日本語"));
  instead = null;
  await picker.selectOption("ja");
  check("...and comes when it is chosen again", (await comes("ja")) && (await gone("日本語")));
  instead = (route) => route.abort();
  await picker.selectOption("ko");
  await notice("한국어").waitFor();
  instead = null;
  await context.setOffline(true);
  await context.setOffline(false);
  check("...or when the connection returns", await comes("ko"));

  // Answers that are none: each leaves its mark in the browser, so each has a page of its own.
  const js = (body) => (route) => route.fulfill({ status: 200, contentType: "text/javascript", body });
  for (const [name, answer] of Object.entries({ "a script that breaks off": js("const e={"), "a page instead of a script": js("<!doctype html><title>x</title>"), "an empty file": js(""), "a file that is gone": (route) => route.fulfill({ status: 404, body: "" }) })) {
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), lang: "de" })), SETTINGS);
    instead = null;
    await page.reload({ waitUntil: "domcontentloaded" });
    await comes("de");
    instead = answer;
    await picker.selectOption("fr");
    const told = await notice("Français").waitFor().then(() => true, () => false);
    instead = null;
    if (told) await notice("Français").locator("button").first().click();
    check(`${name}: says so, and is fetched on request`, told && (await comes("fr")));
  }
  let answer;
  instead = (route) => new Promise((go) => (answer = () => go(route.continue())));
  await picker.selectOption("es");
  check("a file that never comes: says so in the end", await notice("Español").waitFor().then(() => true, () => false));
  // The next one hangs as well: that it is under way can be read, and in the end it can be pressed again.
  const again = notice("Español").locator("button").first();
  const requests = asked;
  await again.click();
  const says = (words) => notice("Español").getByText(words).waitFor().then(() => true, () => false);
  const under = await says("Nouvel essai en cours");
  for (let i = 0; asked === requests && i < 1000; i++) await page.waitForTimeout(50);
  check("...asked for again it says so, also when that hangs", under && asked === requests + 1 && (await says("Réessayer maintenant")), `${asked - requests} request(s)`);
  const late = answer;
  instead = null;
  await again.click();
  check("...and is fetched on request, past the one that hangs", await comes("es"));
  late();
  await context.close();
} catch (e) {
  // What was on the screen tells more than what was waited for.
  const last = browser.contexts().at(-1)?.pages()[0];
  const screen = await last?.evaluate(() => `${location.hash} ${document.querySelector("main, #root")?.innerText.replace(/\s+/g, " ").slice(0, 600)}`).catch(() => "");
  check("run finished", false, e instanceof Error ? e.message.split("\n").slice(0, 4).join(" ") : String(e));
  console.log(`      on screen: ${screen}`);
} finally {
  await browser.close();
  gateway.kill();
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
