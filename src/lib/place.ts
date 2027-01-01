// Where the reader was on the page, so a reload puts them back there.
//
// The app draws its content only after the copy on the device has been read (IndexedDB), so
// the browser's own scroll restoration finds an empty page and gives up. Instead the
// position is kept per tab in sessionStorage and applied once the page is tall enough.

import { keyOf } from "./legacy";

const KEY = "place";
const GIVE_UP_MS = 8000;

interface Place {
  hash: string;
  y: number;
  /** How many rows a long list had shown ("Show more"), so the position exists again. */
  rows?: number;
}

function write(place: Place): void {
  try {
    sessionStorage.setItem(keyOf(KEY), JSON.stringify(place));
  } catch {
    // private mode or storage full: a reload starts at the top, as before
  }
}

/** Forget the place: its address can hold a search or a question. */
export function forgetPlace(): void {
  try {
    sessionStorage.removeItem(keyOf(KEY));
  } catch {
    // no storage, nothing kept
  }
}

/** Rows the list in this view showed before the reload, if it is the same view. */
export function savedRows(): number | undefined {
  const saved = read();
  return saved && saved.hash === window.location.hash ? saved.rows : undefined;
}

/** The list in the current view now shows this many rows. */
export function noteRows(rows: number): void {
  const saved = read();
  const hash = window.location.hash;
  write({ hash, y: saved?.hash === hash ? saved.y : Math.round(window.scrollY), rows });
}

function read(): Place | null {
  try {
    const raw = sessionStorage.getItem(keyOf(KEY));
    const p = raw ? (JSON.parse(raw) as Place) : null;
    return p && typeof p.hash === "string" && typeof p.y === "number" ? p : null;
  } catch {
    return null;
  }
}

/** Keep the scroll position of the current view while the reader scrolls. */
export function trackPlace(): () => void {
  let queued = false;
  const save = () => {
    queued = false;
    const saved = read();
    const hash = window.location.hash;
    write({ hash, y: Math.round(window.scrollY), rows: saved?.hash === hash ? saved.rows : undefined });
  };
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(save);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  return () => window.removeEventListener("scroll", onScroll);
}

/**
 * After a reload: scroll back to where this view was, as soon as the page is tall enough and
 * `ready` (rows that still grow would move the place away again).
 * Stops when the reader scrolls or navigates first, or after a few seconds.
 * Returns false when there is nothing to restore for this view.
 */
export function restorePlace(ready: () => boolean = () => true): boolean {
  const saved = read();
  if (!saved || saved.hash !== window.location.hash || saved.y <= 0) return false;
  const hash = window.location.hash;
  const started = performance.now();
  let stop = false;
  const cancel = () => {
    stop = true;
  };
  // A deliberate scroll (wheel, touch, keys) wins over the restore.
  const events = ["wheel", "touchstart", "keydown", "mousedown"] as const;
  events.forEach((e) => window.addEventListener(e, cancel, { once: true, passive: true }));
  const step = () => {
    if (stop || window.location.hash !== hash) return done();
    const reachable = document.documentElement.scrollHeight - window.innerHeight;
    if (reachable >= saved.y && ready()) {
      window.scrollTo(0, saved.y);
      return done();
    }
    if (performance.now() - started > GIVE_UP_MS) {
      // Part of the page did not come back (a shorter list): get as close as it allows.
      if (reachable > 0) window.scrollTo(0, reachable);
      return done();
    }
    requestAnimationFrame(step);
  };
  const done = () => events.forEach((e) => window.removeEventListener(e, cancel));
  requestAnimationFrame(step);
  return true;
}
