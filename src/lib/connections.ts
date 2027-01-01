import type { Connection, KbInfo } from "./types";

/**
 * The signed-in person's connections, brought in line with what the site says they may see.
 *
 * `all` must be the full list (`Gateway.allKbs`), not only the KBs that can be read now: a KB
 * whose storage has a bad moment is listed with `available: false`, and taking that for "no
 * longer allowed" would delete the copy on this device and the reader's highlights with it.
 * Only a KB that is absent from the list is gone.
 */
export function reconcile(
  connections: Connection[],
  all: Pick<KbInfo, "name" | "available">[],
  newId: () => string,
): { connections: Connection[]; gone: Connection[] } {
  const have = new Set(connections.filter((c) => c.session).map((c) => c.kb));
  const allowed = new Set(all.map((k) => k.name));
  const gone = connections.filter((c) => c.session && !allowed.has(c.kb));
  // KBs that can be read come first, so a new device opens on one of them.
  const added = all
    .filter((k) => !have.has(k.name))
    .sort((a, b) => Number(a.available === false) - Number(b.available === false))
    .map((k): Connection => ({ id: newId(), label: k.name, url: "", token: "", kb: k.name, session: true }));
  return { connections: [...connections.filter((c) => !gone.includes(c)), ...added], gone };
}
