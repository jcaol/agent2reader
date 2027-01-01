// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { decodeText } from "../../server/src/entry";
import { extractTargets, inlineTags, linkedFiles } from "../../server/src/links";
import { PRESETS } from "../../server/src/preset";
import { buildCatalog, buildPage, splitNote } from "../../server/src/store";
import { MAX_FIELDS, tomlFields } from "../../server/src/toml";
import { expectLinear } from "../linear";

// Pages are untrusted, and the gateway reads all of them in one thread.
const page = (layout: "obsidian" | "logseq" | "markdown" | "agent2kb", path: string, content: string) => buildPage(PRESETS[layout], { path, sig: "s", size: 1, modified: null }, content)!;
const fill = (unit: string, size: number) => unit.repeat(Math.ceil(size / unit.length));

// A busy machine takes its time; that is no failure.
vi.setConfig({ testTimeout: 180_000 });

describe("cost grows with the size of a page, not faster", () => {
  it.each(["[[", "[[a", "[[a\n", "](", "](a", "](<", "](a.md", '](a.md "', "](a.md ", ".md", "[a](b.md) ", "[[a|b]] "])("links in a page of %j", async (unit) => {
    await expectLinear((n) => {
      const body = fill(unit, n);
      return () => [extractTargets("a.md", body), linkedFiles("a.md", body)];
    }, (run) => run(), 200_000);
  });

  it("the largest page there may be, all brackets", () => {
    for (const unit of ["[[", "](", "[[a", "](<a.md "]) {
      const text = fill(unit, 4_000_000);
      const start = process.cpuUsage();
      extractTargets("a.md", text);
      expect(process.cpuUsage(start).user / 1000).toBeLessThan(5_000); // takes 0.1 s; looking 1,000 characters ahead from each took 14
    }
  });

  it.each(["[a]: b.md\n", "[a]:", "[a][b]", "[a](<b c", "`", "```\n", "%%", "#", "#a", "#[[", "#a "])("definitions, code and tags in a page of %j", async (unit) => {
    await expectLinear((n) => {
      const body = fill(unit, n);
      return () => [linkedFiles("a.md", body), inlineTags(body)];
    }, (run) => run(), 200_000);
  });

  it.each(['+++\na = ["', "+++\na = '", '+++\na = """', "+++\n[", "+++\n"])("TOML that begins with %j", async (start) => {
    for (const unit of ['\\"', '"', "'", "[", "a = 1\n", '"\n', "#", "="]) await expectLinear((n) => {
      const text = `${start}${fill(unit, n)}\n+++\n`;
      return () => splitNote(text);
    }, (run) => run(), 200_000);
  });

  it("TOML is read up to a limit", () => {
    expect(tomlFields(`${"#".repeat(MAX_FIELDS)}\ntitle = "x"`)).toEqual({});
  });

  it("so is YAML, at the end of a line", () => {
    expect(splitNote(`---\ntitle: x\n${"a: [[b]: c\n".repeat(300_000)}---\nbody`)).toEqual({ fm: {}, body: "body" });
    expect(splitNote(`---\ntitle: x\nlong:\n${"  - some words\n".repeat(10_000)}last: y\n---\nbody`)).toMatchObject({ fm: { title: "x" }, body: "body" });
  });

  it.each(["\n---x", "a: b\n", "\n---\n", "]", " \n", "# a\n"])("frontmatter of %j", async (unit) => {
    await expectLinear((n) => {
      const text = `---\n${fill(unit, n)}\n---\nx`;
      return () => splitNote(text);
    }, (run) => run(), unit === "a: b\n" ? 10_000 : 30_000);
  });

  it("bytes in no encoding", async () => {
    for (const bytes of [[0xe9, 0x20], [0xe0, 0x80], [0xff], [0xf0, 0x9f, 0x98]]) await expectLinear((n) => {
      const file = Uint8Array.from({ length: n }, (_, i) => bytes[i % bytes.length]);
      return () => decodeText(file);
    }, (run) => run(), 500_000);
  });

  it.each(["obsidian", "logseq", "markdown"] as const)("a whole %s page", async (layout) => {
    for (const unit of ["%%", "a:: b\n", "import a\n", "> [!note] a\n", "**Date:** ", "[![a](b)](c) ", "===\n", "- [ ] a\n"]) await expectLinear((n) => {
      const text = fill(unit, n);
      return () => page(layout, "a.md", text);
    }, (run) => run(), 200_000);
  });

  it("the catalogue, with links that are long paths", async () => {
    await expectLinear((n) => {
      const deep = Array.from({ length: n }, (_, i) => `[a](${"a/".repeat(490)}f${i}.md)`).join("\n");
      const pages = [page("obsidian", "a.md", deep), page("obsidian", "b/c.md", "x")];
      return () => buildCatalog("kb", pages, PRESETS.obsidian);
    }, (run) => run(), 500);
  });

  it("the catalogue, with many different links on one page", async () => {
    for (const layout of ["obsidian", "agent2kb"] as const) await expectLinear((n) => {
      const links = Array.from({ length: n }, (_, i) => `[[wiki/p${i}]] [[gone ${i}]] [x](gone${i}.md)`).join("\n");
      const pages = [page(layout, "wiki/a.md", links), ...Array.from({ length: n }, (_, i) => page(layout, `wiki/p${i}.md`, "x"))];
      return () => buildCatalog("kb", pages, PRESETS[layout]);
    }, (run) => run(), 2_000);
  });

  it("the catalogue, with many shortened names of saved answers", async () => {
    // Each may stand for any answer of the KB, and most for none.
    await expectLinear((n) => {
      const links = Array.from({ length: n }, (_, i) => `[[query:20260105-what is it ${i}]]`).join("\n");
      const pages = [page("agent2kb", "wiki/a.md", links), ...Array.from({ length: n }, (_, i) => page("agent2kb", `outputs/20260106-some question ${i}.md`, "x"))];
      return () => buildCatalog("kb", pages, PRESETS.agent2kb);
    }, (run) => run(), 1_500);
  });
});

describe("the link scanners find what the regular expressions they replace found", () => {
  const WIKILINK = /\[\[([^\]\n]+)\]\]/g;
  const MD_LINK = /\]\(\s*<?([^)\s>]+\.md)(?:#[^)\s>]*)?>?(?:\s+"[^"]*")?\s*\)/gi;
  const BITS = ["[[", "]]", "[", "]", "](", "(", ")", "<", ">", ".md", ".MD", "#", "x", "a/b", " ", "\n", '"', "|", "\\", "é", "a.md)", "b.md#c", ' "t"', "](a.md)", "[[A|b]]", "](<", "\u00a0"];
  it("on 40,000 random texts", () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    let found = 0;
    for (let i = 0; i < 40_000; i++) {
      const text = Array.from({ length: 1 + random(16) }, () => BITS[random(BITS.length)]).join("");
      // Of what is captured, only what extractTargets then keeps can be seen from here.
      const clean = (raws: string[]) => raws.flatMap((raw) => extractTargets("a.md", `[[${raw}]]`));
      const expected = new Set([...clean([...text.matchAll(WIKILINK)].map((m) => m[1])), ...[...text.matchAll(MD_LINK)].flatMap((m) => extractTargets("a.md", `](<${m[1]})`))]);
      const got = extractTargets("a.md", text);
      expect(got, JSON.stringify(text)).toEqual([...expected]);
      found += got.length;
    }
    expect(found).toBeGreaterThan(3_000);
  });
});
