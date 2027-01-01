// A device that used the app under its earlier name, kb-reader (src/lib/legacy.ts): what it stored
// is there after the update, whatever goes wrong on the way.
import { IDBFactory } from "fake-indexeddb";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requests, serve, text, until } from "./app-harness";
import { bodies, catalog } from "./fixtures";

const OLD = "kb-reader";
const NEW = "agent2reader";
const own = { id: "id-own", label: "Notes", url: "https://kb.example.org", token: "a-gateway-token", kb: "notes" };
const site = { id: "id-site", label: "alpha", url: "", token: "", kb: "alpha", session: true };
const SETTINGS = { v: 2, lang: "en", theme: "dark", connections: [own, site], activeId: "id-own", ask: { provider: "anthropic", apiKey: "a-stored-key", model: "claude-opus-5-5" } };
const STORED: Record<string, string> = {
  "settings.v1": JSON.stringify(SETTINGS),
  "starred.id-own": '["wiki/gardening.md"]',
  "recents.id-site": '["wiki/index.md","wiki/gardening.md"]',
  "site-login": "1",
  "signout-pending": "1",
  remember: "1",
  "persist-asked": "1",
};
const mark = { id: "m1", connId: "id-own", path: "wiki/gardening.md", title: "Gardening", quote: "like sun", prefix: "", suffix: "", note: "a note of mine", createdAt: 1 };

/** The app as a page that just opened has it: nothing known, nothing open. */
async function page() {
  vi.resetModules();
  const [legacy, settings, session, place, store, files] = await Promise.all([
    import("../src/lib/legacy"), import("../src/lib/settings"), import("../src/lib/session"), import("../src/lib/place"), import("../src/lib/db"), import("../src/lib/files-db"),
  ]);
  return { ...legacy, settings, session, place, store, files };
}
/** What is under a name in the storage, without the name. */
const under = (name: string, storage: Storage = localStorage) =>
  Object.fromEntries(Object.keys(storage).filter((k) => k.startsWith(`${name}.`)).map((k) => [k.slice(name.length + 1), storage.getItem(k)]));
const put = (name: string, values: Record<string, string>) => {
  for (const [key, value] of Object.entries(values)) localStorage.setItem(`${name}.${key}`, value);
};
const shells = (...names: string[]) => vi.stubGlobal("caches", { keys: async () => names });

