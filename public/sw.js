// App-shell cache only. Knowledge-base data never goes through this cache: pages live
// in IndexedDB, and /api/ and /auth/ requests always go to the network.
const CACHE = "agent2reader-shell-v1";
// Caches from before the first public release, when this app was called kb-reader.
const EARLIER = "kb-reader-";
// Every file of this build under assets/, written here by the build (vite.config.ts). The
// views load on demand (map, insights, Ask), so the page itself names only some of them.
const ASSETS = [];
const SHELL = ["./", "./manifest.webmanifest", "./icon.svg"];
// A connection that hangs must not keep the app from opening: after this, the cached page.
const SHELL_WAIT_MS = 3000;
// What a proxy in front answers when the gateway behind it is down.
const GATEWAY_DOWN = [502, 503, 504];
// A server that allows other origins varies its answers by Origin, and a page asks for some
// files with one: without this the cache would not find its own entries by address.
const ANY = { ignoreVary: true };

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // All or nothing: with a file missing this worker is not installed, the one before it
      // goes on, and the browser tries again on the next visit. The page comes last and only
      // here, so the cached page always finds the files it names.
      const missing = [];
      for (const asset of ASSETS) if (!(await cache.match(asset, ANY))) missing.push(asset);
      await cache.addAll(missing);
      await cache.addAll(SHELL);
    })(),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Other apps on this site have caches too: only the ones with this app's prefix.
      for (const key of await caches.keys()) if (key.startsWith("agent2reader-") && key !== CACHE) await caches.delete(key);
      // Files of earlier builds. Only below this app's own address: another copy of the app
      // may live elsewhere on the same site and shares the cache.
      const cache = await caches.open(CACHE);
      const here = new URL("./assets/", self.location.href).href;
      // The same for a cache of the earlier name. While one is there the app leaves its data under
      // that name too (src/lib/legacy.ts), so it goes only now that this worker's own is complete.
      const shell = SHELL.map((file) => new URL(file, self.location.href).href);
      for (const key of await caches.keys()) {
        if (!key.startsWith(EARLIER)) continue;
        const old = await caches.open(key);
        for (const req of await old.keys()) if (req.url.startsWith(here) || shell.includes(req.url)) await old.delete(req, ANY);
        if (!(await old.keys()).length) await caches.delete(key);
      }
      const current = new Set(ASSETS.map((a) => new URL(a, self.location.href).href));
      for (const req of await cache.keys()) if (req.url.startsWith(here) && !current.has(req.url)) await cache.delete(req, ANY);
    })(),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || /\/(api|auth)\//.test(url.pathname)) return;
  // Hashed assets never change: cache first. The shell itself: network first, so an update
  // shows up on the next load, with the cached copy as the fallback.
  event.respondWith(url.pathname.includes("/assets/") ? asset(req) : shell(req));
});

async function asset(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, ANY);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function shell(req) {
  const network = fetch(req);
  try {
    const res = await Promise.race([network, new Promise((resolve) => setTimeout(resolve, SHELL_WAIT_MS))]);
    // For a page load only. Any other error is the server's own, and has to be seen.
    if (res && !(req.mode === "navigate" && GATEWAY_DOWN.includes(res.status))) return res;
  } catch {
    // offline
  }
  network.catch(() => undefined); // given up on below when there is a cached copy
  const cache = await caches.open(CACHE);
  return (await cache.match(req, ANY)) ?? (req.mode === "navigate" ? await cache.match("./", ANY) : undefined) ?? network;
}
