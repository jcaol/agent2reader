// public/sw.js in a stand-in for the service worker's world: what it caches, what it throws
// away, and how long it waits for a page. The real thing runs in dev/e2e.mjs.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SOURCE = readFileSync("public/sw.js", "utf8");
const BASE = "https://reader.example.org/app/";
const abs = (url: string) => new URL(url, BASE).href;

type Handler = (event: Record<string, unknown>) => void;
class FakeCache {
  held = new Map<string, Response>();
  constructor(private readonly get: (url: string) => Promise<Response>) {}
  key = (req: string | { url: string }) => abs(typeof req === "string" ? req : req.url);
  // As a browser: an answer that varies by Origin is not found by address alone.
  private find = (req: string | { url: string }, opts?: { ignoreVary?: boolean }) => {
    const res = this.held.get(this.key(req));
    return res?.headers.has("vary") && !opts?.ignoreVary ? undefined : res;
  };
  match = async (req: string | { url: string }, opts?: { ignoreVary?: boolean }) => this.find(req, opts)?.clone();
  put = async (req: string | { url: string }, res: Response) => void this.held.set(this.key(req), res);
  delete = async (req: string | { url: string }, opts?: { ignoreVary?: boolean }) => !!this.find(req, opts) && this.held.delete(this.key(req));
  keys = async () => [...this.held.keys()].map((url) => ({ url }));
  addAll = async (urls: string[]) => {
    const got = await Promise.all(urls.map(async (u) => [u, await this.get(abs(u))] as const));
    if (got.some(([, res]) => !res.ok)) throw new TypeError("a file is missing");
    for (const [u, res] of got) await this.put(u, res);
  };
}

