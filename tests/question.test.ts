import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sourceKind } from "../src/lib/ask";
import { KbIndex } from "../src/lib/kb";
import { exactPattern, formsOf, inflections, isShort, isWord, MAX_QUESTION_TERMS, questionTerms, termPattern } from "../src/lib/question";
import { CANDIDATES, localSearch, planQuestion, queryTerms, questionSearch, retrieve, titleMatches } from "../src/lib/search";
import type { Catalog, CatalogPage, PagePayload } from "../src/lib/types";
import { bodies, catalog } from "./fixtures";
import { expectLinear, expectWithin } from "./linear";
import { FAMILIES, WORDS } from "./words";

function kbOf(pages: Record<string, { title?: string; body?: string; tags?: string[]; kind?: string }>, layout?: string) {
  const list = Object.entries(pages).map(([path, p]) => ({
    path, title: p.title ?? path, date: "", tags: p.tags ?? [], kind: p.kind ?? "article", trust: "source", source: "", original_link: "", etag: "s", size: 1, modified: null, links: [], ghosts: [],
  }) as CatalogPage);
  const kb = new KbIndex({ api: 1, kb: "notes", version: "v", generated_at: "", layout, pages: list, targets: {} } as unknown as Catalog);
  const contents = new Map<string, PagePayload>(Object.entries(pages).map(([path, p]) => [path, { path, etag: "s", content: p.body ?? "" }]));
  return { kb, contents, ask: (q: string, limit = 8) => questionSearch(kb, contents, q, limit).map((h) => kb.pages[h.index].title) };
}

