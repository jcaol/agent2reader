/**
 * Interface language. English is written where a text is used; every other language is a
 * dictionary in src/lang/, looked up by the English text:
 *   t("Weekly digest")
 *   t("Could not reach {url}", { url })
 *   tn(n, "{n} page", "{n} pages")
 * tests/i18n-catalogue.test.ts reads these calls out of the source and fails when a dictionary
 * lacks one, or holds one that is gone. So the texts must be plain string literals, and a
 * sentence is always one call: word order differs between languages, so nothing is glued together.
 *
 * When one English text needs two translations, what tells them apart follows `##`, and is
 * never shown: "New##tab".
 *
 * The language is module state, set by the app from the settings. The app remounts its
 * views when it changes, so every `t` call runs again.
 */
export type Lang = (typeof LANGS)[number]["id"];

/** One text per plural category of the language (Intl.PluralRules); a plain string says the same for all. */
export type Entry = string | (Partial<Record<Intl.LDMLPluralRule, string>> & { other: string });
export type Dictionary = Record<string, Entry>;
export type Values = Record<string, string | number>;

/**
 * English, then the others by their id. `short`: for the button that switches languages. `tag`: the
 * `lang` of the interface in the page, where it is not the id. Cantonese is written in Traditional
 * Chinese characters; as `yue`, some browsers and fonts would choose other shapes for them.
 */
export const LANGS = [
  { id: "en", label: "English", short: "EN", locale: "en-GB" },
  { id: "de", label: "Deutsch", short: "DE", locale: "de-DE" },
  { id: "es", label: "Español", short: "ES", locale: "es" },
  { id: "fr", label: "Français", short: "FR", locale: "fr-FR" },
  { id: "ja", label: "日本語", short: "日", locale: "ja-JP" },
  { id: "ko", label: "한국어", short: "한", locale: "ko-KR" },
  { id: "yue", label: "廣東話", short: "粵", locale: "zh-HK", tag: "zh-Hant" },
  { id: "zh-Hant", label: "繁體中文", short: "繁", locale: "zh-Hant" },
] as const satisfies { id: string; label: string; short: string; locale: string; tag?: string }[];

export const isLang = (x: unknown): x is Lang => LANGS.some((l) => l.id === x);
export const langName = (lang: Lang): string => LANGS.find((l) => l.id === lang)!.label;
export function langTag(lang: Lang): string {
  const l = LANGS.find((l) => l.id === lang)!;
  return "tag" in l ? l.tag : l.id;
}

// Each in a file of its own, fetched when it is chosen. The service worker keeps them all.
type Fetched = Exclude<Lang, "en">;
const LOADERS: Record<Fetched, () => Promise<{ default: Dictionary }>> = {
  de: () => import("../lang/de"),
  es: () => import("../lang/es"),
  fr: () => import("../lang/fr"),
  ja: () => import("../lang/ja"),
  ko: () => import("../lang/ko"),
  yue: () => import("../lang/yue"),
  "zh-Hant": () => import("../lang/zh-Hant"),
};
const loaded: Partial<Record<Lang, Dictionary>> = {};

/** The words of this language are here (those of English always are). */
export const hasWords = (lang: Lang): boolean => lang === "en" || !!loaded[lang];

/** After so long a file that has not come is taken for lost. When it comes after all, it is used. */
export const WORDS_WAIT_MS = 10_000;
/** The last request for each language; `under`: still on its way. */
const asked: Partial<Record<Lang, { at: number; under?: Promise<void> }>> = {};

/**
 * Fetch what a language needs. Rejects when it cannot be fetched or is no dictionary; asking again
 * tries again. A request still on its way is waited for, unless the reader says to try (`anew`).
 */
export function loadLang(lang: Lang, anew = false): Promise<void> {
  if (hasWords(lang)) return Promise.resolve();
  const before = asked[lang];
  if (!anew && before?.under && Date.now() - before.at < WORDS_WAIT_MS) return before.under;
  const mine: { at: number; under?: Promise<void> } = { at: Date.now() };
  asked[lang] = mine;
  mine.under = words(LOADERS[lang as Fetched], !!before).then(
    (file) => {
      // An empty file is a module too, without anything in it.
      if (typeof file.default !== "object") throw new Error(`no words for ${lang}`);
      loaded[lang] = file.default;
    },
  ).finally(() => (mine.under = undefined));
  return mine.under;
}

/**
 * A browser remembers a failed import for as long as the page is open (Chrome a missing file, all of
 * them one that is not a script) and sends no second request for the same address, nor while the
 * first is still waiting. The file under another address is a new one to it.
 */
function words(load: () => Promise<{ default: Dictionary }>, again: boolean): Promise<{ default: Dictionary }> {
  const url = again && fileOf(load);
  return url ? import(/* @vite-ignore */ `${url}?again=${Date.now().toString(36)}`) : load();
}