function worker(assets: string[], network: (url: string) => Promise<Response>) {
  const handlers: Record<string, Handler> = {};
  const cache = new FakeCache(network);
  const dropped: string[] = [];
  const scope = {
    location: { href: abs("sw.js"), origin: new URL(BASE).origin },
    addEventListener: (type: string, fn: Handler) => (handlers[type] = fn),
    skipWaiting() {},
    clients: { claim() {} },
  };
  const all = new Map([["agent2reader-shell-v0", new FakeCache(network)], ["agent2reader-shell-v1", cache], ["another-app", new FakeCache(network)]]);
  const caches = {
    open: async (key: string) => all.get(key) ?? all.set(key, new FakeCache(network)).get(key)!,
    keys: async () => [...all.keys()],
    delete: async (key: string) => (dropped.push(key), all.delete(key)),
  };
  const filled = SOURCE.replace("const ASSETS = [];", `const ASSETS = ${JSON.stringify(assets)};`);
  new Function("self", "caches", "fetch", filled)(scope, caches, (req: { url: string }) => network(req.url));
  const fire = async (type: string) => {
    const waits: Promise<unknown>[] = [];
    handlers[type]({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };
  const load = (url: string, mode = "navigate"): Promise<Response> => {
    let answer: Promise<Response> | undefined;
    handlers.fetch({ request: { url: abs(url), method: "GET", mode }, respondWith: (p: Promise<Response>) => (answer = p) });
    return answer ?? Promise.reject(new Error("not handled"));
  };
  return { cache, caches, dropped, fire, load };
}

const online = async (url: string) => new Response(`from the network: ${url}`);

describe("service worker", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("caches every file of the build at install, the views not opened yet included", async () => {
    const { cache, fire } = worker(["./assets/index-1.js", "./assets/MapView-1.js"], online);
    await fire("install");
    expect([...cache.held.keys()]).toEqual(["assets/index-1.js", "assets/MapView-1.js", "", "manifest.webmanifest", "icon.svg"].map(abs));
  });

  it("keeps the page that works when a file of the new build cannot be fetched", async () => {
    const { cache, fire } = worker(["./assets/index-2.js"], async (url) => new Response("x", { status: url.endsWith("index-2.js") ? 404 : 200 }));
    await cache.put("./", new Response("the page of build 1"));
    await expect(fire("install")).rejects.toThrow();
    expect(await (await cache.match("./"))!.text()).toBe("the page of build 1");
  });

  it("drops the files of earlier builds, and only this app's", async () => {
    const { cache, dropped, fire } = worker(["./assets/index-2.js"], online);
    for (const url of ["./assets/index-1.js", "./assets/index-2.js", "./icon.svg", "/other/assets/index-1.js"]) {
      await cache.put(url, new Response("x", { headers: { vary: "origin" } }));
    }
    await fire("activate");
    expect([...cache.held.keys()]).toEqual(["./assets/index-2.js", "./icon.svg", "/other/assets/index-1.js"].map(abs));
    expect(dropped).toEqual(["agent2reader-shell-v0"]);
  });

  // The app was called kb-reader: its cache of that time goes like an outdated one.
  const EARLIER = ["./", "./manifest.webmanifest", "./icon.svg", "./assets/index-0.js"];

  it("takes the place of the cache under the app's earlier name, once its own is complete", async () => {
    const { caches, cache, dropped, fire, load } = worker(["./assets/index-1.js"], online);
    const old = await caches.open("kb-reader-shell-v1");
    for (const url of EARLIER) await old.put(url, new Response("earlier", { headers: { vary: "origin" } }));
    await fire("install");
    expect([...old.held.keys()]).toEqual(EARLIER.map(abs)); // the worker before it still serves from there
    await fire("activate");
    expect(dropped).toEqual(["agent2reader-shell-v0", "kb-reader-shell-v1"]);
    expect([...cache.held.keys()]).toEqual(["./assets/index-1.js", "./", "./manifest.webmanifest", "./icon.svg"].map(abs));
    expect(await (await load("./assets/index-1.js", "cors")).text()).toContain("index-1.js");
  });

  it("leaves that cache as it is when a file of the new build cannot be fetched", async () => {
    const { caches, dropped, fire } = worker(["./assets/index-1.js"], async (url) => new Response("x", { status: url.endsWith("index-1.js") ? 404 : 200 }));
    const old = await caches.open("kb-reader-shell-v1");
    for (const url of EARLIER) await old.put(url, new Response("earlier"));
    await expect(fire("install")).rejects.toThrow();
    expect([...old.held.keys()]).toEqual(EARLIER.map(abs));
    expect(dropped).toEqual([]);
  });

  it("leaves in it what belongs to another copy of the app on this site", async () => {
    const { caches, dropped, fire } = worker([], online);
    const old = await caches.open("kb-reader-shell-v1");
    const other = ["/other/", "/other/icon.svg", "/other/assets/index-0.js"];
    for (const url of [...EARLIER, ...other]) await old.put(url, new Response("earlier"));
    await fire("activate");
    expect([...old.held.keys()]).toEqual(other.map(abs));
    expect(dropped).toEqual(["agent2reader-shell-v0"]);
  });

  it("opens the cached page after three seconds when the network hangs", async () => {
    const { cache, load } = worker([], () => new Promise(() => undefined));
    await cache.put("./", new Response("the cached page"));
    let shown = "";
    void load("./").then(async (res) => (shown = await res.text()));
    await vi.advanceTimersByTimeAsync(2900);
    expect(shown).toBe("");
    await vi.advanceTimersByTimeAsync(200);
    expect(shown).toBe("the cached page");
  });

  it("prefers the network for the page, and the cache when offline", async () => {
    const up = worker([], online);
    await up.cache.put("./", new Response("the cached page"));
    expect(await (await up.load("./")).text()).toContain("from the network");
    const down = worker([], () => Promise.reject(new TypeError("offline")));
    await down.cache.put("./", new Response("the cached page"));
    expect(await (await down.load("./?from=home")).text()).toBe("the cached page");
    await expect(down.load("./other.txt", "cors")).rejects.toThrow("offline");
  });

  it.each([502, 503, 504])("opens the cached page when a proxy answers %i for a gateway that is down", async (status) => {
    const { cache, load } = worker([], async () => new Response("the proxy's error page", { status }));
    expect(await (await load("./")).text()).toBe("the proxy's error page"); // nothing cached: say what there is
    await cache.put("./", new Response("the cached page"));
    expect(await (await load("./")).text()).toBe("the cached page");
    expect(await (await load("./?from=home")).text()).toBe("the cached page");
    // Only a page load: a file asked for by the app gets the answer as it is.
    expect((await load("./manifest.webmanifest", "cors")).status).toBe(status);
    await expect(load("./api/kbs", "cors")).rejects.toThrow("not handled");
  });

  it.each([500, 501, 404, 403, 429])("shows the server's own answer when it is %i", async (status) => {
    const { cache, load } = worker([], async () => new Response("the server's answer", { status }));
    await cache.put("./", new Response("the cached page"));
    const res = await load("./");
    expect([res.status, await res.text()]).toEqual([status, "the server's answer"]);
  });

  it("waits for a slow network when nothing is cached", async () => {
    const { load } = worker([], (url) => new Promise((resolve) => setTimeout(() => resolve(new Response(`late: ${url}`)), 9000)));
    const res = load("./");
    await vi.advanceTimersByTimeAsync(9000);
    expect(await (await res).text()).toContain("late");
  });

  it("never touches the API or sign-in", async () => {
    const { load } = worker([], online);
    await expect(load("./api/kbs", "cors")).rejects.toThrow("not handled");
    await expect(load("./auth/me", "cors")).rejects.toThrow("not handled");
  });
});