describe("the terms of a question", () => {
  it.each([
    ["How does caching work?", ["caching"]],
    ["What is R good for?", ["r", "good"]],
    ["What is C++?", ["c++"]],
    ["C# or F#?", ["c#", "f#"]],
    ["Is node.js (v22) “faster”?", ["node.js", "v22", "faster"]],
    ["What's #ml in v0.3.4?", ["ml", "v0.3.4"]],
    ["What’s Redis's role?", ["redis", "role"]],
    ["gpt-5, or trade-offs", ["gpt-5", "trade", "offs"]],
    ["What did the WHO decide about IT?", ["who", "decide", "it"]],
    ["WHAT IS RAG?", ["rag"]],
    ["queries, indexes, running, embedded, calling, status, analysis", ["queries", "indexes", "running", "embedded", "calling", "status", "analysis"]],
    ["remote work policy", ["remote", "work", "policy"]],
    ["Redis 嘅雜湊槽係點運作?", ["redis", "雜湊", "湊槽"]],
    ["什麼是向量資料庫？", ["向量", "量資", "資料", "料庫"]],
    ["重點係咩?", ["重點"]],
    ["狗?", ["狗"]],
    ["What is it?", ["what", "is", "it"]],
    ["?!…", []],
  ])("%s", (question, terms) => expect(questionTerms(question)).toEqual(terms));

  it("are at most as many as a mask has bits for", () => {
    const long = questionTerms(Array.from({ length: 200 }, (_, i) => `term${i}`).join(" "));
    expect(long).toHaveLength(MAX_QUESTION_TERMS);
    expect(1 << (MAX_QUESTION_TERMS - 1)).toBeGreaterThan(0);
  });

  it.each([
    ["logging", ["logg", "log"]], ["running", ["runn", "run"]], ["caching", ["cach"]], ["caches", ["cach"]], ["coding", ["coding", "code"]], ["boxing", ["boxing", "box"]],
    ["calling", ["call"]], ["controlling", ["control"]], ["applied", ["apply", "applie"]], ["queries", ["query", "querie"]], ["movies", ["movy", "movie"]],
    ["roses", ["ros", "rose", "rosing"]], ["taxes", ["tax", "taxe", "taxing"]], ["buses", ["bus", "buse", "busing"]], ["tomatoes", ["tomato"]], ["cache", ["cache", "caching"]], ["query", ["query", "querie"]], ["sizes", ["siz", "size", "sizing"]], ["aging", ["aging", "age"]], ["edging", ["edging", "edg", "edge"]], ["maps", ["maps", "map"]], ["llms", ["llms", "llm"]],
    ...["news", "bus", "series", "status", "redis", "class", "string", "speed", "css", "go", "r", "c++", "ai", "s3", "資料", "émile", "node.js"].map((w): [string, string[]] => [w, [w]]),
  ])("%s is found by %j", (word, forms) => expect(formsOf(word)).toEqual(forms));

  it("whatever is done to a word, a text that has it as it was typed is found", () => {
    for (const word of WORDS) {
      for (const text of [word, `(${word})`, `so ${word}, then`]) expect([word, text.search(termPattern(word)) >= 0, text.search(exactPattern(word)) >= 0]).toEqual([word, true, true]);
    }
  });

  it("a word is found by its other forms, whichever of them is asked and whichever is there", () => {
    const missed = FAMILIES.flatMap((forms) => forms.flatMap((asked) => forms.filter((there) => `so ${there}, then`.search(termPattern(asked)) < 0).map((there) => `${asked} -> ${there}`)));
    expect(missed).toEqual([]);
  });

  it.each([
    ["tax", ["tax", "taxes", "taxing", "taxed"]], ["fry", ["fry", "fries", "fried", "frying"]], ["age", ["age", "ages", "aged", "aging"]], ["tie", ["tie", "ties", "tied", "tying"]],
    ["see", ["see", "sees", "seeing"]], ["add", ["add", "adds", "adding", "added"]], ["pay", ["pay", "pays", "paying", "payed"]], ["go", ["go", "goes", "going"]],
    ["bus", ["bus", "buses", "bussing", "bussed"]], ["ai", ["ai", "ais"]], ["sql", ["sql", "sqls"]], ["s3", ["s3", "s3s"]], ["r", ["r", "rs"]],
  ])("the endings of %s are %j", (word, all) => expect(inflections(word)).toEqual(all));

  it("fit what D1 takes: 100 values for a question, 50 bytes for a GLOB pattern", () => {
    for (const word of WORDS) expect(new Set([word, ...formsOf(word)]).size).toBeLessThanOrEqual(4);
    expect(MAX_QUESTION_TERMS * 4 + 1).toBeLessThanOrEqual(100);
    expect([isWord("x".repeat(24)), isWord("x".repeat(25))]).toEqual([true, false]);
    expect(`*[^a-z0-9]${"x".repeat(24)}[^a-z0-9]*`.length).toBeLessThanOrEqual(50);
    expect(isShort("rag") && !isShort("rags")).toBe(true);
  });

  it("short ones are words, not parts of words", () => {
    const has = (term: string, text: string) => text.search(termPattern(term)) >= 0;
    expect(["rag", "a rag.", "用rag做", "rags"].map((x) => has("rag", x))).toEqual([true, true, true, true]);
    expect(["storage", "drag", "fragged", "ragtime", "rage", "raging"].filter((x) => has("rag", x))).toEqual([]);
    expect(["log", "logs", "logged", "logging", "so-logging-there"].filter((x) => !has("log", x))).toEqual([]);
    expect(["catalog", "blog", "blogs", "blogging", "login", "logic", "logger", "slogged", "log2"].filter((x) => has("log", x))).toEqual([]);
    expect([has("cach", "caches"), has("c++", "in c++."), has("node.js", "nodexjs")]).toEqual([true, true, false]);
  });
});

