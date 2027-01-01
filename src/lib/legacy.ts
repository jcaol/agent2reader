/**
 * What the app calls its data in the browser, and how data under its earlier name gets there.
 *
 * Before its first public release this app was called kb-reader, and stored everything under that
 * name. A device that used it then has settings (with tokens and an API key), stars, highlights
 * and notes there. In the app, only this file knows that name.
 *
 * - localStorage and sessionStorage are renamed once, by `moveIn`, before anything reads them.
 * - The databases cannot be renamed, only copied. A device that has the earlier ones keeps them: no
 *   copy that can stop half-way or find no room, where highlights are that exist nowhere else.
 *
 * A page works under one name from start to end. It is the earlier one while a version of that
 * time can still start on this device (`earlierShell`), or when there is no room to rename: then
 * nothing is changed, and the next start tries again.
 */
const NAME = "agent2reader";
const EARLIER = "kb-reader";

const SETTINGS = "settings.v1";
const LIST = /^(starred|recents)\.(.+)$/;
const SHELL_WAIT_MS = 1000;

let earlier = false;

/** The storage key for `name`. Ask for it at every use: it is not known before `moveIn` is done. */
export const keyOf = (name: string): string => `${earlier ? EARLIER : NAME}.${name}`;

/** This page shares its data with versions of the earlier name: what it stores has to be readable for them. */
export const shared = (): boolean => earlier;

/** What is stored under the earlier name, without that name. */
const leftIn = (storage: Storage): string[] =>
  Object.keys(storage).filter((key) => key.startsWith(`${EARLIER}.`)).map((key) => key.slice(EARLIER.length + 1));

/** Rename what an earlier version stored. Never fails: what cannot be renamed is used as it is. */
export async function moveIn(): Promise<void> {
  earlier = false;
  let moved = false;
  try {
    moved = localStorage.getItem(`${NAME}.${SETTINGS}`) !== null;
    if (leftIn(localStorage).length) {
      if (!moved && (await earlierShell())) {
        earlier = true;
        return;
      }
      moveKeys();
    }
  } catch {
    // No room for the copy, or a storage that cannot be read. Once the settings are under the new
    // name they are the ones in use, and only what an old tab wrote since waits for another start.
    earlier = !moved;
  }
  if (earlier) return;
  try {
    // This tab's scroll position. Not worth keeping the earlier name for.
    for (const name of leftIn(sessionStorage)) {
      const value = sessionStorage.getItem(`${EARLIER}.${name}`)!;
      sessionStorage.removeItem(`${EARLIER}.${name}`);
      if (sessionStorage.getItem(`${NAME}.${name}`) === null) sessionStorage.setItem(`${NAME}.${name}`, value);
    }
  } catch {
    // the page opens at the top
  }
}

/**
 * Whether the browser still holds an app shell of the earlier name: without a connection it would
 * start that version, which finds its data under that name only. The new service worker takes it
 * away once its own shell is complete (public/sw.js). No answer counts as yes.
 */
async function earlierShell(): Promise<boolean> {
  if (!("caches" in globalThis)) return false; // no HTTPS: nothing starts without a connection
  const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), SHELL_WAIT_MS));
  const names = await Promise.race([caches.keys().catch(() => null), late]);
  return names === null || names.some((name) => name.startsWith(`${EARLIER}-`));
}

/**
 * Copy everything, then remove the earlier keys. Stopped in between, the next start does it again:
 * the settings are copied last, so where they are, all the rest is too. Throws when something does
 * not fit, with everything as it was.
 */
function moveKeys(): void {
  const names = leftIn(localStorage).sort((a, b) => Number(a === SETTINGS) - Number(b === SETTINGS));
  const old = new Map(names.map((name) => [name, localStorage.getItem(`${EARLIER}.${name}`)!]));
  const settled = localStorage.getItem(`${NAME}.${SETTINGS}`);
  const settings = settled === null ? null : withTheirs(settled, old.get(SETTINGS));
  const mine = settings === null ? undefined : connectionsIn(settings);
  const theirs = connectionsIn(old.get(SETTINGS));
  /** Whose list this is now. The other may have given the same KB an id of its own. */
  const ownerNow = (id: string) => (!mine || mine.some((c) => c.id === id) ? id : mine.find((c) => same(c, theirs?.find((t) => t.id === id)))?.id);
  const before = new Map<string, string | null>();
  try {
    for (const [name, value] of old) {
      const list = LIST.exec(name);
      const owner = list && ownerNow(list[2]);
      // Nobody's: someone signed out since, and what they read does not come back.
      if (list && !owner) continue;
      const key = list ? `${NAME}.${list[1]}.${owner}` : `${NAME}.${name}`;
      const held = localStorage.getItem(key);
      const next = name === SETTINGS ? (settings ?? value) : held === null ? value : both(name, held, value);
      if (next === held) continue;
      if (!before.has(key)) before.set(key, held);
      localStorage.setItem(key, next);
      if (localStorage.getItem(key) !== next) throw new Error("not stored");
    }
  } catch (error) {
    for (const [key, held] of before) {
      if (held === null) localStorage.removeItem(key);
      else localStorage.setItem(key, held);
    }
    throw error;
  }
  for (const name of names) localStorage.removeItem(`${EARLIER}.${name}`);
}

