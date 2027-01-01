import type { KbIndex } from "./kb";

/** What goes on the map: the compiled knowledge. Raw sources, saved answers and system pages do not. */
export const MAP_KINDS = new Set(["article", "topic", "concept", "stub"]);

/** How many clusters get a colour of their own. The palette has eight validated hues; the rest share a neutral. */
export const SLOTS = 8;

export interface MapModel {
  /** Node id -> position in the catalogue. */
  pages: number[];
  /** Position in the catalogue -> node id, or -1 for a page that is not on the map. */
  nodeOf: Int32Array;
  /** Undirected links, flattened as [a, b, weight]; weight 2 when the two pages link each other. */
  edges: Uint32Array;
  /** Neighbours of each node. */
  adj: number[][];
  /** Map-kind pages with no link at all (catalogue positions). They have no place on a map of links. */
  orphans: number[];
}

export function buildMap(kb: KbIndex): MapModel {
  const total = kb.pages.length;
  const onMap = kb.pages.map((p) => MAP_KINDS.has(p.kind));
  const weights = new Map<number, number>();
  const linked = new Uint8Array(total);
  kb.pages.forEach((page, a) => {
    if (!onMap[a]) return;
    for (const b of page.links) {
      if (b === a || !onMap[b]) continue;
      const key = a < b ? a * total + b : b * total + a;
      weights.set(key, (weights.get(key) ?? 0) + 1);
      linked[a] = linked[b] = 1;
    }
  });
  const nodeOf = new Int32Array(total).fill(-1);
  const pages: number[] = [];
  const orphans: number[] = [];
  for (let i = 0; i < total; i++) {
    if (!onMap[i]) continue;
    if (linked[i]) {
      nodeOf[i] = pages.length;
      pages.push(i);
    } else orphans.push(i);
  }
  const edges = new Uint32Array(weights.size * 3);
  const adj: number[][] = pages.map(() => []);
  let at = 0;
  for (const [key, count] of weights) {
    const a = nodeOf[Math.floor(key / total)];
    const b = nodeOf[key % total];
    edges[at++] = a;
    edges[at++] = b;
    edges[at++] = Math.min(count, 2);
    adj[a].push(b);
    adj[b].push(a);
  }
  return { pages, nodeOf, edges, adj, orphans };
}

export interface Cluster {
  /** The hub page's path: the same cluster keeps its identity (and colour) when the KB grows. */
  key: string;
  /** The hub page's title: a cluster is named after its best-connected page. */
  label: string;
  nodes: number[];
  /** Best-connected members first. */
  hubs: number[];
  articles: number;
  /** Colour slot 0..SLOTS-1, or -1 for the shared neutral. */
  slot: number;
  /** Sub-topics, for clusters big enough to have them. */
  subs: Cluster[];
  /** Centre and spread on the laid-out map. */
  x: number;
  y: number;
  r: number;
}

export interface Clustering {
  clusters: Cluster[];
  /** Node id -> index in `clusters`. */
  of: Int32Array;
  /** Node id -> index in its cluster's `subs`, or -1. */
  subOf: Int32Array;
}

/** A page nobody titled shows its file name ("20260421-some-post-1a2b3c4d"): no name for a subject. */
const looksLikeFilename = (title: string) => /^\d{8}[-_]/.test(title) || (!/\s/.test(title) && (title.match(/-/g)?.length ?? 0) >= 3);

function group(model: MapModel, kb: KbIndex, nodes: number[]): Omit<Cluster, "slot" | "subs"> {
  const page = (n: number) => kb.pages[model.pages[n]];
  const hubs = [...nodes].sort((a, b) => model.adj[b].length - model.adj[a].length || a - b);
  // A concept names a subject; an article names one piece about it. Name the cluster after
  // its best-connected concept when there is one, and after its top page otherwise.
  const subject = (n: number) => (page(n).kind === "concept" || page(n).kind === "topic") && !looksLikeFilename(page(n).title);
  const named = hubs.find(subject) ?? hubs.find((n) => !looksLikeFilename(page(n).title)) ?? hubs[0];
  const articles = nodes.filter((n) => page(n).kind !== "concept" && page(n).kind !== "stub").length;
  return { key: page(named).path, label: page(named).title, nodes, hubs: hubs.slice(0, 12), articles, x: 0, y: 0, r: 0 };
}

/** Hand out colour slots, biggest first; a cluster seen before keeps the slot it had. */
function assignSlots(clusters: Cluster[], minSize: number, previous: Record<string, number> = {}): void {
  const coloured = clusters.filter((c) => c.nodes.length >= minSize).slice(0, SLOTS);
  const taken = new Set<number>();
  for (const c of coloured) {
    const was = previous[c.key];
    if (was !== undefined && was >= 0 && was < SLOTS && !taken.has(was)) {
      c.slot = was;
      taken.add(was);
    }
  }
  let next = 0;
  for (const c of coloured) {
    if (c.slot >= 0) continue;
    while (taken.has(next)) next++;
    c.slot = next;
    taken.add(next);
  }
}

