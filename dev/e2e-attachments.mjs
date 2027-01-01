// Browser check of pictures and other files that lie in a KB: that they are really drawn, in
// what size, what is refused, what stays for offline and what goes at sign-out. Two gateways
// over the same throwaway folders: one with a token, one with users.
// Usage: npm run build && node dev/e2e-attachments.mjs [shots-dir] [--cramped]
// `--cramped` also counts the files that a page can hide by its layout (dev/cramped.mjs). That is
// for information, and takes a minute more.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { chromium } from "playwright-core";
import { crampedFiles, countHidden } from "./cramped.mjs";
import { PDF, png } from "./files.mjs";

const ALSO_CRAMPED = process.argv.includes("--cramped");
const SHOTS = process.argv.slice(2).find((a) => !a.startsWith("--"));
const PORT = Number(process.env.E2E_PORT ?? 8801);
const TOKEN = "files-token-files-token";
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

// A gateway left by a run that was killed would answer in place of ours, with other files.
for (const port of [PORT, PORT + 1]) {
  const free = await new Promise((done) => {
    const probe = createServer().once("error", () => done(false)).listen(port, "127.0.0.1", () => probe.close(() => done(true)));
  });
  if (free) continue;
  console.error(`Port ${port} is in use, perhaps by the gateway of an earlier run that was killed. End that process, or choose other ports: E2E_PORT=23800 node dev/e2e-attachments.mjs`);
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), "reader-files-e2e-"));
const procs = [];
// However it ends, Ctrl-C included.
process.on("exit", () => {
  for (const p of procs) p.kill();
  rmSync(work, { recursive: true, force: true });
});
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => process.exit(130));
const write = (path, content) => {
  mkdirSync(dirname(join(work, path)), { recursive: true });
  writeFileSync(join(work, path), content);
};
const SVG = "<svg xmlns='http://www.w3.org/2000/svg' width='50' height='50' onload='window.pwned=1'><script>window.pwned=1</script></svg>";
const HTML = "<!doctype html><script>window.pwned=1;parent.pwned=1</script>";

