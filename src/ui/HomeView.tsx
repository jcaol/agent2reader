import { useEffect, useMemo, useRef, useState } from "react";
import { pageHref, tagHref } from "../lib/links";
import { noteRows, savedRows } from "../lib/place";
import { serverText } from "../lib/server-text";
import { textLang } from "../lib/content-lang";
import { digestLead, renderMarkdown } from "../lib/markdown";
import { useAttachments } from "./attachments";
import type { CatalogPage } from "../lib/types";
import { PageCard, PageDate, PageRow, useSlice } from "./common";
import { type SyncState, useApp } from "./ctx";
import { PageTitle, usePageLang } from "./own";
import { parseRoute } from "./router";
import { gap, moment, month, num, t, timeAgo, tn } from "../lib/i18n";

type Tab = "fresh" | "articles" | "concepts" | "digests" | "answers" | "raw";
// The weekly digest comes first: the quickest way to catch up. KBs without one open on the articles.
const tabs = (): [Tab, string][] => [
  ["digests", t("Weekly digest")], ["fresh", t("New##pages")], ["articles", t("Articles")],
  ["concepts", t("Concepts")], ["answers", t("Q&A")], ["raw", t("Sources")],
];

const isTab = (value: string | null): value is Tab => tabs().some(([id]) => id === value);

