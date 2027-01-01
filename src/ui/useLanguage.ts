import { useCallback, useEffect, useRef, useState } from "react";
import { hasWords, type Lang, loadLang, setLang, WORDS_WAIT_MS } from "../lib/i18n";

export interface Shown {
  /** Changes whenever everything has to be drawn again. */
  key: string;
  /** The words of the chosen language could not be fetched, or have been awaited too long. */
  failed: boolean;
  /** What `retry` asked for is on its way. */
  trying: boolean;
  retry: () => void;
}

/** "online" often comes before the network really answers. */
const SETTLED_MS = 4000;

/**
 * Makes the chosen language the one on screen. Its words may have to be fetched first: until then
 * the language before stays (English when there was none), and also when they cannot be had. They
 * are asked for again when the connection returns, when the language is chosen again, and on `retry`.
 */
export function useLanguage(wanted: Lang): Shown {
  const [failed, setFailed] = useState<Lang | null>(null);
  const [trying, setTrying] = useState(false);
  const [, redraw] = useState(0);
  const shown = useRef(wanted);
  const latest = useRef(wanted);
  latest.current = wanted;
  const load = useCallback(() => {
    const lang = latest.current;
    if (hasWords(lang)) return;
    const lost = () => latest.current === lang && !hasWords(lang) && setFailed(lang);
    const limit = setTimeout(lost, WORDS_WAIT_MS);
    // Also when it comes after the limit.
    loadLang(lang).then(() => redraw((n) => n + 1), lost).finally(() => clearTimeout(limit));
  }, []);
  const retry = useCallback(() => {
    const lang = latest.current;
    if (hasWords(lang)) return;
    setTrying(true);
    const over = () => latest.current === lang && setTrying(false);
    const limit = setTimeout(over, WORDS_WAIT_MS);
    loadLang(lang, true).then(() => redraw((n) => n + 1), over).finally(() => clearTimeout(limit));
  }, []);
  useEffect(() => {
    setFailed(null);
    setTrying(false);
    load();
    let later: ReturnType<typeof setTimeout> | undefined;
    const online = () => {
      load();
      clearTimeout(later);
      later = setTimeout(load, SETTLED_MS);
    };
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("online", online);
      clearTimeout(later);
    };
  }, [wanted, load]);
  if (hasWords(wanted)) shown.current = wanted;
  setLang(shown.current); // before anything renders: every t() call reads it
  return { key: `${shown.current}${hasWords(shown.current) ? "" : " (English)"}`, failed: failed === wanted && !hasWords(wanted), trying, retry };
}
