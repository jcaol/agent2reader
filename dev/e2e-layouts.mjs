// End-to-end check of the app on the layouts other than agent2kb: an Obsidian vault, a
// Karpathy-pattern LLM wiki and a plain Markdown folder. Builds each KB in a temporary
// folder, serves it with the reader gateway (server/dist/gateway.mjs) and reads it in a
// headless browser. Usage: npm run build && node dev/e2e-layouts.mjs
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { png } from "./files.mjs";

const TOKEN = "layout-token-layout-token";
const PORT = 8793;
const BASE = `http://127.0.0.1:${PORT}`;
const SUBJECTS = ["Caching", "Retrieval", "Storage", "Scheduling", "Testing", "Security"];

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

function write(root, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

/** Notes in six subjects that link mostly inside their own subject, as real notes do. */
function obsidianVault(root) {
  const files = { ".obsidian/app.json": "{}", "Templates/Daily.md": "# {{date}}\n" };
  // In the vault's attachment folder, as `![[name.png]]` finds them: a missing one is a 404, which Chrome logs as an error.
  for (let i = 0; i < 6; i++) files[`Attachments/diagram-${i}.png`] = png(320, 120, i);
  SUBJECTS.forEach((subject, s) => {
    files[`Concepts/${subject}.md`] = `---\ntype: concept\naliases: [${subject.toLowerCase()} basics]\n---\n${subject} is a recurring subject.\n`;
    for (let i = 0; i < 6; i++) {
      const next = `${subject} note ${(i + 1) % 6}`;
      files[`Notes/${subject}/${subject} note ${i}.md`] =
        `---\ntags: [${subject.toLowerCase()}, notes]\ncreated: 2026-0${1 + (i % 9)}-1${s}\n---\n` +
        `A short note about ${subject.toLowerCase()} in practice, with the details that matter in production.\n\n` +
        `See [[${subject}]], [[${next}]] and [the next one](${encodeURIComponent(next)}.md).\n` +
        `![[diagram-${i}.png]]\n` +
        (i === 0 ? `Also [[${SUBJECTS[(s + 1) % 6]} note 0]] and [[Not written yet]].\n` : "");
    }
  });
  write(root, files);
  return { pages: SUBJECTS.length * 7, open: "Notes/Caching/Caching note 0.md", mdLink: "Notes/Caching/Caching note 1.md" };
}

function llmWiki(root) {
  const files = { "CLAUDE.md": "# Schema\n", "wiki/index.md": "# Index\n", "wiki/log.md": "## [2026-11-01] ingest | a\n" };
  SUBJECTS.forEach((subject, s) => {
    files[`wiki/concepts/${subject.toLowerCase()}.md`] = `---\ntitle: ${subject}\ntype: concept\n---\n${subject}, as the sources describe it.\n`;
    files[`wiki/entities/${subject.toLowerCase()}-lab.md`] = `---\ntitle: ${subject} Lab\ntype: entity\n---\nA group that works on [[${subject.toLowerCase()}]].\n`;
    for (let i = 0; i < 5; i++) {
      files[`raw/articles/${subject.toLowerCase()}-${i}.md`] = `Source text ${i} about ${subject}.\n`;
      files[`wiki/sources/summary-${subject.toLowerCase()}-${i}.md`] =
        `---\ntitle: Summary of ${subject} ${i}\ntype: source\ndate_ingested: 2026-10-0${1 + i}\n---\n` +
        `This source explains ${subject.toLowerCase()} trade-offs.\n\nRelated: [[${subject.toLowerCase()}]], [[${subject} Lab]], ` +
        `[[summary-${subject.toLowerCase()}-${(i + 1) % 5}]]` + (i === 0 ? `, [[summary-${SUBJECTS[(s + 1) % 6].toLowerCase()}-0]]` : "") + ".\n";
    }
  });
  write(root, files);
  // index.md and log.md are pages; CLAUDE.md, outside wiki/, is not served; raw/ stays on the server.
  return { pages: 2 + SUBJECTS.length * 7, open: "wiki/sources/summary-caching-0.md", mdLink: null, concepts: SUBJECTS.length * 2 };
}

function plainMarkdown(root) {
  const files = { "README.md": "# Docs\n\nStart at [the guide](guide/intro.md).\n" };
  SUBJECTS.forEach((subject, s) => {
    for (let i = 0; i < 5; i++) {
      files[`guide/${subject.toLowerCase()}/${i}.md`] =
        `# ${subject} ${i}\n\nHow ${subject.toLowerCase()} works, step ${i}.\n\nNext: [step](${(i + 1) % 5}.md). ` +
        `Back to [intro](../intro.md).` + (i === 0 ? ` Compare [${SUBJECTS[(s + 1) % 6]}](../${SUBJECTS[(s + 1) % 6].toLowerCase()}/0.md).` : "") + "\n";
    }
  });
  files["guide/intro.md"] = "# Introduction\n\n" + SUBJECTS.map((s) => `- [${s}](${s.toLowerCase()}/0.md)`).join("\n") + "\n";
  write(root, files);
  return { pages: 2 + SUBJECTS.length * 5, open: "guide/caching/0.md", mdLink: "guide/caching/1.md" };
}

async function startGateway(folder, name) {
  const proc = spawn("node", ["server/dist/gateway.mjs", "--listen", `127.0.0.1:${PORT}`, "--refresh", "0", folder], {
    env: { ...process.env, READER_TOKEN: TOKEN },
    stdio: ["ignore", "ignore", "pipe"],
  });
  let log = "";
  proc.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) break;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  const kbs = await (await fetch(`${BASE}/api/kbs`, { headers: { authorization: `Bearer ${TOKEN}` } })).json();
  check(`${name}: layout detected`, kbs.kbs[0]?.layout === name, kbs.kbs[0]?.layout);
  return { stop: () => new Promise((r) => (proc.once("exit", r), proc.kill())), log: () => log };
}

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
const work = mkdtempSync(join(tmpdir(), "reader-layouts-"));