export function HomeView({ tag, initialTab = null }: { tag: string; initialTab?: string | null }) {
  const { kb, conn, starred, fresh, freshSince, markSeen, marks, gateway, sync } = useApp();
  const problem = useServerProblem(gateway, conn?.kb, sync);
  const home: Tab = kb && kb.digests.length > 0 ? "digests" : "articles";
  // The tab is in the address (#/?tab=concepts), so a reload or a shared link opens it again.
  const [tab, setTab] = useState<Tab>(isTab(initialTab) ? initialTab : home);
  const [filter, setFilter] = useState("");
  useEffect(() => {
    if (tag) setTab("articles");
  }, [tag]);
  useEffect(() => {
    // Already on the way to another view (this effect can run after the address changed but
    // before the view is swapped): writing the tab now would send a later reload home.
    if (tag || parseRoute(window.location.hash).name !== "home") return;
    const want = tab === home ? "#/" : `#/?tab=${tab}`;
    // Replaced, not pushed: switching tabs does not fill the back button's history.
    if (window.location.hash !== want && !(want === "#/" && window.location.hash === "")) {
      history.replaceState(history.state, "", want);
    }
  }, [tab, tag, home]);

  const items = useMemo(() => {
    if (!kb) return [];
    const source = tag ? (kb.tags.get(tag) ?? []) : tab === "fresh" ? freshIndexes(kb.byPath, fresh) : kb[tab];
    const list = source.map((i) => kb.pages[i]);
    if (tag || tab === "fresh") list.sort((a, b) => b.date.localeCompare(a.date));
    const q = filter.trim().toLowerCase();
    return q ? list.filter((p) => p.title.toLowerCase().includes(q)) : list;
  }, [kb, tab, tag, filter, fresh]);
  // The "new" list emptied (all marked as seen): back to the feed.
  useEffect(() => {
    if (tab === "fresh" && fresh.size === 0) setTab(home);
  }, [tab, fresh, home]);
  // Cards are small: a screenful of them is more rows than a screenful of the feed.
  const grid = tab === "concepts" && !tag;
  // After a reload, as many rows as before, so the saved scroll position exists again
  const { shown, more, reset, limit } = useSlice(items, grid ? 90 : 60, savedRows());
  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current) reset();
    mounted.current = true;
  }, [tab, tag, filter]);
  useEffect(() => noteRows(limit), [limit]);

  if (!kb) return null;
  const heading = tag ? `#${tag}` : (conn?.label ?? kb.pages[0]?.title ?? "");
  const stars = starred.map((p) => kb.get(p)).filter((p): p is CatalogPage => !!p);
  const count = (id: Tab) => (id === "fresh" ? fresh.size : kb[id].length);
  const grouped = tab === "articles" || tag ? groupByMonth(shown) : [["", shown] as [string, CatalogPage[]]];
  // The newest digest is read in place; older ones stay one line each.
  const lead = tab === "digests" && !tag && !filter.trim() ? shown[0] : undefined;

  return (
    <div className={grid ? "page-col wide" : "page-col"}>
      <header className="home-head">
        <h1 lang={textLang(heading)}>{heading}</h1>
        <p className="muted">
          {tag ? (
            <><a href="#/">{t("← Back to all")}</a> · {tn(items.length, "{n} page", "{n} pages")}</>
          ) : (
            <>
              {[tn(kb.articles.length, "{n} article", "{n} articles"), tn(kb.concepts.length, "{n} concept", "{n} concepts"), tn(kb.raw.length, "{n} source", "{n} sources")].join(" · ")}
              {marks.length > 0 && <> · <a href="#/marks">{t("My highlights")} {num(marks.length)}</a></>}
            </>
          )}
        </p>
        {problem?.reading && (
          <p className="notice" role="status">
            {problem.files
              ? tn(problem.files, "This KB is not available on the server right now: still reading {n} file.", "This KB is not available on the server right now: still reading {n} files.")
              : t("This KB is not available on the server right now; it may still be reading it.")}
            {gap(true)}
            {t("You see the copy on this device, with your highlights and stars. The next sync after the server is ready updates it.")}
          </p>
        )}
        {problem && !problem.reading && (
          <p className="notice error" role="status">
            {problem.since
              ? t("The server cannot read this KB's storage (last success: {when}), so what you see here may be incomplete or out of date: {why}. Please tell an admin.", { when: moment(problem.since, true), why: problem.text })
              : t("The server cannot read this KB's storage, so what you see here may be incomplete or out of date: {why}. Please tell an admin.", { why: problem.text })}
          </p>
        )}
        {!problem && !tag && kb.pages.length === 0 && (
          <p className="notice" role="status">{t("This KB is empty on the server.")}</p>
        )}
      </header>

      {!tag && fresh.size > 0 && (
        <p className="fresh-bar">
          <span>
            <b>{freshSince
              ? tn(fresh.size, "{n} new page since last visit ({ago})", "{n} new pages since last visit ({ago})", { ago: timeAgo(freshSince) })
              : tn(fresh.size, "{n} new page since last visit", "{n} new pages since last visit")}</b>
          </span>
          {tab !== "fresh" && <button className="btn primary" onClick={() => setTab("fresh")}>{t("Show new pages")}</button>}
          <button className="btn ghost" onClick={markSeen}>{t("Mark all as seen")}</button>
        </p>
      )}

      {!tag && stars.length > 0 && (
        <section className="block">
          <h2 className="block-title">{t("Starred")}</h2>
          <ul className="rows compact">
            {stars.slice(0, 8).map((p) => <PageRow key={p.path} page={p} snippet="" showKind />)}
          </ul>
        </section>
      )}

      {!tag && (
        <>
          <div className="tabs" role="tablist">
            {tabs().filter(([id]) => id === "articles" || count(id) > 0).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
                {label}<span className="count">{num(count(id))}</span>
              </button>
            ))}
          </div>
          {tab === "articles" && (
            <div className="chips">
              {kb.topTags(18).map(([t, n]) => (
                <a key={t} className="tag" href={tagHref(t)}><span lang={textLang(t)}>{t}</span><span className="count">{n}</span></a>
              ))}
            </div>
          )}
        </>
      )}

      <input
        className="filter"
        type="search"
        placeholder={grid ? t("Filter concepts…") : t("Filter titles…")}
        value={filter}
        lang={textLang(filter)}
        onChange={(e) => setFilter(e.target.value)}
      />

      {lead && <DigestLead page={lead} />}

      {grid ? (
        <ul className="cards">
          {shown.map((p) => (
            <PageCard key={p.path} page={p} note={tn(kb.backlinks[kb.byPath.get(p.path)!].length, "mentioned in {n}", "mentioned in {n}")} />
          ))}
        </ul>
      ) : (
        grouped.map(([month, pages]) => (
          <section key={month || "all"}>
            {month && <h2 className="month">{month}</h2>}
            <ul className="rows">
              {pages.filter((p) => p !== lead).map((p) => <PageRow key={p.path} page={p} />)}
            </ul>
          </section>
        ))
      )}
      {items.length === 0 && <p className="muted empty">{t("No matching pages.")}</p>}
      {more && <button className="btn wide" onClick={more}>{t("Show more ({n} left)", { n: items.length - shown.length })}</button>}
    </div>
  );
}

