import { describe, expect, it } from "vitest";
import { conversation, fitSources, HISTORY_CHARS, linkCitations, PER_SOURCE_CHARS, sseData, systemPrompt, TOTAL_SOURCE_CHARS, type Turn, userMessage, type Source } from "../src/lib/ask";
import { KbIndex } from "../src/lib/kb";
import { cleanLinkTarget, linkLabel, pageHref, splitFrontmatter, webLink } from "../src/lib/links";
import { plainText, relativeNoteTarget, renderMarkdown } from "../src/lib/markdown";
import { isSynced } from "../src/lib/sync";
import { localSearch, retrieve, scoreMatch, titleMatches } from "../src/lib/search";
import { parseRoute } from "../src/ui/router";
import { bodies, catalog } from "./fixtures";

describe("links", () => {
  it("cleans targets the way the gateway does", () => {
    expect(cleanLinkTarget("Page")).toBe("Page");
    expect(cleanLinkTarget("Page|alias")).toBe("Page");
    expect(cleanLinkTarget("Page#Heading")).toBe("Page");
    expect(cleanLinkTarget("page\\|alias")).toBe("page");
    expect(cleanLinkTarget("wiki/concepts/x.md")).toBe("concepts/x");
    expect(cleanLinkTarget("  spaced  ")).toBe("spaced");
  });
  it("labels a link with its alias, or its name without the folder", () => {
    expect(linkLabel("concepts/hash-slots|slots")).toBe("slots");
    expect(linkLabel("concepts/hash-slots")).toBe("hash-slots");
    expect(linkLabel("Redis Cluster")).toBe("Redis Cluster");
  });
  it("splits frontmatter from the body", () => {
    expect(splitFrontmatter("---\ntitle: A\n---\n\nbody\n")).toEqual({ frontmatter: "title: A", body: "body\n" });
    expect(splitFrontmatter("no frontmatter")).toEqual({ frontmatter: "", body: "no frontmatter" });
    expect(splitFrontmatter("---\nnever closed").body).toBe("---\nnever closed");
  });
  it("takes only web addresses for a page's original link", () => {
    expect(webLink("https://example.org/a?b=c")).toBe("https://example.org/a?b=c");
    expect(webLink(" http://example.org ")).toBe("http://example.org/");
    for (const bad of ["", "javascript:alert(1)", " JavaScript:alert(1)", "java\nscript:alert(1)", "data:text/html,x", "vbscript:x", "file:///etc/passwd", "raw/a.md", "//example.org", "example.org"]) {
      expect(webLink(bad)).toBeUndefined();
    }
  });
  it("routes survive unicode and slashes in paths", () => {
    const path = "wiki/concepts/Redis-叢集.md";
    const route = parseRoute(pageHref(path));
    expect(route).toMatchObject({ name: "page", param: path });
    expect(parseRoute("#/search?q=hash%20slots").query.get("q")).toBe("hash slots");
    expect(parseRoute("").name).toBe("home");
  });
});

describe("KbIndex", () => {
  const kb = new KbIndex(catalog());
  it("inverts links into backlinks", () => {
    const redis = kb.byPath.get("wiki/20260102-redis-cluster.md")!;
    expect(kb.backlinks[redis].map((i) => kb.pages[i].path).sort()).toEqual([
      "outputs/20260105-what-is-redis.md", "wiki/concepts/hash-slots.md",
    ]);
  });
  it("groups pages by kind and sorts the feed newest first", () => {
    expect(kb.articles.map((i) => kb.pages[i].title)).toEqual(["Gardening", "Redis Cluster"]);
    expect(kb.concepts.map((i) => kb.pages[i].title)).toEqual(["Hash Slots"]);
    expect(kb.raw).toHaveLength(1);
    expect(kb.outputs).toHaveLength(1);
  });
  it("resolves link text through the gateway's table, and reports ghosts", () => {
    expect(kb.resolve("Hash Slots|slots")?.path).toBe("wiki/concepts/hash-slots.md");
    expect(kb.resolve("Gardening#Tomatoes")?.path).toBe("wiki/gardening.md");
    expect(kb.resolve("Nonexistent Page")).toBeUndefined();
    expect(kb.ghostRefs.get("Nonexistent Page")).toHaveLength(1);
  });
  it("finds the raw source of a compiled page whatever prefix the source carries", () => {
    expect(kb.rawSourceOf(kb.get("wiki/20260102-redis-cluster.md")!)?.path).toBe("raw/20260101-a.md");
    expect(kb.rawSourceOf(kb.get("wiki/gardening.md")!)).toBeUndefined();
  });
  it("counts tags over articles only", () => {
    expect(kb.topTags(5)).toEqual([["db", 1], ["misc", 1]]);
  });
});

