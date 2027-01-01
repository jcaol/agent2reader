import { useEffect, useMemo, useRef, useState } from "react";
import { textLang } from "../lib/content-lang";
import { t } from "../lib/i18n";
import { localSearch } from "../lib/search";
import type { SearchHit } from "../lib/types";
import { PageRow } from "./common";
import { useApp } from "./ctx";
import { Own, put, SLOT } from "./own";

export function SearchView({ initial }: { initial: string }) {
  const { kb, contents, rev, gateway, settings, update, sync } = useApp();
  const [query, setQuery] = useState(initial);
  const [settled, setSettled] = useState(initial);
  const [server, setServer] = useState<{ query: string; hits: SearchHit[] } | null>(null);
  const [serverState, setServerState] = useState<"idle" | "busy" | "failed">("idle");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => setQuery(initial), [initial]);

  useEffect(() => {
    const t = window.setTimeout(() => setSettled(query.trim()), 140);
    return () => window.clearTimeout(t);
  }, [query]);

  // On this device: instant, and works offline.
  const local = useMemo(
    () => (kb && settled ? localSearch(kb, contents, settled, 40) : []),
    [kb, contents, settled, rev],
  );

  // On the gateway: the same ranking, with the raw sources that are not kept here. Slower, so it waits for a pause in typing.
  useEffect(() => {
    if (!gateway || !settings.serverSearch || settled.length < 2) {
      setServer(null);
      setServerState("idle");
      return;
    }
    let stale = false;
    setServerState("busy");
    const t = window.setTimeout(() => {
      gateway.search(settled, 12).then(
        (res) => {
          if (stale) return;
          setServer({ query: settled, hits: res.hits });
          setServerState("idle");
        },
        () => !stale && setServerState("failed"),
      );
    }, 450);
    return () => {
      stale = true;
      window.clearTimeout(t);
    };
  }, [gateway, settled, settings.serverSearch]);

  if (!kb) return null;
  const serverHits = server?.query === settled ? server.hits.filter((h) => kb.get(h.path)) : [];
  const fromServer = new Set(serverHits.map((h) => h.path));
  const localOnly = local.filter((h) => !fromServer.has(kb.pages[h.index].path));

  return (
    <div className="page-col">
      <input
        ref={input}
        className="search-box"
        type="search"
        placeholder={t("Search all text…")}
        value={query}
        lang={textLang(query)}
        onChange={(e) => setQuery(e.target.value)}
      />
      <label className="check">
        <input type="checkbox" checked={settings.serverSearch} onChange={(e) => update({ serverSearch: e.target.checked })} />
        {t("Also search via the gateway (by keyword, including sources not kept on this device; your search words, and each whole question you put to Ask AI, are sent to your gateway)")}
      </label>

      {settled && serverHits.length > 0 && (
        <section className="block">
          <h2 className="block-title">{t("Gateway results")}</h2>
          <ul className="rows">
            {serverHits.map((h) => <PageRow key={h.path} page={kb.get(h.path)!} snippet={h.snippet.slice(0, 200)} showKind />)}
          </ul>
        </section>
      )}
      {settled && settings.serverSearch && serverState === "busy" && <p className="muted">{t("Searching the gateway…")}</p>}
      {settled && serverState === "failed" && <p className="muted">{t("Can't reach the gateway; showing local results only.")}</p>}

      {settled && (
        <section className="block">
          <h2 className="block-title">{localOnly.length ? t("On this device ({n})", { n: localOnly.length }) : t("On this device")}</h2>
          <ul className="rows">
            {localOnly.map((h) => <PageRow key={h.index} page={kb.pages[h.index]} snippet={h.snippet} showKind />)}
          </ul>
          {sync.phase === "loading" && <p className="muted">{t("Reading local data…")}</p>}
          {sync.phase !== "loading" && localOnly.length === 0 && serverHits.length === 0 && serverState !== "busy" && (
            <p className="muted empty">{put(t("No results for “{text}”. Every word must appear; try fewer words.", { text: SLOT }), <Own text={settled} />)}</p>
          )}
        </section>
      )}
      {!settled && <p className="muted empty">{t("Start typing to search the copy on this device. Works offline too.")}</p>}
    </div>
  );
}