describe("pages for a question", () => {
  const notes = kbOf({
    "a.md": { title: "Caching", body: "Caches keep what was read." },
    "b.md": { title: "Service workers", body: "How does it work? How does it do what it does? Work, work, work." },
    "c.md": { title: "Storage", body: "Fragments of storage. A cache is mentioned." },
    "d.md": { title: "RAG", body: "Retrieval first." },
    "e.md": { title: "向量搜尋", body: "用距離搵相近嘅內容。" },
    "f.md": { title: "C++ notes", body: "Templates." },
    "g.md": { title: "Index", body: "caching caching caching", kind: "meta" },
  });

  it("punctuation and filler words do not decide", () => {
    expect(notes.ask("How does caching work?")).toEqual(["Caching", "Storage"]);
    expect(notes.ask("What is RAG?")).toEqual(["RAG"]);
    expect(notes.ask("What about C++?")).toEqual(["C++ notes"]);
  });
  it("Chinese needs no spaces", () => {
    expect(notes.ask("向量搜尋係點運作?")).toEqual(["向量搜尋"]);
    expect(notes.ask("請問什麼是向量搜尋？")).toEqual(["向量搜尋"]);
  });
  it("nothing is found for what the KB does not have", () => {
    expect(notes.ask("How do I grow tomatoes?")).toEqual([]);
    expect(notes.ask("???")).toEqual([]);
  });
  it("a rare word counts for more than a common one, and a page with both comes first", () => {
    const pages: Parameters<typeof kbOf>[0] = { "both.md": { title: "Both", body: "kafka and redis" }, "kafka.md": { title: "K", body: "kafka" } };
    for (let i = 0; i < 40; i++) pages[`r${i}.md`] = { title: `R${i}`, body: "redis ".repeat(20) };
    expect(kbOf(pages).ask("What is the difference between Kafka and Redis?", 2)).toEqual(["Both", "K"]);
  });
  it("reads no more than it said it would, and keeps the limit", () => {
    const pages: Parameters<typeof kbOf>[0] = {};
    for (let i = 0; i < CANDIDATES + 50; i++) pages[`p${i}.md`] = { title: `P${i}`, body: "topic" };
    expect(kbOf(pages).ask("topic?", 500)).toHaveLength(CANDIDATES);
    expect(kbOf(pages).ask("topic?", 3)).toEqual(["P0", "P1", "P2"]);
  });
  it("how the page titled X is found by a question about X", () => {
    // Every form of a word is a page here, beside one that is full of the shortest.
    const pages: Parameters<typeof kbOf>[0] = {};
    for (const word of WORDS) pages[`${word}.md`] = { title: word[0].toUpperCase() + word.slice(1), body: "Some text." };
    pages["changes.txt.md"] = { title: "Release notes", body: "log map run tag stop plan size rose case tax box bus start. ".repeat(12) };
    const all = kbOf(pages);
    expect(WORDS.length).toBeGreaterThan(600);
    const wrong = WORDS.flatMap((word) => [`How does ${word} work?`, `What is ${word}?`].filter((q) => all.ask(q)[0]?.toLowerCase() !== word));
    expect(wrong).toEqual([]);
  });

  it("the word as it was typed comes before its other forms, however many and wherever they are", () => {
    const kb = kbOf({
      "a.md": { title: "Log", tags: ["log"], body: "log ".repeat(50) },
      "b.md": { title: "Diary", body: "Once, logging is named.", kind: "raw" },
      "c.md": { title: "Logged", body: "logged logs" },
      "d.md": { title: "Bread", body: "Flour." },
    });
    expect(kb.ask("How does logging work?")).toEqual(["Diary", "Log", "Logged"]);
    const many: Parameters<typeof kbOf>[0] = { "z.md": { title: "Z", body: "tagging", kind: "raw" } };
    for (let i = 0; i < CANDIDATES + 20; i++) many[`t${i}.md`] = { title: `Tag ${i}`, body: "tag tag" };
    expect(kbOf(many).ask("What is tagging?", 3)[0]).toBe("Z");
  });

  it("holds for any pages and questions", () => {
    let seed = 11;
    const random = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    const said = [["logging", "log"], ["roses", "rose"], ["queries", "query"], ["redis", "redis"]];
    for (let round = 0; round < 300; round++) {
      const pages: Parameters<typeof kbOf>[0] = {};
      const text = () => Array.from({ length: random(5) }, () => said[random(4)][random(2)]).join(" ");
      for (let i = 0; i < 12; i++) pages[`p${i}`] = { title: `${text()} p${i}`, tags: [text()], body: `${text()} `.repeat(1 + random(9)), kind: ["article", "raw", "concept"][random(3)] };
      const asked = said.map(([typed]) => typed).filter(() => random(2)).slice(0, 3);
      if (!asked.length) continue;
      const kb = kbOf(pages);
      const got = questionSearch(kb.kb, kb.contents, asked.join(" and "), 50).map((h) => kb.kb.pages[h.index].path);
      const has = (path: string, re: RegExp) => `${pages[path].title} ${pages[path].tags} ${pages[path].body}`.search(re) >= 0;
      for (const [at, low] of got.entries()) {
        for (const high of got.slice(at + 1)) {
          const better = asked.some((w) => has(high, exactPattern(w)) && !has(low, exactPattern(w)) && has(low, termPattern(w)));
          const noWorse = asked.every((w) => (!has(low, termPattern(w)) || has(high, termPattern(w))) && (!has(low, exactPattern(w)) || has(high, exactPattern(w))));
          expect(better && noWorse, `${asked}: ${high} after ${low}, ${JSON.stringify(pages)}`).toBe(false);
        }
      }
      if (asked.length === 1) for (const path of Object.keys(pages)) if (has(path, exactPattern(asked[0]))) expect(got).toContain(path);
    }
  });

  it("a look at the whole KB finds what the patterns of a term find", () => {
    const texts = [...WORDS.slice(0, 60), "catalog blog", "so-logging-there", "用log做", "c++", "c#", "node.js", "ragged", "s3s", "s3x", "_map_", "tie", "tying", "said ai."];
    const { kb } = kbOf(Object.fromEntries(texts.map((title, i) => [`p${i}`, { title }])));
    for (const term of [...WORDS.slice(0, 60), "rag", "ai", "s3", "c++", "c#", "node.js", "tie", "catalog", "資料"]) {
      const found = planQuestion(kb, [term], () => ({ any: 0, exact: 0 })).picks.map((i) => texts[i]);
      expect([term, [...found].sort()]).toEqual([term, texts.filter((text) => text.search(termPattern(term)) >= 0).sort()]);
      const typed = found.map((text) => text.search(exactPattern(term)) >= 0);
      expect(typed.lastIndexOf(true)).toBeLessThan(typed.includes(false) ? typed.indexOf(false) : typed.length);
    }
  });

  it("ranking a large KB costs what its size says, whatever mix of words its pages have", async () => {
    const terms = Array.from({ length: MAX_QUESTION_TERMS }, (_, i) => `ab${String.fromCharCode(97 + i)}`);
    const random = (seed: number) => Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) >>> 0;
    const make = (size: number) => {
      const masks = Array.from({ length: size }, (_, i) => ({ any: random(i + 1) >>> 8, exact: (random(i + 1) & random(i + 7e6)) >>> 8 }));
      return { kb: kbOf(Object.fromEntries(masks.map((_, i) => [`p${i}`, {}]))).kb, masks };
    };
    await expectLinear(make, ({ kb, masks }) => planQuestion(kb, terms, (i) => masks[i]), 5000);
  }, 180_000);

  it("a page named after one of the things asked is not dropped for those that have more of them", () => {
    const kb = kbOf({ "a.md": { title: "Everything", body: "kafka redis postgres nginx logging" }, "b.md": { title: "Logging", body: "Text." } });
    expect(kb.ask("Do kafka, redis, postgres and nginx need logging?")).toEqual(["Everything", "Logging"]);
  });

  it("the server is asked in its words for questions, and the device finds the same without it", async () => {
    const kb = new KbIndex(catalog());
    const q = "How does Redis use hash slots?";
    const local = await retrieve(q, 2, kb, bodies(), null);
    expect([...local].sort()).toEqual(["wiki/20260102-redis-cluster.md", "wiki/concepts/hash-slots.md"]);
    expect(await retrieve(q, 2, kb, bodies(), { searchQuestion: async () => ({ hits: [] }) })).toEqual(local);
  });
});

