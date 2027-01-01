import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as store from "../src/lib/db";
import { requests, saved, serve, session, start, stop, text, until } from "./app-harness";

const own = { ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" };
const pagesAsked = () => requests.filter((r) => r.endsWith("/pages")).length;

/** A plain connection to the same database, as another tab would hold. */
const openRaw = (version: number, upgrade?: (db: IDBDatabase) => void) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("agent2reader", version);
    req.onupgradeneeded = () => upgrade?.(req.result);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
const dropDatabase = () =>
  new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase("agent2reader");
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(async () => {
  await stop();
  vi.restoreAllMocks();
});

// First in this file: no connection to the database exists yet.
describe("a browser that will not open its storage", () => {
  it("says so and still reads online; the next use tries again", async () => {
    const open = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    saved({ connections: [own], activeId: own.id });
    serve({ login: false });
    await start();
    await until(() => text().includes("Gardening"), "the KB, read online");
    expect(text()).toContain("This browser's storage can't be opened");
    expect(text()).not.toContain("First sync in progress");
    await stop();

    open.mockRestore();
    await expect(store.loadCatalog(own.id)).resolves.toBeUndefined();
  });
});

describe("a device without room", () => {
  it("says so, reads on, and does not ask for the same pages again and again", async () => {
    const real = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === "pages") throw new DOMException("full", "QuotaExceededError");
      return real.apply(this, args);
    });
    saved({ connections: [own], activeId: own.id });
    serve({ login: false });
    await start();
    await until(() => text().includes("Gardening"), "the KB, read online");
    expect(text()).toContain("no storage space left");
    expect(text()).not.toContain("Sync failed");
    const asked = pagesAsked();
    expect(asked).toBe(2); // the batch that did not fit, then once more into memory
    for (let i = 0; i < 3; i++) await act(async () => window.dispatchEvent(new Event("online")));
    await until(() => text().includes("Synced"), "the later syncs");
    expect(pagesAsked()).toBe(asked);
    // The device never claims a copy it does not have.
    expect(await store.loadCatalog(own.id)).toBeUndefined();
  });

  it("recognises the error however the browser reports it", async () => {
    expect(store.isQuotaError(new DOMException("x", "QuotaExceededError"))).toBe(true);
    expect(store.isQuotaError(new DOMException("x", "NS_ERROR_DOM_QUOTA_REACHED"))).toBe(true);
    expect(store.isQuotaError(new DOMException("x", "AbortError"))).toBe(false);
    expect(store.isQuotaError(null)).toBe(false);
  });
});

describe("two versions of the app open at once", () => {
  it("the older one lets go, so the newer one can upgrade", async () => {
    const events: string[] = [];
    store.setStorageHandler((kind) => events.push(kind));
    await store.loadCatalog("x"); // holds version 4
    const newer = await openRaw(5);
    expect(events).toEqual(["outdated"]);
    newer.close();
    await dropDatabase();
  });

  it("the newer one says it is waiting, and goes on once the older one is closed", async () => {
    const events: string[] = [];
    store.setStorageHandler((kind) => events.push(kind));
    await dropDatabase();
    const older = await openRaw(2, (db) => {
      db.createObjectStore("catalogs", { keyPath: "connId" });
      db.createObjectStore("pages", { keyPath: ["connId", "path"] }).createIndex("byConn", "connId");
      db.createObjectStore("layouts", { keyPath: "connId" });
    });
    const waiting = store.loadMarks("x");
    await vi.waitFor(() => expect(events).toEqual(["waiting"]), { timeout: 30_000 });
    older.close();
    await expect(waiting).resolves.toEqual([]);
  });
});

describe("asking the browser to keep the copy", () => {
  const persist = vi.fn(async () => true);
  beforeEach(() => {
    persist.mockClear();
    Object.defineProperty(navigator, "storage", { value: { persist, persisted: async () => false }, configurable: true });
  });
  afterEach(() => {
    delete (navigator as { storage?: unknown }).storage;
  });

  it("after a first full copy, and once on a device that already had one", async () => {
    await store.askToPersist(false);
    await store.askToPersist(false);
    expect(persist).toHaveBeenCalledTimes(1);
    await store.askToPersist(true);
    expect(persist).toHaveBeenCalledTimes(2);
  });

  it("happens after the first sync, not before", async () => {
    saved({ connections: [own], activeId: own.id });
    serve({ login: false });
    await start();
    await until(() => persist.mock.calls.length === 1, "the request");
    expect(await store.loadPages(own.id)).toHaveLength(5);
  });
});
