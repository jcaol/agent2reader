import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fileOf, hasWords, loadLang, setLang, WORDS_WAIT_MS } from "../src/lib/i18n";
import { DEFAULT_SETTINGS } from "../src/lib/settings";
import { saved, serve, session, start, stop, text, until } from "./app-harness";

// What Chrome does with a failed import, a real browser shows: dev/e2e-lang.mjs.
const net = vi.hoisted(() => ({ down: true, asked: 0, wait: Promise.resolve() as Promise<void> }));
vi.mock("../src/lang/ja", async (original) => {
  net.asked++;
  if (net.down) throw new TypeError("Failed to fetch dynamically imported module");
  return original();
});

vi.mock("../src/lang/ko", async (original) => (await net.wait, original()));
vi.mock("../src/lang/fr", () => ({ default: undefined }));

beforeEach(() => {
  net.asked = 0;
  net.down = true;
  serve({ user: "sam", kbs: [{ name: "alpha", available: true }] });
});
afterEach(async () => {
  await stop();
  localStorage.clear();
});

it("says that a language could not be loaded, in the one on screen, and gets it when the connection is back", async () => {
  saved({ ...DEFAULT_SETTINGS, lang: "ja", connections: [session("alpha")], activeId: "id-alpha" });
  await start();
  await until(() => text().includes("日本語 could not be loaded"), "the notice");
  expect(document.documentElement.lang).toBe("en");
  const asked = net.asked;
  net.down = false;
  await act(async () => void window.dispatchEvent(new Event("online")));
  await until(() => document.documentElement.lang === "ja", "Japanese");
  expect(net.asked).toBeGreaterThan(asked);
  expect(text()).not.toContain("could not be loaded");
  expect(text()).toContain("ホーム");
});

it("says so when the words do not come in time, asks anew, and takes what comes first", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    setLang("en");
    net.down = false;
    let letGo = () => {};
    net.wait = new Promise((done) => (letGo = done));
    const first = loadLang("ko");
    expect(loadLang("ko")).toBe(first); // the same one, while it may still come
    const byHand = loadLang("ko", true); // but not when the reader presses the button
    expect(byHand).not.toBe(first);
    expect(loadLang("ko")).toBe(byHand);
    vi.advanceTimersByTime(WORDS_WAIT_MS);
    const second = loadLang("ko");
    expect(second).not.toBe(byHand);
    letGo();
    await Promise.all([first, byHand, second]);
    expect(hasWords("ko")).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it("does not take an empty file for a dictionary", async () => {
  await expect(loadLang("fr")).rejects.toThrow("no words");
  expect(hasWords("fr")).toBe(false);
});

it("finds the address of a file in what the build made of its import", () => {
  const of = (code: string) => fileOf(new Function(`return ${code}`) as () => unknown, "https://example.org/kb/assets/index-1.js");
  expect(of("import(`./ja-BXA8e_f-.js`)")).toBe("https://example.org/kb/assets/ja-BXA8e_f-.js");
  expect(of('import("./ja-1.js")')).toBe("https://example.org/kb/assets/ja-1.js");
  expect(of('import("/src/lang/ja.ts")')).toBeUndefined();
});
