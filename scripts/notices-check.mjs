// Is the licence of every package in the bundles in the notices file?
//
//   node scripts/notices-check.mjs dist/third-party-notices.txt
//
// The build writes that file from package-lock.json. This asks the bundlers instead: it bundles
// the app (with the map's worker), the gateway and both Cloudflare Workers again in memory, and
// lists the packages whose code ended up in the output.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";
import { build } from "vite";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const packages = new Map(); // "name version" -> the bundles it is in

function add(file, bundle) {
  const at = file.replace(/^\0/, "").replace(/\?.*$/, "").match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  if (!at) return;
  const { name, version } = JSON.parse(readFileSync(join(at[1], "package.json"), "utf8"));
  const key = `${name} ${version}`;
  packages.set(key, (packages.get(key) ?? new Set()).add(bundle));
}

const record = (bundle) => ({
  name: "record-packages",
  generateBundle(_, output) {
    for (const chunk of Object.values(output)) {
      for (const [id, module] of Object.entries(chunk.modules ?? {})) if (module.renderedLength > 0) add(id, bundle);
    }
  },
});
await build({
  root: ROOT, configFile: join(ROOT, "vite.config.ts"), logLevel: "error",
  build: { write: false }, plugins: [record("app")], worker: { plugins: () => [record("map worker")] },
});
for (const [bundle, entry, platform] of [
  ["gateway", "server/src/main.ts", "node"], ["Worker", "worker/src/index.ts", "neutral"], ["Worker with D1", "worker/src/cloud/main.ts", "neutral"],
]) {
  const { metafile } = await esbuild.build({
    entryPoints: [join(ROOT, entry)], absWorkingDir: ROOT, bundle: true, write: false, metafile: true, format: "esm", platform,
    outfile: "out.mjs", logLevel: "error", mainFields: ["module", "main"], external: ["node:*", "cloudflare:*"],
  });
  for (const output of Object.values(metafile.outputs)) {
    for (const [file, { bytesInOutput }] of Object.entries(output.inputs)) if (bytesInOutput > 0) add(join(ROOT, file), bundle);
  }
}

const entries = new Map(readFileSync(process.argv[2], "utf8").split(/\n\n-{78}\n\n/).slice(1).map((part) => {
  const [title, ...text] = part.split("\n");
  return [title.split(" ").slice(0, 2).join(" "), text.join("\n")];
}));
// Words every licence in use has, and a bare title or a lone copyright line does not.
const isLicence = (text) => text.length > 400 && /permission|permitted|licen[cs]e/i.test(text) && /warrant/i.test(text);
const bad = [...packages].filter(([key]) => !isLicence(entries.get(key) ?? ""));
for (const [key, bundles] of bad) console.error(`${key} (in: ${[...bundles].join(", ")}): ${entries.has(key) ? "no licence text" : "not listed"}`);
if (!packages.size) console.error("no package found in the bundles: this check no longer works");
console.log(`     ${packages.size} packages in the bundles, ${entries.size} in the notices`);
process.exit(bad.length || !packages.size ? 1 : 0);
