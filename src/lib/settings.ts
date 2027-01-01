import { browserLangs, defaultLang, isLang, type Lang } from "./i18n";
import { keyOf, shared } from "./legacy";
import type { Connection } from "./types";

export type Provider = "anthropic" | "openai-compatible";

/** The language AI answers are written in: the interface's, the question's, or a fixed one. */
export type AnswerLang = "ui" | "question" | Lang;

export interface AskSettings {
  provider: Provider;
  /** The user's own key. Kept in this browser's storage only; sent to the provider and nowhere else. */
  apiKey: string;
  model: string;
  /** OpenAI-compatible endpoints only, e.g. https://openrouter.ai/api/v1 */
  baseUrl: string;
  /** How many pages to hand the model per question. */
  sources: number;
  /** Save each finished answer into the KB, when its gateway allows it. Untick for an ad-hoc question. */
  saveAnswers: boolean;
  answerLang: AnswerLang;
}

export interface Settings {
  connections: Connection[];
  activeId: string;
  /** Interface language. */
  lang: Lang;
  /** The one before it: what the language button goes back to. */
  langBefore?: Lang;
  theme: "auto" | "light" | "dark";
  /** Reading size in px. The rest of the interface scales with it. */
  fontSize: number;
  /** Load images hosted elsewhere. Their hosts then see this device's address. */
  images: boolean;
  /** Also search on the gateway, by keyword as here. It gets what is typed in Search, and each question put to Ask. */
  serverSearch: boolean;
  ask: AskSettings;
  /** Settings format, for one-off migrations in `loadSettings`. */
  v: number;
}

export const FONT_MIN = 14;
export const FONT_MAX = 28;
export const clampFont = (px: number) => Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(px)));

/** Claude models offered in the picker. `fallbacks`: the model supports server-side refusal fallbacks. */
export const CLAUDE_MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", fallbacks: true },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", fallbacks: true },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", fallbacks: false },
  { id: "claude-fable-5-2", label: "Claude Fable 5.2", fallbacks: true },
] as const;

export const DEFAULT_SETTINGS: Settings = {
  connections: [],
  activeId: "",
  lang: "en",
  theme: "light",
  fontSize: 17,
  images: true,
  serverSearch: true,
  ask: { provider: "anthropic", apiKey: "", model: "claude-opus-5-5", baseUrl: "https://openrouter.ai/api/v1", sources: 8, saveAnswers: true, answerLang: "ui" },
  v: 3,
};

const KEY = "settings.v1";

/**
 * v3: until then the Chinese of the interface was Cantonese, and its id `zh-Hant`. Who had it keeps it;
 * the id now means written Chinese. Last of the steps: it also has to change what those before it chose.
 */
function cantonese(saved: Partial<Settings>): void {
  const now = <T>(lang: T): T | "yue" => (lang === "zh-Hant" ? "yue" : lang);
  saved.lang = now(saved.lang);
  // Without a language before it, English led there as well.
  if (saved.langBefore || saved.lang === "en") saved.langBefore = now(saved.langBefore ?? "yue");
  if (saved.ask?.answerLang) saved.ask.answerLang = now(saved.ask.answerLang);
}

/**
 * The way back, while a version from before v3 may still read them on this device: it does not know
 * `yue`, and would go on in the browser's language. What v2 cannot say stays v3.
 */
function asV2(settings: Settings): Settings {
  const { lang, langBefore, ask } = settings;
  if ([lang, langBefore, ask.answerLang].includes("zh-Hant") || (lang === "en" && !langBefore)) return settings;
  const then = <T>(l: T): T | "zh-Hant" => (l === "yue" ? "zh-Hant" : l);
  return { ...settings, lang: then(lang), langBefore: then(langBefore), ask: { ...ask, answerLang: then(ask.answerLang) }, v: 2 };
}

/** What is stored, read and migrated; null when there is nothing, or nothing readable. */
function readStored(): Settings | null {
  try {
    const raw = localStorage.getItem(keyOf(KEY));
    if (raw === null) return null;
    const saved = JSON.parse(raw);
    const before = saved.v ?? 1;
    // v2: light became the default. "auto" saved before that was the old default, not a choice.
    if (before < 2 && saved.theme === "auto") saved.theme = "light";
    // Settings saved before languages existed were Chinese.
    if (!saved.lang && saved.v) saved.lang = "zh-Hant";
    // One this version does not have (settings of a newer one, say).
    if (!isLang(saved.lang)) saved.lang = defaultLang();
    if (!isLang(saved.langBefore)) delete saved.langBefore;
    if (saved.ask && !isLang(saved.ask.answerLang) && saved.ask.answerLang !== "question") delete saved.ask.answerLang;
    if (before < 3) cantonese(saved);
    if (!Array.isArray(saved.connections)) saved.connections = [];
    return { ...DEFAULT_SETTINGS, ...saved, ask: { ...DEFAULT_SETTINGS.ask, ...saved.ask }, v: DEFAULT_SETTINGS.v };
  } catch {
    return null;
  }
}

