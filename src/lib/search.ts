import type { KbIndex } from "./kb";
import { splitPage } from "./links";
import { formsOf, inflections, isShort, isWord, questionTerms, termPattern } from "./question";
import type { CatalogPage, PagePayload } from "./types";

export interface LocalHit {
  index: number;
  score: number;
  snippet: string;
}

/** What is known about one page's match, handed to `scoreMatch`. */
export interface MatchFacts {
  /** How many query terms appear in the title. */
  titleTerms: number;
  /** The whole query equals the title (ignoring case). */
  titleExact: boolean;
  /** How many query terms appear among the tags. */
  tagTerms: number;
  /** Occurrences of query terms in the body, each term capped at `BODY_CAP`. */
  bodyCount: number;
  /** Number of query terms. */
  terms: number;
  kind: string;
  /** Pages linking to this one. */
  backlinks: number;
  /** `YYYY-MM-DD`, or "" when unknown. */
  date: string;
}

export const BODY_CAP = 12;

/**
 * Rank a local match. Higher is better.
 *
 * This is the product decision in local search: what should come first when you type
 * a word? The default below says "a title match beats any number of body mentions,
 * articles beat concept hubs at equal relevance, and well-linked pages get a small
 * edge". Change the weights to suit how you read (for example: boost recent articles,
 * or put concept hubs first as an entry point).
 */
export function scoreMatch(m: MatchFacts): number {
  let score = 0;
  if (m.titleExact) score += 100;
  score += (m.titleTerms / m.terms) * 40;
  score += (m.tagTerms / m.terms) * 10;
  score += Math.min(m.bodyCount, BODY_CAP * m.terms) * 1.5;
  if (m.kind === "article" || m.kind === "topic") score += 6;
  if (m.kind === "raw") score -= 8;
  score += Math.min(m.backlinks, 20) * 0.2;
  return score;
}

export function queryTerms(query: string): string[] {
  return [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 8);
}

/**
 * What a page is found by besides its text, folded: its title and, for notes, the name of its
 * file. Whoever wrote a note may know it by that, and the title may come from a heading. (An
 * agent2kb page has a title of its own, and a file name made from it.)
 */
