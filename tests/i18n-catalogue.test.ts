import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Dictionary, type Entry, LANGS } from "../src/lib/i18n";
import { bareTexts, calls } from "./i18n-source";

const DICTIONARIES: Record<string, Dictionary> = {};
for (const { id } of LANGS) if (id !== "en") DICTIONARIES[id] = ((await import(`../src/lang/${id}.ts`)) as { default: Dictionary }).default;
const { ja, de, fr, es, "zh-Hant": written } = DICTIONARIES;
const { calls: used, wrong } = calls();
const keys = new Set(used.map((c) => c.en));
const counted = new Set(used.filter((c) => c.fn === "tn").map((c) => c.en));

/** {name} and <tag> of a text, sorted; a tag counts with its end. */
const marks = (text: string): string[] => (text.match(/\{\w+\}|<\/?\w+>/g) ?? []).sort();
const forms = (entry: Entry): string[] => (typeof entry === "string" ? [entry] : Object.values(entry));

describe("texts in the source", () => {
  it("are plain string literals, so they can be read out", () => expect(wrong).toEqual([]));

  it("are written in English", () => {
    const foreign = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]/u;
    expect(used.filter((c) => foreign.test(c.en) || foreign.test(c.one ?? "")).map((c) => `${c.at} ${c.en}`)).toEqual([]);
  });

  it("have the same values and tags for one as for several", () => {
    for (const c of used.filter((c) => c.fn === "tn")) expect([c.at, marks(c.one!)]).toEqual([c.at, marks(c.en)]);
  });

  it("say {n} when they are chosen by a count", () => {
    for (const c of used.filter((c) => c.fn === "tn")) expect([c.at, marks(c.en).includes("{n}")]).toEqual([c.at, true]);
  });

  it("are counted everywhere or nowhere", () => {
    expect(used.filter((c) => c.fn !== "tn" && counted.has(c.en)).map((c) => `${c.at} ${c.en}`)).toEqual([]);
  });
});

it("no text on the screen goes round t(), tn() and tx()", () => expect(bareTexts()).toEqual([]));

it("every dictionary is a language on offer", () => {
  expect(readdirSync("src/lang").map((f) => f.replace(/\.ts$/, "")).sort()).toEqual(Object.keys(DICTIONARIES).sort());
});

describe.each(Object.entries(DICTIONARIES))("%s", (lang, words) => {
  const entries = Object.entries(words);

  it("has every text of the source", () => expect([...keys].filter((k) => !(k in words))).toEqual([]));

  it("has no text that is gone from the source", () => expect(Object.keys(words).filter((k) => !keys.has(k))).toEqual([]));

  it("keeps the values and tags of each text", () => {
    for (const [key, entry] of entries) for (const form of forms(entry)) expect([key, marks(form)]).toEqual([key, marks(key)]);
  });

  it("has every plural form the language needs, and only for counts", () => {
    // `many` of French and Spanish is for a million and more: `other` stands in.
    const needed = new Intl.PluralRules(lang).resolvedOptions().pluralCategories.filter((c) => c !== "many");
    for (const [key, entry] of entries) {
      if (typeof entry === "string") expect([key, counted.has(key) && needed.length > 1]).toEqual([key, false]);
      else expect([key, counted.has(key), needed.filter((c) => !entry[c])]).toEqual([key, true, []]);
    }
  });

  it("has no empty text, no stray space and no ## left in", () => {
    for (const [key, entry] of entries) for (const form of forms(entry)) expect([key, form !== "" && form === form.trim() && !form.includes("##") && !form.includes("  ")]).toEqual([key, true]);
  });

  it("is written in its own script", () => {
    const notHan = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
    const foreign = { ja: /\p{Script=Hangul}/u, ko: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u, yue: notHan, "zh-Hant": notHan }[lang] ?? /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
    expect(entries.filter(([, e]) => forms(e).some((f) => foreign.test(f)))).toEqual([]);
  });
});

describe("typography", () => {
  const all = (words: Dictionary) => Object.values(words).flatMap(forms);
  const bad = (words: Dictionary, pattern: RegExp) => all(words).filter((text) => pattern.test(text));

  it("French: a no-break space before : ; ! ? » and after «, and ’ for the apostrophe", () => {
    // `entities:` and the like are written as in the file they name.
    const plain = all(fr).map((text) => text.replace(/<code>.*?<\/code>/g, ""));
    expect(plain.filter((text) => /[^\u00a0][:;!?»]|«[^\u00a0]/.test(text))).toEqual([]);
    expect(bad(fr, /\p{L}'\p{L}/u)).toEqual([]);
  });

  it("Spanish: a question or exclamation opens as it closes", () => {
    for (const text of all(es)) expect([text, text.split("¿").length, text.split("¡").length]).toEqual([text, text.split("?").length, text.split("!").length]);
  });

  it("German: „…“, and an ellipsis after a space", () => {
    expect(bad(de, /”|\p{L}…/u)).toEqual([]);
    for (const text of all(de)) expect([text, text.split("„").length]).toEqual([text, text.split("“").length]);
  });

  it("Japanese: full-width brackets and question marks", () => expect(bad(ja, /[()?!]/)).toEqual([]));

  it("Traditional Chinese: full-width punctuation, no Cantonese, no simplified characters", () => {
    // `entities:` and the like are written as in the file they name.
    const plain = all(written).map((text) => text.replace(/<code>.*?<\/code>/g, ""));
    expect(plain.filter((text) => /[()?!;]|[,:](?!\/\/)|\p{Script=Han}\.|\.$/u.test(text.replace(/\. _ @ -/, "")))).toEqual([]);
    expect(bad(written, /[嘅咗啲嗰咩乜嚟喺冇佢哋唔嘢啱睇俾瞓攞揀撳搵嗌閂諗啦喎囉]|而家|邊個|點解|點樣|同埋|係咪/u)).toEqual([]);
    expect(bad(written, /[这说请设网页图库还对们时间从数题选择显输错误载线连长过总结标记键储档复删实现动态处发应该让给为与开关闭无电脑联词个国语简体]/u)).toEqual([]);
  });
});