/** Titles of pages, and ordinary questions about the page titled X (`{X}`; Korean: with the particle that follows it). */
const ELSEWHERE: Record<string, { titles: string[]; questions: string[]; talk: string }> = {
  de: {
    titles: ["Lastverteilung", "Sauerteigbrot", "Volltextsuche", "Bücherregal", "Redis", "Warteschlangen", "Schlüsselrotation", "Öl"],
    questions: ["Was ist {X}?", "Wie funktioniert {X}?", "Warum brauchen wir {X}?", "Was wissen wir über {X}?", "Erkläre mir bitte {X}", "Was ist der Unterschied zwischen {X} und den anderen?", "Welche Rolle hat {X} für uns?", "Wie mache ich das mit {X}?"],
    talk: "Was ist das und wie funktioniert es? Wir brauchen das für die anderen, wie man weiß. Was wissen wir über den Unterschied zwischen dem einen und dem anderen? Erkläre mir bitte, warum. Welche Rolle hat das für uns? ",
  },
  fr: {
    titles: ["Indexation", "Équilibrage de charge", "Pain au levain", "Recherche vectorielle", "Redis", "File d’attente", "Étagère", "Rotation des clés"],
    questions: ["Qu'est-ce que {X} ?", "Qu’est-ce que l’{X} ?", "Comment fonctionne {X} ?", "Pourquoi utiliser {X} ?", "À quoi sert l'{X} ?", "Quelle est la différence entre {X} et les autres ?", "Que savons-nous de {X} ?", "Comment faire avec {X} ?"],
    talk: "Qu'est-ce que c'est et comment ça fonctionne ? Pourquoi utiliser l'un ou l'autre ? À quoi sert la différence entre les deux ? Que savons-nous de ce que font les autres ? ",
  },
  es: {
    titles: ["Indexación", "Balanceo de carga", "Pan de masa madre", "Búsqueda vectorial", "Redis", "Colas de mensajes", "Estantería", "Año bisiesto"],
    questions: ["¿Qué es {X}?", "¿Qué es la {X}?", "¿Cómo funciona {X}?", "¿Para qué sirve {X}?", "¿Por qué necesito {X}?", "¿Cuál es la diferencia entre {X} y los demás?", "¿Qué sabemos sobre {X}?", "que es {X}", "Explícame cómo se usa {X}"],
    talk: "¿Qué es y cómo funciona? ¿Para qué sirve y por qué lo necesito? ¿Cuál es la diferencia entre los demás? ¿Qué sabemos sobre cómo se usa? Explícame lo que es. ",
  },
  ja: {
    titles: ["キャッシュ", "負荷分散", "ベクトル検索", "サワードウ", "Redis", "鍵のローテーション", "読み込み", "目的", "ひらがな", "猫"],
    questions: ["{X}とは何ですか？", "{X}はどのように動作しますか？", "{X}の仕組みを教えてください", "なぜ{X}が必要なのですか？", "{X}について何が分かっていますか？", "{X}とほかのものの違いは何ですか？", "{X}はどうやって使いますか？", "{X}って何？"],
    talk: "これは何ですか。どのように動作しますか。なぜ必要なのですか。ほかのものとの違いについて教えてください。どうやって使いますか。何が分かっていますか。という話をしています。",
  },
  ko: {
    titles: ["캐시", "부하 분산", "벡터 검색", "사워도우", "Redis", "키 교체", "사용자 인증", "고양이", "책"],
    questions: ["{X}은 무엇인가요?", "{X}는 어떻게 작동하나요?", "{X}이란 무엇입니까?", "왜 {X}를 사용하나요?", "{X}에 대해 알려 주세요", "{X}와 다른 것의 차이는 무엇인가요?", "{X}에 대해 무엇을 알고 있나요?", "{X} 설명해 줘"],
    talk: "이것은 무엇인가요? 어떻게 작동하나요? 왜 사용하나요? 다른 것과의 차이는 무엇인가요? 그것에 대해 알려 주세요. 무엇을 알고 있나요? 설명해 주세요. ",
  },
};