function namesOf(kb: KbIndex, page: CatalogPage): string[] {
  const title = page.title.toLowerCase();
  return kb.notes ? [title, page.path.slice(page.path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "").toLowerCase()] : [title];
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Search the copy on this device: every term must appear in the title, tags or body.
 *
 * A plain scan, no index. A wiki is ~10 MB of text; a case-insensitive regex pass over
 * that takes tens of milliseconds, works offline, and matches Chinese as well as
 * English because it is substring matching, not word tokenising.
 */
export function localSearch(
  kb: KbIndex,
  contents: Map<string, PagePayload>,
  query: string,
  limit = 30,
): LocalHit[] {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  const patterns = terms.map((t) => new RegExp(escapeRegExp(t), "gi"));
  const wholeQuery = query.trim().toLowerCase();
  const hits: LocalHit[] = [];

  kb.pages.forEach((page, index) => {
    if (page.kind === "meta") return;
    const names = namesOf(kb, page);
    const tags = page.tags.join(" ").toLowerCase();
    const content = contents.get(page.path)?.content;
    const body = content ? splitPage(content, kb.notes).body : "";
    let titleTerms = 0;
    let tagTerms = 0;
    let bodyCount = 0;
    let firstAt = -1;
    for (let i = 0; i < terms.length; i++) {
      const inTitle = names.some((name) => name.includes(terms[i]));
      const inTags = tags.includes(terms[i]);
      let count = 0;
      if (body) {
        const re = patterns[i];
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while (count < BODY_CAP && (m = re.exec(body))) {
          if (firstAt < 0 || m.index < firstAt) firstAt = m.index;
          count++;
          if (m[0].length === 0) re.lastIndex++;
        }
      }
      if (!inTitle && !inTags && !count) return; // AND: one missing term drops the page
      titleTerms += inTitle ? 1 : 0;
      tagTerms += inTags ? 1 : 0;
      bodyCount += count;
    }
    hits.push({
      index,
      score: scoreMatch({
        titleTerms,
        titleExact: names.includes(wholeQuery),
        tagTerms,
        bodyCount,
        terms: terms.length,
        kind: page.kind,
        backlinks: kb.backlinks[index].length,
        date: page.date,
      }),
      snippet: snippetAround(body, firstAt),
    });
  });
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}

export function snippetAround(body: string, at: number, radius = 90): string {
  if (!body) return "";
  const start = at < 0 ? 0 : Math.max(0, at - radius);
  const end = Math.min(body.length, (at < 0 ? 0 : at) + radius * 2);
  const text = body.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${text}${end < body.length ? "…" : ""}`;
}

/** Match by title (and file name, for notes) for the quick switcher: instant, typo-free prefix and substring ranking. */
export function titleMatches(kb: KbIndex, query: string, limit = 12): number[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored: [number, number][] = [];
  kb.pages.forEach((page, i) => {
    if (page.kind === "meta" || page.kind === "raw") return;
    const title = page.title.toLowerCase();
    let at = title.indexOf(q);
    // By the name of its file: after those whose title begins with it.
    if (at < 0 && namesOf(kb, page).some((name) => name.includes(q))) at = 1;
    if (at < 0) return;
    const rank = (at === 0 ? 0 : 50) + title.length / 10 - Math.min(kb.backlinks[i].length, 30) / 10;
    scored.push([i, rank]);
  });
  return scored.sort((a, b) => a[1] - b[1]).slice(0, limit).map(([i]) => i);
}

/** Pages a question's first look keeps, to be read in full. The Worker loads no more than these. */
export const CANDIDATES = 80;
/** What it is worth that a page has all of the question, against `scoreMatch`'s 40 for its title. */
const COVERAGE = 30;
/** A page with less of the question than this share of what the best page has is not an answer to it. */
const MIN_SHARE = 1 / 3;
/** What another form of a word is worth against the word as it was typed. */
const OTHER_FORM = 0.5;

/** Which of a question's terms a text has: bit t of `any` in any form, of `exact` as term t was typed. */
export interface TermMask {
  any: number;
  exact: number;
}

export interface QuestionPlan {
  terms: string[];
  /** What each term says about a page's subject; together 1. A word that is everywhere says little. */
  weights: number[];
  /** Pages to read, as positions in `kb.pages`, best first. */
  picks: number[];
}

function matcher(terms: string[]): (text: string) => TermMask {
  // All that only counts as a whole word is looked for at once: one by one, a question of many
  // short words would take seconds in a large KB. Which terms a word tells of, in `whole`.
  const whole = new Map<string, TermMask>();
  const add = (word: string, t: number, exact: boolean) => {
    const bits = whole.get(word) ?? { any: 0, exact: 0 };
    whole.set(word, { any: bits.any | (1 << t), exact: exact ? bits.exact | (1 << t) : bits.exact });
  };
  const parts: [string, number, boolean][] = [];
  terms.forEach((term, t) => {
    if (isWord(term)) add(term, t, true);
    else parts.push([term, t, true]);
    for (const form of formsOf(term)) {
      if (isShort(form)) inflections(form).forEach((word) => add(word, t, word === term));
      else if (isWord(term) || form !== term) parts.push([form, t, false]);
    }
  });
  const words = whole.size ? new RegExp(`(?:^|[^a-z0-9])(${[...whole.keys()].sort().join("|")})(?![a-z0-9])`, "g") : null;
  return (text) => {
    const mask = { any: 0, exact: 0 };
    for (const [part, t, exact] of parts) {
      if (!text.includes(part)) continue;
      mask.any |= 1 << t;
      if (exact) mask.exact |= 1 << t;
    }
    if (words) {
      words.lastIndex = 0;
      for (let m; (m = words.exec(text)); ) {
        const bits = whole.get(m[1])!;
        mask.any |= bits.any;
        mask.exact |= bits.exact;
      }
    }
    return mask;
  };
}

const both = (a: TermMask, b: TermMask): TermMask => ({ any: a.any | b.any, exact: a.exact | b.exact });

const shareOf = (weights: number[], mask: TermMask): number =>
  weights.reduce((sum, w, t) => (mask.exact & (1 << t) ? sum + w : mask.any & (1 << t) ? sum + w * OTHER_FORM : sum), 0);

/**
 * The best `limit` pages, best first, and a page that has a word as it was typed never after one
 * that has only another form of it and nothing else the first lacks. The score alone cannot promise
 * that: a page full of "log" would pass one that says "logging" once. So before a page is taken,
 * those it may not pass are. That is one look at every combination of words there is per page
 * taken: comparing the combinations with each other would take seconds in a large KB, for a
 * question made for it.
 */
function bestFirst<T extends { index: number; score: number; mask: TermMask }>(pages: T[], limit: number): T[] {
  pages.sort((a, b) => b.score - a.score || a.index - b.index);
  const groups = new Map<string, { mask: TermMask; exact: number; places: number[]; next: number }>();
  pages.forEach((page, place) => {
    const { any, exact } = page.mask;
    const key = `${any} ${exact}`;
    const group = groups.get(key);
    if (group) group.places.push(place);
    else groups.set(key, { mask: page.mask, exact: exact.toString(2).replace(/0/g, "").length, places: [place], next: 0 });
  });
  const list = [...groups.values()];
  const taken = new Set<T>();
  /** Of the pages that must come before one with `low`, the first: none of the others must come before it. */
  const above = (low: TermMask): T | undefined => {
    let best: (typeof list)[number] | undefined;
    for (const g of list) {
      if (g.next === g.places.length || low.any & ~g.mask.any || low.exact & ~g.mask.exact || !(low.any & ~low.exact & g.mask.exact)) continue;
      if (!best || g.exact > best.exact || (g.exact === best.exact && g.places[g.next] < best.places[best.next])) best = g;
    }
    return best && pages[best.places[best.next]];
  };
  const take = (page: T, atLeast: number) => {
    page.score = Math.max(page.score, atLeast);
    taken.add(page);
    groups.get(`${page.mask.any} ${page.mask.exact}`)!.next += 1;
  };
  for (const page of pages) {
    if (taken.has(page)) continue;
    const { score, mask } = page;
    for (let first; taken.size < limit && mask.any !== mask.exact && (first = above(mask)); ) take(first, score);
    if (taken.size >= limit) break;
    take(page, score);
  }
  return [...taken];
}

/**
 * First look at a question: which pages have which of its terms, given what `textMask(i)` says of
 * page i's file, folded. SQLite can tell that without handing over the texts, so the Worker
 * chooses the same pages as the gateway and the app.
 */
export function planQuestion(kb: KbIndex, terms: string[], textMask: (index: number) => TermMask): QuestionPlan {
  const maskOf = matcher(terms);
  const found = kb.pages.flatMap((page, index) => {
    if (page.kind === "meta") return [];
    const title = maskOf(namesOf(kb, page).join("\n"));
    const tags = maskOf(page.tags.join(" ").toLowerCase());
    const mask = both(both(title, tags), textMask(index));
    return mask.any ? [{ index, title, tags, mask }] : [];
  });
  const total = kb.pages.reduce((n, page) => (page.kind === "meta" ? n : n + 1), 0);
  const raw = terms.map((_, t) => {
    const pages = found.filter((f) => f.mask.any & (1 << t)).length;
    // A pair of Chinese characters across two words may be on one page by accident: no more for it than for two.
    return pages && Math.log(1 + total / Math.max(pages, 2));
  });
  const sum = raw.reduce((a, b) => a + b, 0) || 1;
  const weights = raw.map((w) => w / sum);
  const share = (mask: TermMask) => shareOf(weights, mask);
  const scored = found.map((f) => ({ index: f.index, mask: f.mask, score: questionScore(kb, f.index, share(f.title), share(f.tags), 0, share(f.mask), false) }));
  return { terms, weights, picks: bestFirst(scored, CANDIDATES).map((f) => f.index) };
}

/** Search's own ranking, with terms counted by weight, and more for a page that has more of them. */
function questionScore(kb: KbIndex, index: number, title: number, tags: number, body: number, covered: number, titleExact: boolean): number {
  const page = kb.pages[index];
  const facts = { titleTerms: title, titleExact, tagTerms: tags, bodyCount: body, terms: 1, kind: page.kind, backlinks: kb.backlinks[index].length, date: page.date };
  return scoreMatch(facts) + COVERAGE * covered;
}

/** Second look: the pages picked, read in full and ranked. */
export function answerQuestion(kb: KbIndex, contents: Map<string, PagePayload>, question: string, plan: QuestionPlan, limit: number): LocalHit[] {
  const { terms, weights } = plan;
  const patterns = terms.map(termPattern);
  const maskOf = matcher(terms);
  const asked = question.trim().toLowerCase().replace(/[\s.?!。？！]+$/u, "");
  const hits = plan.picks.map((index) => {
    const page = kb.pages[index];
    const names = namesOf(kb, page);
    const content = contents.get(page.path)?.content;
    const body = content ? splitPage(content, kb.notes).body : "";
    const folded = body.toLowerCase();
    const [title, tags, text] = [names.join("\n"), page.tags.join(" ").toLowerCase(), folded].map(maskOf);
    const mask = both(both(title, tags), text);
    let [count, firstAt] = [0, -1];
    patterns.forEach((re, t) => {
      let times = 0;
      re.lastIndex = 0;
      for (let m; times < BODY_CAP && (m = re.exec(folded)); times++) if (firstAt < 0 || m.index < firstAt) firstAt = m.index;
      count += weights[t] * times * (text.exact & (1 << t) ? 1 : OTHER_FORM);
    });
    const covered = shareOf(weights, mask);
    const score = questionScore(kb, index, shareOf(weights, title), shareOf(weights, tags), count, covered, names.includes(asked) || (terms.length === 1 && names[0] === terms[0]));
    // The page about one of the things asked, though others have more of the question.
    const named = names.some((name) => terms.includes(name));
    return { index, mask, covered, named, score, snippet: snippetAround(body, firstAt) };
  });
  const least = Math.max(0, ...hits.map((h) => h.covered)) * MIN_SHARE;
  return bestFirst(hits.filter((h) => h.mask.any && (h.named || h.covered >= least)), limit).map(({ index, score, snippet }) => ({ index, score, snippet }));
}

/**
 * Pages for a question in words. A sentence rarely matches as `localSearch` wants it, with
 * every term on the page: here each term counts for what it tells apart, and none is required.
 */
export function questionSearch(kb: KbIndex, contents: Map<string, PagePayload>, question: string, limit: number): LocalHit[] {
  const terms = questionTerms(question);
  const maskOf = matcher(terms);
  const plan = planQuestion(kb, terms, (index) => maskOf(contents.get(kb.pages[index].path)?.content.toLowerCase() ?? ""));
  return answerQuestion(kb, contents, question, plan, limit);
}

/**
 * The pages to answer a question from. The server ranks best and is asked first, unless server
 * search is off: then no word of the question leaves the device for it. The copy on this
 * device is what is left, and the fallback when the server does not answer.
 */
export async function retrieve(
  question: string,
  limit: number,
  kb: KbIndex,
  contents: Map<string, PagePayload>,
  server: { searchQuestion(question: string, limit: number): Promise<{ hits: { path: string }[] }> } | null,
): Promise<string[]> {
  if (server) {
    try {
      const { hits } = await server.searchQuestion(question, limit);
      if (hits.length) return hits.map((h) => h.path);
    } catch {
      // offline or the server is down
    }
  }
  return questionSearch(kb, contents, question, limit).map((h) => kb.pages[h.index].path);
}
