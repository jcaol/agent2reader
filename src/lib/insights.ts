import { parse as parseYaml } from "yaml";
import { pageTime } from "./map";
import { splitFrontmatter } from "./links";
import type { CatalogPage, PagePayload } from "./types";

/**
 * Trends and the tool radar, worked out on the device from the catalogue and the page
 * bodies it already holds. Nothing here asks the gateway for anything new, so it works
 * with any gateway and offline.
 */

const DAY = 86_400_000;

/** `YYYY-MM` of a time, UTC. */
export const monthOf = (t: number) => new Date(t).toISOString().slice(0, 7);

/** The last `n` months up to and including the month of `now`, oldest first. */
export function lastMonths(n: number, now: number): string[] {
  const d = new Date(now);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
  return out;
}

/** What a reading feed is made of: articles and topics, with a time. */
export function datedArticles(pages: CatalogPage[]): { page: CatalogPage; time: number }[] {
  const out: { page: CatalogPage; time: number }[] = [];
  for (const page of pages) {
    if (page.kind !== "article" && page.kind !== "topic") continue;
    const time = pageTime(page);
    if (time !== null) out.push({ page, time });
  }
  return out;
}

/** Tags that say nothing about a subject: housekeeping added by the compiler. */
const NOISE_TAGS = new Set(["output", "query", "has-citations", "concept", "stub", "digest", "article"]);

export interface Series {
  key: string;
  /** Count per month, aligned with the months given. */
  counts: number[];
  total: number;
}

/**
 * Tag × month counts for the `limit` busiest tags in the window, busiest first. A tag is
 * counted once per article.
 */