// A vault: names found anywhere, a width, a name with spaces and one that is not ASCII.
write("vault/.obsidian/app.json", "{}");
write("vault/Notes/Plan.md", [
  "# Plan", "First ![[plan.png]] and ![The plan, small|120](../Files/plan.png).", "", "![[wide.png]]", "", "![[wide.png|5000]]", "", '<img src="../Files/my%20photo.png" width="200">', "",
  "![](../Files/%E5%9C%96%E8%A1%A8.png)", "", "The [spec](../Files/spec%201.pdf), ![[draw.svg]], [[page.html]], ![](../Files/liar.png), ![[link.png]], ![[nowhere.png]].", "",
  "![remote](https://pictures.example.org/r.png)", "", "[![inner](../Files/plan.png)](https://example.org/) See [[Many]].",
].join("\n"));
for (const [name, body] of Object.entries({ "plan.png": png(300, 200, 1), "wide.png": png(2400, 300, 2), "my photo.png": png(640, 480, 3), "圖表.png": png(210, 90, 4), "spec 1.pdf": PDF, "draw.svg": SVG, "page.html": HTML, "liar.png": HTML })) write(`vault/Files/${name}`, body);
write("outside/secret.png", png(10, 10));
symlinkSync(join(work, "outside/secret.png"), join(work, "vault/Files/link.png"));
write("vault/Many.md", "# Many\n\n" + Array.from({ length: 300 }, (_, i) => `Picture ${i}\n\n![[m${i}.png]]\n`).join("\n"));
for (let i = 0; i < 300; i++) write(`vault/Files/many/m${i}.png`, png(400, 300, i));
// Ordinary writing, the same on two pages; one of them also shows a picture and links to a file. Its two
// small tables hold a link, which goes to that file there and to a web page on the other.
const prose = (link) => [
  "998. nine hundred and ninety-eight\n999. and one more\n1000. a thousand\n1001. and one", "1. one\n   - two\n     1. three\n        - four",
  "<table align=right><tr><td>A box</td></tr></table>\n\nThe text runs round the box, with H<sub>2</sub>O, x<sup>2</sup> and <small>small print</small>.",
  "> A quote\n> > in a quote", "`code` and\n\n```\n" + "a long line of code ".repeat(20) + "\n```", "| a | b |\n|---|---|\n| " + "words ".repeat(60) + `| ${"unbroken".repeat(30)} |`,
  '<div dir="rtl">\n\n1. \u05d0\u05d7\u05d3\n2. \u05e9\u05e0\u05d9\u05d9\u05dd\n\n</div>',
  `<table align=left><tr><td><a href="${link}">the spec</a></td></tr></table>\n\nThe text runs round this box too.`, `<table dir="rtl"><tr><td><a href="${link}">the spec</a></td></tr></table>`,
  '<font color="#aa3300">Red</font> <hr size=9 width="50%">',
].join("\n\n");
write("vault/Plain/page.md", prose("https://example.org/"));
write("vault/Plain/withfiles/page.md", `${prose("../../Files/spec%201.pdf")}\n\n![[plan.png]] and [the spec](../../Files/spec%201.pdf)`);
write("vault/Notes/Small.md", ["![[plan.png|0]] ![[plan.png|1]] ![[plan.png|0x200]] ![w|0](../Files/plan.png)", '<table><tr><td width=1><img src="../Files/plan.png"></td><td>x</td></tr></table>', "![[icon.png]] ![[line.png]]"].join("\n\n"));
write("vault/Files/icon.png", png(12, 8, 6));
write("vault/Files/line.png", png(600, 4, 8));
if (ALSO_CRAMPED) for (const [path, body] of Object.entries(crampedFiles)) write(`vault/${path}`, body);
// An agent2kb wiki, and a KB the reader may not see.
for (const kb of ["wiki", "secret"]) {
  write(`${kb}/wiki/20261101-one.md`, `---\ntitle: One\ndate: 2026-11-01\nsource_kind: article\n---\n\n# One\n\n![Chart](files/chart.png) and [numbers](files/n.pdf). [[Two]]\n`);
  write(`${kb}/wiki/concepts/two.md`, "---\ntitle: Two\nsource_kind: concept\n---\n\nTwo.\n");
  write(`${kb}/wiki/files/chart.png`, png(500, 250, 7));
  write(`${kb}/wiki/files/n.pdf`, PDF);
  write(`${kb}/raw/x.md`, "---\ntitle: X\n---\nx\n");
  write(`${kb}/outputs/.gitkeep`, "");
}

const run = (...args) => execFileSync("node", ["server/dist/gateway.mjs", ...args], { stdio: "ignore" });
const users = join(work, "users.yaml");
run("users", "add", "ann", "--role", "admin", "--file", users, "--password-out", join(work, "ann.txt"));
run("users", "add", "bob", "--role", "reader", "--kbs", "wiki", "--file", users, "--password-out", join(work, "bob.txt"));
const passwordOf = (who) => readFileSync(join(work, `${who}.txt`), "utf8").match(/^# Password: (.+)$/m)[1];

let log = "";
async function gateway(port, env, ...args) {
  const proc = spawn("node", ["server/dist/gateway.mjs", "--listen", `127.0.0.1:${port}`, "--allow-host", "localhost", ...args], { env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "pipe"] });
  procs.push(proc);
  proc.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) throw new Error(`the gateway ended: ${log.slice(-300)}`);
    if ((await fetch(`http://localhost:${port}/api/health`).catch(() => null))?.ok) return proc;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("the gateway did not start");
}

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost"] });
/** The connections of the pictures on the device, one for each picture. */
const filesOnDevice = (page) => page.evaluate(() => new Promise((resolve) => {
  const open = indexedDB.open("agent2reader-files");
  open.onsuccess = () => {
    if (!open.result.objectStoreNames.contains("bytes")) return resolve([]);
    const keys = open.result.transaction("bytes").objectStore("bytes").getAllKeys();
    keys.onsuccess = () => (open.result.close(), resolve(keys.result.map((k) => k.split("\n")[0])));
  };
}));
/** What is drawn: the picture's own width and the width on the page, once it is decoded. */
const drawn = (locator) => locator.evaluate(async (img) => {
  await img.decode();
  return { own: img.naturalWidth, page: Math.round(img.getBoundingClientRect().width), column: Math.round(img.closest(".prose").getBoundingClientRect().width), src: img.src.slice(0, 5), alt: img.alt };
});

