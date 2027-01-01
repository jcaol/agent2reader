// @vitest-environment node
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Source } from "../../server/src/entry";
import { createGateway } from "../../server/src/http";
import { S3Source } from "../../server/src/s3";
import { PageStore } from "../../server/src/store";

/*
 * The time limit of a storage request against a server that takes the connection and never
 * answers, with the garbage collector running all the while: in a gateway it runs within the
 * limit, and an abort signal that only the collected objects passed on is then lost. Without
 * the forced collection these tests pass on code that waits for five minutes.
 */
setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc") as () => void;

const TOKEN = "t".repeat(24);

let mode: "ok" | "silent" | "half" | "no-reads" = "ok";
let held = 0;
let calls: string[] = [];
let storage: Server;
let endpoint = "";
let collecting: ReturnType<typeof setInterval>;
const servers: Server[] = [];

const port = (server: Server) => (server.address() as AddressInfo).port;
const listen = (server: Server, at = 0) => {
  servers.push(server);
  return new Promise<void>((r) => server.listen(at, "127.0.0.1", r));
};

beforeAll(async () => {
  storage = createServer((req, res) => {
    const listing = req.url!.includes("list-type");
    calls.push(`${req.method} ${listing ? "list" : "file"}`);
    req.resume();
    held += 1;
    res.once("close", () => (held -= 1)); // answered, or let go by the other side
    if (mode === "half") return void res.write("<ListBucketResult>"); // the headers and a start, then silence
    if (mode === "silent" || (mode === "no-reads" && !listing)) return;
    if (!listing) return void res.end("# A page");
    const files = Array.from({ length: 60 }, (_, i) => `<Contents><Key>p${i}.md</Key><LastModified>2026-11-01T00:00:00.000Z</LastModified><ETag>"e${i}"</ETag><Size>8</Size></Contents>`);
    res.end(`<ListBucketResult><IsTruncated>false</IsTruncated>${files.join("")}</ListBucketResult>`);
  });
  await listen(storage);
  endpoint = `http://127.0.0.1:${port(storage)}`;
});
beforeEach(() => {
  mode = "ok";
  calls = [];
  collecting = setInterval(gc, 50);
});
afterEach(() => {
  clearInterval(collecting);
  mode = "ok"; // whoever tries again gets an answer
  storage.closeAllConnections();
});
afterAll(() => servers.forEach((s) => s.close()));

/*
 * No test here depends on how fast the machine is: what should be answered has a limit it never
 * reaches (AMPLE), what should not has LIMIT_MS, and the only times compared are lower bounds and
 * PATIENCE_MS, which is far from both the limit and the 300 s after which fetch() gives up itself.
 */
const LIMIT_MS = 2000;
const AMPLE_MS = 120_000;
const PATIENCE_MS = 30_000;
const TEST_MS = 90_000;

const s3 = (timeoutMs: number) => new S3Source({ endpoint, bucket: "b", accessKeyId: "a", secretAccessKey: "s", timeoutMs });
/** The short limit only for what the storage does not answer in the present mode. */
function source(): Source {
  const [ample, short] = [s3(AMPLE_MS), s3(LIMIT_MS)];
  const lists = () => (mode === "silent" || mode === "half" ? short : ample);
  const reads = () => (mode === "ok" ? ample : short);
  return {
    describe: () => "s3",
    topLevel: () => lists().topLevel(),
    list: () => lists().list(),
    read: (path) => reads().read(path),
    create: (path, content) => reads().create(path, content),
  };
}
/** How `work` ended; "still waiting" long after the limit. */
async function outcome(work: Promise<unknown>): Promise<string> {
  let timer: ReturnType<typeof setTimeout>;
  const patience = new Promise<string>((r) => (timer = setTimeout(r, PATIENCE_MS, "still waiting")));
  return Promise.race([work.then(() => "answered", (e: Error) => e.name), patience]).finally(() => clearTimeout(timer));
}

