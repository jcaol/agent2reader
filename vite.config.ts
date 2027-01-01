import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

// Shown at the foot of the side menu, so a reader can tell which build they have.
const version = (JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string }).version;
let commit = "";
try {
  commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
} catch {
  // not a git checkout (a release tarball): the version alone
}

/**
 * Writes the build's own file list into dist/sw.js, so the service worker can fetch every view
 * and the map's worker ahead of time. Read from the directory, not from the bundle: whatever
 * was written is what a browser may ask for. A new list is also what makes browsers notice a
 * new service worker.
 */
function precacheList(): Plugin {
  return {
    name: "precache-list",
    apply: "build",
    writeBundle(options) {
      const dir = options.dir!;
      const file = join(dir, "sw.js");
      const source = readFileSync(file, "utf8");
      const assets = readdirSync(join(dir, "assets")).sort().map((name) => `./assets/${name}`);
      const filled = source.replace("const ASSETS = [];", `const ASSETS = ${JSON.stringify(assets)};`);
      if (filled === source) this.error("public/sw.js has no empty ASSETS list to fill in");
      writeFileSync(file, filled);
    },
  };
}

interface LockEntry { version?: string; license?: string; dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> }

/**
 * Writes dist/third-party-notices.txt: the licence of every package the app and the gateway are
 * built from. Their code is copied into the bundles, the minifier drops its comments, and MIT,
 * BSD and Apache-2.0 all ask for the notice to travel with the copy. Taken from the lock file, so
 * it lists every runtime dependency, also the few of which only the types are used. A package
 * published without its licence file takes the text from third-party/<name>.txt; without one the
 * build stops, since the app may not be passed on without that notice.
 * scripts/notices-check.mjs compares the result with what is really in the bundles.
 */
function thirdPartyNotices(): Plugin {
  const root = new URL("./", import.meta.url);
  return {
    name: "third-party-notices",
    apply: "build",
    writeBundle(options) {
      const lock = (JSON.parse(readFileSync(new URL("package-lock.json", root), "utf8")) as { packages: Record<string, LockEntry> }).packages;
      const names = (e: LockEntry) => Object.keys({ ...e.dependencies, ...e.optionalDependencies });
      const seen = new Set<string>();
      const queue = names(lock[""]).map((name) => ({ from: "", name }));
      for (let next = queue.pop(); next; next = queue.pop()) {
        // As Node looks for it: beside the package that asks, then in each folder above.
        let from = next.from;
        while (from && !lock[`${from}/node_modules/${next.name}`]) from = from.slice(0, Math.max(0, from.lastIndexOf("/node_modules/")));
        const key = `${from ? `${from}/` : ""}node_modules/${next.name}`;
        if (seen.has(key) || !lock[key] || !existsSync(new URL(key, root))) continue;
        seen.add(key);
        for (const name of names(lock[key])) queue.push({ from: key, name });
      }
      const parts = [...seen].sort().map((key) => {
        const name = key.split("node_modules/").pop()!;
        const title = `${name} ${lock[key].version} (${lock[key].license})`;
        const files = readdirSync(new URL(key, root)).filter((f) => /^(licen[cs]e|notice|copying)/i.test(f)).sort().map((f) => `${key}/${f}`);
        const kept = `third-party/${name.replace("/", "__")}.txt`;
        if (!files.some((f) => !/\/notice[^/]*$/i.test(f)) && existsSync(new URL(kept, root))) files.unshift(kept);
        const texts = files.map((f) => ({ f, text: readFileSync(new URL(f, root), "utf8").trim() }));
        if (!texts.some(({ f, text }) => text && !/\/notice[^/]*$/i.test(f))) {
          this.error(`${title} has no licence file: put the text from its source repository, with its copyright line, in ${kept}`);
        }
        return [title, ...texts.map(({ text }) => text)].join("\n\n");
      });
      if (parts.length === 0) this.error("no runtime dependency found in package-lock.json");
      const head = "agent2reader is distributed under the MIT License. It contains code from these packages, each under its own licence.";
      writeFileSync(join(options.dir!, "third-party-notices.txt"), [head, ...parts].join(`\n\n${"-".repeat(78)}\n\n`) + "\n");
    },
  };
}

export default defineConfig({
  plugins: [react(), precacheList(), thirdPartyNotices()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit),
    __APP_BUILT__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  // Relative asset URLs: the build works at any path behind a reverse proxy.
  base: "./",
  build: {
    target: "es2022",
    sourcemap: false,
    // The version and the licence, readable in the file itself: the minifier may write the
    // version in any kind of quotes, and scripts/package-check.sh looks for it.
    rolldownOptions: {
      output: { postBanner: (chunk) => (chunk.isEntry ? `/*! ${JSON.stringify({ name: "agent2reader", version, license: "MIT" })} */` : "") },
    },
  },
  // The map's layout worker is a module, loaded from this origin like any other script.
  worker: { format: "es" },
  server: { port: 5173, strictPort: true },
  test: {
    environment: "jsdom",
    setupFiles: ["tests/setup.ts"],
    include: ["tests/**/*.test.ts", "worker/test/**/*.test.ts"],
    // For a test that hangs. How fast the machine is, or how busy, is no reason to fail: a shared
    // CI runner takes ten times as long as a desk.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