/** A database as an earlier version made it. Left open, as by a tab that still shows that version. */
function openOld(name = OLD, version = 3): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (name.endsWith("-files")) {
        d.createObjectStore("files", { keyPath: "id" }).createIndex("byConn", "connId");
        d.createObjectStore("bytes");
        return;
      }
      for (const store of ["catalogs", "layouts", "visits"]) d.createObjectStore(store, { keyPath: "connId" });
      d.createObjectStore("pages", { keyPath: ["connId", "path"] }).createIndex("byConn", "connId");
      d.createObjectStore("marks", { keyPath: "id" }).createIndex("byConn", "connId");
      req.transaction!.objectStore("marks").put(mark);
      for (const p of bodies().values()) req.transaction!.objectStore("pages").put({ ...p, connId: "id-own" });
      req.transaction!.objectStore("catalogs").put({ connId: "id-own", catalog: catalog(), syncedAt: 1 });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const names = async () => (await indexedDB.databases()).map((d) => `${d.name} ${d.version}`).sort();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("indexedDB", new IDBFactory());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("what was stored under the earlier name", () => {
  it("is under the new one before anything reads it, all of it, and nothing is left behind", async () => {
    put(OLD, STORED);
    localStorage.setItem("another-app.settings", "x");
    sessionStorage.setItem(`${OLD}.place`, '{"hash":"#/","y":900,"rows":60}');
    const app = await page();
    await app.moveIn();
    expect(under(NEW)).toEqual(STORED);
    expect(under(OLD)).toEqual({});
    expect(localStorage.getItem("another-app.settings")).toBe("x");
    expect(app.settings.loadSettings()).toMatchObject({ theme: "dark", connections: [own, site], activeId: "id-own", ask: { apiKey: "a-stored-key" } });
    expect(app.settings.loadList("starred", "id-own")).toEqual(["wiki/gardening.md"]);
    expect(app.session.signOutPending()).toBe(true);
    window.location.hash = "#/";
    expect(app.place.savedRows()).toBe(60);
    expect(Object.keys(sessionStorage)).toEqual([`${NEW}.place`]);
  });

  it("keeps its language: the Chinese of that time is Cantonese, also while that version still reads it", async () => {
    const v2 = { ...SETTINGS, lang: "zh-Hant", langBefore: "en", ask: { ...SETTINGS.ask, answerLang: "zh-Hant" } };
    put(OLD, { "settings.v1": JSON.stringify(v2) });
    shells(`${OLD}-shell-v1`);
    const during = await page();
    await during.moveIn();
    expect(during.settings.loadSettings()).toMatchObject({ lang: "yue", langBefore: "en", ask: { answerLang: "yue" } });
    during.settings.changeSettings(during.settings.loadSettings(), { fontSize: 20 });
    expect(JSON.parse(under(OLD)["settings.v1"]!)).toMatchObject({ v: 2, lang: "zh-Hant", langBefore: "en", fontSize: 20, ask: { answerLang: "zh-Hant", apiKey: "a-stored-key" } });
    // Written Chinese is not something that version has.
    const chosen = during.settings.changeSettings(during.settings.loadSettings(), { lang: "zh-Hant", langBefore: "yue" });
    expect(during.settings.loadSettings()).toMatchObject({ lang: "zh-Hant", langBefore: "yue" });
    during.settings.changeSettings(chosen, { lang: "yue", langBefore: "en" });

    shells();
    const after = await page();
    await after.moveIn();
    expect(after.settings.loadSettings()).toMatchObject({ lang: "yue", langBefore: "en", fontSize: 20, ask: { answerLang: "yue" } });
    after.settings.saveSettings(after.settings.loadSettings());
    expect(JSON.parse(under(NEW)["settings.v1"]!)).toMatchObject({ v: 3, lang: "yue" });
  });

  it("is moved once: another start, or a second tab, changes nothing", async () => {
    put(OLD, STORED);
    await (await page()).moveIn();
    const app = await page();
    app.settings.saveList("starred", "id-own", []);
    const before = { ...localStorage };
    await app.moveIn();
    await (await page()).moveIn();
    expect({ ...localStorage }).toEqual(before);
  });

  it("a new device never sees the earlier name", async () => {
    const app = await page();
    await app.moveIn();
    app.settings.saveSettings(app.settings.loadSettings());
    await app.store.loadMarks("x");
    await app.files.fileOwners();
    expect(Object.keys(localStorage)).toEqual([`${NEW}.settings.v1`]);
    expect(await names()).toEqual([`${NEW} 4`, `${NEW}-files 1`]);
  });
});

