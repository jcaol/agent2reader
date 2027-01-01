// @vitest-environment node
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { kbsFromConfig, parseArgs } from "../../server/src/config";
import { answerFile } from "../../server/src/answers";
import { decodeText, excluded, excludeList, idleExcludes } from "../../server/src/entry";
import { inlineTags, linkedFiles } from "../../server/src/links";
import { detectPreset, type PresetName, PRESETS } from "../../server/src/preset";
import { FolderSource } from "../../server/src/source";
import { buildCatalog, buildPage, catalogVersion, PageStore } from "../../server/src/store";
import { tomlFields } from "../../server/src/toml";
import { KbIndex } from "../../src/lib/kb";
import type { Catalog } from "../../src/lib/types";

const roots: string[] = [];
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

function tree(files: Record<string, string | Uint8Array>): string {
  const root = mkdtempSync(join(tmpdir(), "reader-notes-"));
  roots.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

async function open(root: string, preset: PresetName | "auto" = "auto", exclude: string[] = []) {
  const log: string[] = [];
  const store = new PageStore({ name: "alpha", source: new FolderSource(root), preset, exclude, refreshSeconds: 0, log: (m) => log.push(m) });
  await store.refresh(true);
  const read = () => {
    const catalog = JSON.parse(store.catalog().body) as Catalog;
    const page = (path: string) => {
      const p = catalog.pages.find((q) => q.path === path)!;
      return { ...p, to: p.links.map((i) => catalog.pages[i].path) };
    };
    return { catalog, page, paths: catalog.pages.map((p) => p.path), kb: new KbIndex(catalog) };
  };
  return { store, log, read, ...read() };
}

/** One file of a layout, as the catalogue describes it. */
const entry = (preset: PresetName, path: string, content: string) => buildPage(PRESETS[preset], { path, sig: "s", size: 1, modified: null }, content)!.entry;

describe("titles", () => {
  const title = (content: string, path = "deployment-guide.md", preset: PresetName = "markdown") => entry(preset, path, content).title;

  it("a page without `title:` is called by the heading it opens with", () => {
    expect(title("# Deployment Guide\n\ntext")).toBe("Deployment Guide");
    expect(title("\r\n# Deployment **Guide** for `alpha` #\r\n\r\ntext")).toBe("Deployment Guide for alpha");
    expect(title("Deployment Guide\n================\n\ntext")).toBe("Deployment Guide");
    expect(title("# The [first](a.md) snake_case [[b|step]] {#top}\n")).toBe("The first snake_case step");
    expect(title("<p align=\"center\">\n<img src=\"logo.png\">\n</p>\n\n[![build](b.svg)](https://example.org)\n\n# Alpha\n")).toBe("Alpha");
    expect(title("---\ntitle: Given\n---\n# Another\n")).toBe("Given");
  });

  it("but not by one further down, in code, or of a lower level", () => {
    for (const body of ["Some text.\n\n# Later\n", "```\n# comment\n```\n", "## Part\n\n# Later\n", "#tag\n\ntext", "#\n\ntext", `# ${"long ".repeat(200)}\n`, ""]) {
      expect(title(body)).toBe("deployment-guide");
    }
  });

  it("in a vault the file name is the name, as in Obsidian; the heading only when it says the same", () => {
    expect(title("# Goals\n\n# Areas\n", "Home.md", "obsidian")).toBe("Home");
    expect(title("# Vector Databases\n", "vector-databases.md", "obsidian")).toBe("Vector Databases");
  });

  it("a heading never takes a link from the page of that name", async () => {
    const { page } = await open(tree({ "intro.md": "# Caching\n", "deep/down/caching.md": "text\n", "a.md": "[[caching]] and [[Retrieval basics]]", "r.md": "# Retrieval basics\n" }), "markdown");
    expect(page("a.md").to.sort()).toEqual(["deep/down/caching.md", "r.md"]);
  });

  it("a coding agent's memory files are found by their `name:`", async () => {
    const { page } = await open(
      tree({
        "MEMORY.md": "# Memory\n\n- [Role](user_role.md)\n",
        "user_role.md": "---\nname: user-role\ndescription: x\nmetadata:\n  type: user\n  modified: 2026-11-02T03:04:05Z\n---\ntext\n",
        "b.md": "See [[user-role]].\n",
      }),
    );
    expect(page("b.md")).toMatchObject({ to: ["user_role.md"], ghosts: [] });
    expect(page("user_role.md")).toMatchObject({ title: "user-role", date: "2026-11-02" });
    expect(page("MEMORY.md")).toMatchObject({ kind: "meta", to: ["user_role.md"] });
  });

  it("leaves out the number Notion adds", () => {
    expect(title("text", "Plan 0123456789abcdef0123456789abcdef.md")).toBe("Plan");
  });
});

describe("dates", () => {
  const date = (fields: string, path = "a.md", body = "text") => entry("markdown", path, `${fields ? `---\n${fields}\n---\n` : ""}${body}\n`).date;

  it.each([
    ["Date: 2026-05-05", "2026-05-05"], ["date created: 2026-05-05T10:00", "2026-05-05"], ["updated: 2026/5/6", "2026-05-06"], ["created: 1767600000000", "2026-01-05"],
    ["created: 20260507", "2026-05-07"], ["updated: 2026-04-05\ncreated: 2026-04-02", "2026-04-02"], ['date: "[[2026-05-05]]"', "2026-05-05"],
    ["date: 2026-13-45", ""], ["date: soon", ""], ["created: 12345", ""], ["version: 2026-05-05", ""],
  ])("%s", (fields, expected) => expect(date(fields)).toBe(expected));

  it.each([
    ["2026-01-05.md", "2026-01-05"], ["journals/2026_01_05.md", "2026-01-05"], ["2026-01-05 stand-up.md", "2026-01-05"], ["202601051230 idea.md", "2026-01-05"], ["20260105.md", "2026-01-05"],
    ["12345678-part.md", ""], ["2026-01.md", ""], ["2026-01-051.md", ""], ["notes-2026-01-05.md", ""],
  ])("file name %s", (path, expected) => expect(date("", path)).toBe(expected));

  it("takes a labelled date near the top of the text, no other", () => {
    expect(date("", "a.md", "# Kick-off\n\n**Date:** 2026-02-03\n")).toBe("2026-02-03");
    expect(date("", "a.md", "> Sources: x\n> Updated: 2026-04-03\n")).toBe("2026-04-03");
    expect(date("", "a.md", "We met on 2026-02-03.\n")).toBe("");
    expect(date("", "a.md", `${"line\n".repeat(30)}Date: 2026-02-03\n`)).toBe("");
  });

  it("a page without any is not given one: it is listed after the dated ones, last changed first", async () => {
    const root = tree({ "b.md": "x", "a.md": "x", "new.md": "x", "dated.md": "---\ndate: 2020-01-01\n---\n" });
    for (const [f, day] of [["a.md", "2026-01-02"], ["b.md", "2026-01-02"], ["new.md", "2026-03-01"]]) utimesSync(join(root, f), new Date(`${day}T0${f === "b.md" ? 5 : 3}:00:00Z`), new Date(`${day}T0${f === "b.md" ? 5 : 3}:00:00Z`));
    const { kb, page } = await open(root);
    expect(page("new.md").date).toBe("");
    expect(kb.articles.map((i) => kb.pages[i].path)).toEqual(["dated.md", "new.md", "a.md", "b.md"]);
  });
});

describe("frontmatter as other tools write it", () => {
  it("capitals, TOML, a BOM", () => {
    expect(entry("markdown", "a.md", "---\nTitle: Caps\nTags: [One]\nType: concept\n---\nx")).toMatchObject({ title: "Caps", tags: ["One"], kind: "concept", trust: "unknown" });
    expect(entry("markdown", "a.md", "+++\ntitle = 'Toml'\ndate = 2026-01-14T07:07:07+01:00\ntags = [\n  'red', # [x]\n  \"blue\",\n]\n[params]\ntitle = 'no'\n+++\nx")).toMatchObject({ title: "Toml", date: "2026-01-14", tags: ["red", "blue"] });
    expect(entry("markdown", "a.md", "\ufeff---\r\ntitle: Bom\r\n---\r\nx").title).toBe("Bom");
    expect(entry("markdown", "a.md", '---\ntags: "#a #b"\n---\nx').tags).toEqual(["a", "b"]);
  });

  it("reads strings, long strings and quoted keys of TOML, and stops at a table", () => {
    const fields = tomlFields('title = "a \\"b\\" c" # note\n"other key" = 5\ntext = """\none\ntwo"""\ndraft = false\nbroken\n[t]\nx = "y"');
    expect({ ...fields }).toEqual({ title: 'a "b" c', "other key": 5, text: "one\ntwo", draft: "false" });
  });

  it("a page that opens with a horizontal rule keeps its links", async () => {
    const { page } = await open(tree({ "a.md": "---\n\nSee [[b]].\n\n---\n\nMore.\n", "b.md": "x" }));
    expect(page("a.md").to).toEqual(["b.md"]);
  });
});

describe("links in ordinary Markdown", () => {
  it("finds inline links, definitions and folders; not web addresses, anchors or code", () => {
    const body = "[a](../b.md#x) [c](<d e.md>) [f](g_(h).md \"t\") [i](j/) [k](l) ![m](n.png) [o](https://example.org/p.md) [q](#r) [s](mailto:t@example.org) [u](//example.org/v.md) `[w](x.md)`\n\n[y]: z.md 'Z'\n";
    expect(linkedFiles("notes/a.md", body)).toEqual(["b.md", "notes/d e.md", "notes/g_(h).md", "notes/j", "notes/l", "notes/z.md"]);
  });

  it("resolves them by path: awkward names, other extensions, a folder's page, another case", async () => {
    const { page } = await open(
      tree({
        "a.md": "[1](c%23-notes.md) [2](Guide/) [3](post.markdown) [4](comp) [5](run.sh) [6](gone.md) [7](LICENSE) [8](100%25.md)",
        "c.md": "x", "c#-notes.md": "x", "guide/README.md": "x", "post.markdown": "x", "comp.mdx": "x", "100%.md": "x",
      }),
    );
    expect(page("a.md").to.sort()).toEqual(["100%.md", "c#-notes.md", "comp.mdx", "guide/README.md", "post.markdown"]);
    expect(page("a.md").ghosts).toEqual(["gone"]);
  });

  it("two files that differ in case or extension only are told apart", async () => {
    const { page, kb } = await open(tree({ "z.md": "[1](a.md) [2](B.md)", "a.md": "x", "a.mdx": "x", "B.md": "x", "b.md": "x" }));
    expect(page("z.md").to).toEqual(["a.md", "B.md"]);
    expect([kb.file("a.md")?.path, kb.file("a.mdx")?.path, kb.file("b.md")?.path]).toEqual(["a.md", "a.mdx", "b.md"]);
  });

  it("a missing file whose name has a # is not taken for the page before it", async () => {
    const { page } = await open(tree({ "a.md": "[x](c%23-gone.md)", "c.md": "x" }));
    expect(page("a.md")).toMatchObject({ to: [], ghosts: ["c#-gone"] });
  });

  it("a link longer than 160 characters is a link (Notion nests folders with long names)", async () => {
    const deep = `${"Folder with a long name 0123456789abcdef0123456789abcdef/".repeat(4)}Page.md`;
    const { page } = await open(tree({ "a.md": `[x](${encodeURI(deep)})`, [deep]: "# Page\n" }));
    expect(page("a.md").to).toEqual([deep]);
  });

  it("in a vault, a Markdown link may be the shortest path, as Obsidian writes it", async () => {
    const files = { "Daily/a.md": "[x](Plan.md) [y](Alpha/Plan.md)", "Projects/Alpha/Plan.md": "x" };
    expect((await open(tree(files), "obsidian")).page("Daily/a.md").to).toEqual(["Projects/Alpha/Plan.md"]);
    expect((await open(tree(files), "markdown")).page("Daily/a.md").ghosts).toHaveLength(2);
  });

});

describe("tags in the text", () => {
  it("are collected in vaults and Logseq graphs, as those read them", () => {
    expect(inlineTags("#a #1984 #y1984 x#no #area/ml #日記 (#b) [x](#c) `#d` ## e\n#a, #[[two words]]\n#f#g")).toEqual(["a", "y1984", "area/ml", "日記", "two words"]);
    expect(entry("obsidian", "a.md", "---\ntags: [One]\n---\n#one #two").tags).toEqual(["One", "two"]);
    expect(entry("markdown", "a.md", "A colour #fff and #two").tags).toEqual([]);
  });
});

describe("layouts", () => {
  it("recognises a Logseq graph and an LLM wiki without a wiki/ folder", () => {
    expect(detectPreset(["logseq/", "pages/", "journals/"])).toBe("logseq");
    expect(detectPreset(["index.md", "log.md", "concepts/", "references/"])).toBe("llm-wiki-flat");
    expect(detectPreset(["raw/", "concepts/", "entities/"])).toBe("llm-wiki-flat");
    // Documentation with a concepts/ folder, a vault, a project that uses the words.
    expect(detectPreset(["_index.md", "concepts/", "tasks/", "reference/"])).toBe("markdown");
    expect(detectPreset(["index.md", "concepts/", "guides/"])).toBe("markdown");
    expect(detectPreset([".obsidian/", "concepts/", "entities/", "index.md", "log.md"])).toBe("obsidian");
    expect(detectPreset(["logseq.md", "pages/"])).toBe("markdown");
  });

  it.each<[PresetName, string[]]>([
    // An LLM wiki, opened in Obsidian or not.
    ["llm-wiki", ["wiki/", "raw/"]],
    ["llm-wiki", ["wiki/"]],
    ["llm-wiki", ["wiki/", "README.md", "src/", "package.json"]],
    ["llm-wiki", [".obsidian/", "wiki/", "raw/"]],
    ["llm-wiki", [".obsidian/", ".git/", ".DS_Store", "_meta/", "wiki/", "raw/", "Assets/", "index.md", "log.md", "CLAUDE.md", "README.md"]],
    ["llm-wiki", [".obsidian/", "wiki/", "AGENTS.md"]],
    // Somebody's notes, one folder of which is called wiki/.
    ["obsidian", [".obsidian/", "wiki/", "Diary/"]],
    ["obsidian", [".obsidian/", "wiki/", "Home.md"]],
    ["obsidian", [".obsidian/", "wiki/", "Diary/", "CLAUDE.md"]],
    ["logseq", ["logseq/", "pages/", "journals/", "wiki/"]],
    ["markdown", ["wiki/", "journal/", "README.md"]],
    ["markdown", ["wiki/", "todo.markdown"]],
    ["llm-wiki-flat", ["wiki/", "concepts/", "index.md", "log.md"]],
    // Both, or neither: `.obsidian/` decides.
    ["obsidian", [".obsidian/", "wiki/", "raw/", "Diary/"]],
    ["llm-wiki", ["wiki/", "raw/", "notes/"]],
    ["llm-wiki", ["wiki/", "CLAUDE.md", "notes/"]],
    ["obsidian", [".obsidian/", "wiki/"]],
    ["obsidian", [".obsidian/", "wiki/", "Templates/", "index.md", "photo.png"]],
    // `outputs/` is agent2kb's, whatever else is there.
    ["agent2kb", [".obsidian/", "wiki/", "raw/", "outputs/", "Diary/"]],
  ])("takes for %s: %j", (layout, top) => {
    expect(detectPreset(top)).toBe(layout);
  });

  it("reads a flat LLM wiki like one with wiki/", async () => {
    const { page, paths, catalog } = await open(
      tree({ "CLAUDE.md": "x", "index.md": "# Index\n", "log.md": "x", "_raw/x.md": "x", "raw/s.md": "[[a]]", "concepts/a.md": "x", "entities/b.md": "x", "synthesis/c.md": "x", "n.md": "---\ntype: answer\n---\n" }),
    );
    expect(catalog.layout).toBe("llm-wiki-flat");
    expect(paths.map((p) => [p, page(p).kind])).toEqual([["concepts/a.md", "concept"], ["entities/b.md", "concept"], ["index.md", "meta"], ["log.md", "meta"], ["n.md", "query_output"], ["raw/s.md", "raw"], ["synthesis/c.md", "topic"]]);
    expect(page("raw/s.md").links).toEqual([]);
  });

  it("reads a Logseq graph: properties, namespaces, journals; not its backups", async () => {
    const { page, paths } = await open(
      tree({
        "logseq/bak/pages/Alpha/old.md": "x",
        "pages/Alpha.md": "alias:: Project A\ntags:: project, [[big plan]]\n\n- see [[Area/Storage]] and [[Jan 5th, 2026]]\n",
        "pages/Area___Storage.md": "- [[project a]]\n",
        "journals/2026_01_05.md": "- hello\n",
      }),
    );
    expect(paths).toEqual(["journals/2026_01_05.md", "pages/Alpha.md", "pages/Area___Storage.md"]);
    expect(page("pages/Alpha.md")).toMatchObject({ tags: ["project", "big plan"], to: ["pages/Area___Storage.md", "journals/2026_01_05.md"] });
    expect(page("pages/Area___Storage.md")).toMatchObject({ title: "Area/Storage", to: ["pages/Alpha.md"] });
    expect(page("journals/2026_01_05.md")).toMatchObject({ title: "2026-01-05", date: "2026-01-05" });
  });

  it("a folder's own README or index is a page of a plain folder; the top ones describe it", async () => {
    const { page } = await open(tree({ "README.md": "x", "posts/_index.md": "x", "posts/first/index.md": "x", "guides/README.md": "x", "guides/CLAUDE.md": "x" }));
    expect(["README.md", "posts/_index.md", "posts/first/index.md", "guides/README.md", "guides/CLAUDE.md"].map((p) => page(p).kind)).toEqual(["meta", "meta", "article", "article", "meta"]);
  });

  it("says which files a layout leaves out", async () => {
    const { log } = await open(tree({ "raw/s.md": "x", "wiki/a.md": "x", "journal/b.md": "x", "README.md": "x" }));
    expect(log.filter((l) => l.includes("not shown"))).toEqual([expect.stringContaining("2 that the llm-wiki layout leaves out")]);
  });
});

describe("who wrote a page", () => {
  const trust = (preset: PresetName, path: string, content: string) => entry(preset, path, content).trust;
  const answer = answerFile("obsidian", { question: "What is a cache?", answer: "A copy.", sources: [] }, new Date(2026, 0, 5));

  it.each(["obsidian", "logseq", "markdown"] as const)("%s: nobody has said, but for an answer saved by the reader", (preset) => {
    for (const type of ["", "article", "concept", "topic", "raw", "digest", "answer", "query"]) expect(trust(preset, "pages/a.md", type ? `---\ntype: ${type}\n---\nx` : "x")).toBe("unknown");
    for (const path of ["concepts/a.md", "people/a.md", "entities/a.md", "raw/a.md", "digests/a.md"]) expect(trust(preset, path, "x")).toBe("unknown");
    expect(entry(preset, "answers/20260105-000000-What-is-a-cache.md", answer)).toMatchObject({ kind: "query_output", trust: "derived" });
  });

  it.each([["llm-wiki", "wiki/"], ["llm-wiki-flat", ""]] as const)("%s: raw/ holds the sources, the LLM wrote the rest", (preset, top) => {
    for (const type of ["", "article", "concept", "topic", "synthesis", "source", "summary", "raw", "digest", "answer"]) {
      expect(trust(preset, `${top}a.md`, type ? `---\ntype: ${type}\n---\nx` : "x")).toBe("derived");
      expect(trust(preset, "raw/a.md", type ? `---\ntype: ${type}\n---\nx` : "x")).toBe("source");
    }
    // On screen, in the list and to the model: no source.
    expect(entry(preset, `${top}a.md`, "---\ntype: raw\n---\nx").kind).toBe("article");
    for (const folder of ["concepts", "people", "synthesis", "sources"]) expect(trust(preset, `${top}${folder}/a.md`, "x")).toBe("derived");
    expect(trust(preset, `${top}index.md`, "x")).toBe("meta");
  });

  it("agent2kb says what it said", () => {
    for (const kind of ["article", "topic", "concept", "raw", "digest", "query_output"]) expect(trust("agent2kb", "wiki/a.md", `---\nsource_kind: ${kind}\n---\nx`)).toBe({ article: "source", topic: "source", concept: "derived", raw: "source", digest: "derived", query_output: "derived" }[kind]);
    expect([trust("agent2kb", "wiki/a.md", "x"), trust("agent2kb", "wiki/concepts/a.md", "x"), trust("agent2kb", "outputs/a.md", "x")]).toEqual(["source", "derived", "derived"]);
  });
});

describe("which files are read", () => {
  it("takes .markdown and .mdx, decodes UTF-16 and Windows-1252, and stays inside the folder", async () => {
    const outside = tree({ "secret.md": "# Secret\n" });
    const utf16 = (text: string) => new Uint8Array(Buffer.from(`\ufeff${text}`, "utf16le"));
    const root = tree({ "a.markdown": "# A\n", "b.mdx": "# B\n", "c.md": utf16("# Wörter\n"), "d.md": new Uint8Array(Buffer.from("# Café\n", "latin1")), "e.txt": "x", ".hidden/f.md": "x", "node_modules/g.md": "x" });
    symlinkSync(join(outside, "secret.md"), join(root, "link.md"));
    symlinkSync(outside, join(root, "linked"));
    const { paths, page } = await open(root);
    expect(paths).toEqual(["a.markdown", "b.mdx", "c.md", "d.md"]);
    expect([page("c.md").title, page("d.md").title]).toEqual(["Wörter", "Café"]);
  });

  it("one broken byte does not turn UTF-8 into something else", () => {
    expect(decodeText(new Uint8Array([...Buffer.from("筆記 "), 0xff, 0x61]))).toBe("筆記 \ufffda");
    expect(decodeText(new Uint8Array())).toBe("");
  });

  it("the encoding is told by the bytes: a good file may hold U+FFFD", () => {
    for (const text of ["# F\n\nliteral \ufffd ascii\n", "\ufffd", "é \ufffd"]) expect(decodeText(new Uint8Array(Buffer.from(text)))).toBe(text);
    expect(decodeText(new Uint8Array(Buffer.from("na\u00efve caf\u00e9 \u00a35", "latin1")))).toBe("naïve café £5");
  });

  it("Windows-1252 as western Europe writes it", () => {
    // Its signs between 0x80 and 0x9f, which latin1 does not have.
    const SIGNS: Record<string, number> = { "€": 0x80, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "–": 0x96, "—": 0x97, "œ": 0x9c };
    for (const text of [
      "não, coração, informações", "# AÇÃO\n", "# École\n\n“École” créée à l’été ; l’œuvre « là-bas » coûte 5 €.", "Übermäßig große Füße, „Süß“ – grüßen.",
      "# ¿Qué?\n\n¡Únete! año, señal, pingüino, 3ª, 20°", "åäö, blåögd, sjö", "Hääyöaie, määrä", "Það er gaman að læra íslensku", "It’s “fine” — really… £5", "café",
    ]) expect(decodeText(Uint8Array.from([...text], (c) => SIGNS[c] ?? c.charCodeAt(0)))).toBe(text);
  });

  it.each([
    ["Big5", [0x23, 0x20, 0xb5, 0xa7, 0xb0, 0x4f, 0xa4, 0xe9, 0xb5, 0xa7, 0x0a]],
    ["GBK", [0x23, 0x20, 0xb2, 0xe2, 0xca, 0xd4, 0x0a]],
    ["Shift_JIS", [0x23, 0x20, 0x83, 0x65, 0x83, 0x58, 0x83, 0x67, 0x0a]],
    ["Windows-1251", [0x23, 0x20, 0xc7, 0xe0, 0xec, 0xe5, 0xf2, 0xea, 0xe0, 0x0a]],
  ])("%s is not taken for it, and gives no title or tag", async (_, bytes) => {
    const file = new Uint8Array(bytes);
    expect(decodeText(file)).toContain("\ufffd");
    const named = new Uint8Array([...Buffer.from("---\ntitle: "), ...bytes.slice(2), ...Buffer.from("tags: [a, "), ...bytes.slice(2, -1), ...Buffer.from("]\n---\nx")]);
    const { page } = await open(tree({ "diary.md": file, "other.md": named }));
    expect([page("diary.md").title, page("other.md").title, page("other.md").tags]).toEqual(["diary", "other", ["a"]]);
  });

  it("an agent2kb file is UTF-8, whatever its bytes", async () => {
    const root = tree({ "wiki/index.md": "x", "outputs/o.md": "x", "wiki/a.md": new Uint8Array(Buffer.from("caf\u00e9", "latin1")), "wiki/b.md": "literal \ufffd ascii" });
    const { store } = await open(root, "agent2kb");
    expect([store.get("wiki/a.md")!.content, store.get("wiki/b.md")!.content]).toEqual(["caf\ufffd", "literal \ufffd ascii"]);
  });

  it("exclude: names anywhere, paths from the top; excluded files are not served", async () => {
    expect(excluded("a/Archive/b.md", ["Archive"])).toBe(true);
    expect(excluded("a/Archived/b.md", ["Archive"])).toBe(false);
    expect(excluded("archive/2019/b.md", ["archive/2019"])).toBe(true);
    expect(excluded("x/archive/2019/b.md", ["archive/2019"])).toBe(false);
    expect(excluded("archive/20190/b.md", ["archive/2019"])).toBe(false);
    expect([excluded("vendor/b.md", excludeList(["/vendor/"])), excluded("x/vendor/b.md", excludeList(["/vendor/"]))]).toEqual([true, false]);
    const { paths, store } = await open(tree({ "a.md": "x", "private/b.md": "x", "sub/private/c.md": "x", "d.md": "x" }), "auto", ["private", "d.md"]);
    expect(paths).toEqual(["a.md"]);
    expect(store.get("private/b.md")).toBeUndefined();
  });

  it("exclude: a rule that would do nothing is refused or named in the log", async () => {
    for (const bad of ["*.md", "drafts/*", "note?.md", "a\\b", "../x", "a/../b"]) expect(() => excludeList([bad])).toThrow(/not patterns/);
    expect(excludeList(["./a//b/", "a/./b", "/c/"])).toEqual(["a/b", "a/b", "/c"]);
    // macOS keeps an accent as a character of its own.
    expect(excluded("cafe\u0301/a.md", excludeList(["caf\u00e9"]))).toBe(true);
    expect(excluded("caf\u00e9/a.md", excludeList(["cafe\u0301"]))).toBe(true);
    expect(idleExcludes(["a/b.md", "c.md"], ["a", "C.md", "x/b.md", ".git", "node_modules"])).toEqual(["C.md", "x/b.md"]);
    const { log, store } = await open(tree({ "a.md": "x", "private/b.md": "x" }), "auto", ["private", "Privat"]);
    await store.refresh(true);
    expect(log.filter((l) => l.includes("exclude"))).toEqual([expect.stringContaining('leaves nothing out for "Privat"')]);
  });

  it("a file the layout hides is counted", async () => {
    const { log } = await open(tree({ "wiki/a.md": "x", "wiki/_draft.md": "x", "raw/b.md": "x" }));
    expect(log.join("\n")).toContain("1 that the llm-wiki layout leaves out");
  });

  it("exclude comes from the config file or the command line, and is checked", () => {
    expect(kbsFromConfig({ kbs: { notes: { folder: ".", exclude: ["private/", "a/b"] } } }, {}, "/")[0].exclude).toEqual(["private", "a/b"]);
    expect(parseArgs(["--exclude", "vendor", "/srv/notes"], {}, null).kbs[0].exclude).toEqual(["vendor"]);
    for (const bad of ["private", [1], [""], ["/"], [".."]]) expect(() => kbsFromConfig({ kbs: { notes: { folder: ".", exclude: bad } } }, {}, "/")).toThrow(/KB 'notes': exclude must be a list/);
  });

  // root may open any folder
  it.skipIf(process.getuid?.() === 0)("a folder that may not be opened does not cost the others; one that was read before keeps its pages", async () => {
    const root = tree({ "a.md": "x", "shut/b.md": "x", "sub/c.md": "x" });
    chmodSync(join(root, "shut"), 0);
    try {
      const { store, log, read, paths } = await open(root);
      expect(paths).toEqual(["a.md", "sub/c.md"]);
      expect(log.join("\n")).toContain('folder(s) the gateway may not open: "shut"');
      chmodSync(join(root, "sub"), 0);
      await store.refresh(true);
      expect(read().paths).toEqual(["a.md", "sub/c.md"]);
      expect(store.info().problem).toContain('the folder "sub" can no longer be opened');
    } finally {
      chmodSync(join(root, "shut"), 0o755);
      chmodSync(join(root, "sub"), 0o755);
    }
  });
});

describe("agent2kb pages are read as they always were", () => {
  const build = (path: string, content: string) => buildPage(PRESETS.agent2kb, { path, sig: "s1", size: 9, modified: null }, content);

  it("none of the rules above applies", () => {
    const content = "---\ntitle: A page\ndate: 2026-01-02\ntags: [a, \"#b\"]\nTags: [c]\nsource_kind: article\n---\n\n# Other heading\n\n#tag [[X]] [y](z.md) [w](v.markdown) [u](folder/)\n\n[r]: s.md\n";
    expect(build("wiki/20260102-a.md", content)).toEqual({
      path: "wiki/20260102-a.md", sig: "s1", size: 9, content, aliases: [], targets: ["X", "z"],
      entry: { path: "wiki/20260102-a.md", title: "A page", date: "2026-01-02", tags: ["a", "b"], kind: "article", trust: "source", source: "", original_link: "", etag: "s1", size: 9, modified: null },
    });
    expect(build("wiki/index.md", "# Notes - Index\n")!.entry).toMatchObject({ title: "index", date: "" });
    expect(build("wiki/a.markdown", "x")).toBeNull();
  });

  it("its catalogue and version are what they were; other layouts' versions name the rules", () => {
    const page = build("wiki/a.md", "---\ntitle: A\n---\nx")!;
    const built = buildCatalog("kb", [page], PRESETS.agent2kb);
    expect(JSON.parse(built.body)).not.toHaveProperty("layout");
    // sha256("wiki/a.md\ts1\n"), written out: a KB whose files have not changed keeps its version.
    expect(built.version).toBe(catalogVersion([{ path: "wiki/a.md", sig: "s1" }]));
    expect(built.version).toBe("e98d232cd9bf2d055bb1");
    const note = buildPage(PRESETS.markdown, { path: "wiki/a.md", sig: "s1", size: 9, modified: null }, "x")!;
    expect(buildCatalog("kb", [note], PRESETS.markdown).version).not.toBe(built.version);
  });
});