describe("renderMarkdown", () => {
  const kb = new KbIndex(catalog());
  const render = (src: string, images = true) => renderMarkdown(src, { resolve: (raw) => kb.resolve(raw), images }).html;

  it("turns wikilinks into page links and marks ghosts", () => {
    const html = render("See [[Hash Slots|slots]] and [[Nonexistent Page]].");
    expect(html).toContain('class="wl" href="#/p/wiki%2Fconcepts%2Fhash-slots.md"');
    expect(html).toContain(">slots</a>");
    expect(html).toContain('class="wl ghost" href="#/ghost/Nonexistent%20Page"');
  });
  it("handles the escaped-pipe form inside tables and the embed form", () => {
    const html = render("| a |\n|---|\n| [[gardening\\|garden]] |\n\n![[Gardening]]");
    expect(html.match(/href="#\/p\/wiki%2Fgardening\.md"/g)).toHaveLength(2);
    expect(html).toContain(">garden</a>");
  });
  it("removes script, handlers, styles, frames and forms from page content", () => {
    const html = render(
      '<script>alert(1)</script><img src=x onerror="alert(2)"><iframe src="https://example.org"></iframe>' +
        '<form action="https://example.org"><input name="q"></form><p style="position:fixed">x</p>',
    );
    expect(html).not.toMatch(/<script|onerror|<iframe|<form|<input|style=/i);
  });
  it("never produces a javascript: link, from Markdown or from raw HTML", () => {
    expect(render("[click](javascript:alert(3))")).not.toMatch(/href/i);
    expect(render('<a href="javascript:alert(4)">x</a>')).not.toMatch(/javascript:/i);
  });
  it("opens external links in a new tab without leaking the opener or referrer", () => {
    const html = render("[docs](https://example.org/docs) and [[Gardening]]");
    expect(html).toContain('href="https://example.org/docs" target="_blank" rel="noopener noreferrer nofollow"');
    expect(html).not.toMatch(/href="#\/p\/[^"]+" target=/);
  });
  it("blocks remote images when asked, keeping the address for a click", () => {
    expect(render("![d](https://example.org/a.png)")).toContain('src="https://example.org/a.png"');
    const blocked = render("![d](https://example.org/a.png)", false);
    expect(blocked).toContain('data-src="https://example.org/a.png"');
    expect(blocked).not.toMatch(/\ssrc=/);
  });
  it("numbers headings for the table of contents", () => {
    const { toc } = renderMarkdown("## One\n\ntext\n\n### Two [[Gardening|garden]]", { resolve: () => undefined, images: true });
    expect(toc).toEqual([{ level: 2, text: "One", id: "h-1" }, { level: 3, text: "Two garden", id: "h-2" }]);
  });
  it("makes plain previews", () => {
    expect(plainText("# Title\n\nSome **bold** [[Page|link]] and [x](https://example.org).")).toBe("Some bold link and x.");
  });
});

