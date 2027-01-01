import { langTag, shownLang } from "./i18n";
import { splitPage } from "./links";
import type { CatalogPage, PagePayload } from "./types";

/*
 * The language of the KB's own text and of what people write: never the interface's. One Han
 * character is drawn differently in Chinese, Japanese and Korean, so a `lang` chooses the glyphs
 * (src/styles.css), and a screen reader the voice. docs/sources.md states the rule:
 *   1. what the page's frontmatter says (`lang:` or `language:`);
 *   2. a text with enough kana is Japanese, with enough Hangul Korean;
 *   3. anything else is shown as it is in a Chinese or English interface.
 */

/** So much of a page is looked at: enough to tell, whatever its length. */
const SAMPLE = 2000;
const NAMED = /^lang(?:uage)?[ \t]*[:=][ \t]*["']?([a-z]{2,3}(?:[-_][a-z0-9]{2,8}){0,3})["']?[ \t]*(?:#.*)?$/im;
/** The codes of the countries, written for the languages. */
const MEANT: Record<string, string> = { jp: "ja", cn: "zh" };
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/gu;
const HANGUL = /\p{Script=Hangul}/gu;
const HAN = /\p{Script=Han}/gu;
const WORDS = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]+/gu;

/**
 * What the script tells. A word in Latin letters counts as much as one character: a title of a few
 * words needs a tenth of its characters in kana (負荷分散の設計), a text a fifth, so that a Chinese
 * or English page that quotes some Japanese stays what it is.
 */
export function guessLang(text: string): "ja" | "ko" | "han" | "" {
  const sample = text.slice(0, SAMPLE);
  const count = (pattern: RegExp) => sample.match(pattern)?.length ?? 0;
  const kana = count(KANA);
  const hangul = count(HANGUL);
  const han = count(HAN);
  if (kana || hangul) {
    const all = kana + hangul + han + count(WORDS);
    if (Math.max(kana, hangul) >= all * (all < 40 ? 0.1 : 0.2)) return kana >= hangul ? "ja" : "ko";
  }
  return han ? "han" : "";
}

let names: Intl.DisplayNames | undefined;
/** What the page calls its language, as a tag browsers know; "" when it is none (`lang: xx`). */
function named(frontmatter: string, guess: string): string {
  const said = NAMED.exec(frontmatter)?.[1].replace(/_/g, "-").toLowerCase();
  if (!said) return "";
  const [first, ...rest] = said.split("-");
  if (first === "cn" && !rest.length) rest.push("cn"); // but cn-TW is what Taiwan writes
  // `kr` is Kanuri, which has none of these characters; with them Korean is meant.
  const primary = first === "kr" && guess ? "ko" : (MEANT[first] ?? first);
  try {
    const tag = Intl.getCanonicalLocales([primary, ...rest].join("-"))[0];
    names ??= new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });
    // "mul" and "zxx": several languages, and none.
    return /^(?:mul|zxx|und|mis)\b/.test(tag) || !names.of(tag.split("-")[0]) ? "" : tag;
  } catch {
    return ""; // not well formed
  }
}

/** The `lang` for a language that is known or guessed; undefined: as the interface around it. */
function attribute(lang: string): string | undefined {
  if (lang && lang !== "han") return lang;
  const shown = langTag(shownLang());
  // The fonts of these two begin with the same Chinese ones: nothing to tell apart.
  if (shown === "zh-Hant" || shown === "en") return undefined;
  return lang ? "zh-Hant" : ""; // "": unknown, and said so
}

/** `lang` for a text of the KB or of the person who reads. */
export const textLang = (text: string): string | undefined => (text.trim() ? attribute(guessLang(text)) : undefined);

const known = new WeakMap<PagePayload, string>();
/** The language of a page, for its title and all that is taken from it. Its title alone tells until its body is on the device. */
export function pageLang(page: Pick<CatalogPage, "path" | "title">, payload?: PagePayload, notes?: object): string | undefined {
  if (!payload) return attribute(guessLang(page.title));
  let lang = known.get(payload);
  if (lang === undefined) {
    const { frontmatter, body } = splitPage(payload.content, notes);
    const guess = guessLang(`${page.title}\n${body.slice(0, SAMPLE)}`);
    lang = named(frontmatter.slice(0, 20_000), guess) || guess;
    known.set(payload, lang);
  }
  return attribute(lang);
}
