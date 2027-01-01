import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Db from "../src/lib/db";
import { requests, saved, serve, session, start, stop, text, until } from "./app-harness";
import { bodies, catalog } from "./fixtures";

// Reading every page body, held back until the test lets it finish.
const gate = vi.hoisted(() => ({ open: () => undefined as void, wait: Promise.resolve() }));
vi.mock("../src/lib/db", async (original) => {
  const real = await original<typeof Db>();
  return { ...real, loadPages: async (id: string) => (await gate.wait, real.loadPages(id)) };
});
const store = await import("../src/lib/db");

const own = { ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" };

describe("starting with a copy on the device", () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    gate.wait = new Promise((resolve) => (gate.open = resolve));
    saved({ connections: [own], activeId: own.id });
    await store.savePages(own.id, [...bodies().values()]);
    await store.saveCatalog(own.id, catalog());
    serve({ login: false });
  });
  afterEach(async () => {
    gate.open();
    await stop();
    await store.clearConnection(own.id);
  });

  it("draws the home view before the page bodies are read, and syncs only after", async () => {
    await start();
    await until(() => text().includes("Gardening"), "the home view");
    expect(text()).not.toContain("Tomatoes like sun");
    expect(requests.filter((r) => /catalog|pages/.test(r))).toEqual([]);
    gate.open();
    await until(() => text().includes("Tomatoes like sun"), "the previews");
    await until(() => text().includes("Synced"), "the sync");
    // Only what the device lacked (the index page), not the KB over again.
    expect(await store.loadPages(own.id)).toHaveLength(5);
  });

  it("opens a page from the device without waiting for the others, or for the network", async () => {
    await start("#/p/wiki%2Fgardening.md");
    await until(() => text().includes("Tomatoes like sun"), "the page");
    expect(requests.filter((r) => r.includes("/page?"))).toEqual([]);
  });
});
