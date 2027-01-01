import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ApiError } from "../lib/api";
import { FilesOff, mayPass, saveAs } from "../lib/attachment-loader";
import { isImageType, nameOf, typeOf } from "../lib/attachments";
import { langTag, shownLang, t } from "../lib/i18n";
import { describeError } from "../App";
import { useApp } from "./ctx";
import { Own, put, SLOT } from "./own";

/** What the renderer marks (lib/markdown.ts, fileMark). */
const FILES = "span.wl-file[data-file], img[data-file], a[data-file]";
/** Pictures this near the part on screen are fetched. */
const NEAR = "800px 0px";

interface Shown {
  blob: Blob;
  url: string;
  alt: string;
  /** The language of `alt`: that of the page, or of the part of it the picture is in. */
  lang?: string;
  file: string;
}

const isPicture = (el: HTMLElement) => isImageType(typeOf(el.dataset.file ?? ""));
const isEmbedded = (el: HTMLElement) => el.dataset.show !== undefined && isPicture(el);

/** Undefined where the page has none of its own: as the interface around it (lib/content-lang.ts). */
function langAt(el: HTMLElement): string | undefined {
  const own = el.closest<HTMLElement>("[lang]");
  return own && own !== document.documentElement ? own.lang : undefined;
}

function whyNot(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "not_found") return t("This file is not in the KB.");
    if (error.code === "too_large") return t("This file is too large (25 MB at most).");
    if (error.code === "wrong_type") return t("This file is not what its name says, so it is not opened.");
    if (error.code === "storage_error") return t("The KB's storage did not answer, or refused.");
  }
  return describeError(error);
}

/**
 * Puts a page's own pictures where the renderer left their names, and opens its other files.
 *
 * The page's HTML is untrusted and stays as the sanitiser gave it, with names in it. Each picture
 * is fetched as the pages are (a token cannot go with a plain `<img src>`) and shown from memory,
 * as a picture: whatever it holds, nothing in it runs.
 *
 * `show(root)` is called whenever the page has been drawn and returns the way to stop. `files`
 * says whether the renderer is to mark files at all; it turns false once the server says that it
 * does not serve them.
 */
