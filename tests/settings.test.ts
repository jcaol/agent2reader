import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { languageRule } from "../src/lib/ask";
import { adoptStored, changeSettings, DEFAULT_SETTINGS, loadSettings, onSettingsChanged, otherLang, saveSettings, switchLang, type Settings } from "../src/lib/settings";
import type { Connection } from "../src/lib/types";
import { HONG_KONG } from "./fixtures";

const conn = (id: string): Connection => ({ id, label: id, url: "https://kb.example.org", token: "t", kb: id });
const base: Settings = { ...DEFAULT_SETTINGS, connections: [conn("alpha"), conn("beta")], activeId: "alpha" };

describe("settings of versions in which the only Chinese was Cantonese, called zh-Hant", () => {
  const KEY = "agent2reader.settings.v1";
  const load = (settings: object) => (localStorage.setItem(KEY, JSON.stringify(settings)), loadSettings());
  const prefer = (...languages: string[]) => vi.spyOn(navigator, "languages", "get").mockReturnValue(languages);
  const chinese = (s: Settings) => [s.lang, s.langBefore, s.ask.answerLang];
  /** What an app of version 2 stored. */
  const V2 = { ...DEFAULT_SETTINGS, v: 2 };
  beforeEach(() => localStorage.clear());
  afterEach(() => void vi.restoreAllMocks());

  it("go on in Cantonese: the interface, the language before it and the answers", () => {
    prefer("zh-HK", "en");
    expect(chinese(load({ ...V2, lang: "zh-Hant" }))).toEqual(["yue", undefined, "ui"]);
    expect(chinese(load({ ...V2, lang: "zh-Hant", langBefore: "en" }))).toEqual(["yue", "en", "ui"]);
    expect(chinese(load({ ...V2, lang: "ja", langBefore: "zh-Hant" }))).toEqual(["ja", "yue", "ui"]);
    expect(chinese(load({ ...V2, lang: "de", langBefore: "fr", ask: { ...V2.ask, answerLang: "zh-Hant" } }))).toEqual(["de", "fr", "yue"]);
    expect(chinese(load({ ...V2, lang: "ko", ask: { ...V2.ask, answerLang: "question" } }))).toEqual(["ko", undefined, "question"]);
  });

  it("go on in Cantonese when they are older than the choice of a language", () => {
    prefer("en-GB");
    expect(load({ v: 2, theme: "dark" })).toMatchObject({ lang: "yue", theme: "dark", ask: { answerLang: "ui" } });
  });

  it("without a version, or with a language nobody knows, follow the browser as they did, to the Chinese there was", () => {
    prefer("zh-HK");
    expect(load({ theme: "dark" }).lang).toBe("yue");
    expect(load({ ...V2, lang: "xx" }).lang).toBe("yue");
    prefer("de-AT");
    expect(load({ theme: "dark" }).lang).toBe("de");
  });

  it("keep the button where it led", () => {
    prefer("zh-HK");
    expect(otherLang(load({ ...V2, lang: "zh-Hant" }))).toBe("en");
    expect(otherLang(load({ ...V2, lang: "en" }))).toBe("yue");
    expect(otherLang(load({ ...V2, lang: "en", langBefore: "ja" }))).toBe("ja");
    expect(otherLang(load({ ...V2, lang: "ja" }))).toBe("en");
  });

  it("tell the model what they told it, word for word", () => {
    for (const ask of [{ ...V2.ask, answerLang: "ui" }, { ...V2.ask, answerLang: "zh-Hant" }]) {
      const now = load({ ...V2, lang: "zh-Hant", ask });
      expect(languageRule(now.ask.answerLang, now.lang)).toBe(HONG_KONG);
    }
    const english = load({ ...V2, lang: "en", ask: { ...V2.ask, answerLang: "zh-Hant" } });
    expect(languageRule(english.ask.answerLang, english.lang)).toBe(HONG_KONG);
  });

  it("change in nothing else, and only once: written Chinese chosen later stays", () => {
    const old = { ...V2, connections: [conn("alpha")], activeId: "alpha", lang: "zh-Hant", langBefore: "en", theme: "dark", fontSize: 20, images: false, serverSearch: false, ask: { ...V2.ask, apiKey: "k", sources: 5, saveAnswers: false } };
    expect(load(old)).toEqual({ ...old, lang: "yue", v: 3 });
    const chosen = changeSettings(loadSettings(), (s) => ({ ...switchLang(s, "zh-Hant"), ask: { ...s.ask, answerLang: "zh-Hant" } }));
    expect(chinese(chosen)).toEqual(["zh-Hant", "yue", "zh-Hant"]);
    saveSettings(loadSettings());
    expect(chinese(loadSettings())).toEqual(["zh-Hant", "yue", "zh-Hant"]);
    expect(JSON.parse(localStorage.getItem(KEY)!).v).toBe(3);
  });
});

