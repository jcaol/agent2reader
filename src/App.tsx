import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, Gateway, NetworkError } from "./lib/api";
import { AttachmentLoader } from "./lib/attachment-loader";
import { reconcile } from "./lib/connections";
import * as store from "./lib/db";
import { clearFiles } from "./lib/files-db";
import { KbIndex } from "./lib/kb";
import { announceSignOut, onSignOutElsewhere, openSession, probeSession, type SessionState, signOut, signOutPending, siteHasLogin } from "./lib/session";
import { serverText } from "./lib/server-text";
import { day, LANGS, langName, t, timeAgo, tn } from "./lib/i18n";
import {
  adoptStored, askAfterSignOut, changeSettings, clampFont, dropLists, FONT_MAX, FONT_MIN, loadList, loadSettings, newId, onSettingsChanged, otherLang,
  saveList, type Settings, type SettingsPatch, storedConnectionIds, switchLang,
} from "./lib/settings";
import { forgetPlace, restorePlace, trackPlace } from "./lib/place";
import { sync } from "./lib/sync";
import type { Mark } from "./lib/marks";
import type { Catalog, Connection, PagePayload } from "./lib/types";
import { freshPaths, markAllSeen, nextVisit, type VisitState } from "./lib/visits";
import { textLang } from "./lib/content-lang";
import { type AppCtx, Ctx, type SyncState } from "./ui/ctx";
import { GhostView } from "./ui/GhostView";
import { HomeView } from "./ui/HomeView";
import { Icon } from "./ui/Icon";
import { LoginView } from "./ui/LoginView";
import { MarksView } from "./ui/MarksView";
import { PageView } from "./ui/PageView";
import { QuickSwitcher } from "./ui/QuickSwitcher";
import { go, useRoute } from "./ui/router";
import { SearchView } from "./ui/SearchView";
import { SettingsView } from "./ui/SettingsView";
import { tx } from "./ui/tx";
import { useLanguage } from "./ui/useLanguage";
import { ViewBoundary } from "./ui/ViewBoundary";

// Loaded when opened. The Anthropic SDK comes later still, with the first question (lib/ask.ts).
const AskView = lazy(() => import("./ui/AskView").then((m) => ({ default: m.AskView })));
// Trends and the tool radar parse frontmatter (the YAML library): only when opened.
const InsightsView = lazy(() => import("./ui/InsightsView").then((m) => ({ default: m.InsightsView })));
// The map brings a WebGL renderer and the layout code with it.
const MapView = lazy(() => import("./ui/MapView").then((m) => ({ default: m.MapView })));

const RESYNC_AFTER_MS = 5 * 60_000;
/** How often a site that did not answer is asked again who is signed in. */
const ASK_AGAIN_MS = 10_000;
/** A KB the server does not know (any more) makes the app ask for the list of KBs, at most this often. */
const LIST_AGAIN_MS = 60_000;

export function describeError(error: unknown): string {
  if (error instanceof NetworkError) return t("Can't reach the gateway (offline, or the address is wrong).");
  if (error instanceof ApiError) {
    if (error.code === "login_required") return t("Your login has expired. Please sign in again.");
    if (error.code === "gateway_not_configured") return t("This site isn't connected to a KB gateway yet.");
    if (error.code === "gateway_unreachable") return t("The KB gateway isn't responding (the server or tunnel may be down).");
    if (error.code === "rate_limited") return t("Too many requests. Wait a minute and try again.");
    // The server's own words: why, and that nothing is lost.
    if (error.code === "not_indexed") return t("The server has not read this KB completely yet. Try again later ({why}).", { why: serverText(error.message) });
    if (error.code === "saving_disabled") return t("Not added to the KB: it does not accept saved answers, or your role is read-only.");
    if (error.code === "save_unconfirmed") return t("The storage did not confirm the answer; it may have been saved. You can save it again: the same answer is not stored twice.");
    if (error.status === 401) return t("The token is wrong or has been changed.");
    if (error.status === 403) return t("The gateway rejects this origin (add --allow-origin on the server).");
    if (error.status === 421) return t("The gateway rejects this host name (add --allow-host on the server).");
    if (error.status === 404) return t("This KB isn't on the gateway.");
    return t("Gateway error {status}: {what}", { status: String(error.status), what: serverText(error.message) });
  }
  return serverText(error instanceof Error ? error.message : String(error));
}