describe("local search", () => {
  const kb = new KbIndex(catalog());
  const contents = bodies();
  const titles = (q: string) => localSearch(kb, contents, q).map((h) => kb.pages[h.index].title);

  it("ranks a title match above body mentions", () => {
    expect(titles("redis")[0]).toBe("Redis Cluster");
    expect(titles("redis")).toContain("Hash Slots");
  });
  it("needs every term, in title, tags or body", () => {
    expect(titles("redis tomatoes")).toEqual([]);
    expect(titles("redis slots")).toEqual(["Redis Cluster", "Hash Slots"]);
    expect(titles("misc")).toEqual(["Gardening"]);
  });
  it("matches Chinese by substring and ignores case", () => {
    expect(titles("雜湊槽")).toEqual(["Redis Cluster"]);
    expect(titles("TOMATOES")).toEqual(["Gardening"]);
  });
  it("never lists system pages and survives regex characters", () => {
    expect(titles("index")).toEqual([]);
    expect(titles("a+b(")).toEqual([]);
  });
  it("gives a snippet around the first match", () => {
    expect(localSearch(kb, contents, "tomatoes")[0].snippet).toContain("Tomatoes like sun");
  });
  it("scores exact titles highest and raw sources lowest", () => {
    const base = { titleTerms: 1, titleExact: false, tagTerms: 0, bodyCount: 2, terms: 1, backlinks: 0, date: "" };
    expect(scoreMatch({ ...base, titleExact: true, kind: "concept" })).toBeGreaterThan(scoreMatch({ ...base, kind: "article" }));
    expect(scoreMatch({ ...base, kind: "article" })).toBeGreaterThan(scoreMatch({ ...base, kind: "raw" }));
  });
  it("jumps by title, prefix first", () => {
    expect(titleMatches(kb, "ha").map((i) => kb.pages[i].title)).toEqual(["Hash Slots", "What is Redis"]);
  });
  it("asks the server first, and falls back to this device", async () => {
    const asked: string[] = [];
    const server = (hits: string[] | null) => ({
      async searchQuestion(q: string) {
        asked.push(q);
        if (!hits) throw new Error("down");
        return { hits: hits.map((path) => ({ path })) };
      },
    });
    const local = ["wiki/gardening.md"];
    expect(await retrieve("tomatoes", 1, kb, contents, server(["wiki/index.md"]))).toEqual(["wiki/index.md"]);
    expect(await retrieve("tomatoes", 1, kb, contents, server([]))).toEqual(local);
    expect(await retrieve("tomatoes", 1, kb, contents, server(null))).toEqual(local);
    expect(asked).toHaveLength(3);
    expect(await retrieve("tomatoes", 1, kb, contents, null)).toEqual(local);
  });
});

