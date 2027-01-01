import { KbIndex } from "../../../src/lib/kb";
import { formsOf, inflections, isShort, isWord, questionTerms } from "../../../src/lib/question";
import { answerQuestion, BODY_CAP, CANDIDATES, type LocalHit, localSearch, planQuestion, queryTerms, type TermMask } from "../../../src/lib/search";
import type { Catalog, PagePayload } from "../../../src/lib/types";
import type { D1Database } from "./d1";
import { catalog, pagesByPath, searchIndexes } from "./kbindex";

/**
 * Keyword search with the app's own scorer, like the gateway's (server/src/search.ts).
 *
 * The gateway scans every page in memory. Here that would mean moving the whole KB (20 MB
 * for a large one) out of D1 on each cold start, so SQLite narrows it first: pages that
 * hold every term, ranked by how often (capped as the app caps it). Only the best
 * `CANDIDATES` are loaded and scored by the app's scorer; pages that match by title or
 * tag alone are still scored from the catalogue. If anything fails the app searches its
 * own copy.
 */

interface Built {
  version: string;
  kb: KbIndex;
}

async function indexOf(db: D1Database, kb: string, version: string): Promise<KbIndex> {
  const hit = searchIndexes.get(kb) as Built | undefined;
  if (hit?.version === version) return hit.kb;
  const body = await catalog(db, kb, version);
  if (!body) throw new Error("no catalogue");
  const built = { version, kb: new KbIndex(JSON.parse(body) as Catalog) };
  searchIndexes.set(kb, built);
  return built.kb;
}

/** Paths of the pages whose text holds every term, most mentions first. */
async function candidates(db: D1Database, kb: string, terms: string[], byName: boolean): Promise<string[]> {
  // `lc` is the text folded once when written, as the terms are (kbindex.ts, fold). A page
  // from before migration 0003 has only its ASCII letters folded until the sync rewrites it.
  // Of notes the file's name counts as well (src/lib/search.ts, namesOf); its folders do no harm here.
  const has = terms.map(() => (byName ? "(instr(lc, ?) > 0 OR instr(lower(path), ?) > 0)" : "instr(lc, ?) > 0")).join(" AND ");
  const count = terms.map(() => `min(${BODY_CAP}, (length(lc) - length(replace(lc, ?, ''))) / length(?))`).join(" + ");
  const rows = await db
    .prepare(`SELECT path FROM pages WHERE kb = ? AND ${has} ORDER BY (${count}) DESC LIMIT ${CANDIDATES}`)
    .bind(kb, ...terms.flatMap((t) => (byName ? [t, t] : [t])), ...terms.flatMap((t) => [t, t]))
    .all<{ path: string }>();
  return rows.results.map((r) => r.path);
}

/** The texts of `paths`, as the app keeps them. */
async function textsOf(db: D1Database, kb: string, paths: string[]): Promise<Map<string, PagePayload>> {
  const rows = await pagesByPath(db, kb, paths);
  return new Map([...rows.values()].map((row) => [row.path, { path: row.path, etag: row.sig, content: row.content }]));
}

function result(index: KbIndex, query: string, found: LocalHit[]) {
  const hits = found.map((hit) => {
    const page = index.pages[hit.index];
    return { path: page.path, title: page.title, score: Math.round(hit.score * 1000) / 1000, snippet: hit.snippet.slice(0, 500) };
  });
  return { query, mode: "keyword", hits };
}

export async function search(db: D1Database, kb: string, version: string, query: string, limit: number) {
  const index = await indexOf(db, kb, version);
  const terms = queryTerms(query);
  const contents = terms.length ? await textsOf(db, kb, await candidates(db, kb, terms, !!index.notes)) : new Map<string, PagePayload>();
  return result(index, query, localSearch(index, contents, query, limit));
}

/**
 * Whether the folded text (`text`: with a space before and after it) holds a word that is not part
 * of a longer one. SQLite tries a pattern that starts with a set (`*[`) at each character in turn,
 * over ten times slower than one that starts with a letter, and that is slower than `instr`. So
 * "said" is out before `ai` is looked at closely. CASE, because SQLite works out both sides of an
 * AND or an OR.
 */
