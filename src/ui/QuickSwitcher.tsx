import { useEffect, useMemo, useRef, useState } from "react";
import { textLang } from "../lib/content-lang";
import { t } from "../lib/i18n";
import { pageHref } from "../lib/links";
import { titleMatches } from "../lib/search";
import type { CatalogPage } from "../lib/types";
import { KindBadge } from "./common";
import { useApp } from "./ctx";
import { Own, PageTitle, put, SLOT } from "./own";
import { go } from "./router";

/** Ctrl/Cmd+K: jump to a page by title without leaving the keyboard. */
export function QuickSwitcher({ onClose }: { onClose: () => void }) {
  const { kb, recents, starred } = useApp();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const results = useMemo<CatalogPage[]>(() => {
    if (!kb) return [];
    if (!query.trim()) {
      const seen = new Set<string>();
      return [...recents, ...starred]
        .filter((p) => !seen.has(p) && seen.add(p))
        .map((p) => kb.get(p))
        .filter((p): p is CatalogPage => !!p)
        .slice(0, 12);
    }
    return titleMatches(kb, query).map((i) => kb.pages[i]);
  }, [kb, query, recents, starred]);
  useEffect(() => setCursor(0), [query]);

  const open = (hash: string) => {
    onClose();
    go(hash);
  };
  const searchHash = `#/search?q=${encodeURIComponent(query.trim())}`;
  const total = results.length + (query.trim() ? 1 : 0);

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="switcher" role="dialog" aria-label={t("Go to page")} onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={input}
          value={query}
          lang={textLang(query)}
          placeholder={t("Type a title to jump to a page…")}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(c + 1, total - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
            else if (e.key === "Enter" && total > 0) {
              open(cursor < results.length ? pageHref(results[cursor].path) : searchHash);
            }
          }}
        />
        {!query.trim() && results.length > 0 && <p className="switcher-hint">{t("Recently viewed")}</p>}
        <ul>
          {results.map((p, i) => (
            <li key={p.path} className={i === cursor ? "on" : ""} onMouseEnter={() => setCursor(i)} onClick={() => open(pageHref(p.path))}>
              <PageTitle page={p} /><KindBadge page={p} />
            </li>
          ))}
          {query.trim() && (
            <li className={cursor === results.length ? "on" : ""} onMouseEnter={() => setCursor(results.length)} onClick={() => open(searchHash)}>
              <span>{put(t("Search all text for “{text}”", { text: SLOT }), <Own text={query.trim()} />)}</span>
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
