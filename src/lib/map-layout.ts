import { UndirectedGraph } from "graphology";
import louvain from "graphology-communities-louvain";
import forceAtlas2 from "graphology-layout-forceatlas2";

export interface LayoutInput {
  n: number;
  /** [a, b, weight] flattened (see MapModel.edges). */
  edges: Uint32Array;
  /** Positions from the last layout, NaN where a node is new. Null for a first layout. */
  init: Float32Array | null;
}

export interface LayoutResult {
  xy: Float32Array;
  /** Community of each node, and its sub-community inside that. */
  l1: Int32Array;
  l2: Int32Array;
}

/** Sub-topics are only worth finding in a cluster too big to take in at once. */
const SPLIT_ABOVE = 60;
const COLD_ITERATIONS = 300;
const WARM_ITERATIONS = 90;
const CHUNK = 30;

/** A fixed seed: the same KB always draws the same map. People find things by where they were. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function communities(graph: UndirectedGraph, rng: () => number): Record<string, number> {
  if (graph.size === 0) return Object.fromEntries(graph.nodes().map((node, i) => [node, i]));
  return louvain(graph, { getEdgeWeight: "weight", rng, resolution: 1 });
}

export interface LayoutHooks {
  /** Called once, before the layout starts moving. */
  communities?: (l1: Int32Array, l2: Int32Array) => void;
  /** Called with the positions so far, every few iterations. */
  progress?: (xy: Float32Array, done: number, total: number) => void;
}

/**
 * Find the communities, then lay the graph out so that they show: links inside a
 * community pull harder than links across, which is what keeps a few thousand pages from
 * collapsing into one ball. Runs in a worker.
 */
export function computeLayout(input: LayoutInput, hooks: LayoutHooks = {}): LayoutResult {
  const { n, edges } = input;
  const rng = seeded(20261115);
  const graph = new UndirectedGraph();
  for (let i = 0; i < n; i++) graph.addNode(i);
  for (let e = 0; e < edges.length; e += 3) graph.addEdge(edges[e], edges[e + 1], { weight: edges[e + 2] });

  const first = communities(graph, rng);
  const l1 = new Int32Array(n);
  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    l1[i] = first[i];
    const list = groups.get(l1[i]);
    if (list) list.push(i);
    else groups.set(l1[i], [i]);
  }

  const l2 = new Int32Array(n);
  let nextSub = 0;
  for (const nodes of groups.values()) {
    if (nodes.length < SPLIT_ABOVE) {
      for (const i of nodes) l2[i] = nextSub;
      nextSub += 1;
      continue;
    }
    const inside = new Set(nodes);
    const sub = new UndirectedGraph();
    for (const i of nodes) sub.addNode(i);
    for (const i of nodes) {
      graph.forEachEdge(i, (_edge, attrs, source, target) => {
        const a = Number(source);
        const b = Number(target);
        if (a === i && a < b && inside.has(b)) sub.addEdge(a, b, { weight: attrs.weight });
        else if (b === i && b < a && inside.has(a)) sub.addEdge(b, a, { weight: attrs.weight });
      });
    }
    const found = communities(sub, rng);
    let most = 0;
    for (const i of nodes) {
      l2[i] = nextSub + found[i];
      most = Math.max(most, found[i]);
    }
    nextSub += most + 1;
  }

  hooks.communities?.(l1, l2);

  graph.forEachEdge((edge, attrs, source, target) => {
    const a = Number(source);
    const b = Number(target);
    const pull = l2[a] === l2[b] ? 1 : l1[a] === l1[b] ? 0.55 : 0.08;
    graph.setEdgeAttribute(edge, "pull", pull * attrs.weight);
  });

  // Starting points. Known nodes stay where they were, so the map a reader has learned
  // does not rearrange itself when pages are added.
  const init = input.init;
  const known = (i: number) => !!init && Number.isFinite(init[2 * i]) && Number.isFinite(init[2 * i + 1]);
  let warm = 0;
  for (let i = 0; i < n; i++) if (known(i)) warm += 1;
  const isWarm = warm > n * 0.6;

  const xy = new Float32Array(2 * n);
  const ordered = [...groups.values()].sort((a, b) => b.length - a.length);
  const spacing = Math.sqrt(n) * 14;
  ordered.forEach((nodes, k) => {
    // A sunflower spiral: biggest communities in the middle, none on top of another.
    const radius = spacing * Math.sqrt(k + 0.35);
    const angle = k * 2.399963;
    const cx = radius * Math.cos(angle);
    const cy = radius * Math.sin(angle);
    const spread = Math.sqrt(nodes.length) * 9;
    for (const i of nodes) {
      const r = spread * Math.sqrt(rng());
      const t = rng() * 2 * Math.PI;
      xy[2 * i] = cx + r * Math.cos(t);
      xy[2 * i + 1] = cy + r * Math.sin(t);
    }
  });
  if (isWarm && init) {
    for (let i = 0; i < n; i++) {
      if (!known(i)) continue;
      xy[2 * i] = init[2 * i];
      xy[2 * i + 1] = init[2 * i + 1];
    }
    // A new page starts next to the pages it links to.
    for (let i = 0; i < n; i++) {
      if (known(i)) continue;
      let x = 0;
      let y = 0;
      let count = 0;
      graph.forEachNeighbor(i, (neighbour) => {
        const m = Number(neighbour);
        if (!known(m)) return;
        x += init[2 * m];
        y += init[2 * m + 1];
        count += 1;
      });
      if (!count) continue;
      xy[2 * i] = x / count + (rng() - 0.5) * 20;
      xy[2 * i + 1] = y / count + (rng() - 0.5) * 20;
    }
  }
  for (let i = 0; i < n; i++) graph.mergeNodeAttributes(i, { x: xy[2 * i], y: xy[2 * i + 1] });

  const settings = {
    ...forceAtlas2.inferSettings(graph),
    barnesHutOptimize: n > 600,
    barnesHutTheta: 0.6,
    // Hubs are pushed outwards instead of dragging every cluster into the centre.
    outboundAttractionDistribution: true,
    linLogMode: false,
    adjustSizes: false,
    edgeWeightInfluence: 1,
    scalingRatio: 12,
    gravity: 0.7,
    slowDown: 2 + Math.log(Math.max(n, 2)),
  };
  const total = isWarm ? WARM_ITERATIONS : COLD_ITERATIONS;
  const read = () => {
    for (let i = 0; i < n; i++) {
      const attrs = graph.getNodeAttributes(i);
      xy[2 * i] = attrs.x;
      xy[2 * i + 1] = attrs.y;
    }
  };
  for (let done = 0; done < total; done += CHUNK) {
    forceAtlas2.assign(graph, { iterations: Math.min(CHUNK, total - done), settings, getEdgeWeight: "pull" });
    read();
    hooks.progress?.(xy.slice(), Math.min(done + CHUNK, total), total);
  }
  return { xy, l1, l2 };
}
