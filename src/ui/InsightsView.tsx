import { useMemo, useState } from "react";
import {
  currentEntityStats, datedArticles, type EntityStat, lastMonths, monthOf, type Ring, RING_ORDER, risers, tagMonths,
} from "../lib/insights";
import { textLang } from "../lib/content-lang";
import { pageHref, tagHref } from "../lib/links";
import { pageTime } from "../lib/map";
import { PageRow } from "./common";
import { useApp } from "./ctx";
import { Own, PageTitle, put, SLOT } from "./own";
import { go } from "./router";
import { day, month, num, t, tn } from "../lib/i18n";
import { tx } from "./tx";

const DAY = 86_400_000;
const MONTHS = 12;
const STEPS = 5;

const nArticles = (n: number) => tn(n, "{n} article", "{n} articles##in Insights");
/** "March 2026: 12 articles", for a bar. */
const monthCount = (m: string, n: number) => t("{month}: {count}", { month: month(m), count: nArticles(n) });
const lastDays = (n: number) => tn(n, "{n} in the last 30 days", "{n} in the last 30 days");

/** Count -> heat step 1..5 (0 = none), on a square-root scale so a few big months do not wash out the rest. */
const stepOf = (n: number, max: number) => (n <= 0 || max <= 0 ? 0 : Math.max(1, Math.ceil((Math.sqrt(n) / Math.sqrt(max)) * STEPS)));

export function InsightsView({ query }: { query: URLSearchParams }) {
  const tab = query.get("tab") === "radar" ? "radar" : "trends";
  return (
    <div className="page-col wide insights">
      <header className="home-head">
        <h1>{t("Insights")}</h1>
        <div className="tabs" role="tablist">
          <a role="tab" aria-selected={tab === "trends"} className={tab === "trends" ? "on" : ""} href="#/insights">{t("Trends")}</a>
          <a role="tab" aria-selected={tab === "radar"} className={tab === "radar" ? "on" : ""} href="#/insights?tab=radar">{t("Tool radar")}</a>
        </div>
      </header>
      {tab === "trends" ? <Trends /> : <Radar selected={query.get("e") ?? ""} />}
    </div>
  );
}

// ── trends ──

