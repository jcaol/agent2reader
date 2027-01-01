import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as store from "../src/lib/db";
import type { Mark } from "../src/lib/marks";
import { signOut, signOutPending } from "../src/lib/session";
import { type Lang, loadLang } from "../src/lib/i18n";
import { DEFAULT_SETTINGS, saveList, storedConnectionIds } from "../src/lib/settings";
import { type Answer, click, requests, saved, serve, session, SETTINGS_KEY, type Site, start, stop, stored, text, until } from "./app-harness";
import type { Catalog } from "../src/lib/types";
import { bodies, catalog } from "./fixtures";

const mark = (connId: string): Mark => ({
  id: `m-${connId}`, connId, path: "wiki/gardening.md", title: "Gardening", quote: "Tomatoes", prefix: "", suffix: "", note: "mine", createdAt: 1,
});

/** What an earlier visit left on the device for a connection. */
async function keepCopy(connId: string): Promise<void> {
  await store.savePages(connId, [...bodies().values()]);
  await store.saveCatalog(connId, catalog());
  await store.saveMark(mark(connId));
}

beforeEach(async () => {
  // The app remembers an unfinished sign-out in memory as well: settle the last test's.
  serve({});
  await signOut();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(async () => {
  await stop();
  for (const kb of ["alpha", "beta"]) await store.clearConnection(`id-${kb}`);
});

describe("a KB the server lists as unavailable", () => {
  it("keeps its connection, its copy and its highlights, and says so", async () => {
    saved({ connections: [session("alpha"), session("beta")], activeId: "id-alpha" });
    await keepCopy("id-alpha");
    serve({ user: "ann", kbs: [{ name: "alpha", available: false, problem: "access denied" }, { name: "beta", available: true }] }, (path) =>
      path.startsWith("/api/kbs/alpha/") ? { status: 502, body: { error: { code: "storage_error", message: "x" } } } : undefined,
    );
    await start();
    await until(() => text().includes("cannot read this KB's storage"), "the problem notice");
    expect(text()).toContain("access denied");
    expect(stored().connections.map((c) => c.id)).toEqual(["id-alpha", "id-beta"]);
    expect(await store.loadMarks("id-alpha")).toHaveLength(1);
    expect(await store.loadPages("id-alpha")).toHaveLength(4);
    expect(text()).toContain("Gardening");
  });

  it("is forgotten once it is gone from the list", async () => {
    saved({ connections: [session("alpha"), session("beta")], activeId: "id-alpha" });
    await keepCopy("id-alpha");
    serve({ user: "ann", kbs: [{ name: "beta", available: true }] }, (path) =>
      path.startsWith("/api/kbs/alpha/") ? { status: 404, body: { error: { code: "not_found", message: "x" } } } : undefined,
    );
    await start();
    await until(() => stored().connections.length === 1, "the connection to go");
    expect(stored()).toMatchObject({ activeId: "id-beta", connections: [{ id: "id-beta" }] });
    await until(async () => (await store.loadMarks("id-alpha")).length === 0, "the copy to go");
    expect(await store.loadPages("id-alpha")).toEqual([]);
  });
});

describe("settings changed in another tab", () => {
  it("shows up here, and this tab's next change keeps it", async () => {
    const own = { ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" };
    saved({ connections: [own], activeId: "id-alpha" });
    await keepCopy("id-alpha");
    serve({ login: false });
    await start();
    await until(() => text().includes("Gardening"), "the home view");

    const other = { ...own, id: "id-beta", label: "Second KB", kb: "beta" };
    await act(async () => {
      saved({ connections: [own, other], activeId: "id-beta", ask: { ...DEFAULT_SETTINGS.ask, apiKey: "key-from-the-other-tab" } });
      window.dispatchEvent(new StorageEvent("storage", { key: SETTINGS_KEY }));
    });
    await until(() => text().includes("Second KB"), "the KB added in the other tab");
    await act(async () => document.querySelector<HTMLElement>(".theme-toggle")!.click());
    expect(stored()).toMatchObject({ theme: "dark", ask: { apiKey: "key-from-the-other-tab" }, connections: [{ id: "id-alpha" }, { id: "id-beta" }] });
    expect((document.querySelector(".kb-switch") as HTMLSelectElement).value).toBe("id-alpha");
  });
});

const API_KEY = "sk-ant-test-not-a-real-key";

/** Signed in, with traces of reading everywhere the app keeps any. */
async function reading(extra?: Site): Promise<void> {
  const own = { id: "id-own", label: "Own gateway", url: "https://kb.example.org", token: "t", kb: "own" };
  saved({ connections: [session("alpha"), own], activeId: "id-alpha", theme: "dark", ask: { ...DEFAULT_SETTINGS.ask, apiKey: API_KEY } });
  await keepCopy("id-alpha");
  for (const id of ["id-alpha", "id-own", "id-long-gone"]) {
    saveList("starred", id, ["wiki/private.md"]);
    saveList("recents", id, ["wiki/private.md"]);
  }
  sessionStorage.setItem("agent2reader.place", JSON.stringify({ hash: "#/ask?q=a%20private%20question", y: 40 }));
  serve({ user: "ann", kbs: [{ name: "alpha", available: true }] }, extra);
  window.confirm = () => true;
  await start("#/settings");
  await until(() => text().includes("Signed in: ann"), "the account card");
}

const everythingStored = () => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });

describe("signing out", () => {
  afterEach(() => store.clearConnection("id-own"));

  it("leaves nothing of the person on the device, and keeps language and theme", async () => {
    await reading();
    await click("Sign out");
    await until(() => document.querySelector(".login") || text().includes("Own gateway"), "the signed-out app");
    await until(async () => (await store.loadPages("id-alpha")).length === 0, "the copy to go");
    expect(requests).toContain("POST /auth/logout");
    expect(await store.loadMarks("id-alpha")).toEqual([]);
    expect(await store.loadVisit("id-alpha")).toBeUndefined();
    const kept = everythingStored();
    expect(kept).not.toContain(API_KEY);
    expect(kept).not.toContain("private%20question");
    expect(Object.keys(localStorage).filter((k) => /starred|recents/.test(k)).sort()).toEqual(["agent2reader.recents.id-own", "agent2reader.starred.id-own"]);
    expect(stored()).toMatchObject({ lang: "en", theme: "dark", connections: [{ id: "id-own" }], ask: { apiKey: "" } });
    expect(text()).not.toContain("Sign-out is not finished");
  });

  it.each<[string, Answer]>([
    ["offline", "offline"],
    ["a server error", { status: 503 }],
    ["a rate limit", { status: 429 }],
    ["a refusal", { status: 403 }],
    ["a page in its place", { body: "<h1>Hotel Wi-Fi</h1>", headers: { "content-type": "text/html" } }],
    ["a page that calls itself JSON", { body: "<h1>Hotel Wi-Fi</h1>" }],
    ["our words in a page", { body: '{"ok":true}', headers: { "content-type": "text/html" } }],
    ["an empty 200", { body: "", headers: { "content-type": "text/plain" } }],
    ["an empty 200 that calls itself JSON", { body: "" }],
    ["a 204", { status: 204 }],
    ["sent on to a page", { body: "<h1>Sign in</h1>", headers: { "content-type": "text/html" }, redirected: true }],
    ["sent on to other JSON", { body: { ok: true }, redirected: true }],
    ["JSON of another service", { body: { status: "ok" } }],
    ["JSON null", { body: "null" }],
    ["a 201", { status: 201, body: { ok: true } }],
    ["a proxy's own sign-in", { status: 401, body: "<h1>Sign in</h1>", headers: { "content-type": "text/html" } }],
  ])("says so when it did not reach the site (%s), and still clears the device", async (_what, answer) => {
    await reading((path) => (path === "/auth/logout" ? answer : undefined));
    await click("Sign out");
    await until(() => text().includes("Sign-out is not finished"), "the warning");
    expect(await store.loadPages("id-alpha")).toEqual([]);
    expect(everythingStored()).not.toContain(API_KEY);

    // Next start, still no luck: nobody is signed in as the last person.
    await stop();
    serve({ user: "ann", kbs: [{ name: "alpha", available: true }] }, (path) => (path === "/auth/logout" ? answer : undefined));
    await start();
    await until(() => text().includes("Sign-out is not finished"), "the warning after a restart");
    expect(requests).not.toContain("GET /auth/me");
    expect(stored().connections.map((c) => c.id)).toEqual(["id-own"]);

    // Back online: it goes through by itself.
    serve({ user: null });
    await act(async () => window.dispatchEvent(new Event("online")));
    await until(() => !text().includes("Sign-out is not finished"), "the sign-out to finish");
    expect(requests).toContain("POST /auth/logout");
    expect(signOutPending()).toBe(false);
  });

  it("is finished with the answer our servers give", async () => {
    // server/src/login.ts, worker/src/app.ts and worker/src/cloud/auth.ts all send this.
    await reading((path) => (path === "/auth/logout" ? { status: 200, body: '{"ok":true}', headers: { "content-type": "application/json; charset=utf-8" } } : undefined));
    await click("Sign out");
    await until(() => !text().includes("Signing out") && requests.includes("POST /auth/logout"), "the sign-out");
    expect(signOutPending()).toBe(false);
    expect(text()).not.toContain("Sign-out is not finished");
  });

  it("the sign-in form carries the warning when nothing else is left to read", async () => {
    saved({ connections: [session("alpha")], activeId: "id-alpha" });
    localStorage.setItem("agent2reader.signout-pending", "1");
    let down = true;
    serve({ user: "ann", kbs: [] }, (path) => (path === "/auth/logout" && down ? { status: 503 } : undefined));
    await start("#/login");
    await until(() => document.querySelector(".login")?.textContent?.includes("Sign-out is not finished"), "the warning on the form");
    down = false;
    await click("Try again now");
    await until(() => !text().includes("Sign-out is not finished"), "the sign-out to finish");
  });

  it("a batch on its way does not come back after the copy was cleared", async () => {
    let release = () => undefined as void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const cat = catalog();
    cat.version = "v2";
    cat.pages = cat.pages.map((p) => ({ ...p, etag: "new" }));
    await reading(async (path) => {
      if (path === "/api/kbs/alpha/catalog") return { body: cat };
      if (path === "/api/kbs/alpha/pages") await gate;
      return undefined;
    });
    await until(() => requests.includes("POST /api/kbs/alpha/pages"), "the batch to be asked for");
    await click("Sign out");
    await act(async () => release());
    await until(() => !text().includes("Signing out"), "the sign-out");
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(await store.loadPages("id-alpha")).toEqual([]);
    expect(await store.loadCatalog("id-alpha")).toBeUndefined();
  });

  const PENDING = "agent2reader.signout-pending";
  const gates: (() => void)[] = [];
  const gate = () => {
    let open = () => undefined as void;
    const shut = new Promise<void>((resolve) => (open = resolve));
    gates.push(open);
    return { shut, open };
  };
  // A test that failed half-way must not leave a sign-out hanging for the next one.
  afterEach(() => gates.splice(0).forEach((open) => open()));
  const settle = () => act(async () => new Promise((r) => setTimeout(r, 60)));
  const twoKbs = { body: { kbs: [{ name: "alpha" }, { name: "beta" }] } };
  /** No KB of the site in the settings, none asked for, no copy of one on the device. */
  async function nothingCameBack(): Promise<void> {
    expect(stored().connections.map((c) => c.id)).toEqual(["id-own"]);
    expect(requests.filter((r) => r.includes("/api/kbs/beta/"))).toEqual([]);
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open("agent2reader");
      open.onsuccess = () => resolve(open.result);
    });
    const ids = await new Promise<string[]>((resolve) => {
      const all = db.transaction("catalogs").objectStore("catalogs").getAll();
      all.onsuccess = () => resolve(all.result.map((c: { connId: string }) => c.connId));
    });
    db.close();
    expect(ids.filter((id) => id !== "id-own")).toEqual([]);
  }

  it.each(["during", "after"])("a list of KBs that arrives %s the sign-out brings nothing back", async (when) => {
    const list = gate();
    const site = gate();
    await reading(async (path) => {
      if (path === "/api/kbs") return list.shut.then(() => twoKbs);
      if (path === "/auth/logout") await site.shut;
      return undefined;
    });
    await click("Sign out");
    await until(() => text().includes("Signing out"), "the sign-out to begin");
    if (when === "during") {
      list.open();
      await settle();
      await nothingCameBack();
    }
    site.open();
    await until(() => !text().includes("Signing out"), "the sign-out");
    list.open();
    await settle();
    await nothingCameBack();
  });

  it("a connection another tab writes back meanwhile is not synced, and goes too", async () => {
    const site = gate();
    saved({ connections: [session("alpha")], activeId: "id-alpha" }); // no other: the one that returns is opened
    serve({ user: "ann", kbs: [{ name: "alpha" }] }, async (path) => {
      if (path === "/auth/logout") await site.shut;
      return undefined;
    });
    window.confirm = () => true;
    await start("#/settings");
    await until(() => text().includes("Signed in: ann"), "the account card");
    await click("Sign out");
    await until(() => text().includes("Signing out"), "the sign-out to begin");
    await keepCopy("id-beta");
    await act(async () => {
      saved({ connections: [session("beta")], activeId: "id-beta" });
      window.dispatchEvent(new StorageEvent("storage", { key: SETTINGS_KEY }));
    });
    await settle();
    expect(requests.filter((r) => r.includes("/api/kbs/beta/"))).toEqual([]);
    site.open();
    await until(() => document.querySelector(".login"), "the sign-in form");
    expect(stored().connections).toEqual([]);
    expect(await store.loadPages("id-beta")).toEqual([]);
    expect(await store.loadMarks("id-beta")).toEqual([]);
  });

  it("another tab's sign-out reaches this one while it waits for its first KBs", async () => {
    const list = gate();
    saved({ connections: [{ id: "id-own", label: "Own gateway", url: "https://kb.example.org", token: "t", kb: "own" }], activeId: "id-own" });
    let out = false;
    serve({ user: "ann" }, async (path) => {
      if (path === "/api/kbs") return list.shut.then(() => twoKbs);
      return path === "/auth/me" && out ? { status: 401, body: {} } : undefined;
    });
    await start("#/settings");
    await until(() => text().includes("Signed in: ann") && requests.includes("GET /api/kbs"), "the account card");
    out = true;
    await act(async () => {
      localStorage.setItem(PENDING, "1");
      window.dispatchEvent(new StorageEvent("storage", { key: PENDING, newValue: "1" }));
    });
    list.open();
    await settle();
    await until(() => !text().includes("Signed in: ann"), "this tab to sign out");
    await nothingCameBack();
  });

  it.each([true, false])("a tab that hears of a sign-out late asks the site first (someone signed in since: %s)", async (since) => {
    let late = false;
    await reading((path) => (path === "/auth/me" && late && !since ? { status: 401, body: {} } : undefined));
    late = true;
    await act(async () => {
      localStorage.setItem(PENDING, "0");
      window.dispatchEvent(new StorageEvent("storage", { key: PENDING, newValue: "1" }));
    });
    await settle();
    expect(requests).not.toContain("POST /auth/logout");
    expect(stored().connections.map((c) => c.id)).toEqual(since ? ["id-alpha", "id-own"] : ["id-own"]);
    expect(await store.loadMarks("id-alpha")).toHaveLength(since ? 1 : 0);
    expect(stored().ask.apiKey).toBe(since ? API_KEY : "");
  });

  it("a session check from before the sign-out does not sign the person in again", async () => {
    const probe = gate();
    saved({ connections: [session("alpha")], activeId: "id-alpha" });
    let checks = 0;
    serve({ user: "ann" }, async (path) => {
      if (path === "/api/kbs") return twoKbs;
      if (path !== "/auth/me") return undefined;
      if (++checks > 1) return { status: 401, body: {} };
      return probe.shut.then(() => ({ body: { user: "ann" } }));
    });
    await start();
    await until(() => checks === 1, "the first check");
    await act(async () => {
      localStorage.setItem(PENDING, "1");
      window.dispatchEvent(new StorageEvent("storage", { key: PENDING, newValue: "1" }));
    });
    await until(() => document.querySelector(".login"), "the sign-in form");
    probe.open();
    await settle();
    expect(document.querySelector(".login")).not.toBeNull();
    expect(stored().connections).toEqual([]);
  });

  it("storage that cannot be read does not count as signed out", async () => {
    await reading((path) => (path === "/auth/logout" ? "offline" : undefined));
    await click("Sign out");
    await until(() => text().includes("Sign-out is not finished"), "the warning");
    const read = Storage.prototype.getItem;
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key: string) {
      if (key === PENDING) throw new DOMException("denied", "SecurityError");
      return read.call(this, key);
    });
    try {
      requests.length = 0;
      await click("Try again now");
      await until(() => requests.includes("POST /auth/logout"), "another try");
      expect(text()).toContain("Sign-out is not finished");
      serve({ user: null });
      await click("Try again now");
      await until(() => !text().includes("Sign-out is not finished"), "the sign-out to finish");
    } finally {
      spy.mockRestore();
    }
  });

  it("emptied storage does not either, and someone signing in from another tab is left alone", async () => {
    await reading((path) => (path === "/auth/logout" ? "offline" : undefined));
    await click("Sign out");
    await until(() => text().includes("Sign-out is not finished"), "the warning");
    localStorage.removeItem(PENDING);
    expect(signOutPending()).toBe(true);
    requests.length = 0;
    await click("Try again now"); // writes the mark again
    await until(() => requests.includes("POST /auth/logout"), "another try");
    await settle();

    localStorage.setItem(PENDING, "0"); // what a sign-in in another tab leaves
    requests.length = 0;
    await act(async () => window.dispatchEvent(new Event("online")));
    await until(() => !text().includes("Sign-out is not finished"), "the warning to go");
    expect(requests).not.toContain("POST /auth/logout");
  });

  it("forgets where questions went, and keeps the answer language and number of pages", async () => {
    await reading();
    const ask = { provider: "openai-compatible", apiKey: API_KEY, baseUrl: "https://llm.example.org/v1", model: "their-model", sources: 5, answerLang: "en", saveAnswers: false } as const;
    await act(async () => {
      saved({ ...stored(), ask });
      window.dispatchEvent(new StorageEvent("storage", { key: SETTINGS_KEY }));
    });
    await click("Sign out");
    await until(() => !document.body.textContent?.includes("Signing out") && requests.includes("POST /auth/logout"), "the sign-out");
    expect(stored().ask).toEqual({ ...DEFAULT_SETTINGS.ask, sources: 5, answerLang: "en" });
  });

  it("signs this tab out when another one did", async () => {
    await reading();
    let gone = false;
    serve({ user: "ann", kbs: [{ name: "alpha" }] }, (path) => (path === "/auth/me" && gone ? { status: 401, body: {} } : undefined));
    gone = true;
    await act(async () => {
      saved({ connections: [], activeId: "" });
      window.dispatchEvent(new StorageEvent("storage", { key: SETTINGS_KEY }));
    });
    await until(() => document.querySelector(".login"), "the sign-in form");
    expect(await store.loadPages("id-alpha")).toEqual([]);
    expect(everythingStored()).not.toContain("private%20question");
  });
});