describe("a move that stops half-way", () => {
  it.each([["before the settings", false], ["before the earlier keys were removed", true]])("%s is finished by the next start", async (_when, complete) => {
    put(OLD, STORED);
    const { "settings.v1": settings, ...rest } = STORED;
    put(NEW, rest);
    if (complete) localStorage.setItem(`${NEW}.settings.v1`, settings);
    await (await page()).moveIn();
    expect(under(NEW)).toEqual(STORED);
    expect(under(OLD)).toEqual({});
  });

  it("without room everything stays as it was and in use, until there is room", async () => {
    put(OLD, STORED);
    const real = Storage.prototype.setItem;
    let room = 3;
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith(NEW) && --room < 0) throw new DOMException("full", "QuotaExceededError");
      real.call(this, key, value);
    });
    const app = await page();
    await app.moveIn();
    expect(under(OLD)).toEqual(STORED);
    expect(under(NEW)).toEqual({});
    // A change is kept where the next start looks for it.
    app.settings.changeSettings(app.settings.loadSettings(), { fontSize: 20 });
    app.settings.saveList("starred", "id-own", ["wiki/index.md"]);
    expect(under(NEW)).toEqual({});
    full.mockRestore();

    const next = await page();
    await next.moveIn();
    expect(next.settings.loadSettings()).toMatchObject({ fontSize: 20, connections: [own, site], ask: { apiKey: "a-stored-key" } });
    expect(next.settings.loadList("starred", "id-own")).toEqual(["wiki/index.md"]);
    expect(under(OLD)).toEqual({});
  });

  it("a browser that does not let the storage be read does not stop the app, and nothing new hides the old data", async () => {
    put(OLD, STORED);
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    const app = await page();
    await app.moveIn();
    app.settings.saveSettings(app.settings.loadSettings());
    spy.mockRestore();
    expect(under(NEW)).toEqual({});
  });
});

describe("while the earlier version can still start here", () => {
  it("its names stay in use, so that it finds everything without a connection; then they go", async () => {
    put(OLD, STORED);
    (await openOld()).close();
    shells(`${OLD}-shell-v1`, `${NEW}-shell-v1`);
    const app = await page();
    await app.moveIn();
    expect(app.settings.loadSettings().ask.apiKey).toBe("a-stored-key");
    app.settings.saveList("starred", "id-own", ["wiki/index.md"]);
    await app.store.saveMark({ ...mark, id: "m2" });
    expect(under(NEW)).toEqual({});
    expect(under(OLD)["starred.id-own"]).toBe('["wiki/index.md"]');
    const old = await openOld(); // the version it asks for
    expect(old.version).toBe(3);
    old.close();

    // The tabs hear from each other under that name: settings and a sign-out.
    const heard: string[] = [];
    const stops = [app.settings.onSettingsChanged(() => heard.push("settings")), app.session.onSignOutElsewhere(() => heard.push("sign-out"))];
    window.dispatchEvent(new StorageEvent("storage", { key: `${OLD}.settings.v1` }));
    window.dispatchEvent(new StorageEvent("storage", { key: `${OLD}.signout-pending`, newValue: "1" }));
    expect(heard).toEqual(["settings", "sign-out"]);
    stops.forEach((stop) => stop());

    shells(`${NEW}-shell-v1`, "another-app");
    const next = await page();
    await next.moveIn();
    expect(under(OLD)).toEqual({});
    expect(next.settings.loadList("starred", "id-own")).toEqual(["wiki/index.md"]);
    expect((await next.store.loadMarks("id-own")).map((m) => m.id)).toEqual(["m1", "m2"]);
  });

  it.each([["never answers", () => new Promise(() => undefined)], ["fails", () => Promise.reject(new Error("x"))]])("a browser that %s is taken to have it", async (_what, keys) => {
    put(OLD, STORED);
    vi.stubGlobal("caches", { keys });
    const app = await page();
    await app.moveIn();
    expect(under(OLD)).toEqual(STORED);
    expect(app.settings.loadSettings().connections).toHaveLength(2);
  });

  it("is not asked once the data has moved", async () => {
    put(NEW, STORED);
    put(OLD, { "starred.id-own": '["wiki/index.md"]' });
    shells(`${OLD}-shell-v1`);
    await (await page()).moveIn();
    expect(under(OLD)).toEqual({});
  });
});

