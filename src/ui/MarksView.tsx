import { useMemo, useState } from "react";
import { textLang } from "../lib/content-lang";
import { moment, t, tn } from "../lib/i18n";
import { pageHref } from "../lib/links";
import { type Mark, marksToMarkdown, squash } from "../lib/marks";
import { useApp } from "./ctx";
import { Own, PageTitle, usePageLang } from "./own";

/** Every highlight on this device for the open KB, newest first, grouped by page. */
export function MarksView() {
  const { marks, kb, conn, removeMark } = useApp();
  const [filter, setFilter] = useState("");
  const langOf = usePageLang();
  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = [...marks]
      .filter((m) => !q || `${m.quote} ${m.note} ${m.title}`.toLowerCase().includes(q))
      .sort((a, b) => b.createdAt - a.createdAt);
    const byPage = new Map<string, Mark[]>();
    for (const m of list) byPage.set(m.path, [...(byPage.get(m.path) ?? []), m]);
    return [...byPage];
  }, [marks, filter]);

  const download = () => {
    const blob = new Blob([marksToMarkdown(conn?.label ?? "KB", marks)], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `marks-${conn?.label ?? "kb"}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="page-col">
      <header className="home-head">
        <h1>{t("My marks")}</h1>
        <p className="muted">
          <a href="#/">{t("← Back to home")}</a> · {tn(marks.length, "{n} mark. Stored only on this device; the KB itself is not changed. Signing out clears them, so export first to keep them.", "{n} marks. Stored only on this device; the KB itself is not changed. Signing out clears them, so export first to keep them.")}
        </p>
      </header>
      {marks.length === 0 ? (
        <p className="muted empty">{t("No marks yet. Select some text on any page and tap “Highlight”.")}</p>
      ) : (
        <>
          <div className="row-actions">
            <input className="filter" type="search" placeholder={t("Filter marks…")} value={filter} lang={textLang(filter)} onChange={(e) => setFilter(e.target.value)} />
            <button className="btn" onClick={download}>{t("Export Markdown")}</button>
          </div>
          {groups.map(([path, list]) => {
            const live = kb?.get(path);
            return (
              <section key={path} className="mark-group">
                <h2 className="month">
                  {live ? <a href={pageHref(path)}><PageTitle page={live} /></a> : <><Own text={list[0].title} /> <span className="muted small">{t("(page no longer in the KB)")}</span></>}
                </h2>
                <ul className="mark-list">
                  {list.map((m) => (
                    <li key={m.id}>
                      <blockquote lang={live ? langOf(live) : textLang(m.quote)}>
                        <a href={`${pageHref(path)}?mark=${encodeURIComponent(m.id)}`}>{squash(m.quote).trim()}</a>
                      </blockquote>
                      {m.note && <p className="mark-note" lang={textLang(m.note)}>{m.note}</p>}
                      <p className="muted small">
                        {moment(m.createdAt)} ·{" "}
                        <button className="link-btn" onClick={() => removeMark(m.id)}>{t("Delete")}</button>
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