export function tagMonths(items: { page: CatalogPage; time: number }[], months: string[], limit: number): Series[] {
  const at = new Map(months.map((m, i) => [m, i]));
  const rows = new Map<string, number[]>();
  for (const { page, time } of items) {
    const i = at.get(monthOf(time));
    if (i === undefined) continue;
    for (const raw of new Set(page.tags.map((t) => t.trim().toLowerCase()))) {
      if (!raw || NOISE_TAGS.has(raw)) continue;
      let row = rows.get(raw);
      if (!row) rows.set(raw, (row = new Array(months.length).fill(0)));
      row[i] += 1;
    }
  }
  return [...rows]
    .map(([key, counts]) => ({ key, counts, total: counts.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total || a.key.localeCompare(b.key))
    .slice(0, limit);
}

export interface Riser {
  key: string;
  /** Mentions in the last 30 days. */
  recent: number;
  /** Average per 30 days over the 90 days before that. */
  before: number;
}

/**
 * What is rising: mentions in the last 30 days against the 30-day average of the 90
 * days before. At least `least` recent mentions, so one stray article is not a trend.
 * Ranked by the extra mentions, then by the ratio.
 */
export function risers(events: { key: string; time: number }[], now: number, least = 2, limit = 10): Riser[] {
  const recent = new Map<string, number>();
  const before = new Map<string, number>();
  for (const { key, time } of events) {
    const age = now - time;
    if (age < 0) continue;
    if (age <= 30 * DAY) recent.set(key, (recent.get(key) ?? 0) + 1);
    else if (age <= 120 * DAY) before.set(key, (before.get(key) ?? 0) + 1);
  }
  return [...recent]
    .filter(([, n]) => n >= least)
    .map(([key, n]) => ({ key, recent: n, before: (before.get(key) ?? 0) / 3 }))
    .filter((r) => r.recent > r.before)
    .sort((a, b) => b.recent - b.before - (a.recent - a.before) || b.recent / (b.before + 1) - a.recent / (a.before + 1) || a.key.localeCompare(b.key))
    .slice(0, limit);
}

// ── tool radar ──

/** The `entities:` list of a page's frontmatter (tools, products, companies, people), or none. */
export function entitiesOf(content: string): string[] {
  const { frontmatter } = splitFrontmatter(content);
  if (!frontmatter.includes("entities")) return [];
  try {
    const fm = parseYaml(frontmatter, { maxAliasCount: 50 }) as { entities?: unknown };
    if (!Array.isArray(fm?.entities)) return [];
    return fm.entities.filter((e): e is string => typeof e === "string").map((e) => e.trim()).filter((e) => e.length > 1 && e.length <= 80);
  } catch {
    return [];
  }
}

/**
 * `entitiesOf` a stored page, parsed once. The YAML is nearly all the cost of the radar (some
 * 200 ms for a few thousand pages), and it was paid again on every sync and tab switch. A page
 * that changes arrives as a new object, so an entry can never be out of date.
 */
const parsed = new WeakMap<PagePayload, string[]>();
export function entitiesIn(page: PagePayload): string[] {
  let names = parsed.get(page);
  if (!names) parsed.set(page, (names = entitiesOf(page.content)));
  return names;
}

/** Where an entity sits on the radar. */
export type Ring = "rising" | "hot" | "steady" | "fading";

export const RING_ORDER: Ring[] = ["rising", "hot", "steady", "fading"];

export interface EntityStat {
  /** Lower-case key; `name` is the spelling used most. */
  key: string;
  name: string;
  /** Articles that mention it, newest first (catalogue positions). */
  articles: number[];
  total: number;
  first: number;
  last: number;
  /** Mentions in the last 30 / 90 days. */
  last30: number;
  last90: number;
  /** Mentions per month over the last 12 months, oldest first. */
  monthly: number[];
  ring: Ring;
}

/**
 * The rule that puts an entity on a ring: the place to tune it.
 * - rising: first seen in the last 60 days and already mentioned at least twice;
 * - hot: mentioned at least three times in the last 30 days;
 * - fading: not mentioned for 90 days;
 * - steady: everything else that comes up now and then.
 */
export function ringOf(s: Pick<EntityStat, "first" | "last" | "total" | "last30">, now: number): Ring {
  if (now - s.first <= 60 * DAY && s.total >= 2) return "rising";
  if (s.last30 >= 3) return "hot";
  if (now - s.last > 90 * DAY) return "fading";
  return "steady";
}

/**
 * Every entity mentioned in at least `least` articles. `contents` holds the page bodies
 * on this device; articles without a body yet are skipped (they arrive with the sync).
 */
export function entityStats(
  pages: CatalogPage[],
  contents: Map<string, PagePayload>,
  now: number,
  least = 2,
): EntityStat[] {
  const months = lastMonths(12, now);
  const at = new Map(months.map((m, i) => [m, i]));
  const byKey = new Map<string, { names: Map<string, number>; hits: { i: number; time: number }[] }>();
  pages.forEach((page, i) => {
    if (page.kind !== "article" && page.kind !== "topic") return;
    const time = pageTime(page);
    const body = contents.get(page.path);
    if (time === null || !body) return;
    const seen = new Set<string>();
    for (const name of entitiesIn(body)) {
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      let entry = byKey.get(key);
      if (!entry) byKey.set(key, (entry = { names: new Map(), hits: [] }));
      entry.names.set(name, (entry.names.get(name) ?? 0) + 1);
      entry.hits.push({ i, time });
    }
  });
  const out: EntityStat[] = [];
  for (const [key, { names, hits }] of byKey) {
    if (hits.length < least) continue;
    hits.sort((a, b) => b.time - a.time);
    const monthly = new Array(months.length).fill(0);
    let last30 = 0;
    let last90 = 0;
    for (const { time } of hits) {
      const m = at.get(monthOf(time));
      if (m !== undefined) monthly[m] += 1;
      if (now - time <= 30 * DAY) last30 += 1;
      if (now - time <= 90 * DAY) last90 += 1;
    }
    const name = [...names].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    const stat = {
      key, name, articles: hits.map((h) => h.i), total: hits.length,
      first: hits[hits.length - 1].time, last: hits[0].time, last30, last90, monthly,
    };
    out.push({ ...stat, ring: ringOf(stat, now) });
  }
  return out.sort((a, b) => b.last90 - a.last90 || b.total - a.total || a.name.localeCompare(b.name));
}

let last: { pages: CatalogPage[]; contents: Map<string, PagePayload>; rev: number; now: number; stats: EntityStat[] } | null = null;

/**
 * `entityStats` for the views: the same answer until the KB, the page bodies (`rev`) or the
 * hour changes, so going back and forth between trends and radar computes nothing.
 */
export function currentEntityStats(pages: CatalogPage[], contents: Map<string, PagePayload>, rev: number, now: number): EntityStat[] {
  if (last && last.pages === pages && last.contents === contents && last.rev === rev && now - last.now < 3_600_000) return last.stats;
  last = { pages, contents, rev, now, stats: entityStats(pages, contents, now) };
  return last.stats;
}