describe.each(Object.entries(ELSEWHERE))("a question in %s", (_lang, { titles, questions, talk }) => {
  // Each subject is a page of its own, beside pages full of the words that questions are made of.
  const pages: Parameters<typeof kbOf>[0] = {};
  for (const title of titles) pages[`${title}.md`] = { title, body: "123." };
  for (let i = 0; i < 6; i++) pages[`talk${i}.md`] = { title: `${i}`, body: talk.repeat(3 + i) };
  const kb = kbOf(pages);

  it("about X finds the page titled X first", () => {
    const wrong = titles.flatMap((title) => questions.map((q) => q.replace("{X}", title))
      .filter((q) => kb.ask(q)[0] !== title)
      .map((q) => `${q} -> ${kb.ask(q)[0]} (${questionTerms(q)})`));
    // 책이란, 책에: one syllable with such an ending may as well be another word.
    expect(wrong.filter((w) => !/^(?:왜 )?책(?!은|는|를)/.test(w))).toEqual([]);
  });

  it("about Redis looks for little else", () => {
    for (const q of questions) expect([q, questionTerms(q.replace("{X}", "Redis")).filter((term) => !["redis", "rolle"].includes(term))]).toEqual([q, []]);
  });
});

describe("everyday ways to ask", () => {
  it.each([
    ["Est-ce que le télétravail est permis ?", ["télétravail", "permis"]],
    ["Comment est-ce qu'on invalide le cache ?", ["invalide", "cache"]],
    ["Que faire en cas de panne ?", ["cas", "panne"]],
    ["Faut-il renouveler les jetons ?", ["renouveler", "jetons"]],
    ["Quand la sauvegarde a-t-elle lieu ?", ["sauvegarde"]],
    ["Wozu braucht man eigentlich Vektordatenbanken?", ["vektordatenbanken"]],
    ["Ist das Homeoffice erlaubt?", ["homeoffice", "erlaubt"]],
    ["¿Hay un límite de tokens?", ["límite", "tokens"]],
    ["¿Es posible invalidar la caché?", ["invalidar", "caché"]],
    ["領収書はいつまでに出せばいい?", ["領収", "収書", "出せ"]],
    ["경비를 정산하려면 어떻게 해야 합니까?", ["경비", "정산"]],
  ])("%s", (question, terms) => expect(questionTerms(question)).toEqual(terms));

  it.each([
    ["Tengo setup guide", ["tengo", "setup", "guide"]], ["A T-shirt size", ["t", "shirt", "size"]], ["Comment font size", ["comment", "font", "size"]],
    ["When was war declared?", ["war", "declared"]], ["die cutter", ["die", "cutter"]], ["existing quand library", ["existing", "quand", "library"]],
  ])("leaves English alone: %s", (question, terms) => expect(questionTerms(question)).toEqual(terms));
});