for (const [name, build] of [["obsidian", obsidianVault], ["llm-wiki", llmWiki], ["markdown", plainMarkdown]]) {
  const folder = join(work, name);
  const spec = build(folder);
  const gw = await startGateway(folder, name);
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-GB" });
  const page = await context.newPage();
  const problems = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));

  await page.goto(BASE + "/");
  await page.locator('.add-conn input[type="password"]').fill(TOKEN);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.locator(".home-head h1").waitFor();
  await page.locator(".nav .sync-idle").waitFor({ timeout: 60_000 });
  const stored = await page.evaluate(
    () => new Promise((resolve) => {
      const open = indexedDB.open("agent2reader");
      open.onsuccess = () => {
        const count = open.result.transaction("pages").objectStore("pages").count();
        count.onsuccess = () => resolve(count.result);
      };
    }),
  );
  check(`${name}: every note is on the device, raw sources are not`, stored === spec.pages, `${stored} of ${spec.pages}`);
  check(`${name}: the feed lists notes`, (await page.locator(".rows .row").count()) > 5);
  if (spec.concepts) {
    await page.getByRole("tab", { name: /^Concepts/ }).click();
    check(`${name}: concepts and entities are concept cards`, (await page.locator(".cards .card-item").count()) === spec.concepts);
  }

  await page.goto(`${BASE}/#/p/${encodeURIComponent(spec.open)}`);
  await page.locator(".prose").waitFor();
  const resolved = await page.locator(".prose a.wl:not(.ghost)").count();
  check(`${name}: links resolve`, resolved >= 2, `${resolved} links, ${await page.locator(".prose a.wl.ghost").count()} ghost`);
  if (spec.mdLink) {
    const md = page.locator(`.prose a.wl[data-path="${spec.mdLink}"]`);
    check(`${name}: a relative Markdown link opens the note in the app`, (await md.count()) > 0);
    await md.first().click();
    await page.waitForFunction((p) => decodeURIComponent(location.hash).includes(p), spec.mdLink);
    check(`${name}: and it navigates`, true);
  }
  if (name === "obsidian") {
    check("obsidian: attachments are no ghost links", (await page.locator(".prose .wl-file").count()) === 1);
    await page.locator(".prose .wl-file.shown img").waitFor();
    check("obsidian: a picture of the vault is shown", (await page.locator(".prose .wl-file img").evaluate((img) => img.decode().then(() => img.naturalWidth))) === 320);
    await page.goto(`${BASE}/#/p/${encodeURIComponent("Notes/Retrieval/Retrieval note 2.md")}`);
    await page.locator(".prose").waitFor();
    check("obsidian: an alias is listed as a backlink source", (await page.locator(".below details").count()) > 0);
  }

  await page.goto(BASE + "/#/map");
  await page.locator(".map-panel-body > p").first().waitFor({ timeout: 60_000 });
  const stats = (await page.locator(".map-panel-body > p").first().innerText()).replace(/\s+/g, " ");
  check(`${name}: the map draws the notes`, /^\d+ pages/.test(stats), stats);
  check(`${name}: no console or page errors`, problems.length === 0, problems.slice(0, 3).join(" | "));
  await context.close();
  await gw.stop();
}

await browser.close();
rmSync(work, { recursive: true, force: true });
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