export function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const language = useLanguage(settings.lang);
  /** From a view that was left meanwhile (`tell`). */
  const [told, setTold] = useState<ReactNode>("");
  /** The settings this tab works with, at once: a second change does not wait for a render. */
  const held = useRef(settings);
  const update = useCallback((patch: SettingsPatch) => {
    held.current = changeSettings(held.current, patch);
    setSettings(held.current);
  }, []);

  const conn = settings.connections.find((c) => c.id === settings.activeId) ?? settings.connections[0];
  const gateway = useMemo(
    () => (conn ? new Gateway(conn) : null),
    [conn?.id, conn?.url, conn?.token, conn?.kb],
  );

  // The hosting site's own login (the Cloudflare Worker has one; a gateway with only a token does not).
  const [session, setSession] = useState<SessionState>({ mode: "checking" });
  /** What a sign-out could not finish: the site was not reached, or the browser kept the copy. */
  const [unfinished, setUnfinished] = useState({ site: false, copy: false });
  /** Sign-outs so far. What was asked about the session before one is not true after it. */
  const signOffs = useRef(0);
  /** A sign-out is under way, here or in another tab: the site's KBs are not to come back. */
  const signingOff = useRef(false);
  /** The site is being asked who is signed in. */
  const asking = useRef(false);
  const askSession = useCallback(async () => {
    if (asking.current || signingOff.current) return;
    asking.current = true;
    const before = signOffs.current;
    const next = await openSession(held.current.connections.some((c) => c.session));
    asking.current = false;
    if (signOffs.current !== before) return;
    // Only where nothing was known: a sync may have found out meanwhile that the login expired.
    setSession((s) => {
      if (s.mode === "offline" && next.mode === "offline" && s.login === next.login) return s;
      return s.mode === "checking" || s.mode === "offline" ? next : s;
    });
    setUnfinished((u) => ({ ...u, site: signOutPending() }));
  }, []);
  /** The site did not answer yet: asked again with every sync, too. */
  const unasked = useRef(false);
  unasked.current = session.mode === "offline";
  useEffect(() => {
    if (session.mode !== "offline") return;
    const again = () => {
      if (document.visibilityState === "visible") void askSession();
    };
    const id = window.setInterval(again, ASK_AGAIN_MS);
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [session.mode, askSession]);
  useEffect(() => {
    void askSession();
    // Copies whose connection is gone: a clear that failed, or a write that came after it.
    void store.clearLeftovers(storedConnectionIds).catch(() => undefined);
  }, []);

  const [kb, setKb] = useState<KbIndex | null>(null);
  const contents = useRef(new Map<string, PagePayload>());
  const [rev, setRev] = useState(0);
  const [syncState, setSyncState] = useState<SyncState>({ phase: "idle" });
  const activeConn = useRef<string | undefined>(undefined);
  /** The sync under way: one at a time, whatever the connection. */
  const running = useRef<{ connId: string; abort: AbortController; done: Promise<void> } | null>(null);
  /** The connection whose copy has been read into `contents`; syncing before that would download it all again. */
  const loaded = useRef<string | undefined>(undefined);
  const stopSync = useCallback(async (connId?: string) => {
    const run = running.current;
    if (!run || (connId !== undefined && run.connId !== connId)) return;
    run.abort.abort();
    await run.done;
  }, []);
  /** What is wrong with this browser's storage, if anything (see StorageNotice). */
  const [storage, setStorage] = useState<StorageProblem>("");
  /** Set while the device cannot keep this connection's copy: the pages then live in memory. */
  const memory = useRef<store.Disk | null>(null);
  useEffect(() => {
    store.setStorageHandler((kind) => {
      // A newer version of the app is starting in another tab: this one starts over as that version.
      if (kind === "outdated") window.location.reload();
      else setStorage("waiting");
    });
  }, []);
  /** Connections being removed: nothing more is written for them. */
  const leaving = useRef(new Set<string>());
  /** The request for the signed-in person's KBs. Its answer puts connections into the settings. */
  const kbList = useRef<AbortController | null>(null);
  const keep = useCallback((connId: string, write: () => Promise<void>) => {
    if (leaving.current.has(connId)) return;
    write().catch((error) => {
      if (store.isQuotaError(error)) setStorage("full");
    });
  }, []);
  /** Remove everything the device holds for a connection. False when the browser refused. */
  const forget = useCallback(async (connId: string): Promise<boolean> => {
    leaving.current.add(connId);
    await stopSync(connId);
    try {
      await store.clearConnection(connId);
      return true;
    } catch {
      leaving.current.delete(connId);
      return false;
    }
  }, [stopSync]);

  // "New since your last visit": raw sources and system pages do not count as reading.
  const [visit, setVisit] = useState<VisitState | undefined>();
  const touchVisit = useCallback(async (connId: string, catalog: Catalog) => {
    const paths = catalog.pages.filter((p) => p.kind !== "raw" && p.kind !== "meta").map((p) => p.path);
    const prev = await store.loadVisit(connId).catch(() => undefined);
    const next = nextVisit(prev, connId, paths, Date.now());
    keep(connId, () => store.saveVisit(next));
    if (activeConn.current === connId) setVisit(next);
  }, [keep]);
  const markSeen = useCallback(() => {
    setVisit((v) => {
      if (!v) return v;
      const next = markAllSeen(v, Date.now());
      keep(v.connId, () => store.saveVisit(next));
      return next;
    });
  }, [keep]);
  const fresh = useMemo(() => freshPaths(visit), [visit]);

  /** Asks the site again which KBs this person may see, and removes the copy of one that is gone. */
  const [listed, setListed] = useState(0);
  const listedAt = useRef(-Infinity);
  const listAgain = useCallback(() => {
    // Each list is followed by a sync, which may get the same answer again.
    if (performance.now() - listedAt.current < LIST_AGAIN_MS) return;
    listedAt.current = performance.now();
    setListed((n) => n + 1);
  }, []);
  const attachments = useMemo(
    () =>
      conn && gateway
        ? new AttachmentLoader({ gateway, connId: conn.id, kb: conn.kb, mayKeep: () => !memory.current && !leaving.current.has(conn.id), onGone: listAgain })
        : null,
    [conn?.id, conn?.kb, gateway, listAgain],
  );

  const runSync = useCallback(async () => {
    if (unasked.current) void askSession();
    if (!conn || !gateway || running.current || loaded.current !== conn.id) return;
    if (leaving.current.has(conn.id) || (conn.session && signingOff.current)) return;
    const mine = conn.id;
    const abort = new AbortController();
    let finished = () => undefined as void;
    running.current = { connId: mine, abort, done: new Promise((resolve) => (finished = resolve)) };
    setSyncState((s) => ({ ...s, phase: "syncing", progress: undefined, error: undefined, notReady: undefined }));
    try {
      const run = () =>
        sync(gateway, mine, contents.current, {
          signal: abort.signal,
          disk: memory.current ?? undefined,
          onProgress: (progress) => {
            if (!abort.signal.aborted) setSyncState((s) => ({ ...s, phase: "syncing", progress }));
          },
        });
      const result = await run().catch(async (error) => {
        if (abort.signal.aborted || memory.current || !store.isQuotaError(error)) throw error;
        // Pages before pictures: those can be fetched again when somebody looks at them.
        if (await clearFiles().catch(() => 0)) {
          try {
            return await run();
          } catch (again) {
            if (abort.signal.aborted || !store.isQuotaError(again)) throw again;
          }
        }
        // No room left: asking for the same pages again would fail again. Go on in memory, so
        // the KB can be read now, and do not touch the disk until the app is opened again.
        memory.current = store.memoryDisk();
        setStorage("full");
        return run();
      });
      if (abort.signal.aborted) return; // the user switched KB or signed out while this ran
      setKb((prev) => (prev && prev.version === result.catalog.version ? prev : new KbIndex(result.catalog)));
      if (!result.upToDate) setRev((r) => r + 1); // nothing new: nothing to compute again
      void touchVisit(mine, result.catalog);
      setSyncState({ phase: "idle", syncedAt: Date.now() });
      if (!memory.current) void store.askToPersist(result.first);
    } catch (error) {
      if (abort.signal.aborted) return;
      if (error instanceof ApiError && error.code === "login_required") setSession({ mode: "anon" });
      if (error instanceof ApiError && error.code === "unknown_kb") listAgain();
      setSyncState((s) => ({
        ...s,
        phase: error instanceof NetworkError ? "offline" : "error",
        progress: undefined,
        error: describeError(error),
        notReady: error instanceof ApiError && error.code === "not_indexed",
      }));
    } finally {
      running.current = null;
      finished();
    }
  }, [conn, gateway, touchVisit, askSession, listAgain]);

  /** Resolves once the page bodies on this device are in `contents` (local search needs them all). */
  const bodies = useRef<Promise<void>>(Promise.resolve());
  const whenLoaded = useCallback(() => bodies.current, []);

  // On a new connection: show the copy on this device at once, then sync behind it. The
  // catalogue is enough to draw the home view; the bodies of a large KB take much longer.
  useEffect(() => {
    activeConn.current = conn?.id;
    loaded.current = undefined;
    memory.current = null;
    contents.current = new Map();
    setKb(null);
    setVisit(undefined);
    setMarks([]);
    if (!conn) return;
    let cancelled = false;
    let done = () => undefined as void;
    bodies.current = new Promise((resolve) => (done = resolve));
    const mine = contents.current;
    setSyncState({ phase: "loading" });
    (async () => {
      await stopSync(); // the previous connection's, before this one starts its own
      let syncedAt: number | undefined;
      try {
        const stored = await store.loadCatalog(conn.id);
        if (cancelled) return;
        setStorage((s) => (s === "waiting" ? "" : s)); // the other tab let go
        if (stored) {
          syncedAt = stored.syncedAt;
          setKb(new KbIndex(stored.catalog));
          setSyncState({ phase: "loading", syncedAt });
          void touchVisit(conn.id, stored.catalog);
        }
        void store.loadMarks(conn.id).then((list) => !cancelled && setMarks(list), () => undefined);
        // A page opened meanwhile was read on its own and may be newer: it stays.
        for (const p of await store.loadPages(conn.id)) if (!mine.has(p.path)) mine.set(p.path, p);
        if (!cancelled) setStorage("");
      } catch {
        // No storage here (a private window, a damaged database): read online, keep nothing.
        memory.current = store.memoryDisk();
        if (!cancelled) setStorage("closed");
      }
      if (cancelled) return;
      loaded.current = conn.id;
      done();
      setSyncState({ phase: "idle", syncedAt });
      setRev((r) => r + 1);
      await runSync();
    })();
    return () => {
      cancelled = true;
      done();
      void stopSync();
    };
    // `conn` by id and `gateway`: other settings do not restart the KB.
  }, [conn?.id, gateway]);

  // Signed in to the site: its KBs are the connections. Nobody types an address or a token.
  const [sessionError, setSessionError] = useState("");
  useEffect(() => {
    if (session.mode !== "user") return;
    const abort = new AbortController();
    kbList.current = abort;
    setSessionError("");
    new Gateway({ id: "", label: "", url: "", token: "", kb: "" }).allKbs().then(
      (all) => {
        if (abort.signal.aborted) return;
        let gone: Connection[] = [];
        update((now) => {
          const next = reconcile(now.connections, all, newId);
          gone = next.gone;
          if (!gone.length && next.connections.length === now.connections.length) return {};
          const kept = next.connections.some((c) => c.id === now.activeId);
          return kept ? { connections: next.connections } : { connections: next.connections, activeId: next.connections[0]?.id ?? "" };
        });
        // A KB this person may no longer see goes, with its copy on the device.
        for (const c of gone) void forget(c.id);
        if (gone.length) dropLists(held.current.connections.map((c) => c.id));
        void runSync();
      },
      (error) => !abort.signal.aborted && setSessionError(describeError(error)),
    );
    return () => {
      abort.abort();
      if (kbList.current === abort) kbList.current = null;
    };
  }, [session.mode, listed]);

  const [signingOut, setSigningOut] = useState(false);
  const beginSignOff = useCallback(() => {
    signingOff.current = true;
    signOffs.current += 1;
    kbList.current?.abort();
    kbList.current = null;
    go("#/");
    forgetPlace();
  }, []);
  /**
   * A signed-out device keeps nothing of the person: the copies (left to the caller: the
   * connections are returned), the lists of what they read, their Ask key and where it went,
   * the last address.
   */
  const dropPerson = useCallback((): Connection[] => {
    beginSignOff();
    const gone = held.current.connections.filter((c) => c.session);
    for (const c of gone) leaving.current.add(c.id);
    update((now) => {
      const rest = now.connections.filter((c) => !c.session);
      return { connections: rest, activeId: rest[0]?.id ?? "", ask: askAfterSignOut(now.ask) };
    });
    dropLists(held.current.connections.map((c) => c.id));
    return gone;
  }, [beginSignOff, update]);
  /** The end of a sign-out: a connection that came back meanwhile (another tab's write) goes too. */
  const dropReturned = useCallback(async (): Promise<boolean> => {
    update({}); // what is stored now, whether or not this tab was told of it yet
    if (!held.current.connections.some((c) => c.session)) return true;
    return !(await Promise.all(dropPerson().map((c) => forget(c.id)))).includes(false);
  }, [dropPerson, forget, update]);

  const logout = useCallback(async () => {
    announceSignOut();
    // Before the site is asked, so closing the tab now leaves nothing.
    const gone = dropPerson();
    setSigningOut(true);
    const [site, ...copies] = await Promise.all([signOut(), ...gone.map((c) => forget(c.id))]);
    const rest = await dropReturned();
    setUnfinished({ site: !site, copy: copies.includes(false) || !rest });
    setSession({ mode: "anon" });
    setSigningOut(false);
    signingOff.current = false;
  }, [dropPerson, dropReturned, forget]);

  /**
   * The site's KBs went in another tab: ask the site again who is signed in. `announced`: that
   * tab said it was a sign-out. Without it the person may only have lost their last KB, and
   * their Ask key is not this tab's to remove.
   */
  const followSignOut = useCallback(async (announced: boolean) => {
    // A tab that slept hears of it late: once it is settled, someone may have signed in again,
    // and what is stored now is theirs unless the site says that nobody is.
    const now = announced && signOutPending();
    if (!now) beginSignOff();
    const gone = now ? dropPerson() : [];
    setSession({ mode: "checking" });
    const [next, ...copies] = await Promise.all([openSession(true), ...gone.map((c) => forget(c.id))]);
    const over = announced && (next.mode === "anon" || (now && next.mode !== "user"));
    const rest = !over || (await dropReturned());
    setUnfinished({ site: signOutPending(), copy: copies.includes(false) || !rest });
    setSession(next);
    signingOff.current = false;
  }, [beginSignOff, dropPerson, dropReturned, forget]);

  const retrySignOut = useCallback(async () => {
    const done = !signOutPending() || (await signOut());
    setUnfinished((u) => ({ ...u, site: !done }));
  }, []);
  useEffect(() => {
    if (!unfinished.site) return;
    const retry = () => {
      if (document.visibilityState === "visible") void retrySignOut();
    };
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [unfinished.site, retrySignOut]);

  // Another tab changed the settings: follow it. Signed out there means signed out here too.
  useEffect(() => onSettingsChanged(() => {
    const before = held.current.connections.filter((c) => c.session);
    held.current = adoptStored(held.current);
    setSettings(held.current);
    const gone = before.filter((c) => !held.current.connections.some((k) => k.id === c.id));
    for (const c of gone) void forget(c.id);
    if (gone.length && !signingOff.current && !held.current.connections.some((c) => c.session)) void followSignOut(false);
  }), [forget, followSignOut]);
  // Said on its own as well: a tab still waiting for its KBs, or for the site to say who is
  // signed in, has no connection to miss.
  useEffect(() => onSignOutElsewhere(() => {
    if (!signingOff.current && (asking.current || kbList.current || held.current.connections.some((c) => c.session))) void followSignOut(true);
  }), [followSignOut]);

  // Catch up when the device comes back online or the app returns to the foreground.
  useEffect(() => {
    const maybe = () => {
      if (document.visibilityState !== "visible") {
        // Leaving: the visit ends now, not at the last sync.
        setVisit((v) => {
          if (!v) return v;
          const next = { ...v, lastActive: Date.now() };
          keep(v.connId, () => store.saveVisit(next));
          return next;
        });
        return;
      }
      if (Date.now() - (syncState.syncedAt ?? 0) > RESYNC_AFTER_MS) void runSync();
    };
    const online = () => void runSync();
    document.addEventListener("visibilitychange", maybe);
    window.addEventListener("online", online);
    return () => {
      document.removeEventListener("visibilitychange", maybe);
      window.removeEventListener("online", online);
    };
  }, [runSync, syncState.syncedAt, keep]);

  const ensurePage = useCallback(
    async (path: string) => {
      const pages = contents.current; // this KB's, whatever is open when the answer comes
      const held = pages.get(path);
      if (held) return held.content;
      if (!gateway || !conn) return undefined;
      // While the bodies are still being read, this one may be on the device already.
      const kept = loaded.current === conn.id ? undefined : await store.loadPage(conn.id, path).catch(() => undefined);
      if (kept) {
        pages.set(path, kept);
        setRev((r) => r + 1);
        return kept.content;
      }
      const page = await gateway.page(path);
      pages.set(path, page);
      keep(conn.id, () => store.savePages(conn.id, [page]));
      setRev((r) => r + 1);
      return page.content;
    },
    [gateway, conn, keep],
  );

  const [marks, setMarks] = useState<Mark[]>([]);
  const putMark = useCallback((mark: Mark) => {
    setMarks((list) => [...list.filter((m) => m.id !== mark.id), mark]);
    keep(mark.connId, () => store.saveMark(mark));
  }, [keep]);
  const removeMark = useCallback((id: string) => {
    setMarks((list) => list.filter((m) => m.id !== id));
    void store.deleteMark(id).catch(() => undefined);
  }, []);

  const [starred, setStarred] = useState<string[]>([]);
  const [recents, setRecents] = useState<string[]>([]);
  useEffect(() => {
    setStarred(conn ? loadList("starred", conn.id) : []);
    setRecents(conn ? loadList("recents", conn.id) : []);
  }, [conn?.id]);
  const toggleStar = useCallback(
    (path: string) => {
      if (!conn) return;
      setStarred((list) => {
        const next = list.includes(path) ? list.filter((p) => p !== path) : [path, ...list];
        saveList("starred", conn.id, next);
        return next;
      });
    },
    [conn],
  );
  const noteOpened = useCallback(
    (path: string) => {
      if (!conn) return;
      setRecents((list) => {
        if (list[0] === path) return list;
        const next = [path, ...list.filter((p) => p !== path)].slice(0, 30);
        saveList("recents", conn.id, next);
        return next;
      });
    },
    [conn],
  );

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", settings.theme);
    const size = clampFont(settings.fontSize);
    root.style.setProperty("--reading-size", `${size}px`);
    root.style.setProperty("--ui-scale", String(size / 17));
    // The browser's own bars take the page colour.
    const bg = getComputedStyle(root).getPropertyValue("--bg").trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg);
  }, [settings.theme, settings.fontSize]);

  const [switcher, setSwitcher] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setSwitcher(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const route = useRoute();
  // A new view starts at the top; a reload goes back to where the reader was.
  const firstView = useRef(true);
  /** The view has been drawn with the page bodies: rows have their previews, and their final height. */
  const drawn = useRef(false);
  useEffect(() => {
    drawn.current = !conn || loaded.current === conn.id;
  });
  useEffect(() => {
    if (firstView.current) {
      firstView.current = false;
      if (restorePlace(() => drawn.current)) return;
    }
    window.scrollTo(0, 0);
  }, [route.name, route.param]);
  useEffect(() => {
    // The app restores the place itself, once its content is drawn
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    return trackPlace();
  }, []);

  const ctx: AppCtx = {
    settings, update, conn, gateway, kb, contents: contents.current, rev,
    sync: syncState, syncNow: () => void runSync(), ensurePage, whenLoaded, attachments,
    starred, toggleStar, recents, noteOpened, openSwitcher: () => setSwitcher(true),
    session, logout: () => void logout(), forget, tell: setTold,
    fresh, freshSince: visit?.baselineAt ?? 0, markSeen,
    marks, putMark, removeMark,
  };

  // The site has a login and nobody is signed in. With no copy on the device there is
  // nothing to show but the form; with one, reading goes on and a banner offers to sign in.
  const needLogin = session.mode === "anon" && (!conn || route.name === "login");
  const signOutNotice = session.mode === "anon" && <SignOutNotice unfinished={unfinished} onRetry={() => void retrySignOut()} />;
  const languageNotice = language.failed && (
    <p className="notice" role="status">
      {t("{language} could not be loaded, so the interface language has not changed. It is tried again when you are back online. If the app has just been updated, it has to be reloaded.", { language: langName(settings.lang) })}{" "}
      <button className="link-btn" aria-disabled={language.trying} onClick={() => language.trying || language.retry()}>{language.trying ? t("Trying again…") : t("Try again now")}</button>{" · "}
      <button className="link-btn" onClick={() => window.location.reload()}>{t("Reload")}</button>
    </p>
  );
  if (signingOut) return <div className="waiting"><p className="muted">{t("Signing out…")}</p></div>;
  if (session.mode === "checking" || needLogin) {
    return session.mode === "checking" ? (
      <div className="waiting"><p className="muted">{t("Loading…")}</p></div>
    ) : (
      <LoginView
        expired={!!conn}
        notice={<>{languageNotice}{signOutNotice}</>}
        onSignedIn={(user) => {
          setSession({ mode: "user", user });
          setUnfinished({ site: false, copy: false });
          setTold("");
          // The role (several-user gateways) comes from /auth/me.
          const before = signOffs.current;
          void probeSession().then((s) => s.mode === "user" && signOffs.current === before && setSession(s));
          go("#/");
        }}
      />
    );
  }

  // On a narrow phone some languages have only a short word for it in the menu.
  const askAi = t("Ask AI");
  const askShort = t("Ask AI##menu");
  const askLabel = askShort === askAi ? undefined : askAi;
  let view: JSX.Element;
  if (session.mode === "user" && !conn) {
    view = (
      <div className="waiting">
        <h2>{sessionError ? t("Couldn't load the KB") : t("Fetching the KB list…")}</h2>
        {sessionError && <p>{sessionError}</p>}
        {sessionError && <button className="btn" onClick={() => window.location.reload()}>{t("Try again")}</button>}
        <p><button className="link-btn" onClick={() => void logout()}>{t("Sign out")}</button></p>
      </div>
    );
  } else if (!conn && session.mode === "offline" && route.name !== "settings" && siteHasLogin(session, settings.connections) !== false) {
    view = (
      <div className="waiting" role="status">
        <h2>{t("This site can't be reached right now")}</h2>
        <p>{t("It is not known yet whether to sign in. It is tried again by itself; there is no need to reload.")}</p>
        <p><button className="btn" onClick={() => void askSession()}>{t("Try again now")}</button></p>
        <p className="muted small"><a href="#/settings">{t("KBs on a gateway at another address? Add it in Settings")}</a></p>
      </div>
    );
  } else if (!conn || route.name === "settings") view = <SettingsView />;
  else if (!kb) view = <Waiting state={syncState} onSync={() => void runSync()} />;
  else if (route.name === "page") view = <PageView path={route.param} mark={route.query.get("mark")} />;
  else if (route.name === "search") view = <SearchView initial={route.query.get("q") ?? ""} />;
  else if (route.name === "ask") view = <AskView key={route.query.get("q") ?? ""} initial={route.query.get("q") ?? ""} />;
  else if (route.name === "map") view = <MapView query={route.query} />;
  else if (route.name === "ghost") view = <GhostView name={route.param} />;
  else if (route.name === "marks") view = <MarksView />;
  else if (route.name === "insights") view = <InsightsView query={route.query} />;
  else view = <HomeView tag={route.name === "tag" ? route.param : ""} initialTab={route.name === "home" ? route.query.get("tab") : null} />;

  const tab = route.name === "page" || route.name === "tag" || route.name === "ghost" || route.name === "marks" ? "home" : route.name;
  return (
    <Ctx.Provider value={ctx}>
      {/* Keyed by language: switching remounts the views, so every label is drawn again. */}
      <div className="shell" key={language.key}>
        <nav className="nav" aria-label={t("Main menu")}>
          <a className="brand" href="#/">
            <img src="./icon.svg" alt="" width="26" height="26" />
            <span>agent2reader</span>
          </a>
          {settings.connections.length > 1 && (
            <select
              className="kb-switch"
              aria-label={t("Switch KB")}
              value={conn?.id ?? ""}
              lang={textLang(conn?.label ?? "")}
              onChange={(e) => {
                update({ activeId: e.target.value });
                go("#/");
              }}
            >
              {settings.connections.map((c) => (
                <option key={c.id} value={c.id} lang={textLang(c.label)}>{c.label}</option>
              ))}
            </select>
          )}
          <div className="nav-links">
            <a href="#/" className={tab === "home" ? "on" : ""}><Icon name="home" /><span>{t("Home")}</span></a>
            <a href="#/map" className={tab === "map" ? "on" : ""}><Icon name="map" /><span>{t("Map")}</span></a>
            <a href="#/insights" className={tab === "insights" ? "on" : ""}><Icon name="trend" /><span>{t("Insights")}</span></a>
            <a href="#/search" className={tab === "search" ? "on" : ""}><Icon name="search" /><span>{t("Search")}</span></a>
            <a href="#/ask" className={tab === "ask" ? "on" : ""} aria-label={askLabel} title={askLabel}><Icon name="spark" /><span>{askShort}</span></a>
            <a href="#/settings" className={tab === "settings" ? "on" : ""}><Icon name="gear" /><span>{t("Settings")}</span></a>
          </div>
          {conn && (
            <button className="jump" onClick={() => setSwitcher(true)}>
              <Icon name="search" /><span>{t("Go to page…")}</span><kbd>{t("Ctrl K")}</kbd>
            </button>
          )}
          <Tools settings={settings} update={update} />
          {conn && <SyncBadge state={syncState} onSync={() => void runSync()} />}
          <p className="app-version" title={__APP_BUILT__ ? t("Built {date}", { date: day(__APP_BUILT__) }) : undefined}>
            agent2reader v{__APP_VERSION__}{__APP_COMMIT__ ? ` · ${__APP_COMMIT__}` : ""}
          </p>
        </nav>
        <main className={route.name === "map" && kb ? "main full" : "main"}>
          {conn && (
            <div className="phone-bar">
              {settings.connections.length > 1 ? (
                <select aria-label={t("Switch KB")} value={conn.id} lang={textLang(conn.label)} onChange={(e) => { update({ activeId: e.target.value }); go("#/"); }}>
                  {settings.connections.map((c) => <option key={c.id} value={c.id} lang={textLang(c.label)}>{c.label}</option>)}
                </select>
              ) : <strong lang={textLang(conn.label)}>{conn.label}</strong>}
              <SyncBadge state={syncState} onSync={() => void runSync()} />
              <Tools settings={settings} update={update} />
            </div>
          )}
          {languageNotice}
          {signOutNotice}
          {told && (
            <p className="notice" role="status">
              {told} <button className="link-btn" onClick={() => setTold("")}>{t("OK")}</button>
            </p>
          )}
          <StorageNotice problem={storage} />
          {session.mode === "anon" && conn?.session && (
            <p className="notice">
              {tx("Your login has expired; you are viewing the copy on this device. <a>Sign in again</a> to sync.", { a: (text) => <a href="#/login">{text}</a> })}
            </p>
          )}
          <ViewBoundary view={`${route.name}/${route.param}?${route.query}`}>
            <Suspense fallback={<p className="muted">{t("Loading…")}</p>}>{view}</Suspense>
          </ViewBoundary>
        </main>
        {switcher && kb && <QuickSwitcher onClose={() => setSwitcher(false)} />}
      </div>
    </Ctx.Provider>
  );
}