function Trends() {
  const { kb, contents, rev } = useApp();
  const now = Date.now();
  const data = useMemo(() => {
    if (!kb) return null;
    const months = lastMonths(MONTHS, now);
    const items = datedArticles(kb.pages);
    const perMonth = months.map((m) => items.filter((it) => monthOf(it.time) === m).length);
    const last30 = items.filter((it) => now - it.time <= 30 * DAY).length;
    const prev30 = items.filter((it) => now - it.time > 30 * DAY && now - it.time <= 60 * DAY).length;
    const tags = tagMonths(items, months, 16);
    const tagEvents = items.flatMap(({ page, time }) => page.tags.map((t) => ({ key: t.toLowerCase(), time })));
    const entities = currentEntityStats(kb.pages, contents, rev, now);
    const entityEvents = entities.flatMap((e) => e.articles.map((i) => ({ key: e.name, time: pageTime(kb.pages[i]) ?? 0 })));
    return {
      months, perMonth, last30, prev30, tags,
      risingTags: risers(tagEvents, now, 2, 8).filter((r) => !["output", "query", "has-citations"].includes(r.key)),
      risingEntities: risers(entityEvents, now, 2, 8),
      newTools: entities.filter((e) => e.ring === "rising").length,
    };
  }, [kb, rev]);
  const [numbers, setNumbers] = useState(false);
  if (!kb || !data) return null;
  const busiest = Math.max(...data.perMonth, 1);
  const cellMax = Math.max(1, ...data.tags.flatMap((t) => t.counts));
  const delta = data.last30 - data.prev30;

  return (
    <>
      <div className="stat-row">
        <div className="stat">
          <span className="stat-label">{t("New articles, last 30 days")}</span>
          <span className="stat-value">{num(data.last30)}</span>
          <span className="stat-note">{delta === 0 ? t("Same as previous 30 days") : t("{change} (previous 30 days: {before})", { change: `${delta > 0 ? "▲" : "▼"} ${num(Math.abs(delta))}`, before: data.prev30 })}</span>
        </div>
        <div className="stat">
          <span className="stat-label">{t("Top tag (12 months)")}</span>
          <span className="stat-value small">{data.tags[0] ? <a href={tagHref(data.tags[0].key)}><Own text={data.tags[0].key} /></a> : "—"}</span>
          <span className="stat-note">{data.tags[0] ? nArticles(data.tags[0].total) : t("No tags yet")}</span>
        </div>
        <div className="stat">
          <span className="stat-label">{t("New tools (60 days)")}</span>
          <span className="stat-value">{num(data.newTools)}</span>
          <span className="stat-note"><a href="#/insights?tab=radar">{t("See tool radar →")}</a></span>
        </div>
      </div>

      <section className="block">
        <h2 className="block-title">{t("New articles per month")}</h2>
        <div className="bars" role="list">
          {data.months.map((m, i) => (
            <div key={m} className="bar-col" role="listitem" aria-label={monthCount(m, data.perMonth[i])} title={monthCount(m, data.perMonth[i])}>
              <div className="bar-track"><div className="bar" style={{ height: `${(data.perMonth[i] / busiest) * 100}%` }} /></div>
              <span className="bar-x">{month(m, "name")}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="block">
        <div className="block-head">
          <h2 className="block-title">{t("Tag × month")}</h2>
          <label className="check small"><input type="checkbox" checked={numbers} onChange={(e) => setNumbers(e.target.checked)} />{t("Show numbers")}</label>
        </div>
        {data.tags.length === 0 ? (
          <p className="muted">{t("No tagged articles in the last 12 months.")}</p>
        ) : (
          <div className="heat-wrap">
            <table className={numbers ? "heat with-numbers" : "heat"}>
              <caption className="sr-only">{t("Articles per tag per month")}</caption>
              <thead>
                <tr><th scope="col">{t("Tag")}</th>{data.months.map((m) => <th key={m} scope="col">{month(m, "name")}</th>)}<th scope="col">{t("Total")}</th></tr>
              </thead>
              <tbody>
                {data.tags.map((row) => (
                  <tr key={row.key}>
                    <th scope="row"><a href={tagHref(row.key)}><Own text={row.key} /></a></th>
                    {row.counts.map((n, i) => (
                      <td key={i} data-step={stepOf(n, cellMax)} title={`${row.key} · ${monthCount(data.months[i], n)}`}>
                        <span>{n ? num(n) : ""}</span>
                      </td>
                    ))}
                    <td className="heat-total">{num(row.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="heat-legend" aria-hidden="true">
              {t("Fewer")} {[1, 2, 3, 4, 5].map((s) => <i key={s} data-step={s} />)} {t("More")}
            </p>
          </div>
        )}
      </section>

      <div className="two-col">
        <RisingList title={t("Rising tags")} hint={t("Last 30 days above the monthly average of the 90 days before")} items={data.risingTags} href={(k) => tagHref(k)} />
        <RisingList title={t("Rising tools and names")} hint={t("Counted from the entities in article frontmatter")} items={data.risingEntities} href={(k) => `#/insights?tab=radar&e=${encodeURIComponent(k.toLowerCase())}`} />
      </div>
    </>
  );
}

function RisingList({ title, hint, items, href }: { title: string; hint: string; items: { key: string; recent: number; before: number }[]; href: (key: string) => string }) {
  const top = Math.max(1, ...items.map((r) => r.recent));
  return (
    <section className="block">
      <h2 className="block-title">{title}</h2>
      <p className="muted small">
        {hint}
        <span className="rise-key" aria-hidden="true"><i className="now" />{t("Last 30 days")} <i className="was" />{t("Previous monthly average")}</span>
      </p>
      {items.length === 0 ? <p className="muted">{t("Nothing notably rising in the last 30 days.")}</p> : (
        <ul className="rise-list">
          {items.map((r) => (
            <li key={r.key}>
              <a href={href(r.key)}><Own text={r.key} /></a>
              <span className="rise-bar" aria-hidden="true">
                <i className="now" style={{ width: `${(r.recent / top) * 100}%` }} />
                <i className="was" style={{ width: `${(r.before / top) * 100}%` }} />
              </span>
              <span className="rise-num">{num(r.recent)} <span className="muted small">{t("(before: {n}/month)", { n: num(r.before, 1) })}</span></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ── tool radar ──

const rings = (): Record<Ring, { label: string; hint: string }> => ({
  rising: { label: t("Emerging"), hint: t("First seen within 60 days, mentioned twice or more") },
  hot: { label: t("Hot"), hint: t("Mentioned three times or more in the last 30 days") },
  steady: { label: t("Steady"), hint: t("Comes up now and then") },
  fading: { label: t("Fading"), hint: t("Not seen for 90 days") },
});

function Radar({ selected }: { selected: string }) {
  const { kb, contents, rev, sync } = useApp();
  const now = Date.now();
  const stats = useMemo(() => (kb ? currentEntityStats(kb.pages, contents, rev, now) : []), [kb, rev]);
  const [filter, setFilter] = useState("");
  if (!kb) return null;
  const chosen = stats.find((s) => s.key === selected);
  if (chosen) return <EntityDetail stat={chosen} />;
  const q = filter.trim().toLowerCase();
  const shown = q ? stats.filter((s) => s.key.includes(q)) : stats;
  const withEntities = kb.pages.filter((p) => (p.kind === "article" || p.kind === "topic") && /\nentities:/.test(contents.get(p.path)?.content ?? "")).length;

  if (stats.length === 0) {
    if (sync.phase === "loading") return <p className="muted empty">{t("Reading local data…")}</p>;
    return (
      <p className="muted empty">
        {tx(
          "No tools for the radar yet. The radar reads the <code>entities:</code> list in article frontmatter (written by agent2kb when compiling); a name counts only once it appears in two or more articles.",
          { code: (text) => <code>{text}</code> },
        )}
      </p>
    );
  }
  return (
    <>
      <p className="muted">
        {tx(
          "From the <code>entities</code> of {articles} articles: {names} tools, products and names (mentioned in at least two). Tap one to see the articles that mention it.",
          { code: (text) => <code>{text}</code> },
          { articles: withEntities, names: stats.length },
        )}
      </p>
      <input className="filter" type="search" placeholder={t("Find a tool…")} value={filter} lang={textLang(filter)} onChange={(e) => setFilter(e.target.value)} />
      <div className="radar">
        {RING_ORDER.map((ring) => {
          const list = shown.filter((s) => s.ring === ring);
          return (
            <section key={ring} className={`ring ring-${ring}`}>
              <h2>{rings()[ring].label}<span className="count">{num(list.length)}</span></h2>
              <p className="muted small">{rings()[ring].hint}</p>
              <ul>
                {list.slice(0, 40).map((s) => (
                  <li key={s.key}>
                    <a href={`#/insights?tab=radar&e=${encodeURIComponent(s.key)}`} title={`${nArticles(s.total)} · ${lastDays(s.last30)}`}>
                      <Own className="grow" text={s.name} />
                      <Spark values={s.monthly} />
                      <span className="count">{num(s.total)}</span>
                    </a>
                  </li>
                ))}
              </ul>
              {list.length > 40 && <p className="muted small">{t("{n} more; use the search above.", { n: list.length - 40 })}</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}

/** Twelve monthly counts as tiny bars: the shape of the year, not exact numbers (those are in the title). */
function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const w = 3;
  const gap = 1;
  return (
    <svg className="spark" width={values.length * (w + gap)} height="14" viewBox={`0 0 ${values.length * (w + gap)} 14`} aria-hidden="true">
      {values.map((v, i) => (
        <rect key={i} x={i * (w + gap)} y={14 - Math.max(v ? 2 : 0.6, (v / max) * 14)} width={w} height={Math.max(v ? 2 : 0.6, (v / max) * 14)} rx="0.8" className={v ? "on" : "off"} />
      ))}
    </svg>
  );
}

function EntityDetail({ stat }: { stat: EntityStat }) {
  const { kb } = useApp();
  const [all, setAll] = useState(false);
  if (!kb) return null;
  const concept = kb.resolve(stat.name);
  const pages = stat.articles.map((i) => kb.pages[i]);
  const shown = all ? pages : pages.slice(0, 30);
  const date = (ms: number) => day(new Date(ms).toISOString().slice(0, 10));
  const months = lastMonths(MONTHS, Date.now());
  const max = Math.max(1, ...stat.monthly);
  return (
    <>
      <p><a href="#/insights?tab=radar">{t("← Back to tool radar")}</a></p>
      <h2 className="entity-name"><Own text={stat.name} /> <span className={`ring-badge ring-${stat.ring}`}>{rings()[stat.ring].label}</span></h2>
      <p className="muted">
        {[
          tn(stat.total, "Mentioned in {n} article", "Mentioned in {n} articles"),
          t("first {date}", { date: date(stat.first) }), t("latest {date}", { date: date(stat.last) }), lastDays(stat.last30),
        ].join(" · ")}
        {concept && <> · <a href={pageHref(concept.path)}>{put(t("Concept page: {title}", { title: SLOT }), <PageTitle page={concept} />)}</a></>}
      </p>
      <div className="bars short" role="list">
        {months.map((m, i) => (
          <div key={m} className="bar-col" role="listitem" aria-label={monthCount(m, stat.monthly[i])} title={monthCount(m, stat.monthly[i])}>
            <div className="bar-track"><div className="bar" style={{ height: `${(stat.monthly[i] / max) * 100}%` }} /></div>
            <span className="bar-x">{month(m, "name")}</span>
          </div>
        ))}
      </div>
      <p className="row-actions">
        <button className="btn" onClick={() => go(`#/ask?q=${encodeURIComponent(t("What does our KB know about {name}? How is it used, and what are its limits?", { name: stat.name }))}`)}>{put(t("Ask AI about {name}", { name: SLOT }), <Own text={stat.name} />)}</button>
      </p>
      <ul className="rows">
        {shown.map((p) => <PageRow key={p.path} page={p} />)}
      </ul>
      {!all && pages.length > shown.length && <button className="btn wide" onClick={() => setAll(true)}>{t("Show all {n}##articles", { n: pages.length })}</button>}
    </>
  );
}
