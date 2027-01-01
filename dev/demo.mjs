// `npm run demo`: two synthetic KBs in .demo/ (made once), served by this repo's gateway.
//
//   npm run build && npm run demo          # http://127.0.0.1:8791/ ; token below
//   npm run dev                            # or the Vite app on :5173, connected to it
//   DEMO_NOTES=mixed npm run demo          # 3,300 pages in Chinese and English instead, for the browser checks
//
// Without DEMO_NOTES the notes are the English ones (dev/demo_english.py). Nothing here touches a
// bucket. The bearer token is fixed and public.
import { spawn, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TOKEN = "demo-token-demo-token";
const PORT = process.env.DEMO_PORT ?? "8791";

const mixed = (articles, concepts) => ["--notes", "mixed", "--articles", String(articles), "--concepts", String(concepts)];
const SETS = {
  english: { notes: ["--notes", "english"], alpha: ["--notes", "english", "--areas", "agents,caching"] },
  mixed: { notes: mixed(350, 2600), work: mixed(12, 40) },
};
const SET = process.env.DEMO_NOTES || "english";
if (!Object.hasOwn(SETS, SET)) {
  console.error(`demo: DEMO_NOTES is one of ${Object.keys(SETS).join(", ")}, not ${JSON.stringify(SET)}`);
  process.exit(2);
}
const KBS = SETS[SET];
// A folder for each set: what is there already is not written again.
const DEMO = join(process.env.DEMO_DIR ?? join(ROOT, ".demo"), SET);
for (const [name, options] of Object.entries(KBS)) {
  const dir = join(DEMO, name);
  if (existsSync(dir)) continue;
  console.error(`demo: writing ${name} (${options.join(" ")}) ...`);
  execFileSync("python3", [join(ROOT, "dev/demo_folder.py"), dir, ...options], { stdio: "inherit" });
}

const gateway = join(ROOT, "server/dist/gateway.mjs");
if (!existsSync(gateway)) {
  console.error("demo: build the gateway first: npm run build (or npm run build:gateway)");
  process.exit(2);
}
const args = [gateway, "--listen", `127.0.0.1:${PORT}`, "--allow-origin", "http://localhost:5173", "--refresh", "30"];
if (existsSync(join(ROOT, "dist/index.html"))) args.push("--web-dir", join(ROOT, "dist"));
args.push(...Object.keys(KBS).map((name) => join(DEMO, name)));
console.error(`demo: http://127.0.0.1:${PORT}/  token: ${TOKEN}`);
const child = spawn(process.execPath, args, { stdio: "inherit", env: { ...process.env, READER_TOKEN: TOKEN } });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
child.on("exit", (code) => process.exit(code ?? 0));