export function useAttachments(page: string): { files: boolean; show: (root: HTMLElement) => () => void; viewer: JSX.Element | null } {
  const { attachments, tell } = useApp();
  const [off, setOff] = useState(false);
  const [open, setOpen] = useState<Shown | null>(null);
  /** Pictures already here, by what the page calls them: drawing the page again shows them at once. */
  const here = useRef(new Map<string, Shown>());
  const close = useCallback(() => setOpen(null), []);
  useEffect(() => setOff(false), [attachments]);
  useEffect(() => {
    return () => {
      setOpen(null);
      for (const { url } of here.current.values()) URL.revokeObjectURL(url);
      here.current = new Map();
    };
  }, [page, attachments]);

  const show = useCallback((root: HTMLElement) => {
    const all = [...root.querySelectorAll<HTMLElement>(FILES)];
    if (!attachments || off || !all.length) return () => undefined;
    let stopped = false;
    const near = new Set<HTMLElement>();
    const mine = here.current;

    const keep = (el: HTMLElement, blob: Blob): Shown => {
      const file = el.dataset.file!;
      const held = mine.get(file);
      if (held) return held;
      const made = { blob, url: URL.createObjectURL(blob), file, alt: (el instanceof HTMLImageElement ? el.alt : el.textContent) || nameOf(file), lang: langAt(el) };
      // The page may have been left while the picture was on its way.
      if (here.current === mine) mine.set(file, made);
      else setTimeout(() => URL.revokeObjectURL(made.url), 0);
      return made;
    };
    const failed = (el: HTMLElement, error: unknown) => {
      if (error instanceof FilesOff) return setOff(true);
      el.classList.remove("busy");
      el.classList.toggle("failed", mayPass(error));
      el.title = mayPass(error) ? t("Could not be loaded; click to try again") : whyNot(error);
    };
    const place = (el: HTMLElement, { url, file }: Shown) => {
      if (el.classList.contains("shown")) return;
      const img = el instanceof HTMLImageElement ? el : document.createElement("img");
      const name = document.createElement("span");
      if (img !== el) {
        img.alt = el.textContent || nameOf(file);
        if (/^\d{1,5}$/.test(el.dataset.width ?? "")) img.width = Number(el.dataset.width);
        // Still there for highlights, which are found by the text around them.
        name.hidden = true;
        name.append(...el.childNodes);
        el.append(name, img);
      }
      img.addEventListener("error", () => {
        // Not a picture this browser can draw: its name again.
        el.classList.remove("shown");
        img.removeAttribute("src");
        if (img !== el) el.replaceChildren(...name.childNodes);
        el.title = t("The browser cannot show this picture.");
      }, { once: true });
      img.decoding = "async";
      img.src = url;
      el.classList.remove("busy", "failed");
      el.classList.add("shown");
      el.removeAttribute("title");
      // In a link, a click follows the link.
      if (!el.parentElement?.closest("a[href], [data-file]")) reachable(img);
    };
    const reachable = (el: HTMLElement) => {
      el.tabIndex = 0;
      el.setAttribute("role", "button");
    };

    const load = async (el: HTMLElement) => {
      const file = el.dataset.file!;
      const held = mine.get(file);
      if (held) return place(el, held);
      try {
        const blob = await attachments.inTurn(page, file, () => !stopped && near.has(el));
        if (blob && !stopped) place(el, keep(el, blob));
      } catch (error) {
        if (!stopped) failed(el, error);
      }
    };
    /** Clicked: a picture larger, anything else into the downloads. */
    const act = async (el: HTMLElement) => {
      if (isEmbedded(el) && !el.classList.contains("shown")) {
        if (!el.classList.contains("failed")) return;
        el.classList.remove("failed");
        near.add(el);
        return load(el);
      }
      if (el.classList.contains("busy")) return;
      el.classList.add("busy");
      try {
        const shown = mine.get(el.dataset.file!);
        const blob = shown?.blob ?? (await attachments.get(page, el.dataset.file!));
        if (stopped) return;
        if (isPicture(el)) setOpen(shown ?? keep(el, blob));
        else saveAs(blob, el.dataset.file!);
      } catch (error) {
        if (error instanceof FilesOff) setOff(true);
        else if (!stopped) tell(put(t("{name}: {why}", { name: SLOT, why: whyNot(error) }), <Own text={nameOf(el.dataset.file!)} />));
      } finally {
        el.classList.remove("busy");
      }
    };

    const seen = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        const el = target as HTMLElement;
        if (!isIntersecting) near.delete(el);
        else if (!near.has(el)) {
          near.add(el);
          if (!el.classList.contains("shown")) void load(el);
        }
      }
    }, { rootMargin: NEAR });
    for (const el of all.filter(isEmbedded)) {
      const held = mine.get(el.dataset.file!);
      if (held) place(el, held);
      else if (seen) seen.observe(el);
      else {
        near.add(el);
        void load(el);
      }
    }
    // Something to press only once it is not known that nothing comes of it.
    void attachments.on().then((on) => {
      if (stopped) return;
      if (on === false) return setOff(true);
      for (const el of all) {
        if (isEmbedded(el) || el.parentElement?.closest("a[href]")) continue;
        el.classList.add("opens");
        reachable(el);
      }
    });

    /** The outermost: `[![small](small.png)](large.png)` is about the large one. */
    const fileAt = (target: EventTarget | null): HTMLElement | null => {
      if (!(target instanceof Element) || target.closest("a[href]") || !root.contains(target)) return null;
      let hit: HTMLElement | null = null;
      for (let el = target.closest<HTMLElement>(FILES); el && root.contains(el); el = el.parentElement?.closest<HTMLElement>(FILES) ?? null) hit = el;
      return hit;
    };
    const onClick = (e: MouseEvent) => {
      const el = fileAt(e.target);
      if (el && document.getSelection()?.isCollapsed !== false) void act(el);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const el = fileAt(e.target);
      if (!el) return;
      e.preventDefault();
      void act(el);
    };
    const again = () => {
      for (const el of all) if (el.classList.contains("failed") && near.has(el)) void act(el);
    };
    root.addEventListener("click", onClick);
    root.addEventListener("keydown", onKey);
    window.addEventListener("online", again);
    return () => {
      stopped = true;
      seen?.disconnect();
      root.removeEventListener("click", onClick);
      root.removeEventListener("keydown", onKey);
      window.removeEventListener("online", again);
    };
  }, [attachments, off, page, tell]);

  return { files: !!attachments && !off, show, viewer: open && <Viewer shown={open} onClose={close} /> };
}

/** One picture over the whole window; a click switches between fitting it in and its own size. */
function Viewer({ shown, onClose }: { shown: Shown; onClose: () => void }) {
  const [full, setFull] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("hashchange", onClose);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("hashchange", onClose);
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, [onClose]);
  return createPortal(
    <div className={`viewer ${full ? "full" : ""}`} role="dialog" aria-modal="true" aria-label={shown.alt} lang={shown.lang} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="viewer-bar" lang={shown.lang === undefined ? undefined : langTag(shownLang())}>
        <button className="btn" onClick={() => saveAs(shown.blob, shown.file)}>{t("Download")}</button>
        <button className="btn" ref={close} onClick={onClose}>{t("Close")}</button>
      </div>
      <img src={shown.url} alt={shown.alt} onClick={() => setFull((f) => !f)} />
    </div>,
    document.body,
  );
}