describe("something under both names: the earlier version ran after the move", () => {
  const added = { ...own, id: "id-added", url: "https://other.example.org", token: "another-token" };
  const both = async (theirs: Record<string, string>, mine: Record<string, string> = STORED) => {
    put(NEW, mine);
    put(OLD, theirs);
    await (await page()).moveIn();
    expect(under(OLD)).toEqual({});
    return under(NEW) as Record<string, string>;
  };

  it("keeps the settings of this version, with the gateways added there", async () => {
    const theirs = { ...SETTINGS, theme: "light", ask: { ...SETTINGS.ask, apiKey: "" }, connections: [{ ...own, id: "id-again" }, { ...site, id: "id-other", kb: "beta" }, added] };
    const now = await both({ "settings.v1": JSON.stringify(theirs) });
    expect(JSON.parse(now["settings.v1"])).toEqual({ ...SETTINGS, connections: [own, site, added] });
  });

  it("adds the stars and pages of the other, newest of this version first", async () => {
    const now = await both({ "starred.id-own": '["wiki/index.md","wiki/gardening.md"]', "recents.id-own": '["wiki/index.md"]' });
    expect(now["starred.id-own"]).toBe('["wiki/gardening.md","wiki/index.md"]');
    expect(now["recents.id-own"]).toBe('["wiki/index.md"]');
  });

  it("finds the stars of a KB that got another id there", async () => {
    const theirs = { ...SETTINGS, connections: [{ ...own, id: "id-again" }, { ...site, id: "id-listed-again" }] };
    const now = await both({ "settings.v1": JSON.stringify(theirs), "starred.id-again": '["wiki/index.md"]', "starred.id-listed-again": '["wiki/a.md"]', "recents.id-listed-again": '["wiki/b.md"]' });
    expect(now).toEqual({ ...STORED, "starred.id-own": '["wiki/gardening.md","wiki/index.md"]', "starred.id-site": '["wiki/a.md"]', "recents.id-site": '["wiki/index.md","wiki/gardening.md","wiki/b.md"]' });
  });

  it("does not bring back what somebody read who has signed out since", async () => {
    const now = await both({ "starred.id-site": '["wiki/private.md"]' }, { "settings.v1": JSON.stringify({ ...SETTINGS, connections: [own] }) });
    expect(JSON.stringify(now)).not.toContain("private");
  });

  it("finishes a sign-out the other could not, and otherwise keeps its own notes", async () => {
    const mine = { ...STORED, "signout-pending": "0" };
    expect(await both({ "signout-pending": "1", "site-login": "0", remember: "0" }, mine)).toEqual(STORED);
    localStorage.clear();
    expect(await both({ "signout-pending": "0" }, STORED)).toEqual(STORED);
  });

  it.each(["{not json", "null", '{"theme":"dark"}', '{"connections":5}'])("is not confused by %s", async (broken) => {
    expect(await both({ "settings.v1": broken, "starred.id-own": broken })).toEqual(STORED);
  });
});

describe("the databases of the earlier name", () => {
  it("stay in use, with the highlights, notes and pages, and no copy is made", async () => {
    (await openOld()).close();
    (await openOld(`${OLD}-files`, 1)).close();
    const { store, files } = await page();
    expect(await store.loadMarks("id-own")).toEqual([mark]);
    expect(await store.loadPages("id-own")).toHaveLength(4);
    await store.saveMark({ ...mark, id: "m2" });
    await files.fileOwners();
    expect(await names()).toEqual([`${OLD} 4`, `${OLD}-files 1`]);
  });

  it("of every version are brought up to date", async () => {
    const req = indexedDB.open(OLD, 1);
    await new Promise<void>((resolve) => {
      req.onupgradeneeded = () => {
        req.result.createObjectStore("catalogs", { keyPath: "connId" });
        req.result.createObjectStore("pages", { keyPath: ["connId", "path"] }).createIndex("byConn", "connId");
      };
      req.onsuccess = () => (req.result.close(), resolve());
    });
    const { store } = await page();
    await store.saveMark(mark);
    expect(await store.loadMarks("id-own")).toEqual([mark]);
    expect(await names()).toEqual([`${OLD} 4`]);
  });

  it("are found without indexedDB.databases(), which not every browser has", async () => {
    (await openOld()).close();
    Object.defineProperty(indexedDB, "databases", { value: undefined });
    expect(await (await page()).store.loadMarks("id-own")).toEqual([mark]);
  });

  it("are not taken for missing when they cannot be opened: the next use asks again", async () => {
    (await openOld()).close();
    const { store } = await page();
    const real = indexedDB.open.bind(indexedDB);
    vi.spyOn(indexedDB, "open").mockImplementationOnce(() => {
      throw new DOMException("x", "UnknownError");
    });
    await expect(store.loadMarks("id-own")).rejects.toThrow();
    vi.mocked(indexedDB.open).mockImplementation(real);
    expect(await store.loadMarks("id-own")).toEqual([mark]);
    expect(await names()).toEqual([`${OLD} 4`]);
  });

  it("are left alone where this version has its own already", async () => {
    await (await page()).store.saveMark({ ...mark, id: "new" });
    (await openOld()).close();
    const { store } = await page();
    expect((await store.loadMarks("id-own")).map((m) => m.id)).toEqual(["new"]);
    expect(await names()).toEqual([`${NEW} 4`, `${OLD} 3`]);
  });
});