/** The newest digest, opened: its headline and narrative. The lists are one click away. */
function DigestLead({ page }: { page: CatalogPage }) {
  const { kb, contents, settings, rev } = useApp();
  const content = contents.get(page.path)?.content;
  const lang = usePageLang()(page);
  const { files, show, viewer } = useAttachments(page.path);
  const rendered = useMemo(() => {
    if (!content || !kb) return null;
    const { lead, more } = digestLead(content, undefined, kb.notes);
    return { more, html: renderMarkdown(lead, { resolve: (raw) => kb.resolve(raw), images: settings.images, from: page.path, notes: kb.notes, files }).html };
  }, [content, kb, settings.images, rev, files]);
  const prose = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!prose.current || !rendered) return;
    prose.current.innerHTML = rendered.html; // without the pictures put in before
    return show(prose.current);
  }, [rendered, show]);
  return (
    <article className="digest-lead">
      <p className="digest-kicker">{t("Latest issue")}{page.date && <> · <PageDate date={page.date} /></>}</p>
      <h2><a href={pageHref(page.path)}><PageTitle page={page} /></a></h2>
      {viewer}
      {rendered && <div className="prose" lang={lang} ref={prose} dangerouslySetInnerHTML={{ __html: rendered.html }} />}
      <a className="btn" href={pageHref(page.path)}>{rendered?.more ? t("Read in full (key entities, new concepts, follow-ups) →") : t("Open this issue →")}</a>
    </article>
  );
}

function groupByMonth(pages: CatalogPage[]): [string, CatalogPage[]][] {
  const groups: [string, CatalogPage[]][] = [];
  for (const page of pages) {
    const heading = page.date ? month(page.date) : t("Undated");
    const last = groups[groups.length - 1];
    if (last && last[0] === heading) last[1].push(page);
    else groups.push([heading, [page]]);
  }
  return groups;
}

function freshIndexes(byPath: Map<string, number>, fresh: Set<string>): number[] {
  const out: number[] = [];
  for (const path of fresh) {
    const i = byPath.get(path);
    if (i !== undefined) out.push(i);
  }
  return out;
}

interface ServerProblem {
  text: string;
  since: string | null;
  /** Not available, and the server names no failure: it is (probably) still reading the KB. */
  reading: boolean;
  /** How many files are left to read, when the server says. */
  files: number;
}

/** A reason is a few words; anything longer would push the pages off the screen. */
const short = (text: string) => (text.length > 200 ? `${text.slice(0, 199)}…` : text);

/**
 * What is wrong with this KB on the server: its last read of the storage failed, or it has not
 * read the KB completely (`available: false`). Shown on the home page, so an empty or stale KB
 * is never presented as simply "synced". Checked after each sync, one that failed included.
 */
function useServerProblem(gateway: ReturnType<typeof useApp>["gateway"], kb: string | undefined, sync: SyncState) {
  const [problem, setProblem] = useState<ServerProblem | null>(null);
  useEffect(() => {
    if (!gateway || !kb) return;
    let stale = false;
    gateway.allKbs().then(
      (list) => {
        if (stale) return;
        const info = list.find((k) => k.name === kb);
        setProblem(info && (info.problem || info.available === false) ? {
          text: short(serverText(info.problem ?? "")),
          since: info.checked_at ?? null,
          reading: !info.problem,
          files: Number.isInteger(info.indexing) ? info.indexing! : 0,
        } : null);
      },
      () => undefined, // offline: the sync badge already says so
    );
    return () => {
      stale = true;
    };
  }, [gateway, kb, sync.syncedAt, sync.phase === "error"]);
  return problem;
}