describe("a question made to be slow", () => {
  // Rows of what questions are made of, and pieces that are made of one another, each with an end that fits nothing.
  const ROWS: Record<string, string[]> = {
    en: ["what ", "how", "what's ", "it's's", "-", "a-", "c+", "c#+#", "+#", "'s", "WHO "],
    zh: ["係咩", "點樣", "點樣運", "怎麼", "怎麼樣工", "有冇", "的", "可唔可", "係"],
    ja: ["とは", "とは何", "って", "ます", "ていま", "は", "のは", "ですか", "でしょう", "猫の", "にな", "動作してい", "どう", "ってい", "どのくら", "ばいい", "ても", "もらえま"],
    ko: ["에서", "이야", "이나", "이란", "나요", "이", "가", "하", "는지", "에서는", "이라는", "인가", "사용하", "차이점", "무엇이", "하려면", "되", "자주까지", "쓰나"],
    de: ["was ist ", "wie", "die ", "wofür ", "über", "ß", "ist die ", "hat "],
    fr: ["qu'est-ce que ", "l'", "qu'", "l’", "d'l'", "c'est ", "est-ce-", "à ", "est ce qu", "est-ce que ", "comment er", "comment erer ", "a-t-", "que "],
    es: ["¿qué es ", "¿", "qué", "cómo ", "por qué ", "ñ", "hay ", "es posible", "para que "],
  };
  const HEADS = ["", "무엇", "Redis", "猫", "l'", "wie ", "C"];
  const TAILS = ["", "힣", "x", "猫", "!", "#x", " 係"];
  const rows = (units: string[], length: number) =>
    units.flatMap((unit) => HEADS.flatMap((head) => TAILS.map((tail) => head + unit.repeat(Math.ceil(length / unit.length)).slice(0, length - head.length - tail.length) + tail)));

  // Time that doubles with every letter: in small steps, so that it is seen before the one that never ends.
  const STEPS = [...Array.from({ length: 40 }, (_, i) => 20 + i * 2), 120, 160, 250, 500, 1000];
  it.each(Object.entries(ROWS))("does not take longer and longer in %s: up to twice what a server accepts, and no more than its length beyond", async (_lang, units) => {
    for (const length of STEPS) {
      const all = rows(units, length);
      await expectWithin(() => all.forEach(questionTerms), 2000, `${all.length} questions of ${length} characters`); // the longest take 0.1 to 0.2 s
    }
    // Time that grows with the square or the cube of the length: every start and end there is, then two of them much longer.
    await expectLinear((size) => rows(units, size), (all) => all.forEach(questionTerms), 1000);
    for (const [head, tail] of [["Redis", "힣x"], ["c", "x"]]) await expectLinear((size) => units.map((unit) => head + unit.repeat(size / unit.length) + tail), (all) => all.forEach(questionTerms), 10_000);
  }, 180_000);
});

