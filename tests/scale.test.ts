import { describe, expect, it, vi } from "vitest";
import { pageBody, renderMarkdown, summaryOf } from "../src/lib/markdown";
import { cleanLinkTarget, linkLabel } from "../src/lib/links";
import { sourceKind } from "../src/lib/ask";
import type { CatalogPage } from "../src/lib/types";
import { expectLinear } from "./linear";

const notes = { layout: "obsidian", file: () => undefined };
const render = (text: string, withNotes = true) => renderMarkdown(text, { resolve: () => undefined, images: true, from: "a.md", ...(withNotes ? { notes } : {}) }).html;
const fill = (unit: string, size: number) => unit.repeat(Math.ceil(size / unit.length));

// A busy machine takes its time; that is no failure.
vi.setConfig({ testTimeout: 180_000 });

describe("the cost of showing a note grows with its size, not faster", () => {
  it("links to files that are not pages", async () => {
    await expectLinear((n) => Array.from({ length: n / 14 }, (_, i) => `[a](f${i}.txt)`).join(" "), (text) => render(text), 20_000);
  });

  it.each(["> [!note] a\n> b\n\n", "> [!note] a\n\n", "==a== ", "==a ", "%%a%% ", "%%a\n\n", "- [ ] a\n", "a ^b\n\n", "[^1] ", "^[a] ", "^["])("%j", async (unit) => {
    await expectLinear((n) => fill(unit, n), (text) => render(text), 4_000);
  });

  it("links that are full of backslashes, or never end", async () => {
    for (const make of [(n: number) => `[[${"\\".repeat(n)}x]y]]`, (n: number) => `${fill("[[a] ", n / 5)}${"x".repeat(n)}`, (n: number) => `${fill("![[a] ", n / 5)}${"x".repeat(n)}]]`]) {
      await expectLinear(make, (text) => render(text), 50_000);
    }
    await expectLinear((n) => `${"\\".repeat(n)}x`, (text) => [cleanLinkTarget(text), linkLabel(text)], 100_000);
  });

  it("previews and the text under the title", async () => {
    for (const unit of ["[[", "![", "[a](", "`", "**a", "%%", "<a ", "==", "a:: b\n", "import a\n"]) {
      await expectLinear((n) => fill(unit, n), (text) => [summaryOf(text, 220, notes), pageBody(text, "a.mdx", "a", notes)], 100_000);
    }
  });
});

describe("callouts are the notes' own", () => {
  it("their classes do not pass on an agent2kb page, and no others pass on a note", () => {
    const html = '<p class="callout callout-tip callout-title table-wrap overlay">x</p>';
    expect(render(html, false)).toContain('<p class="table-wrap">');
    expect(render(html)).toContain('<p class="callout callout-tip callout-title table-wrap">');
  });
});

describe("what the model is told a page is", () => {
  const page = (kind: string, trust: string) => sourceKind({ kind, trust } as CatalogPage);
  it("an LLM wiki's articles are a model's; agent2kb's are not; of notes it is not known", () => {
    expect([page("article", "derived"), page("topic", "derived"), page("digest", "derived"), page("raw", "source")]).toEqual(["concept", "concept", "digest", "raw"]);
    expect([page("article", "source"), page("concept", "derived"), page("query_output", "derived")]).toEqual(["article", "concept", "query_output"]);
    expect(page("concept", "unknown")).toBe("note");
  });
});