type StorageProblem = "" | "closed" | "full" | "waiting";

/** Why this device does not keep a copy, and what that means for the reader. */
function StorageNotice({ problem }: { problem: StorageProblem }) {
  if (!problem) return null;
  const words: Record<Exclude<StorageProblem, "">, string> = {
    closed: t(
      "This browser's storage can't be opened (a private window, for example). You can read while online, but the copy, highlights and notes are not kept.",
    ),
    full: t(
      "This device has no storage space left, so the copy of the KB is incomplete. Everything can be read while online, but not offline, and new highlights may be lost. Free some space, then reload this page.",
    ),
    waiting: t(
      "Another tab still has an older version of agent2reader open. Close it and this one continues.",
    ),
  };
  return <p className="notice error" role="status">{words[problem]}</p>;
}

/** After a sign-out that did not go all the way: said plainly, because the next person here may be someone else. */
function SignOutNotice({ unfinished, onRetry }: { unfinished: { site: boolean; copy: boolean }; onRetry: () => void }) {
  return (
    <>
      {unfinished.site && (
        <p className="notice error" role="alert">
          {t(
            "Sign-out is not finished: the site could not be reached, so this browser may still be signed in there. It is tried again when you are back online or next open the app. On a shared computer, wait until it succeeds before you leave.",
          )}{" "}
          <button className="link-btn" onClick={onRetry}>{t("Try again now")}</button>
        </p>
      )}
      {unfinished.copy && (
        <p className="notice error" role="alert">
          {t(
            "The browser did not let the copy on this device be deleted. It is tried again when the app next opens; on a shared computer, clear this site's data in the browser's settings.",
          )}
        </p>
      )}
    </>
  );
}