try {
  // ── with a token ──
  const A = `http://localhost:${PORT}`;
  await gateway(PORT, { READER_TOKEN: TOKEN }, join(work, "vault"), join(work, "wiki"));
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-GB", acceptDownloads: true });
  const page = await context.newPage();
  const problems = [];
  const asked = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname.endsWith("/file")) asked.push(u.searchParams.get("file"));
    else if (!u.origin.startsWith("http://localhost") && !r.url().startsWith("blob:")) asked.push(r.url());
  });
  const connect = async (page) => {
    await page.goto(A + "/");
    await page.locator('.add-conn input[type="password"]').fill(TOKEN);
    await page.locator(".add-conn button").last().click();
    await page.locator(".home-head h1").waitFor();
    await page.locator(".nav .sync-idle").waitFor({ timeout: 60_000 });
  };
  await connect(page);
  const open = async (p, on = page) => {
    await on.goto(`${on.url().split("#")[0]}#/p/${encodeURIComponent(p)}`);
    await on.locator(".prose").waitFor({ state: "attached" });
  };
  check("reading the list of pages fetches no picture", asked.length === 0, asked.join());

  await open("Notes/Plan.md");
  await page.locator(".prose .shown").nth(6).waitFor({ timeout: 20_000 });
  const imgs = page.locator(".prose img[src^='blob:']");
  const seen = [];
  for (let i = 0; i < (await imgs.count()); i++) seen.push(await drawn(imgs.nth(i)));
  check("pictures are drawn: by name, by path, in HTML, with spaces and other letters in the name", JSON.stringify(seen.map((s) => s.own)) === "[300,300,2400,2400,640,210,300]", JSON.stringify(seen.map((s) => s.own)));
  check("...a width in the note counts, and none is wider than the column", seen[1].page === 120 && seen[4].page === 200 && seen[0].page === 300 && seen.every((s) => s.page <= s.column) && seen[3].page === seen[3].column, JSON.stringify(seen.map((s) => s.page)));
  check("...with their words", seen[1].alt === "The plan, small" && seen[0].alt === "plan.png");
  const names = await page.locator(".prose .wl-file:not(.shown), .prose .ghost").allInnerTexts();
  check("an SVG, an HTML file, a false picture, a link out and a missing file stay names", ["draw.svg", "page.html", "liar.png", "link.png", "nowhere.png"].every((n) => names.includes(n)), names.join());
  check("...and nothing of them ran", (await page.evaluate(() => window.pwned)) === undefined);
  check("...an SVG and an HTML file are not even asked for", !asked.some((f) => /\.(svg|html)$/.test(f)));
  const remote = () => asked.filter((f) => f.startsWith("https://pictures.example.org/")).length;
  const switchedOn = remote();
  await page.evaluate(() => {
    const key = "agent2reader.settings.v1";
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), images: false }));
  });
  await page.reload();
  await page.locator(".prose .shown").nth(6).waitFor({ timeout: 20_000 });
  check("the Settings switch for remote pictures decides about those, and those only", switchedOn === 1 && remote() === 1 && (await page.locator(".prose img.img-blocked").count()) === 1);
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, "attachments-page.png"), fullPage: true });
  }

  const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".prose .opens", { hasText: "spec" }).click()]);
  check("a PDF is downloaded, whole and under its name", download.suggestedFilename() === "spec 1.pdf" && readFileSync(await download.path()).equals(PDF), download.suggestedFilename());
  await imgs.first().click();
  await page.locator(".viewer img").waitFor();
  check("a picture opens larger", (await page.locator(".viewer img").evaluate((i) => i.naturalWidth)) === 300);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "attachments-viewer.png") });
  await page.keyboard.press("Escape");
  check("...and Esc closes it", (await page.locator(".viewer").count()) === 0);
  await imgs.first().focus();
  await page.keyboard.press("Enter");
  check("...also from the keyboard", (await page.locator(".viewer").count()) === 1);
  await page.keyboard.press("Escape");
  // The page was opened twice; the remote picture's address does not exist.
  const other = problems.filter((p) => !/status of (404|415)|ERR_NAME_NOT_RESOLVED/.test(p));
  check("no errors but the browser's own words for the three files that are refused", other.length === 0 && problems.length === 7, problems.join(" | "));

  const direct = (kb, from, file, headers = { authorization: `Bearer ${TOKEN}` }) => fetch(`${A}/api/kbs/${kb}/file?page=${encodeURIComponent(from)}&file=${encodeURIComponent(file)}`, { headers });
  const codes = [];
  for (const f of ["/Files/link.png", "/../outside/secret.png", join(work, "outside/secret.png"), "/Files/draw.svg", "/Files/page.html", "/.obsidian/app.json"]) codes.push((await direct("vault", "Notes/Plan.md", f)).status);
  check("the server refuses files outside the KB, SVG, HTML and what is hidden", codes.every((c) => c === 404), codes.join());
  check("...and a file the page does not name, or without the token", (await direct("vault", "Many.md", "/Files/plan.png")).status === 404 && (await direct("vault", "Notes/Plan.md", "/Files/plan.png", {})).status === 401);

  // ── many pictures ──
  asked.length = 0;
  await open("Many.md");
  await page.locator(".prose .shown").nth(1).waitFor();
  await page.waitForTimeout(1500);
  const first = asked.length;
  check("a page of 300 pictures fetches those near the screen only", first > 1 && first < 60, `${first}`);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.locator(".prose .wl-file").last().locator("img").waitFor({ timeout: 20_000 });
  check("...and the last one when it is scrolled to", (await drawn(page.locator(".prose img").last())).own === 400, `${asked.length} fetched`);

  // ── sizes, and the page around the files ──
  await open("Notes/Small.md");
  await page.locator(".prose .shown").nth(6).waitFor({ timeout: 20_000 });
  const sizes = await page.locator(".prose img").evaluateAll((all) => Promise.all(all.map(async (img) => (await img.decode(), [img.getBoundingClientRect().width, img.getBoundingClientRect().height].map((n) => Math.round(n)).join("x")))));
  check("a width of nothing, or a cell of no width, leaves something of a picture; a small one stays as it is", sizes.join() === "16x11,16x11,16x11,16x11,16x11,12x8,600x4", sizes.join());
  const looks = [];
  for (const p of ["Plain/page.md", "Plain/withfiles/page.md"]) {
    await open(p);
    if (looks.length) await page.locator(".prose .shown").waitFor({ timeout: 20_000 });
    await page.evaluate(() => scrollTo(0, 0));
    const box = await page.locator(".prose").evaluate((prose) => ({ x: prose.getBoundingClientRect().x, y: prose.getBoundingClientRect().y, end: prose.querySelector("hr").getBoundingClientRect().bottom }));
    // The links in the tables look different, as they should: they keep their place and are not drawn.
    looks.push(await page.screenshot({ fullPage: true, style: ".prose table a { visibility: hidden }", clip: { x: box.x - 40, y: box.y, width: 780, height: box.end - box.y } }));
  }
  check("a page looks the same with a picture and a link to a file at its end, and with one in a table", looks[0].equals(looks[1]));
  if (ALSO_CRAMPED) await countHidden(browser, connect, open);

  // ── where a page is only quoted ──
  await open("Many.md");
  await page.evaluate(() => scrollTo(0, 0));
  await page.goto(`${A}/#/search?q=plan`);
  await page.locator(".prose").waitFor({ state: "detached" });
  await page.waitForTimeout(300);
  asked.length = 0;
  await page.waitForTimeout(1200);
  await page.goto(`${A}/#/`);
  await page.waitForTimeout(800);
  check("search and the home screen fetch no picture", asked.length === 0, asked.join());
  await context.close();

  // ── with a sign-in ──
  const B = `http://localhost:${PORT + 1}`;
  const env = { READER_SESSION_SECRET: "e2e-session-secret-".repeat(3) };
  let server = await gateway(PORT + 1, env, "--users", users, join(work, "wiki"), join(work, "secret"));
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-GB" });
  const bob = await ctx.newPage();
  const signIn = async () => {
    await bob.goto(B + "/");
    await bob.locator(".login form").waitFor();
    await bob.locator('input[autocomplete="username"]').fill("bob");
    await bob.locator('input[type="password"]').fill(passwordOf("bob"));
    await bob.waitForTimeout(1400); // the form refuses instant posts
    await bob.locator(".login form button[type=submit]").click();
    await bob.locator(".nav .sync-idle").waitFor({ timeout: 60_000 });
  };
  const ONE = `${B}/#/p/${encodeURIComponent("wiki/20261101-one.md")}`;
  await signIn();
  await bob.goto(ONE);
  await bob.locator(".prose .shown img").waitFor({ timeout: 20_000 });
  const chart = await drawn(bob.locator(".prose .shown img"));
  check("agent2kb, signed in: the picture is drawn", chart.own === 500 && chart.alt === "Chart" && chart.src === "blob:", JSON.stringify(chart));
  const status = (kb) => bob.evaluate(async (k) => (await fetch(`api/kbs/${k}/file?page=wiki%2F20261101-one.md&file=%2Fwiki%2Ffiles%2Fchart.png`)).status, kb);
  check("a picture of a KB this person may not read does not exist for them", (await status("wiki")) === 200 && (await status("secret")) === 404);
  const raw = await ctx.newPage();
  const res = await raw.goto(`${B}/api/kbs/wiki/file?page=wiki%2F20261101-one.md&file=%2Fwiki%2Ffiles%2Fchart.png`);
  check("opened by its address it is a picture in a sandbox", res.headers()["content-security-policy"].includes("sandbox") && res.headers()["content-type"] === "image/png" && res.headers()["x-content-type-options"] === "nosniff");
  await raw.close();
  await bob.waitForFunction(() => navigator.serviceWorker?.controller || navigator.serviceWorker?.ready, null, { timeout: 15_000 });
  const cached = await bob.evaluate(async () => {
    const urls = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) urls.push(r.url);
    return urls.filter((u) => /\/(api|auth)\//.test(u));
  });
  check("the service worker keeps none of it", cached.length === 0, cached.join());
  check("...the device does, in the app's own storage", (await filesOnDevice(bob)).length === 1);

  const ended = new Promise((r) => server.once("exit", r));
  server.kill();
  await ended;
  await bob.reload();
  await bob.locator(".prose .shown img").waitFor({ timeout: 30_000 });
  check("with the server gone, a picture seen before is still drawn", (await drawn(bob.locator(".prose .shown img"))).own === 500);
  server = await gateway(PORT + 1, env, "--users", users, join(work, "wiki"), join(work, "secret"));

  await bob.goto(B + "/#/settings");
  bob.once("dialog", (d) => void d.accept());
  await bob.getByRole("button", { name: "Sign out", exact: true }).click();
  await bob.locator(".login form").waitFor({ timeout: 15_000 });
  check("signing out removes the pictures from the device", (await filesOnDevice(bob)).length === 0);

  // ── the KB is taken away while its pictures are on the device ──
  await signIn();
  await bob.goto(ONE);
  await bob.locator(".prose .shown img").waitFor({ timeout: 20_000 });
  await bob.waitForTimeout(300);
  const [had] = await filesOnDevice(bob);
  run("users", "set", "bob", "--kbs", "secret", "--file", users);
  await new Promise((r) => setTimeout(r, 2200)); // the gateway looks at the file every 2 s
  await bob.reload();
  // Their other KB has a page and a picture of the same name: that one may be there by then.
  let left = true;
  for (let i = 0; i < 40 && left; i++) {
    await bob.waitForTimeout(250);
    left = (await filesOnDevice(bob)).includes(had);
  }
  check("losing access to a KB removes its pictures from the device", !!had && !left);
} catch (e) {
  check("run finished", false, e instanceof Error ? e.message.split("\n").slice(0, 3).join(" ") : String(e));
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) console.log(log.split("\n").slice(-15).join("\n"));
process.exit(failed ? 1 : 0);