describe("ask helpers", () => {
  const source = (n: number, text: string): Source => ({ n, path: `wiki/p${n}.md`, title: `P${n}`, kind: "article", text });

  it("cuts a long page and says so", () => {
    const { used, dropped } = fitSources([source(1, "x".repeat(PER_SOURCE_CHARS + 50))]);
    expect(dropped).toEqual([]);
    expect(used[0].text).toContain("[page cut here: 50 more characters not shown]");
  });
  it("reports pages that did not fit instead of losing them silently", () => {
    const many = Array.from({ length: 10 }, (_, i) => source(i + 1, "y".repeat(PER_SOURCE_CHARS)));
    const { used, dropped } = fitSources(many);
    expect(used.length + dropped.length).toBe(10);
    expect(dropped.length).toBeGreaterThan(0);
    expect(used.reduce((n, s) => n + s.text.length, 0)).toBeLessThanOrEqual(TOTAL_SOURCE_CHARS + 10 * 80);
  });
  it("drops frontmatter before sending a page", () => {
    expect(fitSources([source(1, "---\nsecret_meta: 1\n---\n\nbody")]).used[0].text).toBe("body");
  });
  it("wraps sources and the question", () => {
    const message = userMessage("why?", [source(2, "text")]);
    expect(message).toContain('<source n="2" kind="article" title="P2">\ntext\n</source>');
    expect(message.endsWith("Question: why?")).toBe(true);
    expect(userMessage("why?", [])).toContain("(no pages matched this question)");
  });
  it("sends page text for the new question only; earlier ones keep their numbers and titles", () => {
    const turn = (q: string, sources: Source[], answer = `answer to ${q}`): Turn => ({ question: q, sources, answer, model: "m" });
    const history = [turn("one", [source(1, "TEXT-1"), source(2, "TEXT-2")]), turn("stopped", [source(3, "TEXT-3")], ""), turn("two", [source(2, "TEXT-2")])];
    const messages = conversation(history, "three", [source(4, "TEXT-4")]);
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user"]);
    const earlier = messages.slice(0, -1).map((m) => m.content).join("\n");
    expect(earlier).not.toContain("TEXT-");
    expect(messages[0].content).toContain('<source n="1" kind="article" title="P1"/>\n<source n="2" kind="article" title="P2"/>');
    expect(messages[0].content.endsWith("Question: one")).toBe(true);
    expect(messages[1].content).toBe("answer to one");
    expect(messages.at(-1)!.content).toBe(userMessage("three", [source(4, "TEXT-4")]));
    expect(systemPrompt("ui", "en")).toContain("<earlier_sources>");
  });
  it("the size of a request stops growing with the conversation", () => {
    const history = Array.from({ length: 30 }, (_, i): Turn => ({ model: "m",
      question: `q${i}`, answer: "a".repeat(5000), sources: [source(i + 1, "y".repeat(PER_SOURCE_CHARS))],
    }));
    const messages = conversation(history, "next", []);
    const size = messages.reduce((n, m) => n + m.content.length, 0);
    expect(size).toBeLessThanOrEqual(HISTORY_CHARS + userMessage("next", []).length);
    expect(messages[0].role).toBe("user");
    expect(messages.at(-3)!.content).toContain("Question: q29"); // the newest are the ones kept
    // One very long answer is still there for its follow-up.
    expect(conversation([{ ...history[0], answer: "a".repeat(HISTORY_CHARS * 2) }], "next", [])).toHaveLength(3);
  });
  it("links citations that exist and leaves the rest alone", () => {
    const out = linkCitations("A [1], B [9], C [1](x)\n```\narr[1]\n```", [source(1, "")], pageHref);
    expect(out).toContain("[\\[1\\]](#/p/wiki%2Fp1.md), B [9], C [1](x)");
    expect(out).toContain("```\narr[1]\n```");
  });
  it("reads server-sent events across chunk boundaries", async () => {
    const chunks = ['data: {"a":1}\n\nda', 'ta: {"b":2}\r\n\r\n: ping\n', "data: [DONE]"];
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (const chunk of chunks) c.enqueue(new TextEncoder().encode(chunk));
        c.close();
      },
    });
    const seen: string[] = [];
    for await (const data of sseData(stream)) seen.push(data);
    expect(seen).toEqual(['{"a":1}', '{"b":2}', "[DONE]"]);
  });
});

describe("notes from any layout", () => {
  it("resolves relative Markdown links from the page they are written in", () => {
    expect(relativeNoteTarget("guide/caching/0.md", "1.md")).toBe("guide/caching/1");
    expect(relativeNoteTarget("guide/caching/0.md", "../intro.md#top")).toBe("guide/intro");
    expect(relativeNoteTarget("Notes/a.md", "Caching%20note%201.md")).toBe("Notes/Caching note 1");
    expect(relativeNoteTarget("a.md", "../../outside.md")).toBeUndefined();
    expect(relativeNoteTarget("a.md", "https://example.org/x.md")).toBeUndefined();
    expect(relativeNoteTarget("a.md", "picture.png")).toBeUndefined();
  });

  it("renders a relative note link as an app link, and an attachment as a name", () => {
    const target = { path: "guide/b.md", title: "B" } as never;
    const { html } = renderMarkdown("[next](b.md) ![[chart.png]]", {
      resolve: (raw) => (raw === "guide/b" ? target : undefined),
      images: true,
      from: "guide/a.md",
    });
    expect(html).toContain(`href="${pageHref("guide/b.md")}"`);
    expect(html).toContain('class="wl-file"');
    expect(html).not.toContain("ghost");
  });

  it("keeps every kind but raw on the device, whatever the folder", () => {
    expect(isSynced({ kind: "article" })).toBe(true);
    expect(isSynced({ kind: "concept" })).toBe(true);
    expect(isSynced({ kind: "raw" })).toBe(false);
  });
});
