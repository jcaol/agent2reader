import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ghostHref, headingSlug, mapHref, pageHref, tagHref, webLink } from "../lib/links";
import { MAP_KINDS } from "../lib/map";
import { textLang } from "../lib/content-lang";
import { pageBody, renderMarkdown, summaryOf } from "../lib/markdown";
import { type Mark, paintMarks, selectionQuote, squash } from "../lib/marks";
import { newId } from "../lib/settings";
import type { CatalogPage } from "../lib/types";
import { describeError } from "../App";
import { useAttachments } from "./attachments";
import { KindBadge, PageDate, TRUST_LABEL } from "./common";
import { useApp } from "./ctx";
import { Icon } from "./Icon";
import { LocalGraph } from "./LocalGraph";
import { PageTitle, usePageLang } from "./own";
import { num, t } from "../lib/i18n";

interface Preview {
  page: CatalogPage;
  text: string;
  x: number;
  y: number;
}

export function PageView({ path, mark: wanted = null }: { path: string; mark?: string | null }) {
  const { kb, contents, rev, ensurePage, settings, starred, toggleStar, noteOpened, conn, marks, putMark, removeMark } = useApp();
  const page = kb?.get(path);
  const langOf = usePageLang();
  const index = kb?.byPath.get(path);
  const [error, setError] = useState("");
  const content = contents.get(path)?.content;

  useEffect(() => {
    setError("");
    if (!page) return;
    noteOpened(path);
    if (content === undefined) ensurePage(path).catch((e) => setError(describeError(e)));
  }, [path, page?.etag]);

  const { files, show, viewer } = useAttachments(path);
  const rendered = useMemo(() => {
    if (content === undefined || !kb) return null;
    const body = pageBody(content, path, page?.title ?? "", kb.notes);
    return renderMarkdown(body, { resolve: (raw) => kb.resolve(raw), images: settings.images, from: path, notes: kb.notes, files });
    // `rev`: a link turns from ghost to real when the catalogue changes.
  }, [content, kb, settings.images, rev, path, files]);

  const article = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const timer = useRef<number>();

  // One delegated listener for everything inside the rendered page.
  useEffect(() => {
    const el = article.current;
    if (!el || !kb) return;
    const onClick = (e: MouseEvent) => {
      const img = (e.target as Element).closest?.("img.img-blocked");
      if (img instanceof HTMLImageElement && img.dataset.src) {
        img.src = img.dataset.src;
        img.classList.remove("img-blocked");
      }
      // `[Setup](#setup)`, a footnote: a place on this page, which the app's router would take for home.
      const href = (e.target as Element).closest?.("a[href^='#']")?.getAttribute("href") ?? "#/";
      if (!href.startsWith("#/")) {
        e.preventDefault();
        placeOf(el, href)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
    const onOver = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.("a.wl[data-path]");
      if (!(link instanceof HTMLElement) || !window.matchMedia("(hover: hover)").matches) return;
      const target = kb.get(link.dataset.path ?? "");
      if (!target) return;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        const box = link.getBoundingClientRect();
        const body = contents.get(target.path)?.content;
        setPreview({
          page: target,
          text: body ? summaryOf(body, 260, kb.notes) : "",
          x: Math.min(box.left, window.innerWidth - 360),
          y: box.bottom + 8,
        });
      }, 320);
    };
    const onOut = () => {
      window.clearTimeout(timer.current);
      setPreview(null);
    };
    el.addEventListener("click", onClick);
    el.addEventListener("mouseover", onOver);
    el.addEventListener("mouseout", onOut);
    return () => {
      el.removeEventListener("click", onClick);
      el.removeEventListener("mouseover", onOver);
      el.removeEventListener("mouseout", onOut);
      window.clearTimeout(timer.current);
    };
  }, [kb, contents, rendered]);
  useEffect(() => {
    setPreview(null);
    setBubble(null);
  }, [path]);

  // ── highlights: painted over the rendered page, made from a selection ──
  const pageMarks = useMemo(() => marks.filter((m) => m.path === path), [marks, path]);
  const [placed, setPlaced] = useState<Set<string>>(new Set());
  useEffect(() => {
    const el = article.current;
    if (!el || !rendered) return;
    el.innerHTML = rendered.html; // drop the previous paint
    setPlaced(paintMarks(el, pageMarks));
    return show(el);
  }, [rendered, pageMarks, show]);
  useEffect(() => {
    if (!wanted || !placed.has(wanted)) return;
    const el = article.current?.querySelector(`mark[data-mark="${CSS.escape(wanted)}"]`);
    el?.scrollIntoView({ block: "center" });
    el?.classList.add("hl-flash");
  }, [wanted, placed]);

  const [picked, setPicked] = useState<{ quote: ReturnType<typeof selectionQuote>; x: number; y: number } | null>(null);
  useEffect(() => {
    const onChange = () => {
      const el = article.current;
      const sel = document.getSelection();
      if (!el || !sel || sel.isCollapsed || sel.rangeCount === 0) return setPicked(null);
      const range = sel.getRangeAt(0);
      const quote = selectionQuote(el, range);
      if (!quote) return setPicked(null);
      const box = range.getBoundingClientRect();
      setPicked({ quote, x: Math.min(Math.max(12, box.left + box.width / 2 - 60), window.innerWidth - 150), y: box.bottom + window.scrollY + 10 });
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, []);
  const [editing, setEditing] = useState<string | null>(null);
  /** The note of one highlight, edited in a bubble beside it. */
  const [bubble, setBubble] = useState<{ id: string; x: number; y: number } | null>(null);
  const addMark = () => {
    if (!picked?.quote || !conn || !page) return;
    const mark: Mark = { id: newId(), connId: conn.id, path, title: page.title, ...picked.quote, note: "", createdAt: Date.now() };
    putMark(mark);
    setBubble({ id: mark.id, x: picked.x, y: picked.y });
    document.getSelection()?.removeAllRanges();
    setPicked(null);
  };
  const bubbleMark = bubble ? pageMarks.find((m) => m.id === bubble.id) : undefined;
  // A click on a painted highlight opens its note.
  useEffect(() => {
    const el = article.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      const hit = (e.target as Element).closest?.("mark.hl");
      if (!(hit instanceof HTMLElement) || !hit.dataset.mark || !document.getSelection()?.isCollapsed) return;
      const box = hit.getBoundingClientRect();
      setBubble({ id: hit.dataset.mark, x: Math.min(Math.max(12, box.left), window.innerWidth - 320), y: box.bottom + window.scrollY + 8 });
    };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, [rendered]);

  if (!kb) return null;
  if (!page || index === undefined) {
    return (
      <div className="page-col">
        <h1>{t("Page not found")}</h1>
        <p className="muted" lang={textLang(path)}>{path}</p>
        <p>{t("It may have been deleted or renamed in the KB.")} <a href="#/">{t("Back to home")}</a></p>
      </div>
    );
  }

  const backlinks = kb.backlinks[index].map((i) => kb.pages[i]);
  const outgoing = page.links.map((i) => kb.pages[i]);
  const rawSource = kb.rawSourceOf(page);
  const original = webLink(page.original_link ?? "");
  const lang = langOf(page);
  const isStarred = starred.includes(path);
  const toc = rendered?.toc.filter((t) => t.level <= 3) ?? [];

  return (
    <div className="reader">
      <article className="page-col">
        <header className="page-head">
          <div className="page-meta">
            <KindBadge page={page} />
            {TRUST_LABEL[page.trust] && <span className={`trust trust-${page.trust}`}>{TRUST_LABEL[page.trust]}</span>}
            {page.date && <PageDate date={page.date} />}
          </div>
          <h1 lang={lang}>{page.title}</h1>
          <div className="page-actions">
            <button className={`chip-btn ${isStarred ? "on" : ""}`} onClick={() => toggleStar(path)} aria-pressed={isStarred}>
              <Icon name="star" filled={isStarred} />{isStarred ? t("Starred") : t("Star")}
            </button>
            {original && (
              <a className="chip-btn" href={original} target="_blank" rel="noopener noreferrer">
                <Icon name="link" />{t("Original link")}
              </a>
            )}
            {rawSource && <a className="chip-btn" href={pageHref(rawSource.path)}>{t("View source (raw)")}</a>}
            {MAP_KINDS.has(page.kind) && (backlinks.length > 0 || outgoing.length > 0) && (
              <a className="chip-btn" href={mapHref({ n: path })}><Icon name="map" />{t("Show on map")}</a>
            )}
          </div>
          {page.tags.length > 0 && (
            <div className="chips">
              {page.tags.map((t) => <a key={t} className="tag" href={tagHref(t)} lang={lang}>{t}</a>)}
            </div>
          )}
          {page.trust === "derived" && (
            <p className="notice">
              {kb.notes && page.kind !== "query_output"
                ? t("This page was written by AI from the wiki's sources and is not a primary source. Where they differ, trust the sources (raw/).")
                : t("This page was synthesised by AI from other pages and is not a primary source. Where they differ, trust the articles and sources.")}
            </p>
          )}
        </header>

        {error && <p className="notice error">{error}</p>}
        {!rendered && !error && <p className="muted">{t("Loading…")}</p>}
        {rendered && <div className="prose" lang={lang} ref={article} dangerouslySetInnerHTML={{ __html: rendered.html }} />}

        <div className="below">
          {pageMarks.length > 0 && (
            <details className="links" open>
              <summary title={t("Stored on this device only")}>{t("My highlights")}<span className="count">{num(pageMarks.length)}</span></summary>
              <ul className="mark-list">
                {[...pageMarks].sort((a, b) => a.createdAt - b.createdAt).map((m) => (
                  <li key={m.id}>
                    <blockquote lang={lang}>
                      <button
                        className="link-btn"
                        disabled={!placed.has(m.id)}
                        onClick={() => article.current?.querySelector(`mark[data-mark="${CSS.escape(m.id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                      >{squash(m.quote).trim()}</button>
                    </blockquote>
                    {!placed.has(m.id) && <p className="muted small">{t("The page has changed; this passage can no longer be found.")}</p>}
                    {editing === m.id ? (
                      <NoteEditor mark={m} onDone={(note) => { putMark({ ...m, note }); setEditing(null); }} />
                    ) : (
                      <>
                        {m.note && <p className="mark-note" lang={textLang(m.note)}>{m.note}</p>}
                        <p className="muted small">
                          <button className="link-btn" onClick={() => setEditing(m.id)}>{m.note ? t("Edit note") : t("Add note")}</button>
                          {" · "}
                          <button className="link-btn" onClick={() => removeMark(m.id)}>{t("Delete")}</button>
                        </p>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <LinkList title={t("Backlinks")} hint={t("Pages that mention this page")} pages={backlinks} open />
          <LinkList title={t("Outgoing links")} hint={t("Pages this page mentions")} pages={outgoing} />
          {page.ghosts.length > 0 && (
            <details className="links">
              <summary>{t("Topics without a page")}<span className="count">{num(page.ghosts.length)}</span></summary>
              <div className="chips">
                {page.ghosts.map((g) => <a key={g} className="tag ghost" href={ghostHref(g)} lang={textLang(g)}>{g}</a>)}
              </div>
            </details>
          )}
        </div>
      </article>

      <aside className="rail">
        {toc.length > 1 && (
          <nav className="rail-box" aria-label={t("Contents")}>
            <h2>{t("Contents")}</h2>
            <ul className="toc" lang={lang}>
              {toc.map((t) => (
                <li key={t.id} className={`l${t.level}`}>
                  <button onClick={() => document.getElementById(t.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                    {t.text}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="rail-box">
          <h2>{t("Link graph")}</h2>
          <LocalGraph kb={kb} index={index} />
          <p className="legend"><i className="dot in" />{t("Links here")} <i className="dot out" />{t("Linked from here")} <i className="dot both" />{t("Both")}</p>
        </div>
      </aside>

      {picked && createPortal(
        <div className="mark-pop" style={{ left: picked.x, top: picked.y }}>
          <button className="btn primary" onMouseDown={(e) => e.preventDefault()} onClick={addMark}>{t("Highlight")}</button>
        </div>,
        document.body,
      )}
      {bubbleMark && bubble && createPortal(
        <div className="mark-pop wide" style={{ left: bubble.x, top: bubble.y }} role="dialog" aria-label={t("Highlight note")}>
          <NoteEditor
            key={bubbleMark.id}
            mark={bubbleMark}
            onDone={(note) => { putMark({ ...bubbleMark, note }); setBubble(null); }}
            onDelete={() => { removeMark(bubbleMark.id); setBubble(null); }}
            onCancel={() => setBubble(null)}
          />
        </div>,
        document.body,
      )}

      {viewer}
      {preview && (
        <div className="preview" style={{ left: Math.max(12, preview.x), top: preview.y }} role="tooltip">
          <strong lang={langOf(preview.page)}>{preview.page.title}</strong>
          <KindBadge page={preview.page} />
          {preview.text && <p lang={langOf(preview.page)}>{preview.text}</p>}
        </div>
      )}
    </div>
  );
}

/** Where a link to `#...` on the same page leads: an id in it, or the heading of that name. */
function placeOf(root: Element, href: string): Element | undefined {
  let name = href.slice(1);
  try {
    name = decodeURIComponent(name);
  } catch {
    // keep it as written
  }
  const same = (el: Element) => headingSlug(el.textContent ?? "") === name.toLowerCase();
  return root.querySelector(`[id="${CSS.escape(name)}"]`) ?? [...root.querySelectorAll("h1, h2, h3, h4, h5, h6")].find(same);
}

function NoteEditor({ mark, onDone, onDelete, onCancel }: {
  mark: Mark; onDone: (note: string) => void; onDelete?: () => void; onCancel?: () => void;
}) {
  const [note, setNote] = useState(mark.note);
  return (
    <form
      className="note-edit"
      onSubmit={(e) => { e.preventDefault(); onDone(note.trim()); }}
      onKeyDown={(e) => e.key === "Escape" && onCancel?.()}
    >
      <textarea autoFocus rows={2} value={note} lang={textLang(note)} placeholder={t("Why highlight this? (optional)")} onChange={(e) => setNote(e.target.value)} />
      <div className="row-actions">
        <button className="btn primary" type="submit">{t("Save")}</button>
        {onCancel && <button className="btn ghost" type="button" onClick={onCancel}>{t("Close")}</button>}
        {onDelete && <button className="link-btn" type="button" onClick={onDelete}>{t("Delete highlight")}</button>}
      </div>
    </form>
  );
}

function LinkList({ title, hint, pages, open = false }: { title: string; hint: string; pages: CatalogPage[]; open?: boolean }) {
  const [all, setAll] = useState(false);
  if (pages.length === 0) return null;
  // Articles carry the substance; show them ahead of concept hubs.
  const sorted = [...pages].sort((a, b) => weight(b) - weight(a) || b.date.localeCompare(a.date));
  const shown = all ? sorted : sorted.slice(0, 12);
  return (
    <details className="links" open={open}>
      <summary title={hint}>{title}<span className="count">{num(pages.length)}</span></summary>
      <ul>
        {shown.map((p) => (
          <li key={p.path}>
            <a href={pageHref(p.path)}><PageTitle page={p} /></a>
            <KindBadge page={p} />
          </li>
        ))}
      </ul>
      {!all && sorted.length > shown.length && (
        <button className="link-btn" onClick={() => setAll(true)}>{t("Show all {n}", { n: sorted.length })}</button>
      )}
    </details>
  );
}

const weight = (p: CatalogPage) => (p.kind === "article" || p.kind === "topic" ? 2 : p.kind === "concept" ? 1 : 0);