describe("the question words of other languages", () => {
  it("are left alone in English, where they are other words or names", () => {
    expect(questionTerms("How do I comment in a die casting log?")).toEqual(["comment", "die", "casting", "log"]);
    expect(questionTerms("de Bruijn graph")).toEqual(["de", "bruijn", "graph"]);
    expect(questionTerms("Lake Como weather")).toEqual(["lake", "como", "weather"]);
    expect(questionTerms("What is the El Paso para example?")).toEqual(["el", "paso", "para", "example"]);
    expect(questionTerms("comment on pull requests")).toEqual(["comment", "pull", "requests"]);
    expect(questionTerms("que es")).toEqual(["que", "es"]);
  });
  it("are left alone in Chinese, a Japanese or Korean name in it included", () => {
    expect(questionTerms("「優の良品」係咩?")).toEqual(["優の", "の良", "良品"]);
    expect(questionTerms("什麼是カラオケ？")).toEqual(["カラ", "ラオ", "オケ"]);
    expect(questionTerms("김치係咩?")).toEqual(["김치"]);
    expect(questionTerms("法文 une 同 sont 有咩分別?")).toEqual(["une", "sont", "法文"]);
  });
  it("in Korean are endings after a word in Latin letters, and a word alone", () => {
    expect(questionTerms("Redis에서는 무엇을 하나요?")).toEqual(["redis"]);
    expect(questionTerms("이란 역사")).toEqual(["이란", "역사"]);
    expect(questionTerms("Redis에서만은 어디에서는 무엇인가요?")).toEqual(["redis"]);
    expect(questionTerms("이게 Redis이야?")).toEqual(questionTerms("이게 Redis?"));
  });
  it("find a word as it is typed: no folding of accents, umlauts or kana", () => {
    const { ask } = kbOf({ "a.md": { title: "Bücher" }, "b.md": { title: "Café" }, "c.md": { title: "ガス" } });
    expect([ask("Was sind Bücher?"), ask("Was sind Buecher?"), ask("Was sind Bucher?")]).toEqual([["Bücher"], [], []]);
    expect([ask("Qu'est-ce qu'un café ?"), ask("Qu'est-ce qu'un cafe ?")]).toEqual([["Café"], []]);
    expect([ask("ガスとは何ですか？"), ask("がすとは何ですか？"), ask("ｶﾞｽとは何ですか？")]).toEqual([["ガス"], [], []]);
  });
});