/**
 * What the language button switches to: the language before this one. Without one: from any other to
 * English, and from English to the first other one the browser asks for that the app has. Undefined
 * when there is none: then the reader has to choose, in the settings.
 */
export function otherLang({ lang, langBefore }: Settings): Lang | undefined {
  if (langBefore && langBefore !== lang) return langBefore;
  return lang === "en" ? browserLangs().find((l) => l !== "en") : "en";
}
export const switchLang = (from: Settings, lang: Lang): Partial<Settings> => (lang === from.lang ? {} : { lang, langBefore: from.lang });

export function loadSettings(): Settings {
  // A new install follows the browser.
  return readStored() ?? { ...DEFAULT_SETTINGS, lang: defaultLang() };
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(keyOf(KEY), JSON.stringify(shared() ? asV2(settings) : settings));
  } catch {
    // private mode or storage full: the change holds until the tab closes
  }
}

/** A change to some settings; as a function when it builds on their current value. */
export type SettingsPatch = Partial<Settings> | ((now: Settings) => Partial<Settings>);

/**
 * What another tab saved, taken over by this one. Each tab keeps the KB it has open: following
 * the other's choice would pull the page away from under the reader.
 */
export function adoptStored(held: Settings): Settings {
  const stored = readStored();
  if (!stored) return held;
  return stored.connections.some((c) => c.id === held.activeId) ? { ...stored, activeId: held.activeId } : stored;
}

/**
 * Change settings and save them. The change goes on top of what is stored now, not of what
 * this tab read when it opened: another tab may have added a key or a connection since.
 */
export function changeSettings(held: Settings, patch: SettingsPatch): Settings {
  const now = adoptStored(held);
  const fields = typeof patch === "function" ? patch(now) : patch;
  const next = { ...now, ...fields };
  // The KB a new tab opens on is the last one chosen anywhere, not the one this tab happens to show.
  const activeId = "activeId" in fields ? next.activeId : (readStored()?.activeId ?? next.activeId);
  saveSettings({ ...next, activeId });
  return next;
}

/** Tell `changed` when another tab saved the settings. Returns the way to stop. */
export function onSettingsChanged(changed: () => void): () => void {
  // key null: the whole storage was cleared
  const listen = (e: StorageEvent) => {
    if (e.key === keyOf(KEY) || e.key === null) changed();
  };
  // A page kept by the back button missed what happened meanwhile.
  const shown = (e: PageTransitionEvent) => {
    if (e.persisted) changed();
  };
  window.addEventListener("storage", listen);
  window.addEventListener("pageshow", shown);
  return () => {
    window.removeEventListener("storage", listen);
    window.removeEventListener("pageshow", shown);
  };
}

/** Per-connection lists (starred pages, recently opened), newest first. */
export function loadList(name: string, connId: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(keyOf(`${name}.${connId}`)) ?? "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function saveList(name: string, connId: string, list: string[]): void {
  try {
    localStorage.setItem(keyOf(`${name}.${connId}`), JSON.stringify(list.slice(0, 200)));
  } catch {
    // private mode or storage full: the list holds until the tab closes
  }
}

/**
 * The Ask settings a signed-out device keeps. Not where questions go: the next person's key
 * would be sent to an address the last one chose.
 */
export function askAfterSignOut({ answerLang, sources }: AskSettings): AskSettings {
  return { ...DEFAULT_SETTINGS.ask, answerLang, sources };
}

const LISTS = ["starred", "recents"];

/** Drop the lists of every connection but these: they are paths of pages someone read. */
export function dropLists(keep: Iterable<string>): void {
  const kept = new Set(keep);
  try {
    for (const key of Object.keys(localStorage)) {
      const list = LISTS.map((name) => keyOf(`${name}.`)).find((start) => key.startsWith(start));
      if (list && !kept.has(key.slice(list.length))) localStorage.removeItem(key);
    }
  } catch {
    // no storage, nothing kept
  }
}

/** The connections in the stored settings, or null when there are none that can be read. */
export function storedConnectionIds(): Set<string> | null {
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(KEY)) ?? "null");
    return Array.isArray(saved?.connections) ? new Set(saved.connections.map((c: Connection) => c.id)) : null;
  } catch {
    return null;
  }
}

export function newId(): string {
  return crypto.randomUUID?.() ?? `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