/**
 * Something is under both names when a version of the earlier name ran after the move: a tab that
 * was still open, or that version installed again. What this version has is newer and stays, with
 * the stars and pages only the other has added, and a sign-out the other could not finish.
 */
function both(name: string, held: string, theirs: string): string {
  if (name === "signout-pending") return theirs === "1" ? theirs : held;
  if (!LIST.test(name)) return held;
  const [mine, added] = [read(held), read(theirs)];
  if (!Array.isArray(added)) return held;
  return JSON.stringify([...new Set([...(Array.isArray(mine) ? mine : []), ...added])]);
}

interface StoredConnection {
  id: string;
  url?: string;
  kb?: string;
  session?: boolean;
}

/** The same KB, whatever its id. */
const same = (a: StoredConnection, b: StoredConnection | undefined): boolean => !!b && a.url === b.url && a.kb === b.kb && !a.session === !b.session;

/** The settings of this version, with the gateways somebody added in the other. The site's own KBs come from the site. */
function withTheirs(held: string, theirs: string | undefined): string {
  const mine = connectionsIn(held);
  const added = connectionsIn(theirs)?.filter((c) => !c.session && !mine?.some((m) => m.id === c.id || same(m, c)));
  return mine && added?.length ? JSON.stringify({ ...(read(held) as object), connections: [...mine, ...added] }) : held;
}

function connectionsIn(settings: string | undefined): StoredConnection[] | undefined {
  const list = (read(settings) as { connections?: unknown } | null)?.connections;
  return Array.isArray(list) ? list : undefined;
}

function read(json: string | undefined): unknown {
  try {
    return JSON.parse(json ?? "null");
  } catch {
    return null;
  }
}

export interface Databases {
  /** Pages, highlights and notes (db.ts). */
  main: string;
  /** Pictures and other files (files-db.ts). */
  files: string;
  /** Of the main one. */
  version: number;
}

/**
 * 4 holds the same as 3. Opening it makes every tab that has 3 let go and start over as this
 * version (`blocking` in db.ts), and keeps a version of the earlier name out from then on: it would
 * not find its settings, and clear the highlights of connections it does not know.
 */
const VERSION = 4;
const EARLIER_VERSION = 3;

let databases: Promise<Databases> | null = null;

/** The databases of this device. */
export function databaseNames(): Promise<Databases> {
  if (databases) return databases;
  const asked = choose();
  databases = asked;
  // Not known is not "there are none": the next use asks again.
  asked.catch(() => {
    if (databases === asked) databases = null;
  });
  return asked;
}

async function choose(): Promise<Databases> {
  const named = (name: string, version: number) => ({ main: name, files: `${name}-files`, version });
  const held = await versionOf(EARLIER);
  if (earlier) return named(EARLIER, Math.max(held, EARLIER_VERSION));
  // Both: an earlier version ran where this one had started first. Its database is left alone.
  return named(held && !(await versionOf(NAME)) ? EARLIER : NAME, VERSION);
}

/**
 * The version of a database, 0 when there is none. By opening it: `indexedDB.databases()` is not in
 * every browser. One that does not exist would be made by that, so it is called off.
 */
function versionOf(name: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    let none = false;
    request.onupgradeneeded = () => {
      none = true;
      request.transaction!.abort();
    };
    request.onsuccess = () => {
      const { version, objectStoreNames } = request.result;
      request.result.close();
      resolve(objectStoreNames.length ? version : 0);
    };
    request.onerror = (event) => {
      event.preventDefault(); // expected, or said by the caller: nothing for the browser to report
      if (none) resolve(0);
      else reject(request.error);
    };
  });
}