describe("a tab of the earlier version, still open", () => {
  it("is told to start over, and cannot come back to the database", async () => {
    put(OLD, STORED);
    const tab = await openOld();
    const told = new Promise<void>((resolve) => {
      // What that version does: db.ts has let go at `versionchange`, and reloaded, since before the name changed.
      tab.onversionchange = () => (tab.close(), resolve());
    });
    const app = await page();
    await app.moveIn();
    expect(await app.store.loadMarks("id-own")).toEqual([mark]);
    await told;
    // It would find no settings, give the KBs new ids and clear the highlights of the old ones.
    await expect(openOld()).rejects.toMatchObject({ name: "VersionError" });
  });

  it("that does not let go is waited for, and the app says so", async () => {
    const tab = await openOld();
    const { store } = await page();
    const events: string[] = [];
    store.setStorageHandler((kind) => events.push(kind));
    const marks = store.loadMarks("id-own");
    await vi.waitFor(() => expect(events).toEqual(["waiting"]));
    tab.close();
    expect(await marks).toEqual([mark]);
  });
});

describe("whether a site has a sign-in, asked of a server from before the name changed or after", () => {
  it.each([
    ["before", { "x-kb-reader-login": "1" }, "anon"],
    ["after (it sends both)", { "x-agent2reader-login": "1", "x-kb-reader-login": "1" }, "anon"],
    ["one that sends the new name only", { "x-agent2reader-login": "1" }, "anon"],
    ["one without a sign-in", {}, "none"],
  ] as const)("%s", async (_server, headers, mode) => {
    vi.stubGlobal("fetch", async (url: string) =>
      new Response(JSON.stringify(url.endsWith("/auth/me") ? { error: { code: "login_required" } } : { ok: true }), {
        status: url.endsWith("/auth/me") ? 401 : 200,
        headers: { "content-type": "application/json", ...headers },
      }));
    const { session } = await page();
    expect(await session.probeSession()).toEqual({ mode });
    expect(localStorage.getItem(`${NEW}.site-login`)).toBe(mode === "anon" ? "1" : "0");
  });
});

it("the app opens on what the earlier version left, offline and without a question", async () => {
  const { "signout-pending": _settled, ...kept } = STORED;
  put(OLD, kept);
  (await openOld()).close();
  serve({}, () => "offline");
  window.location.hash = "#/marks";
  document.body.innerHTML = '<div id="root"></div>';
  vi.resetModules();
  await act(async () => void (await import("../src/main")));
  await until(() => text().includes("a note of mine"), "the highlight with its note");
  await act(async () => void (window.location.hash = "#/"));
  await until(() => text().includes("Gardening"), "the home view");
  expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  expect(document.querySelector(".login, .add-conn")).toBeNull();
  expect(requests.length).toBeGreaterThan(0);
  expect(under(OLD)).toEqual({});
});