/**
 * Turn the community numbers from the layout step into named clusters, biggest first.
 * `previousSlots` (cluster key -> slot) keeps colours stable from one catalogue version to the next.
 */
export function summarizeClusters(
  model: MapModel, kb: KbIndex, l1: ArrayLike<number>, l2: ArrayLike<number>, previousSlots?: Record<string, number>,
): Clustering {
  const n = model.pages.length;
  const members = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const list = members.get(l1[i]);
    if (list) list.push(i);
    else members.set(l1[i], [i]);
  }
  const clusters: Cluster[] = [...members.values()]
    .sort((a, b) => b.length - a.length || a[0] - b[0])
    .map((nodes) => ({ ...group(model, kb, nodes), slot: -1, subs: [] }));
  assignSlots(clusters, Math.max(4, Math.round(n * 0.01)), previousSlots);

  const of = new Int32Array(n);
  const subOf = new Int32Array(n).fill(-1);
  clusters.forEach((cluster, c) => {
    const parts = new Map<number, number[]>();
    for (const i of cluster.nodes) {
      of[i] = c;
      const list = parts.get(l2[i]);
      if (list) list.push(i);
      else parts.set(l2[i], [i]);
    }
    if (parts.size < 2) return;
    cluster.subs = [...parts.values()]
      .sort((a, b) => b.length - a.length || a[0] - b[0])
      .map((nodes) => ({ ...group(model, kb, nodes), slot: -1, subs: [] }));
    assignSlots(cluster.subs, 3);
    cluster.subs.forEach((sub, s) => sub.nodes.forEach((i) => (subOf[i] = s)));
  });
  return { clusters, of, subOf };
}

/** Fill in where each cluster sits once positions are known. */
export function placeClusters(clustering: Clustering, xy: ArrayLike<number>): void {
  const place = (c: Cluster) => {
    let x = 0;
    let y = 0;
    for (const i of c.nodes) {
      x += xy[2 * i];
      y += xy[2 * i + 1];
    }
    c.x = x / c.nodes.length;
    c.y = y / c.nodes.length;
    let spread = 0;
    for (const i of c.nodes) spread += (xy[2 * i] - c.x) ** 2 + (xy[2 * i + 1] - c.y) ** 2;
    c.r = Math.sqrt(spread / c.nodes.length);
    c.subs.forEach(place);
  };
  clustering.clusters.forEach(place);
}

/**
 * How interesting a bridge is: the rule to tune. `spread` runs from 0 (all links in one
 * cluster) to almost 1 (links divided evenly among many); `links` is how many it has.
 * As written, spread matters most and size only a little, so a modest page that joins
 * three subjects outranks a big page that mostly stays home.
 */
export function bridgeScore(spread: number, links: number): number {
  return spread * Math.log2(1 + links);
}

export interface Bridge {
  node: number;
  /** The other clusters it reaches, most links first. */
  spans: { cluster: number; links: number }[];
  score: number;
}

/**
 * Pages whose links are spread over several clusters: where two subjects meet, and so
 * where a new idea is most likely to be. The few pages that link to everything are left
 * out; they connect all subjects and so say nothing about any two.
 */
export function findBridges(model: MapModel, clustering: Clustering, scope: number[] | null, limit = 8): Bridge[] {
  const degrees = model.adj.map((a) => a.length).sort((a, b) => a - b);
  const tooCommon = Math.max(12, degrees[Math.floor(degrees.length * 0.99)] ?? 0);
  const found: Bridge[] = [];
  const candidates = scope ?? model.adj.map((_, i) => i);
  for (const node of candidates) {
    const neighbours = model.adj[node];
    const k = neighbours.length;
    if (k < 4 || k > tooCommon) continue;
    const home = clustering.of[node];
    const per = new Map<number, number>();
    for (const m of neighbours) per.set(clustering.of[m], (per.get(clustering.of[m]) ?? 0) + 1);
    const spans = [...per].filter(([c, links]) => c !== home && links >= 2).map(([cluster, links]) => ({ cluster, links }));
    if (!spans.length) continue;
    let concentration = 0;
    for (const links of per.values()) concentration += (links / k) ** 2;
    spans.sort((a, b) => b.links - a.links);
    found.push({ node, spans, score: bridgeScore(1 - concentration, k) });
  }
  return found.sort((a, b) => b.score - a.score || a.node - b.node).slice(0, limit);
}

export interface Gap {
  a: number;
  b: number;
  /** Links that exist between the two clusters. */
  links: number;
  /** Links there would be if pages linked without regard to subject. */
  expected: number;
}

/**
 * Pairs of large clusters with far fewer links between them than their sizes suggest:
 * subjects the KB covers side by side without ever relating them. A question to ask.
 */