/** The address in a loader of the built app, which the build put there. Nothing in development, where the name is another. */
export function fileOf(load: () => unknown, base = import.meta.url): string | undefined {
  const name = /import\(["'`](\.\/[\w.-]+\.js)["'`]\)/.exec(String(load))?.[1];
  return name && new URL(name, base).href;
}

let current: Lang = "en";
/** The language on screen: English while, or if, the words of the chosen one are missing. */
const shown = (): Lang => (hasWords(current) ? current : "en");
export { shown as shownLang };

export function setLang(lang: Lang): void {
  current = lang;
  if (typeof document === "undefined") return;
  // Also chooses the glyphs: one character is drawn differently in Chinese, Japanese and Korean.
  document.documentElement.lang = langTag(shown());
  document.documentElement.style.setProperty("--tap-to-load", JSON.stringify(t("Tap to load the image")));
}

/** The language chosen, whether or not its words could be fetched. */
export const getLang = (): Lang => current;

/** A text without what follows `##`. */
const bare = (text: string): string => {
  const at = text.indexOf("##");
  return at < 0 ? text : text.slice(0, at);
};

/** Put values in for {name}. Numbers are written the way the language writes them. */
export function fill(text: string, values?: Values): string {
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = values[name];
    return value === undefined ? whole : typeof value === "number" ? num(value) : value;
  });
}

/** The text for the language on screen, before values are put in. */
export function phrase(en: string): string {
  const entry = loaded[shown()]?.[en];
  return typeof entry === "string" ? entry : (entry?.other ?? bare(en));
}

export function t(en: string, values?: Values): string {
  return fill(phrase(en), values);
}

/** A text with a count, {n}. Dictionaries have it under the English plural. */
export function tn(n: number, one: string, other: string, values?: Values): string {
  const form = pluralRules(locale()).select(n);
  const entry = loaded[shown()]?.[other];
  const text = typeof entry === "string" ? entry : entry ? (entry[form] ?? entry.other) : form === "one" ? one : bare(other);
  return fill(text, { n, ...values });
}

/**
 * What goes between two sentences: nothing after the wide full stop of Japanese and Traditional
 * Chinese. Cantonese has a space in some places; `close` is for those where it has none.
 */
export function gap(close = false): string {
  const lang = shown();
  return lang === "ja" || lang === "zh-Hant" || (lang === "yue" && close) ? "" : " ";
}

/** What goes between the names in a row. */
export const comma = (): string => (["ja", "yue", "zh-Hant"].includes(shown()) ? "、" : ", ");

/** The languages the browser asks for that the app has, in its order. */
export function browserLangs(): Lang[] {
  const prefs = (typeof navigator !== "undefined" ? navigator.languages ?? [navigator.language] : []).filter(Boolean);
  return prefs
    .map((pref) => pref.toLowerCase().split(/[-_]/)[0])
    // `yue` is Cantonese; whatever else is Chinese gets the one written Chinese there is.
    .map((primary) => (primary === "zh" ? "zh-Hant" : primary))
    .filter(isLang);
}

/** The language a new install starts in: the first the browser asks for that the app has, or else English. */
export const defaultLang = (): Lang => browserLangs()[0] ?? "en";

/** Locale for dates and numbers. */
export const locale = (): string => LANGS.find((l) => l.id === shown())!.locale;

// Making a formatter costs far more than using one, and lists use hundreds.
const cache = new Map<string, unknown>();
function cached<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}
const pluralRules = (l: string) => cached(`plural ${l}`, () => new Intl.PluralRules(l));
const dates = (style: Intl.DateTimeFormatOptions) =>
  cached(`date ${locale()} ${JSON.stringify(style)}`, () => new Intl.DateTimeFormat(locale(), style));

/** A number: 2950, 26,145. `digits`: that many after the decimal point. */
export function num(n: number, digits?: number): string {
  const useGrouping = "min2" as unknown as boolean; // newer than TypeScript's own list
  return cached(`num ${locale()} ${digits}`, () =>
    new Intl.NumberFormat(locale(), { useGrouping, ...(digits === undefined ? {} : { minimumFractionDigits: digits, maximumFractionDigits: digits }) })).format(n);
}
export const percent = (part: number): string => cached(`% ${locale()}`, () => new Intl.NumberFormat(locale(), { style: "percent" })).format(part);

/** A page's own date ("2026-11-26"). Anything else a page says there is shown as it is. */
export function day(iso: string, style: "full" | "short" = "full"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const time = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN;
  if (Number.isNaN(time)) return iso;
  return dates(style === "full" ? { dateStyle: "medium", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" }).format(time);
}

/** A month: "2026-11", or a date in it. */
export function month(iso: string, style: "long" | "short" | "name" = "long"): string {
  const time = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1);
  if (Number.isNaN(time)) return iso;
  return dates({ month: style === "long" ? "long" : "short", ...(style === "name" ? {} : { year: "numeric" }), timeZone: "UTC" }).format(time);
}

/** A moment, in this device's time zone. */
export const moment = (ms: number | string, withTime = false): string =>
  dates(withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" }).format(new Date(ms));

export function timeAgo(ms: number): string {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return t("just now");
  // English writes "5 min ago", but "3 hours ago".
  const style = shown() === "en" && s >= 3600 ? "long" : "short";
  const ago = cached(`ago ${style} ${locale()}`, () => new Intl.RelativeTimeFormat(locale(), { style }));
  if (s < 3600) return ago.format(-Math.floor(s / 60), "minute");
  if (s < 86400) return ago.format(-Math.floor(s / 3600), "hour");
  return ago.format(-Math.floor(s / 86400), "day");
}