describe("the search box takes what is typed as it is", () => {
  const { kb, contents } = kbOf({
    "a.md": { title: "Languages", body: "c++ and node.js, v0.3.4, #tag, notes_final.md, 分散式雜湊槽, work?" },
    "b.md": { title: "Others", body: "c and node, v0.3, tag, 雜湊, work" },
  });
  it.each(["c++", "node.js", "v0.3.4", "#tag", "notes_final.md", "雜湊槽", "work?"])("%s", (q) => {
    expect(queryTerms(q)).toEqual([q]);
    expect(localSearch(kb, contents, q).map((h) => kb.pages[h.index].path)).toEqual(["a.md"]);
  });
  it("finds a note by the name of its file, where a heading gives the title; an agent2kb page only by its title", () => {
    const pages = { "log/2026-01-10-day.md": { title: "Day 0", body: "Text." }, "a.md": { title: "2026-01 plans" }, "b/redis_notes.md": { title: "Cache", body: "Text." } };
    const [notes, wiki] = [kbOf(pages, "markdown"), kbOf(pages)];
    const found = ({ kb, contents }: typeof notes, q: string) => localSearch(kb, contents, q).map((h) => kb.pages[h.index].title);
    const jump = ({ kb }: typeof notes, q: string) => titleMatches(kb, q).map((i) => kb.pages[i].title);
    expect([found(notes, "2026-01").sort(), found(notes, "2026-01 text")]).toEqual([["2026-01 plans", "Day 0"], ["Day 0"]]);
    expect(jump(notes, "2026-01")).toEqual(["2026-01 plans", "Day 0"]);
    expect(notes.ask("What was in redis_notes?")).toEqual(["Cache"]);
    expect(notes.ask("What happened on 2026-01-10?")).toEqual(["Day 0"]);
    // Not by its folder or its extension.
    expect([found(notes, "log/"), found(notes, ".md")]).toEqual([[], []]);
    expect([found(wiki, "2026-01"), jump(wiki, "2026-01"), wiki.ask("What was in redis_notes?")]).toEqual([["2026-01 plans"], ["2026-01 plans"], []]);
  });
  it.each([["検索", "全文検索のしくみ"], ["しくみ", "全文検索のしくみ"], ["검색", "벡터검색은 빠르다"], ["größe", "Schriftgröße"], ["élec", "Électricité"], ["AÑO", "Un año"]])("finds %s inside %s", (q, title) => {
    const one = kbOf({ "a.md": { title }, "b.md": { title: "Other" } });
    expect(localSearch(one.kb, one.contents, q).map((h) => one.kb.pages[h.index].title)).toEqual([title]);
  });
  it("wants every word", () => expect(localSearch(kb, contents, "node how")).toEqual([]));
});

describe("what the model is told a page is", () => {
  const page = (kind: string, trust: string) => ({ kind, trust }) as CatalogPage;
  it("of a note nobody compiled, only that it is a note", () => {
    expect([page("concept", "unknown"), page("article", "unknown")].map(sourceKind)).toEqual(["note", "note"]);
    expect([page("concept", "derived"), page("article", "source"), page("query_output", "derived")].map(sourceKind)).toEqual(["concept", "article", "query_output"]);
  });
});

describe("the app's code", () => {
  it("has no lookbehind: a browser without it (Safari before 16.4) could not read the file at all", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(20);
    expect(files.filter((f) => /\(\?<[=!]/.test(readFileSync(join("src", f), "utf8")))).toEqual([]);
  });
});