it("a new install is in English unless the browser asks for another language", () => {
  localStorage.clear();
  expect(DEFAULT_SETTINGS.lang).toBe("en");
  const languages = vi.spyOn(navigator, "languages", "get");
  languages.mockReturnValue([]);
  expect(loadSettings()).toMatchObject({ lang: "en", v: 3 });
  languages.mockReturnValue(["zh-HK"]);
  expect(loadSettings().lang).toBe("zh-Hant");
  languages.mockRestore();
});

describe("two tabs, one set of settings", () => {
  beforeEach(() => {
    localStorage.clear();
    saveSettings(base);
  });

  it("a tab opened earlier does not wipe a key added in another", () => {
    const older = loadSettings();
    changeSettings(loadSettings(), (s) => ({ ask: { ...s.ask, apiKey: "key-from-the-other-tab" } }));
    const after = changeSettings(older, { theme: "dark" });
    expect(after).toMatchObject({ theme: "dark", ask: { apiKey: "key-from-the-other-tab" } });
    expect(loadSettings()).toMatchObject({ theme: "dark", ask: { apiKey: "key-from-the-other-tab" } });
  });

  it("a change to a list or to `ask` builds on what is stored, not on what the tab held", () => {
    const older = loadSettings();
    changeSettings(loadSettings(), (s) => ({ connections: [...s.connections, conn("gamma")], ask: { ...s.ask, apiKey: "k" } }));
    changeSettings(older, (s) => ({ connections: [...s.connections, conn("delta")], ask: { ...s.ask, sources: 5 } }));
    expect(loadSettings().connections.map((c) => c.id)).toEqual(["alpha", "beta", "gamma", "delta"]);
    expect(loadSettings().ask).toMatchObject({ apiKey: "k", sources: 5 });
  });

  it("each tab keeps the KB it has open; a new one opens on the last one chosen", () => {
    const reading = loadSettings();
    changeSettings(loadSettings(), { activeId: "beta" });
    expect(adoptStored(reading).activeId).toBe("alpha");
    expect(changeSettings(reading, { theme: "dark" }).activeId).toBe("alpha");
    expect(loadSettings().activeId).toBe("beta");
  });

  it("follows the other tab when the open KB was removed there", () => {
    const reading = loadSettings();
    changeSettings(loadSettings(), { connections: [conn("beta")], activeId: "beta" });
    expect(adoptStored(reading)).toMatchObject({ activeId: "beta", connections: [{ id: "beta" }] });
  });

  it("hears about changes made in another tab, and only about settings", () => {
    let heard = 0;
    const stop = onSettingsChanged(() => heard++);
    window.dispatchEvent(new StorageEvent("storage", { key: "agent2reader.settings.v1" }));
    window.dispatchEvent(new StorageEvent("storage", { key: "agent2reader.starred.alpha" }));
    expect(heard).toBe(1);
    stop();
    window.dispatchEvent(new StorageEvent("storage", { key: "agent2reader.settings.v1" }));
    expect(heard).toBe(1);
  });

  it("works on when nothing can be stored", () => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    try {
      expect(changeSettings(base, { fontSize: 20 }).fontSize).toBe(20);
    } finally {
      Storage.prototype.setItem = real;
    }
  });
});