describe("leftovers of connections that are gone", () => {
  it("are removed at the next start; the others stay", async () => {
    await keepCopy("id-alpha");
    await keepCopy("id-beta");
    saved({ connections: [{ ...session("beta"), session: undefined, url: "https://kb.example.org", token: "t" }], activeId: "id-beta" });
    serve({ login: false });
    await start();
    await until(async () => (await store.loadMarks("id-alpha")).length === 0, "the leftovers to go");
    expect(await store.loadPages("id-alpha")).toEqual([]);
    expect(await store.loadMarks("id-beta")).toHaveLength(1);
  });

  it("nothing is removed when the settings cannot be read", async () => {
    await keepCopy("id-alpha");
    for (const broken of [null, "{not json", '{"theme":"dark"}']) {
      if (broken === null) localStorage.removeItem(SETTINGS_KEY);
      else localStorage.setItem(SETTINGS_KEY, broken);
      expect(await store.clearLeftovers(storedConnectionIds)).toEqual([]);
    }
    expect(await store.loadMarks("id-alpha")).toHaveLength(1);
  });
});

describe("switching KB while a sync runs", () => {
  it("stops that sync, and never runs two at once", async () => {
    const own = (kb: string) => ({ ...session(kb), session: undefined, url: "https://kb.example.org", token: "t" });
    saved({ connections: [own("alpha"), own("beta")], activeId: "id-alpha" });
    let open = 0;
    let most = 0;
    const seen: string[] = [];
    serve({ login: false }, async (path, init) => {
      if (!path.endsWith("/catalog")) return undefined;
      most = Math.max(most, ++open);
      seen.push(path.split("/")[3]);
      // A slow server: only an abort ends the first two.
      const answered = seen.length > 2;
      await new Promise<void>((resolve) => (answered ? resolve() : init.signal!.addEventListener("abort", () => resolve())));
      open--;
      if (init.signal!.aborted) throw init.signal!.reason;
      return undefined;
    });
    await start();
    const choose = (id: string) =>
      act(async () => {
        const select = document.querySelector<HTMLSelectElement>(".kb-switch")!;
        select.value = id;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
    await until(() => seen.length === 1, "alpha to sync");
    await choose("id-beta");
    await until(() => seen.length === 2, "beta to sync");
    await choose("id-alpha");
    await until(() => text().includes("Gardening"), "alpha on screen");
    expect(seen).toEqual(["alpha", "beta", "alpha"]);
    expect(most).toBe(1);
    expect(await store.loadPages("id-beta")).toEqual([]);
  });
});

describe("asking with server search off", () => {
  it.each([[true, 1], [false, 0]])("server search %s: the question reaches the gateway's search %i times", async (serverSearch, times) => {
    const own = { ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" };
    saved({
      connections: [own], activeId: own.id, serverSearch,
      ask: { ...DEFAULT_SETTINGS.ask, provider: "openai-compatible", baseUrl: "https://llm.example.org/v1", model: "m" },
    });
    await keepCopy(own.id);
    let prompt = "";
    serve({ login: false }, (path, init) => {
      if (path === "/v1/chat/completions") prompt = String(init.body);
      return path.includes("/search?") ? { body: { mode: "keyword", hits: [] } } : undefined;
    });
    await start("#/ask?q=Which%20tomatoes%20like%20sun");
    await until(() => document.querySelector(".ask-form textarea"), "the Ask view");
    expect(text()).toContain(serverSearch ? "the question also goes to your gateway's search" : "Server search is off");
    await click("Ask");
    await until(() => prompt, "the question to be sent");
    expect(prompt).toContain("Tomatoes like sun"); // found either way
    const asked = requests.filter((r) => /tomatoes/i.test(decodeURIComponent(r)));
    expect(asked).toHaveLength(times);
    // The whole question, as typed.
    for (const r of asked) expect(new URL(r.split(" ")[1], "https://kb.example.org").searchParams.get("q")).toBe("Which tomatoes like sun");
  });
});

describe("a raw source that Ask picks", () => {
  it.each([true, false])("is fetched from the gateway when it is not on the device (server search %s)", async (serverSearch) => {
    const own = { ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" };
    saved({
      connections: [own], activeId: own.id, serverSearch,
      ask: { ...DEFAULT_SETTINGS.ask, provider: "openai-compatible", baseUrl: "https://llm.example.org/v1", model: "m" },
    });
    const cat = catalog();
    const raw = { ...cat.pages[0], path: "raw/zeppelin.md", title: "Zeppelin manual", kind: "raw", trust: "source", etag: "z", links: [], ghosts: [] } as Catalog["pages"][number];
    cat.pages.push(raw);
    await keepCopy(own.id);
    await store.saveCatalog(own.id, cat);
    let prompt = "";
    serve({ login: false, catalog: cat }, (path, init) => {
      if (path === "/v1/chat/completions") prompt = String(init.body);
      if (path.includes("/page?")) return { body: { path: raw.path, etag: "z", content: "Fill it with helium." } };
      return path.includes("/search?") ? { body: { mode: "keyword", hits: [{ path: raw.path, title: raw.title, score: 1, snippet: "" }] } } : undefined;
    });
    await start("#/ask?q=How%20does%20a%20zeppelin%20fly");
    await until(() => document.querySelector(".ask-form textarea"), "the Ask view");
    expect(requests.some((r) => r.includes("zeppelin.md"))).toBe(false);
    await click("Ask");
    await until(() => prompt, "the question to be sent");
    expect(prompt).toContain("Fill it with helium.");
    expect(requests.filter((r) => r.includes("/page?"))).toEqual([expect.stringContaining(encodeURIComponent(raw.path))]);
    expect(requests.some((r) => r.includes("/search?"))).toBe(serverSearch);
    // From now on it is kept, as if it had been opened.
    await until(async () => (await store.loadPage(own.id, raw.path))?.content, "the page to be kept");
  });
});

describe("what gateway search is said to do", () => {
  it.each([
    ["en", "each whole question you put to Ask AI", /semantic|meaning/i],
    ["yue", "「問 AI」成條問題", /語意|語義/],
    ["zh-Hant", "向「問 AI」提出的完整問題", /語意|語義/],
  ] as const)("Search and Settings say that Ask uses it, and claim no ranking by meaning (%s)", async (lang, words, claim) => {
    await loadLang(lang);
    const own = { ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" };
    for (const view of ["#/search", "#/settings"]) {
      saved({ connections: [own], activeId: own.id, lang });
      await keepCopy(own.id);
      serve({ login: false });
      await start(view);
      await until(() => text().includes(words), view);
      expect(text()).not.toMatch(claim);
      await stop();
    }
  });
});

describe("the Ask view", () => {
  it.each([
    ["en", "to Anthropic (claude-opus-5-5). The key"], ["yue", "送去 Anthropic (claude-opus-5-5)。Key"], ["zh-Hant", "傳送到 Anthropic（claude-opus-5-5）。金鑰"],
  ] as const)("says where a question goes, and to which model (%s)", async (lang, words) => {
    await loadLang(lang);
    const own = { ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" };
    saved({ connections: [own], activeId: own.id, lang, ask: { ...DEFAULT_SETTINGS.ask, model: "claude-opus-5-5" } });
    serve({ login: false });
    await start("#/ask");
    await until(() => document.querySelector(".ask-form textarea"), "the Ask view");
    expect(text()).toContain(words);
  });
});

describe("the language button", () => {
  const button = () => document.querySelector<HTMLButtonElement>(".lang-toggle")!;
  const open = async (patch: Parameters<typeof saved>[0]) => {
    const own = { ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" };
    saved({ connections: [own], activeId: own.id, ...patch });
    serve({ login: false });
    await start();
    await until(button, "the button");
  };

  it("goes to the language before this one and back", async () => {
    await loadLang("yue");
    await open({ lang: "yue", langBefore: "de" });
    expect([button().textContent, button().title]).toEqual(["DE", "切換做 Deutsch"]);
    await act(async () => button().click());
    await until(() => button().textContent === "粵", "German");
    expect(stored()).toMatchObject({ lang: "de", langBefore: "yue" });
    await act(async () => button().click());
    await until(() => button().textContent === "DE", "Cantonese");
  });

  it("leads to the settings when there is no other language to name", async () => {
    await open({ lang: "en" });
    expect([button().textContent, button().title]).toEqual(["EN", "Language"]);
    await act(async () => button().click());
    await until(() => window.location.hash === "#/settings" && document.querySelector(".settings"), "the settings");
    expect(stored().lang).toBe("en");
  });
});

describe("who wrote a page", () => {
  const cat = (trust: string, kind = "article") => {
    const c = catalog();
    Object.assign(c.pages[4], { trust, kind });
    return c;
  };
  const show = async (c: Catalog, lang: Lang, hash = "#/p/wiki%2Fgardening.md") => {
    await loadLang(lang);
    const own = { ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" };
    saved({ connections: [own], activeId: own.id, lang });
    serve({ login: false, catalog: c });
    await start(hash);
    await until(() => document.querySelector(".prose"), "the page");
    return document.querySelector(".page-head")!;
  };

  it.each([
    ["source", "article", "en", "Primary source"], ["source", "article", "yue", "原始來源"], ["source", "article", "zh-Hant", "原始來源"],
    ["derived", "concept", "en", "synthesised by AI"], ["derived", "concept", "yue", "呢頁係 AI"], ["derived", "concept", "zh-Hant", "由 AI 綜合"],
  ] as const)("a compiled page says so (%s, %s, %s)", async (trust, kind, lang, words) => {
    expect((await show(cat(trust, kind), lang)).textContent).toContain(words);
  });

  it.each((["en", "yue", "zh-Hant"] as const).flatMap((lang) => [["article", lang], ["concept", lang]] as const))("a note says nothing about it (%s, %s)", async (kind, lang) => {
    const head = await show(cat("unknown", kind), lang);
    expect(head.querySelector(".trust, .notice")).toBeNull();
    expect(head.textContent).not.toMatch(/AI|source|來源/i);
    expect(head.querySelector(".badge")!.getAttribute("title")).toBe("");
  });
});

describe("a page's original link", () => {
  it.each([["javascript:alert(1)", null], ["https://example.org/post", "https://example.org/post"]])("%s", async (address, href) => {
    const own = { ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" };
    saved({ connections: [own], activeId: own.id });
    const cat = catalog();
    cat.pages[4].original_link = address;
    serve({ login: false, catalog: cat });
    await start("#/p/wiki%2Fgardening.md");
    await until(() => document.querySelector(".prose"), "the page");
    const link = [...document.querySelectorAll("a.chip-btn")].find((a) => a.textContent === "Original link");
    expect(link?.getAttribute("href") ?? null).toBe(href);
  });
});

describe("a pasted key", () => {
  async function paste(ask: Partial<typeof DEFAULT_SETTINGS.ask>): Promise<void> {
    const own = { ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" };
    saved({ connections: [own], activeId: own.id, ask: { ...DEFAULT_SETTINGS.ask, ...ask } });
    serve({ login: false }, (path) => (/completions|messages/.test(path) ? { body: { model: "m" } } : undefined));
    await start("#/settings");
    await until(() => document.querySelector(".key-check"), "the key check");
    const input = document.querySelector<HTMLInputElement>('input[placeholder^="sk-ant"], input[placeholder^="May be empty"]')!;
    await act(async () => {
      input.dispatchEvent(Object.assign(new Event("paste", { bubbles: true }), { clipboardData: { getData: () => API_KEY } }));
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, API_KEY);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("is tested by itself with Anthropic", async () => {
    await paste({});
    await until(() => requests.some((r) => r.startsWith("POST /v1/messages")), "the test");
  });

  it("goes to an address of one's own only when the button is pressed, with the host shown", async () => {
    await paste({ provider: "openai-compatible", baseUrl: "https://llm.example.org/v1", model: "m" });
    await act(async () => new Promise((r) => setTimeout(r, 100)));
    expect(stored().ask.apiKey).toBe(API_KEY);
    expect(requests.filter((r) => r.includes("completions"))).toEqual([]);
    expect(document.querySelector(".key-check")!.textContent).toContain("llm.example.org");
    await click("Test key");
    await until(() => requests.includes("POST /v1/chat/completions"), "the test");
  });
});

describe("a site that cannot be asked who is signed in", () => {
  const PROXY: Answer = { status: 502, body: "<h1>Bad gateway</h1>", headers: { "content-type": "text/html" } };
  const PORTAL: Answer = { status: 200, body: "<h1>Hotel Wi-Fi</h1>", headers: { "content-type": "text/html" } };
  const NOT_FOUND: Answer = { status: 404, body: { error: { code: "not_found", message: "no such endpoint" } } };
  const kbs = [{ name: "alpha", available: true }];
  const has = (label: string) => [...document.querySelectorAll("button")].some((b) => b.textContent?.trim() === label);
  /** The form for a gateway's token, offered openly and not folded away as an extra. */
  const tokenForm = () => [...document.querySelectorAll(".add-conn")].some((f) => !f.closest("details"));
  const online = () => act(async () => window.dispatchEvent(new Event("online")));
  const settle = () => act(async () => new Promise((r) => setTimeout(r, 60)));

  /** `ann` has signed in here before, and the app is opened again on the settings. */
  async function reopened(down: (path: string) => Answer | undefined): Promise<void> {
    saved({ connections: [session("alpha")], activeId: "id-alpha", ask: { ...DEFAULT_SETTINGS.ask, apiKey: API_KEY } });
    await keepCopy("id-alpha");
    serve({ user: "ann", kbs }, down);
    window.confirm = () => true;
    await start("#/settings");
    await until(() => text().includes("Settings") && document.querySelector(".settings"), "the settings");
  }

  it.each<[string, (path: string) => Answer | undefined]>([
    ["a proxy answers 502", () => PROXY],
    ["a proxy answers 503", () => ({ ...(PROXY as object), status: 503 })],
    ["a proxy answers 504", () => ({ ...(PROXY as object), status: 504 })],
    ["it is offline", () => "offline"],
    ["another page answers for it", () => PORTAL],
    ["a proxy without a route to it answers 404", () => ({ ...(PROXY as object), status: 404 })],
    ["a 404 looks like a gateway's", () => NOT_FOUND],
    ["another service answers in JSON", () => ({ body: { status: "up" } })],
    ["only the session cannot be asked", (path) => (path === "/auth/me" ? PROXY : undefined)],
  ])("keeps the way to sign out when %s, and recovers without a reload", async (_what, down) => {
    await reopened(down);
    expect(text()).toContain("to confirm who is signed in");
    expect(has("Sign out")).toBe(true);
    expect(tokenForm()).toBe(false);
    expect(stored().connections.map((c) => c.id)).toEqual(["id-alpha"]);

    serve({ user: "ann", kbs });
    await online();
    await until(() => text().includes("Signed in: ann"), "the account");
    expect(await store.loadMarks("id-alpha")).toHaveLength(1);
  });

  it("asks again with the next sync, and notices that the login has expired", async () => {
    await reopened(() => PROXY);
    serve({ user: null });
    await click("Sync now");
    await until(() => text().includes("Your login has expired"), "the banner");
    expect(await store.loadMarks("id-alpha")).toHaveLength(1);
  });

  it("signing out then clears the device, is unfinished until the site confirms, and nobody is signed back in", async () => {
    await reopened(() => PROXY);
    await click("Sign out");
    await until(() => document.querySelector(".login")?.textContent?.includes("Sign-out is not finished"), "the warning");
    expect(stored().connections).toEqual([]);
    expect(await store.loadPages("id-alpha")).toEqual([]);
    expect(everythingStored()).not.toContain(API_KEY);

    let out = false;
    serve({ user: "ann", kbs }, (path) => {
      if (path === "/auth/logout") out = true;
      return path === "/auth/me" && out ? { status: 401, body: {} } : undefined;
    });
    await online();
    await until(() => !text().includes("Sign-out is not finished"), "the sign-out to finish");
    await settle();
    expect(out).toBe(true);
    expect(stored().connections).toEqual([]);
    expect(document.querySelector(".login")).not.toBeNull();
  });

  it.each(["during", "after"])("an answer to the second question that comes %s the sign-out changes nothing", async (when) => {
    let late = () => undefined as void;
    const answer = new Promise<void>((resolve) => (late = resolve));
    let confirm = () => undefined as void;
    const confirmed = new Promise<void>((resolve) => (confirm = resolve));
    await reopened(() => PROXY);
    serve({ user: "ann", kbs }, async (path) => {
      if (path === "/auth/me") await answer;
      if (path === "/auth/logout") await confirmed;
      return undefined;
    });
    await online();
    await until(() => requests.includes("GET /auth/me"), "the question");
    await click("Sign out");
    if (when === "during") {
      await act(async () => late());
      await settle();
    }
    confirm();
    await until(() => document.querySelector(".login"), "the sign-in form");
    await act(async () => late());
    await settle();
    expect(document.querySelector(".login")).not.toBeNull();
    expect(stored().connections).toEqual([]);
    expect(requests).not.toContain("GET /api/kbs");
  });

  it("nor does one that another tab's sign-out overtook, on a device without a KB", async () => {
    let late = () => undefined as void;
    const answer = new Promise<void>((resolve) => (late = resolve));
    let asked = 0;
    serve({ user: "ann", kbs }, async (path) => {
      if (path !== "/auth/me") return undefined;
      if (++asked > 1) return { status: 401, body: {} };
      await answer;
      return { body: { user: "ann" } };
    });
    saved({});
    await start();
    await until(() => asked === 1, "the question");
    await act(async () => {
      localStorage.setItem("agent2reader.signout-pending", "1");
      window.dispatchEvent(new StorageEvent("storage", { key: "agent2reader.signout-pending", newValue: "1" }));
    });
    await until(() => document.querySelector(".login"), "the sign-in form");
    await act(async () => late());
    await settle();
    expect(document.querySelector(".login")).not.toBeNull();
    expect(stored().connections).toEqual([]);
  });

  it.each<[string, Answer]>([["502", PROXY], ["404", { ...(PROXY as object), status: 404 }], ["offline", "offline"]])("a first visit (%s) does not ask for a gateway token, and gets the sign-in form later", async (_what, answer) => {
    saved({});
    serve({ user: null }, () => answer);
    await start();
    await until(() => text().includes("This site can't be reached right now"), "the notice");
    expect(text()).not.toContain("Connect your KB");
    expect(tokenForm()).toBe(false);
    await act(async () => void (window.location.hash = "#/settings"));
    await until(() => document.querySelector(".settings"), "the settings");
    expect(text()).not.toContain("Connect your KB");
    expect(tokenForm()).toBe(false);
    await act(async () => void (window.location.hash = "#/"));
    await until(() => has("Try again now"), "the button");
    // The app may be served from somewhere without a gateway: the way to add one is named.
    expect(document.querySelector('.waiting a[href="#/settings"]')?.textContent).toContain("gateway at another address");
    serve({ user: null });
    await click("Try again now");
    await until(() => document.querySelector(".login"), "the sign-in form");
  });

  it("asks again by itself when no event says that the site is back", async () => {
    saved({});
    serve({ user: null }, () => PROXY);
    const every = vi.spyOn(window, "setInterval");
    await start();
    await until(() => text().includes("This site can't be reached right now"), "the notice");
    const [again, ms] = every.mock.calls.find(([, wait]) => wait === 10_000)! as [() => void, number];
    every.mockRestore();
    expect(ms).toBe(10_000);
    serve({ user: null });
    await act(async () => again());
    await until(() => document.querySelector(".login"), "the sign-in form");
  });

  it("a 404 after the site was known to have a login does not make the next outage a site without one", async () => {
    // The device has no KB of the login (any more): only the note says that there is one.
    saved({});
    serve({ user: null });
    await start();
    await until(() => document.querySelector(".login"), "the sign-in form");
    await stop();
    for (const down of [NOT_FOUND, { ...(PROXY as object), status: 404 }, PROXY]) {
      serve({ user: null }, () => down);
      await start();
      await until(() => text().includes("This site can't be reached right now"), "the notice");
      expect(localStorage.getItem("agent2reader.site-login")).toBe("1");
      await stop();
    }
  });

  it("a session connection alone says so too, on a device that noted nothing", async () => {
    await reopened(() => NOT_FOUND);
    expect(localStorage.getItem("agent2reader.site-login")).toBeNull();
    expect(has("Sign out")).toBe(true);
    expect(tokenForm()).toBe(false);
  });

  it("a first visit to a gateway with only a token, or to one older than /api/health, asks for the token", async () => {
    for (const [answer, note] of [[undefined, "0"], [NOT_FOUND, null]] as const) {
      localStorage.clear();
      saved({});
      serve({ login: false }, () => answer);
      await start();
      await until(tokenForm, "the form");
      expect(text()).toContain("Connect your KB");
      expect(localStorage.getItem("agent2reader.site-login")).toBe(note);
      await stop();
    }
  });

  it("a gateway that gave up its sign-in is believed when it says so itself", async () => {
    await reopened(() => PROXY);
    localStorage.setItem("agent2reader.site-login", "1");
    serve({ login: false });
    await online();
    await until(tokenForm, "the form");
    expect(localStorage.getItem("agent2reader.site-login")).toBe("0");
  });

  it("a gateway with only a token stays one while it is down", async () => {
    const own = { ...session("alpha"), session: undefined, token: "t" };
    for (const noted of [true, false]) {
      saved({ connections: [own], activeId: own.id });
      serve({ login: false });
      if (noted) {
        await start("#/settings");
        await until(tokenForm, "the form");
        await stop();
      } else localStorage.removeItem("agent2reader.site-login");
      serve({ login: false }, () => PROXY);
      await start("#/settings");
      await until(tokenForm, "the form");
      expect(has("Sign out")).toBe(false);
      await stop();
    }
  });
});

describe("a KB the server has not read completely", () => {
  const MESSAGE = "this KB has not been indexed completely yet (12 files to go); try again in a few minutes";
  const NOT_READY: Answer = { status: 503, body: { error: { code: "not_indexed", message: MESSAGE } } };
  const reading = (kb: Record<string, unknown>): Site => (path) =>
    path === "/api/kbs" ? { body: { kbs: [{ name: "alpha", available: false, ...kb }] } } : path.startsWith("/api/kbs/alpha/") ? NOT_READY : undefined;

  it.each<[string, Record<string, unknown>, string]>([
    ["with a count", { indexing: 12 }, "still reading 12 files"],
    ["with one file left", { indexing: 1 }, "still reading 1 file."],
    ["without a count", {}, "it may still be reading it"],
    ["with a count of another kind", { indexing: { left: 3 } }, "it may still be reading it"],
    ["with a reason", { problem: "access denied", checked_at: null }, "access denied"],
    ["with a long reason", { problem: "x".repeat(5000) }, `${"x".repeat(199)}…`],
  ])("keeps everything on the device and says what is going on, %s", async (_what, kb, words) => {
    saved({ connections: [session("alpha")], activeId: "id-alpha" });
    await keepCopy("id-alpha");
    saveList("starred", "id-alpha", ["wiki/gardening.md"]);
    serve({ user: "ann" }, reading(kb));
    await start();
    await until(() => text().includes(words), "the notice");
    await until(() => text().includes("Sync failed"), "the failed sync");
    expect(text()).not.toContain("x".repeat(200));
    expect(stored().connections.map((c) => c.id)).toEqual(["id-alpha"]);
    expect(await store.loadPages("id-alpha")).toHaveLength(4);
    expect(await store.loadMarks("id-alpha")).toHaveLength(1);
    expect(localStorage.getItem("agent2reader.starred.id-alpha")).toContain("gardening");
    expect(text()).toContain("Gardening");

    // The next sync finds it ready.
    serve({ user: "ann", kbs: [{ name: "alpha", available: true }] });
    await act(async () => window.dispatchEvent(new Event("online")));
    await until(() => text().includes("Synced") && !text().includes(words), "the sync");
    expect(await store.loadMarks("id-alpha")).toHaveLength(1);
  });

  it("nothing is removed when it stops half-way through a sync either", async () => {
    saved({ connections: [session("alpha")], activeId: "id-alpha" });
    await keepCopy("id-alpha");
    const cat = catalog();
    cat.version = "v2";
    cat.pages = cat.pages.slice(0, 2).map((p) => ({ ...p, etag: "new" }));
    serve({ user: "ann", kbs: [{ name: "alpha" }], catalog: cat }, (path) => (path.endsWith("/pages") ? NOT_READY : undefined));
    await start();
    await until(() => text().includes("Sync failed"), "the failed sync");
    expect(await store.loadPages("id-alpha")).toHaveLength(4);
  });

  it("a device without a copy gets the server's words and a way to try again, not its own settings to check", async () => {
    saved({ connections: [session("alpha")], activeId: "id-alpha" });
    serve({ user: "ann" }, reading({ indexing: 12 }));
    await start();
    await until(() => text().includes("not ready with this KB yet"), "the message");
    expect(text()).toContain("12 files to go");
    expect(text()).not.toContain("Check connection settings");
    serve({ user: "ann", kbs: [{ name: "alpha" }] });
    await click("Try again");
    await until(() => text().includes("Gardening"), "the KB");
  });

  it("a gateway added meanwhile is not said to have no KB", async () => {
    saved({});
    serve({ login: false }, reading({ problem: "storage timed out" }));
    await start();
    await until(() => document.querySelector(".add-conn"), "the form");
    await click("Connect");
    await until(() => text().includes("has not read its KBs completely yet"), "the message");
    expect(text()).toContain("storage timed out");
    expect(stored().connections).toEqual([]);
  });
});

describe("saving an answer", () => {
  const UNSURE = "the storage did not confirm the answer; it may have been saved. You can save it again: the same answer is not stored twice";
  const own = { ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" };
  let bodies: string[];
  /** Ask a question whose answer is saved by itself; `save` answers the n-th attempt. */
  async function asked(save: (attempt: number) => Answer, kb: () => Record<string, unknown> | Promise<Record<string, unknown>> = () => ({ can_save: true }), stream = '{"choices":[{"delta":{"content":"They like sun [1]."}}]}'): Promise<void> {
    bodies = [];
    saved({
      connections: [own], activeId: own.id, serverSearch: false,
      ask: { ...DEFAULT_SETTINGS.ask, provider: "openai-compatible", baseUrl: "https://llm.example.org/v1", model: "m" },
    });
    await keepCopy(own.id);
    serve({ login: false }, async (path, init) => {
      if (path === "/api/kbs") return { body: { kbs: [{ name: "alpha", available: true, ...(await kb()) }] } };
      if (path.endsWith("/answers")) {
        bodies.push(String(init.body));
        return save(bodies.length);
      }
      return undefined;
    });
    const site = globalThis.fetch;
    globalThis.fetch = (async (input: string, init: RequestInit) =>
      String(input).includes("/chat/completions")
        ? new Response(`data: ${stream}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } })
        : site(input, init)) as typeof fetch;
    await start("#/ask?q=Which%20tomatoes%20like%20sun");
    await until(() => document.querySelector(".ask-form textarea"), "the Ask view");
  }
  const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === label);

  it("that the server could not confirm can be saved again, with the very same answer", async () => {
    await asked((n) => (n < 3 ? { status: 422, body: { error: { code: "save_unconfirmed", message: UNSURE } } } : { body: { path: "outputs/a.md", version: "v" } }));
    await until(() => text().includes("Add answer to KB"), "saving to be offered");
    await click("Ask");
    await until(() => text().includes("The storage did not confirm the answer"), "the server's message");
    expect(text()).toContain("the same answer is not stored twice");
    expect(text()).not.toContain("Cannot add to KB");
    expect(button("Retry adding to KB")!.disabled).toBe(false);
    await click("Retry adding to KB");
    await until(() => bodies.length === 2 && button("Retry adding to KB"), "the second try to fail too");
    // Another tab chooses another model: the answer is still the one "m" gave.
    const other = JSON.stringify({ ...stored(), ask: { ...DEFAULT_SETTINGS.ask, ...stored().ask, model: "m2" } });
    localStorage.setItem(SETTINGS_KEY, other);
    await act(async () => window.dispatchEvent(new StorageEvent("storage", { key: SETTINGS_KEY, newValue: other, storageArea: localStorage })));
    await until(() => text().includes("(m2)"), "the other model");
    await click("Retry adding to KB");
    await until(() => text().includes("Added to KB: outputs/a.md"), "the answer to be saved");
    expect(new Set(bodies).size).toBe(1);
    expect(JSON.parse(bodies[0]).model).toBe("m");
    expect(text()).not.toContain("did not confirm");
  });

  const box = () => document.querySelector<HTMLInputElement>(".save-toggle input")!;
  const done = () => text().includes("They like sun") && button("Ask");

  it("happens for a question asked, and answered, before the server said that it takes answers", async () => {
    let say = (_: Record<string, unknown>) => {};
    await asked(() => ({ body: { path: "outputs/a.md" } }), () => new Promise((r) => (say = r)));
    expect(box().checked).toBe(true);
    await click("Ask");
    await until(() => done() && text().includes("Adding to the KB"), "the answer");
    expect(bodies).toEqual([]);
    await act(async () => say({ can_save: true }));
    await until(() => text().includes("Added to KB: outputs/a.md"), "the answer to be saved");
    expect(bodies).toHaveLength(1);
  });

  it("is said not to have happened when the server then turns out to take none", async () => {
    let say = (_: Record<string, unknown>) => {};
    await asked(() => ({ body: { path: "outputs/a.md" } }), () => new Promise((r) => (say = r)));
    await click("Ask");
    await until(done, "the answer");
    await act(async () => say({ can_save: false }));
    await until(() => text().includes("Not added to the KB: it does not accept saved answers"), "the reason");
    expect(text()).not.toContain("Adding to the KB");
    expect(bodies).toEqual([]);
  });

  it("is tried when the server could not be asked, and its error is shown", async () => {
    await asked(() => ({ status: 502, body: { error: { code: "storage_error", message: "the storage is full" } } }), () => Promise.reject(new TypeError("Failed to fetch")));
    await click("Ask");
    await until(() => text().includes("the storage is full") && button("Retry adding to KB"), "the server's reason");
    expect(bodies).toHaveLength(1);
  });

  it("does not happen with the box unticked while the server was being asked", async () => {
    let say = (_: Record<string, unknown>) => {};
    await asked(() => ({ body: { path: "outputs/a.md" } }), () => new Promise((r) => (say = r)));
    await act(async () => box().click());
    await click("Ask");
    await until(done, "the answer");
    await act(async () => say({ can_save: true }));
    await until(() => button("Add to KB"), "the button");
    expect(bodies).toEqual([]);
    expect(text()).not.toContain("Not added to the KB");
  });

  it("does not happen with the box unticked after the answer, while the server is still being asked", async () => {
    let say = (_: Record<string, unknown>) => {};
    await asked(() => ({ body: { path: "outputs/a.md" } }), () => new Promise((r) => (say = r)));
    await click("Ask");
    await until(() => done() && text().includes("Adding to the KB"), "the answer");
    await act(async () => box().click());
    expect(text()).not.toContain("Adding to the KB");
    await act(async () => say({ can_save: true }));
    await until(() => button("Add to KB"), "the button");
    expect(bodies).toEqual([]);
  });

  it.each([["another KB is opened", "kb"], ["another part of the app is opened", "view"]])("is said not to have happened when %s before the answer is finished", async (_what, to) => {
    const other = { ...own, id: "id-beta", kb: "beta", label: "beta" };
    await asked(() => ({ body: { path: "outputs/a.md" } }));
    await stop();
    saved({ ...stored(), connections: [own, other] });
    const site = globalThis.fetch;
    globalThis.fetch = (async (input: string, init: RequestInit) => {
      if (!String(input).includes("/chat/completions")) return site(input, init);
      const begun = new TextEncoder().encode('data: {"choices":[{"delta":{"content":"They like"}}]}\n\n');
      return new Response(new ReadableStream({ start: (c) => (c.enqueue(begun), init.signal!.addEventListener("abort", () => c.error(init.signal!.reason))) }));
    }) as typeof fetch;
    await start("#/ask?q=Which%20tomatoes%20like%20sun");
    await until(() => document.querySelector(".ask-form textarea"), "the Ask view");
    await click("Ask");
    await until(() => text().includes("They like"), "the start of the answer");
    if (to === "view") await act(async () => void (window.location.hash = "#/marks"));
    else await act(async () => {
      const kbs = document.querySelector<HTMLSelectElement>("select.kb-switch")!;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(kbs, "id-beta");
      kbs.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await until(() => text().includes("so it was not added to the KB"), "the notice");
    expect(bodies).toEqual([]);
    await click("OK");
    expect(text()).not.toContain("so it was not added to the KB");
  });

  it("is said not to have happened for an answer that was cut short", async () => {
    await asked(() => ({ body: { path: "outputs/a.md" } }), undefined, '{"choices":[{"delta":{"content":"They like sun"},"finish_reason":"length"}]}');
    await until(() => text().includes("Add answer to KB") && !text().includes("has not said yet"), "saving to be offered");
    await click("Ask");
    await until(() => text().includes("may be cut short") && button("Add to KB"), "the answer");
    expect(text()).toContain("so it was not added to the KB by itself");
    expect(bodies).toEqual([]);
  });

  it("is not said to be off while the server has not read the KB, and comes back with a sync", async () => {
    let kb: Record<string, unknown> = { available: false };
    await asked(() => ({ body: { path: "outputs/a.md" } }), () => kb);
    await until(() => text().includes("Cannot add to KB right now"), "the reason");
    expect(text()).not.toContain("not enabled, or read-only");
    kb = { can_save: true };
    await act(async () => window.dispatchEvent(new Event("online")));
    await until(() => text().includes("Add answer to KB"), "saving to be offered");
    kb = { available: false };
    await act(async () => window.dispatchEvent(new Event("online")));
    await act(async () => new Promise((r) => setTimeout(r, 60)));
    expect(text()).toContain("Add answer to KB"); // a bad moment does not turn it off
  });
});

describe("the sign-in form", () => {
  const DOWN: Answer = { status: 502, body: "<h1>Bad gateway</h1>", headers: { "content-type": "text/html" } };
  const signedIn = { body: { user: "ann" } };
  const asked = () => requests.filter((r) => r === "GET /auth/challenge").length;
  async function press(): Promise<void> {
    const fields = document.querySelectorAll<HTMLInputElement>('.login input[autocomplete="username"], .login input[type="password"]');
    await act(async () => fields.forEach((field) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "ann");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }));
    await click("Sign in");
  }
  /** The form, opened while the site gives `down` for the form's token. */
  async function opened(down: () => Answer | Promise<Answer>): Promise<void> {
    saved({});
    serve({ user: null }, (path) => (path === "/auth/challenge" ? down() : undefined));
    await start();
    await until(() => document.querySelector(".login") && asked() === 1, "the form");
    await act(async () => new Promise((r) => setTimeout(r, 20)));
  }
  const back = () => serve({ user: "ann" }, (path) => (path === "/auth/login" ? signedIn : undefined));

  it.each<[string, Answer]>([["answered 502", DOWN], ["was offline", "offline"]])("opened while the site %s signs in with the first press after it", async (_what, down) => {
    await opened(() => down);
    back();
    await press();
    await until(() => !document.querySelector(".login"), "the app");
    expect(requests.filter((r) => r === "POST /auth/login")).toHaveLength(1);
  });

  it("does so when the old request fails only after the press", async () => {
    let fail = () => undefined as void;
    const late = new Promise<Answer>((resolve) => (fail = () => resolve(DOWN)));
    await opened(() => late);
    back();
    await press();
    await act(async () => fail());
    await until(() => !document.querySelector(".login"), "the app");
  });

  it("fetches what it needs when the browser is back online, and once is enough", async () => {
    await opened(() => DOWN);
    back();
    for (let i = 0; i < 3; i++) await act(async () => window.dispatchEvent(new Event("online")));
    await until(() => asked() === 1, "the request");
    await press();
    await until(() => !document.querySelector(".login"), "the app");
    expect(asked()).toBe(1);
  });

  it("says that the site cannot be reached while it cannot", async () => {
    await opened(() => "offline");
    await press();
    await until(() => text().includes("Can't reach the site"), "the message");
    expect(requests).not.toContain("POST /auth/login");
  });
});