const standsAlone = (word: string): string =>
  `CASE WHEN instr(text, ${word}) = 0 THEN 0 WHEN text GLOB '*' || ${word} || '[^a-z0-9]*' THEN text GLOB '*[^a-z0-9]' || ${word} || '[^a-z0-9]*' ELSE 0 END`;
const firstOf = (tests: string[]): string => `CASE ${tests.map((t) => `WHEN ${t} THEN 1`).join(" ")} ELSE 0 END`;

/**
 * `exactPattern` and `termPattern` (src/lib/question.ts) in SQL. `column` gives the name a bound form
 * has in the query. `other` is what `any` finds besides `exact`, and is only asked of the rest.
 */
function holds(term: string, column: (form: string) => string): { exact: string; other: string } {
  const typed = column(term);
  const exact = isWord(term) ? standsAlone(typed) : `instr(text, ${typed}) > 0`;
  const other = formsOf(term).flatMap((form) => {
    if (!isShort(form)) return isWord(form) || form !== term ? [`instr(text, ${column(form)}) > 0`] : [];
    // The endings of a short form are written into the statement, not bound: they are letters and digits only.
    const words = inflections(form).filter((w) => w !== term).map((w) => [w, w === form ? column(form) : `'${w}'`]);
    const within = words.filter(([w]) => w.includes(form)).map(([, sql]) => standsAlone(sql));
    const besides = words.filter(([w]) => !w.includes(form)).map(([, sql]) => standsAlone(sql));
    return [...(within.length ? [`CASE WHEN instr(text, ${column(form)}) > 0 THEN ${firstOf(within)} ELSE 0 END`] : []), ...besides];
  });
  return { exact, other: other.length ? firstOf(other) : "0" };
}

/**
 * For Ask: the pages a question in words is about, the same ones the gateway finds. SQLite says
 * which page holds which term; which pages are worth reading is decided from that by the code
 * the gateway and the app run too.
 */
export async function searchQuestion(db: D1Database, kb: string, version: string, question: string, limit: number) {
  const index = await indexOf(db, kb, version);
  const terms = questionTerms(question);
  const masks = new Map<string, TermMask>();
  if (terms.length) {
    // Each form is bound once, as a column: D1 takes 100 values, and most forms are looked for several times.
    const forms = [...new Set(terms.flatMap((t) => [t, ...formsOf(t)]))];
    const found = terms.map((t) => holds(t, (form) => `f${forms.indexOf(form)}`));
    const exact = found.map((f, t) => `((${f.exact}) << ${t})`).join(" | ");
    const other = found.map((f, t) => `(CASE WHEN exact & ${1 << t} THEN 0 ELSE ${f.other} END << ${t})`).join(" | ");
    // LIMIT, with a join or a WHERE outside it, keeps SQLite from merging the queries into one and
    // working out `text` and `exact` again each time they are looked at.
    const texts = "(SELECT path, ' ' || lc || ' ' AS text FROM pages WHERE kb = ? LIMIT -1)";
    const values = `(SELECT ${forms.map((_, i) => `? AS f${i}`).join(", ")})`;
    const sql = `SELECT path, exact | ${other} AS any_form, exact FROM (SELECT *, ${exact} AS exact FROM ${texts}, ${values} LIMIT -1) WHERE exact >= 0`;
    const rows = await db.prepare(sql).bind(kb, ...forms).all<{ path: string; any_form: number; exact: number }>();
    for (const r of rows.results) masks.set(r.path, { any: r.any_form, exact: r.exact });
  }
  const plan = planQuestion(index, terms, (i) => masks.get(index.pages[i].path) ?? { any: 0, exact: 0 });
  const contents = await textsOf(db, kb, plan.picks.map((i) => index.pages[i].path));
  return result(index, question, answerQuestion(index, contents, question, plan, limit));
}
