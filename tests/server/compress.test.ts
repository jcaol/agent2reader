// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createGateway } from "../../server/src/http";
import { FolderSource } from "../../server/src/source";
import { PageStore } from "../../server/src/store";

const counts = vi.hoisted(() => ({ gzip: 0, gzipSync: 0 }));
vi.mock("node:zlib", async (original) => {
  const zlib = await original<typeof import("node:zlib")>();
  const gzip = (...args: unknown[]) => {
    counts.gzip += 1;
    return (zlib.gzip as unknown as (...a: unknown[]) => void)(...args);
  };
  const gzipSync = (...args: Parameters<typeof zlib.gzipSync>) => {
    counts.gzipSync += 1;
    return zlib.gzipSync(...args);
  };
  return { ...zlib, gzip, gzipSync, default: { ...zlib, gzip, gzipSync } };
});

const root = mkdtempSync(join(tmpdir(), "reader-gz-"));
let server: Server | undefined;
afterAll(() => {
  server?.close();
  rmSync(root, { recursive: true, force: true });
});

describe("compressing answers", () => {
  it("compresses a catalogue once per version, and never on the event loop", async () => {
    for (let i = 0; i < 60; i++) writeFileSync(join(root, `n${i}.md`), `# ${i}`);
    const store = new PageStore({ name: "big", source: new FolderSource(root), preset: "markdown", refreshSeconds: 60 });
    const probe = createServer();
    await new Promise<void>((r) => probe.listen(0, "127.0.0.1", r));
    const port = (probe.address() as AddressInfo).port;
    await new Promise<void>((r) => probe.close(() => r()));
    server = createGateway(
      { stores: [store], token: null, allowedHosts: [], allowedOrigins: [], webDir: null, login: null, trustProxy: false, log: () => {} },
      { host: "127.0.0.1", port },
    );
    await new Promise<void>((r) => server!.listen(port, "127.0.0.1", r));
    const pages = async () => {
      const res = await fetch(`http://127.0.0.1:${port}/api/kbs/big/catalog`);
      expect(res.headers.get("content-encoding")).toBe("gzip");
      return (await res.json()).pages.length;
    };
    expect(await Promise.all([pages(), pages(), pages()])).toEqual([60, 60, 60]);
    expect(counts).toEqual({ gzip: 1, gzipSync: 0 });
    writeFileSync(join(root, "new.md"), "# new");
    await store.refresh(true);
    expect(await pages()).toBe(61);
    expect(counts).toEqual({ gzip: 2, gzipSync: 0 });
  });
});