describe("a storage that never answers", () => {
  it.each(["silent", "half"] as const)("is given up at the limit for listings, reads and writes (%s)", async (m) => {
    mode = m;
    const short = s3(LIMIT_MS);
    // A write is judged by its status alone, which "half" sends.
    if (m === "half") await s3(AMPLE_MS).create("answers/a.md", "text");
    const started = performance.now();
    const work: Promise<unknown>[] = [short.list(), short.topLevel(), short.read("a.md")];
    expect(await Promise.all(work.map(outcome))).toEqual(["TimeoutError", "TimeoutError", "TimeoutError"]);
    expect(performance.now() - started).toBeGreaterThan(LIMIT_MS - 50);
    // One wait each, not three. (Only what the storage saw: a request can be given up before.)
    expect(calls.filter((c) => c.startsWith("GET")).length).toBeLessThanOrEqual(3);
    if (m === "silent") {
      expect(await outcome(short.create("answers/a.md", "text"))).toBe("Unconfirmed");
      expect(calls.filter((c) => c.startsWith("PUT")).length).toBeLessThanOrEqual(1);
    }
    // And the storage is not left with requests nobody waits for.
    await vi.waitFor(() => expect(held).toBe(0), { timeout: PATIENCE_MS, interval: 50 });
  }, TEST_MS);

  it("is named as the problem of a KB that stays readable, and the KB recovers by itself", async () => {
    const store = new PageStore({ name: "kb", source: source(), preset: "markdown", refreshSeconds: 0 });
    await store.refresh(true);
    mode = "silent";
    expect(await outcome(store.refresh())).toBe("answered");
    expect(store.info()).toMatchObject({ problem: "storage could not be read (timed out)", counts: { wiki: 60 } });
    mode = "ok";
    await store.refresh();
    expect(store.info()).not.toHaveProperty("problem");
  }, TEST_MS);

  it("does not make each file of a large KB wait in turn, nor serve the KB without them", async () => {
    mode = "no-reads";
    const store = new PageStore({ name: "kb", source: source(), preset: "markdown", refreshSeconds: 0 });
    expect(await outcome(store.refresh())).toBe("Error");
    expect(store.info().problem).toMatch(/^60 of 60 files could not be read: storage could not be read \(timed out\) \(.+ and 57 more; see the gateway's log\)$/);
    expect(store.loaded).toBe(false);
    // Those under way together, and the few begun before the third gave up; not all 60.
    expect(calls.filter((c) => c === "GET file").length).toBeLessThanOrEqual(14);
    mode = "ok";
    await store.refresh();
    expect(store.info()).toMatchObject({ counts: { wiki: 60 } });
  }, TEST_MS);

  it("does not keep a request for a KB that was never read waiting: not yet, then why", async () => {
    mode = "silent";
    const make = (name: string, limit: number) => new PageStore({ name, source: s3(limit), preset: "markdown", refreshSeconds: 3600 });
    const [first, failed] = [make("first", AMPLE_MS), make("failed", LIMIT_MS)];
    expect(await outcome(failed.refresh())).toBe("TimeoutError");
    // Not due again while this test runs, however slow the machine.
    vi.spyOn(failed, "refresh").mockImplementation(async () => false);
    const probe = createServer();
    await listen(probe);
    const at = port(probe);
    await new Promise<void>((r) => probe.close(() => r()));
    const gateway = createGateway(
      { stores: [first, failed], token: TOKEN, allowedHosts: [], allowedOrigins: [], webDir: null, login: null, trustProxy: false, refreshWaitMs: 300, log: () => {} },
      { host: "127.0.0.1", port: at },
    );
    await listen(gateway, at);
    const get = async (kb: string) => {
      const res = await fetch(`http://127.0.0.1:${at}/api/kbs/${kb}/catalog`, { headers: { authorization: `Bearer ${TOKEN}` } });
      return { status: res.status, ...(await res.json()).error };
    };
    let given = false; // has the storage request ended?
    first.refresh().catch(() => undefined).finally(() => (given = true));
    expect(await get("first")).toMatchObject({ status: 503, code: "not_indexed", message: expect.stringContaining("does not answer") });
    expect(given).toBe(false); // answered while the storage was still silent
    expect(await get("failed")).toMatchObject({ status: 503, code: "not_indexed", message: expect.stringContaining("(storage could not be read (timed out))") });
    gateway.closeAllConnections();
  }, TEST_MS);
});
