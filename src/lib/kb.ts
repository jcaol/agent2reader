import { cleanLinkTarget, pathKey, pathKeys } from "./links";
import type { Catalog, CatalogPage, NoteOptions } from "./types";

/** Everything derived from a catalogue once, so views are lookups and not scans. */
export class KbIndex {
  readonly pages: CatalogPage[];
  readonly byPath = new Map<string, number>();
  /** For each page, the pages that link to it. */
  readonly backlinks: number[][];
  /** Ghost link text -> pages that mention it. */
  readonly ghostRefs = new Map<string, number[]>();
  readonly tags = new Map<string, number[]>();
  /** Articles, newest first: the reading feed. */
  readonly articles: number[] = [];
  readonly concepts: number[] = [];
  readonly outputs: number[] = [];
  /** Periodic digests and saved answers, newest first: the two halves of `outputs`. */
  readonly digests: number[] = [];
  readonly answers: number[] = [];
  readonly raw: number[] = [];
  readonly version: string;
  /** How to render its pages, when they are notes in any layout but agent2kb (see RenderOptions). */
  readonly notes?: NoteOptions;
  private byKey?: Map<string, number>;
  private readonly targets: Record<string, number>;

  constructor(catalog: Catalog) {
    this.pages = catalog.pages;
    this.targets = catalog.targets ?? {};
    this.version = catalog.version;
    if (catalog.layout) this.notes = { layout: catalog.layout, file: (path) => this.file(path) };
    this.backlinks = this.pages.map(() => []);
    this.pages.forEach((page, i) => {
      this.byPath.set(page.path, i);
      for (const to of page.links) this.backlinks[to]?.push(i);
      for (const ghost of page.ghosts) push(this.ghostRefs, ghost, i);
      if (page.kind === "article" || page.kind === "topic") {
        this.articles.push(i);
        // Tags describe articles; concept pages all carry the same housekeeping tag.
        for (const tag of page.tags) push(this.tags, tag, i);
      } else if (page.kind === "concept" || page.kind === "stub") this.concepts.push(i);
      else if (page.kind === "query_output" || page.kind === "digest") {
        this.outputs.push(i);
        (page.kind === "digest" ? this.digests : this.answers).push(i);
      }
      else if (page.kind === "raw") this.raw.push(i);
    });
    // Most notes of a plain folder have no date. Among those the last changed come first, by day:
    // after a git checkout or a copy every file has the same day, and the titles decide.
    const changed = (i: number) => (this.notes && !this.pages[i].date ? (this.pages[i].modified ?? "").slice(0, 10) : "");
    const newest = (a: number, b: number) =>
      this.pages[b].date.localeCompare(this.pages[a].date) || changed(b).localeCompare(changed(a)) || this.pages[a].title.localeCompare(this.pages[b].title);
    this.articles.sort(newest);
    this.outputs.sort(newest);
    this.digests.sort(newest);
    this.answers.sort(newest);
    this.raw.sort(newest);
    // Concepts are hubs: the most referenced first.
    this.concepts.sort(
      (a, b) => this.backlinks[b].length - this.backlinks[a].length || this.pages[a].title.localeCompare(this.pages[b].title),
    );
  }

  get(path: string): CatalogPage | undefined {
    const i = this.byPath.get(path);
    return i === undefined ? undefined : this.pages[i];
  }

  /** The page at a path as a relative link writes it: any case, a folder for its README or index. */
  file(path: string): CatalogPage | undefined {
    const exact = this.get(path);
    if (exact) return exact;
    this.byKey ??= new Map(this.pages.map((p, i) => [pathKey(p.path), i]));
    for (const key of pathKeys(path)) {
      const i = this.byKey.get(key);
      if (i !== undefined) return this.pages[i];
    }
    return undefined;
  }

  /** The page a `[[wikilink]]` points at, or undefined for a ghost. */
  resolve(rawTarget: string): CatalogPage | undefined {
    const i = this.targets[cleanLinkTarget(rawTarget)];
    if (i !== undefined) return this.pages[i];
    // A path written in full (a relative Markdown link) also names its page directly.
    const direct = this.byPath.get(`${rawTarget.replace(/\.md$/i, "")}.md`);
    return direct === undefined ? undefined : this.pages[direct];
  }

  /** The raw source a compiled page came from, when its `source` names one. */
  rawSourceOf(page: CatalogPage): CatalogPage | undefined {
    const src = page.source;
    if (!src || page.kind === "raw" || /^[a-z]+:\/\//i.test(src)) return undefined;
    const at = src.indexOf("raw/");
    return at < 0 ? undefined : this.get(src.slice(at));
  }

  topTags(limit: number): [string, number][] {
    return [...this.tags]
      .map(([tag, list]) => [tag, list.length] as [string, number])
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit);
  }
}

function push<K>(map: Map<K, number[]>, key: K, value: number): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