/** Text size and light/dark, reachable from every screen. */
function Tools({ settings, update }: { settings: Settings; update: (patch: SettingsPatch) => void }) {
  const dark =
    settings.theme === "dark" ||
    (settings.theme === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const other = otherLang(settings);
  const say = other ? t("Switch to {language}", { language: langName(other) }) : t("Language");
  return (
    <div className="tools">
      <button
        onClick={() => update((s) => ({ fontSize: clampFont(s.fontSize - 1) }))}
        disabled={settings.fontSize <= FONT_MIN}
        aria-label={t("Smaller text")} title={t("Smaller text")}
      >A−</button>
      <button
        className="big"
        onClick={() => update((s) => ({ fontSize: clampFont(s.fontSize + 1) }))}
        disabled={settings.fontSize >= FONT_MAX}
        aria-label={t("Larger text")} title={t("Larger text (now {size}px)", { size: settings.fontSize })}
      >A+</button>
      <span className="spacer" />
      <button
        className="theme-toggle"
        onClick={() => update({ theme: dark ? "light" : "dark" })}
        aria-label={dark ? t("Light mode") : t("Dark mode")} title={dark ? t("Light mode") : t("Dark mode")}
      ><Icon name={dark ? "sun" : "moon"} /></button>
      <button
        className="lang-toggle"
        onClick={() => (other ? update((s) => switchLang(s, other)) : go("#/settings"))}
        aria-label={say} title={say}
      >{LANGS.find((l) => l.id === (other ?? settings.lang))!.short}</button>
    </div>
  );
}

function SyncBadge({ state, onSync }: { state: SyncState; onSync: () => void }) {
  let text = t("Not synced");
  if (state.phase === "loading") text = t("Reading local data…");
  else if (state.phase === "syncing") {
    const p = state.progress;
    text = p && p.total ? t("Syncing {done}/{total}", { done: p.done, total: p.total }) : t("Checking for updates…");
  } else if (state.phase === "offline") text = t("Offline: using the local copy");
  else if (state.phase === "error") text = t("Sync failed");
  else if (state.syncedAt) text = t("Synced {ago}", { ago: timeAgo(state.syncedAt) });
  return (
    <button
      className={`sync sync-${state.phase}`}
      onClick={onSync}
      disabled={state.phase === "syncing" || state.phase === "loading"}
      title={state.error ?? t("Tap to sync now")}
    >
      <Icon name="refresh" />
      <span>{text}</span>
    </button>
  );
}

function Waiting({ state, onSync }: { state: SyncState; onSync: () => void }) {
  const p = state.progress;
  return (
    <div className="waiting">
      {state.phase === "error" && state.notReady ? (
        <>
          <h2>{t("The server is not ready with this KB yet")}</h2>
          <p>{state.error}</p>
          <button className="btn" onClick={onSync}>{t("Try again")}</button>
        </>
      ) : state.phase === "error" || state.phase === "offline" ? (
        <>
          <h2>{t("Couldn't load the KB")}</h2>
          <p>{state.error}</p>
          <p>{t("This device has no copy of this KB yet. Connect to the gateway for the first sync.")}</p>
          <a className="btn" href="#/settings">{t("Check connection settings")}</a>
        </>
      ) : (
        <>
          <h2>{t("First sync in progress…")}</h2>
          <p>{p && p.total ? tn(p.total, "Downloaded {done} / {n} page", "Downloaded {done} / {n} pages", { done: p.done }) : t("Fetching the catalogue…")}</p>
          {p && p.total > 0 && <progress value={p.done} max={p.total} />}
        </>
      )}
    </div>
  );
}
