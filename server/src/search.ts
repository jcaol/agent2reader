import { KbIndex } from "../../src/lib/kb";
import { type LocalHit, localSearch, questionSearch } from "../../src/lib/search";
import type { Catalog, PagePayload } from "../../src/lib/types";
import type { PageStore } from "./store.js";

/**
 * Keyword search on the server, with the app's own scorer: a hit ranks the same whether
 * the app searched its offline copy or asked the gateway. No embeddings, no LLM call.
 */
export class Searcher {
  private builtFor = "";
  private kb: KbIndex | null = null;
  private contents = new Map<string, PagePayload>();

  constructor(private readonly store: PageStore) {}

  private index(): KbIndex {
    const { version, body } = this.store.catalog();
    if (this.kb && this.builtFor === version) return this.kb;
    this.kb = new KbIndex(JSON.parse(body) as Catalog);
    this.contents = new Map();
    for (const page of this.store.all()) {
      this.contents.set(page.path, { path: page.path, etag: page.sig, content: page.content });
    }
    this.builtFor = version;
    return this.kb;
  }

  search(query: string, limit: number) {
    return this.result(query, localSearch(this.index(), this.contents, query, limit));
  }

  /** For Ask: the pages a question in words is about. */
  searchQuestion(question: string, limit: number) {
    return this.result(question, questionSearch(this.index(), this.contents, question, limit));
  }

  private result(query: string, found: LocalHit[]) {
    const kb = this.index();
    const hits = found.map((hit) => {
      const page = kb.pages[hit.index];
      return { path: page.path, title: page.title, score: Math.round(hit.score * 1000) / 1000, snippet: hit.snippet.slice(0, 500) };
    });
    return { query, mode: "keyword", hits };
  }
}
