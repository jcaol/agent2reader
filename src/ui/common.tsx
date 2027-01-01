import { type ReactNode, useState } from "react";
import { pageHref, tagHref } from "../lib/links";
import { day, t } from "../lib/i18n";
import { summaryOf } from "../lib/markdown";
import type { CatalogPage } from "../lib/types";
import { useApp } from "./ctx";
import { PageTitle, usePageLang } from "./own";

// Getters, so each read follows the current interface language.
export const KIND_LABEL: Record<string, string> = {
  get article() { return t("Article"); },
  get topic() { return t("Topic"); },
  get concept() { return t("Concept"); },
  get stub() { return t("Stub##badge"); },
  get raw() { return t("Raw"); },
  get query_output() { return t("Q&A"); },
  get digest() { return t("Digest"); },
  get meta() { return t("System"); },
};

export const TRUST_LABEL: Record<string, string> = {
  get source() { return t("Primary source"); },
  get derived() { return t("AI-derived"); },
  get placeholder() { return t("Placeholder page"); },
  get meta() { return t("System page"); },
  unknown: "",
};

export function KindBadge({ page }: { page: CatalogPage }) {
  return (
    <span className={`badge trust-${page.trust}`} title={TRUST_LABEL[page.trust] ?? ""}>
      {KIND_LABEL[page.kind] ?? page.kind}
    </span>
  );
}

/** The date a page gives itself. */
export function PageDate({ date, short = false, className }: { date: string; short?: boolean; className?: string }) {
  return <time className={className} dateTime={date}>{day(date, short ? "short" : "full")}</time>;
}

/** One page in a list: title, date and tags, and (when the body is on the device) what it says. */
export function PageRow({
  page, snippet, extra, showKind = false,
}: { page: CatalogPage; snippet?: string; extra?: ReactNode; showKind?: boolean }) {
  const { contents, fresh, kb } = useApp();
  const lang = usePageLang()(page);
  let preview = snippet;
  if (preview === undefined) {
    const content = contents.get(page.path)?.content;
    preview = content ? summaryOf(content, 220, kb?.notes) : "";
  }
  return (
    <li className="row">
      <a className="row-title" href={pageHref(page.path)}>
        {fresh.has(page.path) && <span className="new-dot" title={t("New since last visit")}>{t("New##badge")}</span>}
        <PageTitle page={page} />
      </a>
      <div className="row-meta">
        {showKind && <KindBadge page={page} />}
        {page.date && <PageDate date={page.date} />}
        {page.tags.slice(0, 4).map((t) => (
          <a key={t} className="tag" href={tagHref(t)} lang={lang}>{t}</a>
        ))}
        {extra}
      </div>
      {preview && <p className="row-snippet" lang={lang}>{preview}</p>}
    </li>
  );
}

/** A page as a card, for grids: several fit side by side on a wide screen. */
export function PageCard({ page, note }: { page: CatalogPage; note?: ReactNode }) {
  const { contents, kb } = useApp();
  const lang = usePageLang()(page);
  const content = contents.get(page.path)?.content;
  const summary = content ? summaryOf(content, 170, kb?.notes) : "";
  return (
    <li className="card-item">
      <a className="card-link" href={pageHref(page.path)}>
        <span className="card-title" lang={lang}>{page.title}</span>
        {note && <span className="card-note">{note}</span>}
        {summary && <span className="card-summary" lang={lang}>{summary}</span>}
      </a>
    </li>
  );
}

/** Render a long list a slice at a time; the DOM never holds thousands of rows. */
export function useSlice<T>(items: T[], step = 60, initial = step): { shown: T[]; more: (() => void) | null; reset: () => void; limit: number } {
  const [limit, setLimit] = useState(Math.max(step, initial));
  return {
    shown: items.slice(0, limit),
    more: items.length > limit ? () => setLimit((n) => n + step * 2) : null,
    reset: () => setLimit(step),
    limit,
  };
}
