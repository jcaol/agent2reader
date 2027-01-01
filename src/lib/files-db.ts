import { type DBSchema, type IDBPDatabase, openDB } from "idb";
import { databaseNames } from "./legacy";

/**
 * Pictures and other files this device has shown, so that they are there without a connection.
 *
 * In a database of their own, not beside the pages: a new store there means a new version of that
 * database, which an app from before it cannot open any more, and one that is open in another tab
 * stands in its way. Whatever clears a connection's pages clears these (db.ts).
 */
export interface StoredFile {
  /** Connection and key. */
  id: string;
  connId: string;
  etag: string;
  type: string;
  size: number;
  /** When it was last shown: the ones shown longest ago go first. */
  used: number;
  /** When the server last said that it is still this. */
  checked: number;
}

interface Schema extends DBSchema {
  files: { key: string; value: StoredFile; indexes: { byConn: string } };
  /** Apart, so that adding up the sizes does not read them all. */
  bytes: { key: string; value: ArrayBuffer };
}

/** All of them together, over every KB. */
export const MAX_KEPT_BYTES = 200_000_000;

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

function db(): Promise<IDBPDatabase<Schema>> {
  if (dbPromise) return dbPromise;
  const forget = () => {
    if (dbPromise === opening) dbPromise = null;
  };
  const opening = databaseNames().then(({ files }) => openDB<Schema>(files, 1, {
    upgrade(d) {
      d.createObjectStore("files", { keyPath: "id" }).createIndex("byConn", "connId");
      d.createObjectStore("bytes");
    },
    blocking: () => {
      forget();
      void opening.then((d) => d.close(), () => undefined);
    },
    terminated: forget,
  }));
  dbPromise = opening;
  opening.catch(forget);
  return opening;
}

const idOf = (connId: string, key: string) => `${connId}\n${key}`;

export async function loadFile(connId: string, key: string): Promise<(StoredFile & { bytes: ArrayBuffer }) | undefined> {
  const tx = (await db()).transaction(["files", "bytes"]);
  const id = idOf(connId, key);
  const [file, bytes] = await Promise.all([tx.objectStore("files").get(id), tx.objectStore("bytes").get(id)]);
  return file && bytes && { ...file, bytes };
}

/** `may` is asked once the database is open: the connection may have been removed while that took its time. */
export async function saveFile(connId: string, key: string, file: { etag: string; type: string; bytes: ArrayBuffer }, may: () => boolean, max = MAX_KEPT_BYTES): Promise<void> {
  const d = await db();
  if (!may() || file.bytes.byteLength > max) return;
  const tx = d.transaction(["files", "bytes"], "readwrite");
  const files = tx.objectStore("files");
  const bytes = tx.objectStore("bytes");
  const id = idOf(connId, key);
  const now = Date.now();
  try {
    const held = (await files.getAll()).filter((f) => f.id !== id).sort((a, b) => a.used - b.used);
    let total = held.reduce((n, f) => n + f.size, file.bytes.byteLength);
    const work: Promise<unknown>[] = [];
    for (const f of held) {
      if (total <= max) break;
      total -= f.size;
      work.push(files.delete(f.id), bytes.delete(f.id));
    }
    work.push(files.put({ id, connId, etag: file.etag, type: file.type, size: file.bytes.byteLength, used: now, checked: now }), bytes.put(file.bytes, id), tx.done);
    await Promise.all(work);
  } catch (error) {
    throw tx.error ?? error;
  }
}

/** It was shown again; `checked` when the server has just confirmed it. */
export async function touchFile(connId: string, key: string, checked: boolean): Promise<void> {
  const tx = (await db()).transaction("files", "readwrite");
  const file = await tx.store.get(idOf(connId, key));
  // Gone meanwhile (a sign-out): it does not come back.
  if (file) await tx.store.put({ ...file, used: Date.now(), ...(checked ? { checked: Date.now() } : {}) });
  await tx.done;
}

export async function dropFile(connId: string, key: string): Promise<void> {
  const tx = (await db()).transaction(["files", "bytes"], "readwrite");
  const id = idOf(connId, key);
  await Promise.all([tx.objectStore("files").delete(id), tx.objectStore("bytes").delete(id), tx.done]);
}

/** Remove a connection's files, or all of them. Returns how many there were. */
export async function clearFiles(connId?: string): Promise<number> {
  const tx = (await db()).transaction(["files", "bytes"], "readwrite");
  const files = tx.objectStore("files");
  const ids = connId === undefined ? await files.getAllKeys() : await files.index("byConn").getAllKeys(connId);
  await Promise.all([...ids.flatMap((id) => [files.delete(id), tx.objectStore("bytes").delete(id)]), tx.done]);
  return ids.length;
}

/** The connections that have files here. */
export async function fileOwners(): Promise<Set<string>> {
  return new Set((await (await db()).getAll("files")).map((f) => f.connId));
}
