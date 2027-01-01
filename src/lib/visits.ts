/**
 * "New since your last visit". A visit is a stretch of use with no gap longer than
 * VISIT_GAP_MS. Pages are new when their path was not in the catalogue the device saw
 * by the end of the previous visit. The first visit has a baseline of everything, so a
 * new device does not announce the whole KB as new.
 */

export const VISIT_GAP_MS = 30 * 60_000;

export interface VisitState {
  connId: string;
  /** Paths in the catalogue when this device last looked. */
  seen: string[];
  /** Paths counted as already known during the current visit. */
  baseline: string[];
  /** When the baseline was taken: the end of the previous visit. */
  baselineAt: number;
  /** Last time the app was in use for this connection. */
  lastActive: number;
}

export function nextVisit(prev: VisitState | undefined, connId: string, paths: string[], now: number): VisitState {
  if (!prev) return { connId, seen: paths, baseline: paths, baselineAt: now, lastActive: now };
  if (now - prev.lastActive > VISIT_GAP_MS) {
    return { connId, seen: paths, baseline: prev.seen, baselineAt: prev.lastActive, lastActive: now };
  }
  return { ...prev, seen: paths, lastActive: now };
}

/** Everything the device holds now counts as seen; the "new" list empties. */
export function markAllSeen(state: VisitState, now: number): VisitState {
  return { ...state, baseline: state.seen, baselineAt: now, lastActive: now };
}

export function freshPaths(state: VisitState | undefined): Set<string> {
  if (!state) return new Set();
  const known = new Set(state.baseline);
  return new Set(state.seen.filter((p) => !known.has(p)));
}
