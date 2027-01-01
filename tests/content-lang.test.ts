import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { guessLang, pageLang, textLang } from "../src/lib/content-lang";
import { LANGS, loadLang, setLang } from "../src/lib/i18n";
import type { PagePayload } from "../src/lib/types";
import { expectLinear } from "./linear";

const payload = (content: string): PagePayload => ({ path: "a.md", etag: "e", content });
const page = (title: string) => ({ path: "a.md", title });

beforeAll(async () => void (await Promise.all(LANGS.map((l) => loadLang(l.id)))));
afterEach(() => setLang("en"));

describe("the language of the KB's own text", () => {
  it.each([
    ["負荷分散の設計", "ja"], ["カタカナ", "ja"], ["Redis のキャッシュ設計", "ja"], ["직각 해안 直角海岸", "ko"], ["Redis 캐시", "ko"],
    ["直角海岸與骨架", "han"], ["骨董市場案内", "han"], ["Lighthouse log", ""], ["", ""], ["2026-11-03", ""],
    // A text in one language that quotes another stays what it is.
    [`直接測量海岸的角度,今日的誤差很小。${"骨架要直,角要準。".repeat(8)}日文寫做「まっすぐ」。`, "han"],
    [`${"The lamp was cleaned today. ".repeat(12)}In Japanese: ランプ.`, ""],
    [`${"The lamp was cleaned today. ".repeat(12)}In Chinese: 燈.`, "han"],
  ])("%s", (text, lang) => expect(guessLang(text)).toBe(lang));

  it("is left alone in Chinese and English unless it is Japanese or Korean", () => {
    for (const lang of ["yue", "zh-Hant", "en"] as const) {
      setLang(lang);
      expect(["直角海岸", "Lighthouse", "海辺を歩く", "바닷가", " "].map(textLang)).toEqual([undefined, undefined, "ja", "ko", undefined]);
    }
  });

  it("is never the interface's in another language", () => {
    for (const { id } of LANGS.filter((l) => !["yue", "zh-Hant", "en"].includes(l.id))) {
      setLang(id);
      expect(["直角海岸", "Lighthouse", "海辺を歩く", "바닷가", " "].map(textLang)).toEqual(["zh-Hant", "", "ja", "ko", undefined]);
    }
  });

  it("is what the page says first, then what its text shows, and its title's until the text is here", () => {
    setLang("de");
    const of = (title: string, content?: string) => pageLang(page(title), content === undefined ? undefined : payload(content), {});
    expect(of("骨董市場案内")).toBe("zh-Hant");
    expect(of("骨董市場案内", "---\ntitle: x\nlang: ja\n---\n海産物")).toBe("ja");
    expect(of("骨董市場案内", '---\nLanguage: "zh-CN" # simplified\n---\nかな')).toBe("zh-CN");
    expect(of("骨董市場案内", '+++\nlang = "ja"\n+++\n海産物')).toBe("ja");
    expect(of("骨董市場案内", "角の店で休んだ。骨の折れる坂道だった。")).toBe("ja");
    // Not one that exists: the text tells.
    const kana = "角の店で休んだ。骨の折れる坂道だった。";
    for (const wrong of ["yes", "xx", "mul", "zxx", "und", "chinese", "ja-", "ja-x", "j", "12"]) expect([wrong, of("骨董市場案内", `---\nlang: ${wrong}\n---\n${kana}`)]).toEqual([wrong, "ja"]);
    // The usual slips, and other ways to write one.
    const says = (tag: string, text = "海産物") => of("骨董市場案内", `---\nlang: ${tag}\n---\n${text}`);
    expect(["jp", "jp-JP", "cn", "cn-CN", "cn-TW", "cn_hant", "zh_CN", "ZH-hans", "kr", "ja_JP", "zh-hant-hk"].map((tag) => says(tag))).toEqual(["ja", "ja-JP", "zh-CN", "zh-CN", "zh-TW", "zh-Hant", "zh-CN", "zh-Hans", "ko", "ja-JP", "zh-Hant-HK"]);
    expect(of("Log", "---\nlang: kr\n---\nKanuri has no such characters.")).toBe("kr");
    expect(of("Log", "---\nlang: pt-br\n---\nOlá")).toBe("pt-BR");
    // Not a language, not a field of the page, not in the frontmatter.
    expect(of("海圖", "---\nlang: python\n---\n海")).toBe("zh-Hant");
    expect(of("海圖", "---\ncode:\n  lang: ja\n---\n海")).toBe("zh-Hant");
    expect(of("海圖", "海\n\nlang: ja\n")).toBe("zh-Hant");
  });

  it("is found in a time that grows with the page, and is asked of a long page only at its start", async () => {
    await expectLinear(
      (size) => ["lang: ja-", "lang:  ", "\n", " \t", "language", "あ直a "].map((s) => payload(`---\n${s.repeat(size / s.length)}\n---\n${s.repeat(size / s.length)}`)),
      (all) => all.forEach((p) => pageLang(page("x"), p)), 50_000);
  });
});