export function findGaps(model: MapModel, clustering: Clustering, limit = 5): Gap[] {
  const big = clustering.clusters.map((c, i) => ({ c, i })).filter(({ c }) => c.slot >= 0);
  const index = new Map(big.map(({ i }, k) => [i, k]));
  const volume = new Array(big.length).fill(0);
  const between = big.map(() => new Array(big.length).fill(0));
  let totalWeight = 0;
  for (let e = 0; e < model.edges.length; e += 3) {
    totalWeight += 1;
    const a = index.get(clustering.of[model.edges[e]]);
    const b = index.get(clustering.of[model.edges[e + 1]]);
    if (a !== undefined) volume[a] += 1;
    if (b !== undefined) volume[b] += 1;
    if (a !== undefined && b !== undefined && a !== b) {
      between[a][b] += 1;
      between[b][a] += 1;
    }
  }
  const gaps: Gap[] = [];
  for (let a = 0; a < big.length; a++) {
    for (let b = a + 1; b < big.length; b++) {
      const expected = (volume[a] * volume[b]) / (2 * totalWeight || 1);
      if (expected < 3) continue;
      gaps.push({ a: big[a].i, b: big[b].i, links: between[a][b], expected });
    }
  }
  return gaps.sort((x, y) => x.links / x.expected - y.links / y.expected || y.expected - x.expected).slice(0, limit);
}

/** Topics the pages in scope keep mentioning that have no page yet, most wanted first. */
export function wantedTopics(model: MapModel, kb: KbIndex, scope: number[] | null, limit = 10): [string, number][] {
  const counts = new Map<string, number>();
  const nodes = scope ?? model.pages.map((_, i) => i);
  for (const n of nodes) {
    for (const ghost of kb.pages[model.pages[n]].ghosts) counts.set(ghost, (counts.get(ghost) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit);
}

// ── paths between two pages ──

/**
 * What one step through a page costs on the way between two others. A bare hop count
 * would route almost everything through the few hub pages that link to everything, which
 * says nothing about how the two pages relate; a little extra per link steers the path
 * through more specific pages when one about as short exists.
 */
export function stepCost(degree: number): number {
  return 1 + 0.5 * Math.log2(1 + degree);
}

/** The cheapest chain of links from node `from` to node `to` (both included), or null. */
export function shortestPath(model: MapModel, from: number, to: number): number[] | null {
  const n = model.adj.length;
  if (from < 0 || to < 0 || from >= n || to >= n) return null;
  if (from === to) return [from];
  const dist = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  // A binary heap of [cost, node]: the map can have tens of thousands of nodes.
  const heap: [number, number][] = [];
  const push = (item: [number, number]) => {
    heap.push(item);
    for (let i = heap.length - 1; i > 0; ) {
      const up = (i - 1) >> 1;
      if (heap[up][0] < heap[i][0] || (heap[up][0] === heap[i][0] && heap[up][1] <= heap[i][1])) break;
      [heap[up], heap[i]] = [heap[i], heap[up]];
      i = up;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        const less = (a: number, b: number) => heap[a][0] < heap[b][0] || (heap[a][0] === heap[b][0] && heap[a][1] < heap[b][1]);
        if (l < heap.length && less(l, m)) m = l;
        if (r < heap.length && less(r, m)) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  dist[from] = 0;
  push([0, from]);
  while (heap.length) {
    const [cost, node] = pop();
    if (done[node]) continue;
    done[node] = 1;
    if (node === to) break;
    for (const next of model.adj[node]) {
      if (done[next]) continue;
      // Arriving at the target costs a plain step: its own links do not matter.
      const step = next === to ? 1 : stepCost(model.adj[next].length);
      if (cost + step < dist[next]) {
        dist[next] = cost + step;
        prev[next] = node;
        push([dist[next], next]);
      }
    }
  }
  if (!done[to]) return null;
  const path = [to];
  for (let at = prev[to]; at >= 0; at = prev[at]) path.push(at);
  return path.reverse();
}

// ── time ──

const DAY_MS = 86_400_000;

/** When a page appeared, as far as the catalogue says: its date, else its last change. */
export function pageTime(page: { date: string; modified: string | null }): number | null {
  for (const value of [page.date, page.modified]) {
    if (!value) continue;
    const t = Date.parse(value);
    if (!Number.isNaN(t)) return t;
  }
  return null;
}

/** A window on time: pages from `from` up to `to` (ms, either end open when null). */
export interface TimeWindow {
  from: number | null;
  to: number | null;
}

export const lastDays = (days: number, now: number): TimeWindow => ({ from: now - days * DAY_MS, to: null });

export function inWindow(time: number | null, window: TimeWindow | null): boolean {
  if (!window) return true;
  if (time === null) return false;
  return (window.from === null || time >= window.from) && (window.to === null || time < window.to);
}

/** First instant of each month from the month of `first` to the month of `last`, plus the month after. */
export function monthStarts(first: number, last: number): number[] {
  const out: number[] = [];
  const at = new Date(first);
  let y = at.getUTCFullYear();
  let m = at.getUTCMonth();
  const end = new Date(last);
  const stop = end.getUTCFullYear() * 12 + end.getUTCMonth() + 1;
  while (y * 12 + m <= stop) {
    out.push(Date.UTC(y, m, 1));
    m++;
    if (m === 12) {
      m = 0;
      y++;
    }
  }
  return out;
}
