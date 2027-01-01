import Graph from "graphology";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Sigma from "sigma";
import { loadLayout, saveLayout } from "../lib/db";
import { mapHref, type MapTarget, pageHref } from "../lib/links";
import {
  buildMap, type Cluster, type Clustering, inWindow, lastDays, monthStarts, pageTime, placeClusters, shortestPath,
  summarizeClusters, type TimeWindow,
} from "../lib/map";
import type { LayoutMessage } from "../lib/map.worker";
import { pageLang, textLang } from "../lib/content-lang";
import { titleMatches } from "../lib/search";
import { useApp } from "./ctx";
import { Own, PageTitle, usePageLang } from "./own";
import { Icon } from "./Icon";
import { MapPanel } from "./MapPanel";
import { go } from "./router";
import { month, num, percent, t, tn } from "../lib/i18n";

type ColorMode = "cluster" | "kind" | "recency";

/** Which pages the map shows by time: all, the last few days, those new since the last visit, or as of a month. */
type TimeMode = { mode: "all" } | { mode: "days"; days: number } | { mode: "fresh" } | { mode: "timeline"; month: number };
const periods = (): [number, string][] => [
  [7, t("7 days")], [30, t("30 days")], [90, t("90 days")], [365, t("1 year")],
];
const monthLabel = (ms: number) => month(new Date(ms).toISOString(), "short");

// Eight categorical hues, in an order checked for colour-blind separation of neighbours,
// stepped separately for the light and the dark surface. Past eight: the shared neutral.
const PALETTE = {
  light: ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"],
  dark: ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#0ca30c", "#9085e9", "#e66767"],
};
// One hue, darker = newer on light, lighter = newer on dark.
const RECENCY = { light: ["#184f95", "#2a78d6", "#86b6ef"], dark: ["#b7d3f6", "#5598e7", "#1c5cab"] };
const RECENCY_DAYS = [7, 30, 90];

interface Theme {
  dark: boolean;
  bg: string;
  surface: string;
  text: string;
  line: string;
  palette: string[];
  recency: string[];
  /** Clusters without a colour of their own, and pages of no particular kind. */
  neutral: string;
  /** Pages outside the current focus: still there, as context. */
  dim: string;
  edge: string;
  edgeScope: string;
  edgeFocus: string;
}

function readTheme(): Theme {
  const style = getComputedStyle(document.documentElement);
  const v = (name: string) => style.getPropertyValue(name).trim();
  const dark = style.colorScheme.includes("dark");
  return {
    dark, bg: v("--bg"), surface: v("--surface"), text: v("--text"), line: v("--line"),
    palette: dark ? PALETTE.dark : PALETTE.light,
    recency: dark ? RECENCY.dark : RECENCY.light,
    neutral: dark ? "#7b808a" : "#a09d95",
    dim: dark ? "#2c2f35" : "#e3e0d9",
    // Opaque, already mixed with the page colour: the renderer adds translucent lines
    // together, and thousands of faint links would pile up into a solid block.
    edge: dark ? "#222428" : "#eceae5",
    edgeScope: dark ? "#373a41" : "#d6d3cc",
    edgeFocus: dark ? "#8d939c" : "#878b92",
  };
}

/** `color` mixed into `base`: 0 = base, 1 = color. Both "#rrggbb". */
function mix(color: string, base: string, amount: number): string {
  const part = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
  const out = [1, 3, 5].map((at) => Math.round(part(base, at) + (part(color, at) - part(base, at)) * amount));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const nodeSize = (degree: number) => 1.6 + 0.85 * Math.sqrt(degree);
const short = (title: string) => (title.length > 24 ? `${title.slice(0, 23)}…` : title);
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What the reducers read. Kept in a ref: sigma calls them outside React. */
interface View {
  theme: Theme;
  colors: string[];
  /** A faint tint of each node's colour, for the links inside its group. */
  tints: string[];
  visible: Uint8Array;
  scope: Uint8Array | null;
  focus: number;
  near: Uint8Array | null;
  labelled: Uint8Array | null;
  showInter: boolean;
  /** Nodes on the chain between two pages, and the links that join them ("a,b" keys). */
  path: Uint8Array | null;
  pathEdges: Set<string> | null;
}

export function MapView({ query }: { query: URLSearchParams }) {
  const { kb, conn, contents, settings, fresh } = useApp();
  const langOf = usePageLang();
  const model = useMemo(() => (kb ? buildMap(kb) : null), [kb]);
  const target: MapTarget = {
    c: query.get("c") ?? undefined, s: query.get("s") ?? undefined, n: query.get("n") ?? undefined, to: query.get("to") ?? undefined,
  };

  // ── layout: from the copy kept on the device, or computed in a worker ──
  const [comm, setComm] = useState<{ l1: Int32Array; l2: Int32Array; slots: Record<string, number> } | null>(null);
  const [xy, setXy] = useState<Float32Array | null>(null);
  const [settled, setSettled] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState("");

  useEffect(() => {
    setComm(null);
    setXy(null);
    setSettled(false);
    setProgress(null);
    setFailed("");
    if (!model || !kb || !conn || model.pages.length === 0) return;
    let stale = false;
    let worker: Worker | undefined;
    const paths = model.pages.map((i) => kb.pages[i].path);
    (async () => {
      const kept = await loadLayout(conn.id).catch(() => undefined);
      if (stale) return;
      if (kept && kept.version === kb.version && kept.paths.length === paths.length && kept.paths.every((p, i) => p === paths[i])) {
        setComm({ l1: kept.l1, l2: kept.l2, slots: kept.slots });
        setXy(kept.xy);
        setSettled(true);
        return;
      }
      // The KB changed: start every page where it was, so the map stays recognisable.
      let init: Float32Array | null = null;
      if (kept) {
        const was = new Map(kept.paths.map((p, i) => [p, i]));
        init = new Float32Array(2 * paths.length).fill(Number.NaN);
        paths.forEach((p, i) => {
          const j = was.get(p);
          if (j === undefined) return;
          init![2 * i] = kept.xy[2 * j];
          init![2 * i + 1] = kept.xy[2 * j + 1];
        });
      }
      const slots = kept?.slots ?? {};
      let found: { l1: Int32Array; l2: Int32Array } | null = null;
      setProgress(0);
      worker = new Worker(new URL("../lib/map.worker.ts", import.meta.url), { type: "module" });
      worker.onerror = (e) => !stale && setFailed(e.message || t("Layout failed"));
      worker.onmessage = (event: MessageEvent<LayoutMessage>) => {
        if (stale) return;
        const msg = event.data;
        if (msg.type === "communities") {
          found = { l1: msg.l1, l2: msg.l2 };
          setComm({ ...found, slots });
        } else if (msg.type === "progress") {
          setXy(msg.xy);
          setProgress(msg.done / msg.total);
        } else if (msg.type === "done") {
          setXy(msg.xy);
          setSettled(true);
          setProgress(null);
          const clustering = summarizeClusters(model, kb, msg.l1, msg.l2, slots);
          const nextSlots = Object.fromEntries(clustering.clusters.filter((c) => c.slot >= 0).map((c) => [c.key, c.slot]));
          void saveLayout({ connId: conn.id, version: kb.version, paths, xy: msg.xy, l1: msg.l1, l2: msg.l2, slots: nextSlots }).catch(() => undefined);
        } else setFailed(msg.message);
      };
      worker.postMessage({ n: paths.length, edges: model.edges, init });
    })();
    return () => {
      stale = true;
      worker?.terminate();
    };
  }, [model, kb, conn?.id]);

  const clustering: Clustering | null = useMemo(
    () => (model && kb && comm ? summarizeClusters(model, kb, comm.l1, comm.l2, comm.slots) : null),
    [model, kb, comm],
  );
  // Cluster centres are only meaningful once the layout has stopped moving.
  const placed = useMemo(() => {
    if (clustering && xy && settled) placeClusters(clustering, xy);
    return clustering && xy && settled ? clustering : null;
  }, [clustering, xy, settled]);

  // ── what the address asks for ──
  const cIndex = clustering && target.c ? clustering.clusters.findIndex((c) => c.key === target.c) : -1;
  const cluster = cIndex >= 0 ? clustering!.clusters[cIndex] : null;
  const sIndex = cluster && target.s ? cluster.subs.findIndex((s) => s.key === target.s) : -1;
  const sub = sIndex >= 0 ? cluster!.subs[sIndex] : null;
  const selected = model && kb && target.n ? (model.nodeOf[kb.byPath.get(target.n) ?? -1] ?? -1) : -1;
  const scopeNodes = sub?.nodes ?? cluster?.nodes ?? null;
  const toNode = model && kb && selected >= 0 && target.to ? (model.nodeOf[kb.byPath.get(target.to) ?? -1] ?? -1) : -1;
  const path = useMemo(() => (model && selected >= 0 && toNode >= 0 ? shortestPath(model, selected, toNode) : null), [model, selected, toNode]);

  // ── time: per node, when it appeared; and which window is shown ──
  const times = useMemo(() => (model && kb ? model.pages.map((p) => pageTime(kb.pages[p])) : []), [model, kb]);
  const months = useMemo(() => {
    const known = times.filter((t): t is number => t !== null);
    if (!known.length) return [];
    return monthStarts(Math.min(...known), Math.max(...known, Date.now()));
  }, [times]);
  const [time, setTime] = useState<TimeMode>({ mode: "all" });
  const [shownCount, setShownCount] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing || time.mode !== "timeline") return;
    if (time.month >= months.length - 2) {
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => setTime({ mode: "timeline", month: time.month + 1 }), still() ? 1200 : 650);
    return () => window.clearTimeout(id);
  }, [playing, time, months.length]);
  const timeWindow: TimeWindow | null =
    time.mode === "days" ? lastDays(time.days, Date.now())
    : time.mode === "timeline" && months.length ? { from: null, to: months[Math.min(time.month + 1, months.length - 1)] }
    : null;

  // ── display options ──
  const [colorMode, setColorMode] = useState<ColorMode>("cluster");
  const [kinds, setKinds] = useState({ article: true, concept: true, stub: true });
  const [minLinks, setMinLinks] = useState(1);
  const [showInter, setShowInter] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [hover, setHover] = useState(-1);
  const [themeRev, setThemeRev] = useState(0);
  useEffect(() => {
    // After the attribute has been applied by the app's own effect.
    const id = window.setTimeout(() => setThemeRev((r) => r + 1), 0);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setThemeRev((r) => r + 1);
    media.addEventListener("change", onChange);
    return () => {
      window.clearTimeout(id);
      media.removeEventListener("change", onChange);
    };
  }, [settings.theme]);

  const theme = useMemo(readTheme, [themeRev]);
  const stage = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const renderer = useRef<Sigma | null>(null);
  const view = useRef<View>({
    theme, colors: [], tints: [], visible: new Uint8Array(0), scope: null, focus: -1, near: null, labelled: null, showInter: false,
    path: null, pathEdges: null,
  });
  const targetRef = useRef(target);
  targetRef.current = target;
  const xyRef = useRef(xy);
  xyRef.current = xy;

  const positionLabels = useCallback(() => {
    const r = renderer.current;
    const box = labels.current;
    if (!r || !box) return;
    // Biggest first (the order they are rendered in); a name that would cover one already
    // placed is left out until zooming in makes room for it.
    const placedBoxes: [number, number, number, number][] = [];
    for (const el of Array.from(box.children) as HTMLElement[]) {
      const at = r.graphToViewport({ x: Number(el.dataset.x), y: Number(el.dataset.y) });
      const w = el.offsetWidth / 2 + 4;
      const h = el.offsetHeight / 2 + 3;
      const clash = placedBoxes.some(([x, y, bw, bh]) => Math.abs(at.x - x) < w + bw && Math.abs(at.y - y) < h + bh);
      el.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -50%)`;
      el.style.visibility = clash ? "hidden" : "visible";
      if (!clash) placedBoxes.push([at.x, at.y, w, h]);
    }
  }, []);

  // ── the renderer: built once per graph ──
  const hasXy = !!xy;
  useEffect(() => {
    const el = stage.current;
    const start = xyRef.current;
    if (!el || !model || !kb || !clustering || !start) return;
    const graph = new Graph({ type: "undirected" });
    model.pages.forEach((p, i) => {
      graph.addNode(i, { x: start[2 * i], y: start[2 * i + 1], size: nodeSize(model.adj[i].length), label: short(kb.pages[p].title), color: "#999" });
    });
    for (let e = 0; e < model.edges.length; e += 3) {
      const a = model.edges[e];
      const b = model.edges[e + 1];
      graph.addEdgeWithKey(e / 3, a, b, { a, b, inter: clustering.of[a] !== clustering.of[b], size: 0.6 });
    }
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    // A title is drawn in the fonts of its own language, as elsewhere: the style sheet knows them.
    const probe = el.appendChild(document.createElement("span"));
    const fonts = new Map<string | undefined, string>();
    const own = model.pages.map((p) => {
      const lang = pageLang(kb.pages[p], contents.get(kb.pages[p].path), kb.notes);
      if (!fonts.has(lang)) {
        if (lang === undefined) probe.removeAttribute("lang");
        else probe.lang = lang;
        fonts.set(lang, getComputedStyle(probe).fontFamily);
      }
      return { lang, font: fonts.get(lang)! };
    });
    probe.remove();
    const setFont = (context: CanvasRenderingContext2D, node: string, weight: string, size: number) => {
      const { lang, font } = own[Number(node)];
      (context as { lang?: string }).lang = lang ?? "inherit"; // where the browser knows it
      context.font = `${weight} ${size}px ${font}`;
    };
    const sigma = new Sigma(graph, el, {
      labelSize: 12,
      labelWeight: "500",
      labelDensity: 0.55,
      labelGridCellSize: 110,
      labelRenderedSizeThreshold: 7.5,
      zIndex: true,
      minCameraRatio: 0.02,
      maxCameraRatio: 2.2,
      stagePadding: 40,
      // The stage can be zero-sized for a moment (a route change, a folded sheet); the
      // resize observer below redraws as soon as it has a size.
      allowInvalidContainer: true,
      // A phone cannot redraw tens of thousands of lines on every frame of a drag.
      hideEdgesOnMove: coarse && model.edges.length / 3 > 4000,
      defaultEdgeType: "line",
      nodeReducer: (node, data) => {
        const v = view.current;
        const i = Number(node);
        if (!v.visible[i] && !v.path?.[i]) return { ...data, hidden: true };
        let color = v.colors[i] ?? v.theme.neutral;
        let label: string | null = data.label as string;
        let zIndex = 1;
        let forceLabel = false;
        let highlighted = false;
        let size = data.size as number;
        if (v.path) {
          if (v.path[i]) {
            zIndex = 3;
            forceLabel = true;
            highlighted = true;
            size *= 1.25;
          } else {
            color = v.theme.dim;
            label = null;
            zIndex = 0;
            size *= 0.7;
          }
        } else if (v.focus >= 0) {
          if (i === v.focus) {
            zIndex = 3;
            forceLabel = true;
            highlighted = true;
            size *= 1.3;
          } else if (v.near?.[i]) {
            zIndex = 2;
            forceLabel = !!v.labelled?.[i];
          } else {
            color = v.theme.dim;
            label = null;
            zIndex = 0;
            size *= 0.7;
          }
        } else if (v.scope && !v.scope[i]) {
          // Still there, as context for where the focus sits; small and pale.
          color = v.theme.dim;
          label = null;
          zIndex = 0;
          size *= 0.7;
        }
        return { ...data, color, label, zIndex, forceLabel, highlighted, size };
      },
      edgeReducer: (_edge, data) => {
        const v = view.current;
        const a = data.a as number;
        const b = data.b as number;
        if (v.pathEdges) {
          return v.pathEdges.has(`${a},${b}`) || v.pathEdges.has(`${b},${a}`)
            ? { ...data, color: v.theme.edgeFocus, size: 2.2, zIndex: 3, hidden: false }
            : { ...data, hidden: true };
        }
        if (!v.visible[a] || !v.visible[b]) return { ...data, hidden: true };
        if (v.focus >= 0) {
          if (a === v.focus || b === v.focus) return { ...data, color: v.theme.edgeFocus, size: 1, zIndex: 2 };
          return { ...data, hidden: true };
        }
        if (v.scope) {
          if (v.scope[a] && v.scope[b]) {
            return { ...data, color: v.colors[a] === v.colors[b] ? (v.tints[a] ?? v.theme.edgeScope) : v.theme.edgeScope, zIndex: 1 };
          }
          return { ...data, hidden: true };
        }
        if (data.inter) return v.showInter ? { ...data, color: v.theme.edge, zIndex: 0 } : { ...data, hidden: true };
        // Links inside a cluster take a breath of its colour: together they shade its territory.
        return { ...data, color: v.tints[a] ?? v.theme.edge, zIndex: 0 };
      },
      defaultDrawNodeLabel: (context, data, s) => {
        // A page in focus or under the mouse has its name on a plate (defaultDrawNodeHover): not twice.
        if (!data.label || data.highlighted) return;
        const theme = view.current.theme;
        setFont(context, data.key, s.labelWeight, s.labelSize);
        const x = data.x + data.size + 3;
        const y = data.y + s.labelSize / 3;
        // A halo in the page colour: a title stays readable on top of links and dots.
        context.lineJoin = "round";
        context.lineWidth = 3;
        context.strokeStyle = theme.bg;
        context.strokeText(data.label, x, y);
        context.fillStyle = theme.text;
        context.fillText(data.label, x, y);
      },
      defaultDrawNodeHover: (context, data, s) => {
        const theme = view.current.theme;
        const size = s.labelSize + 1;
        setFont(context, data.key, "600", size);
        context.beginPath();
        context.arc(data.x, data.y, data.size + 3, 0, Math.PI * 2);
        context.fillStyle = theme.surface;
        context.fill();
        if (!data.label) return;
        const width = context.measureText(data.label).width + 16;
        const height = size + 12;
        const x = data.x + data.size + 6;
        const y = data.y - height / 2;
        context.shadowColor = "rgba(0,0,0,0.25)";
        context.shadowBlur = 10;
        context.shadowOffsetY = 2;
        context.fillStyle = theme.surface;
        context.beginPath();
        context.roundRect(x, y, width, height, 7);
        context.fill();
        context.shadowBlur = 0;
        context.shadowOffsetY = 0;
        context.shadowColor = "transparent";
        context.fillStyle = theme.text;
        context.fillText(data.label, x + 8, data.y + size / 3);
      },
    });
    renderer.current = sigma;

    const pathOf = (node: string) => kb.pages[model.pages[Number(node)]].path;
    sigma.on("clickNode", ({ node }) => {
      const t = targetRef.current;
      go(mapHref({ c: t.c, s: t.s, n: pathOf(node) }));
    });
    sigma.on("doubleClickNode", ({ node, event }) => {
      event.preventSigmaDefault();
      go(pageHref(pathOf(node)));
    });
    sigma.on("clickStage", () => {
      const t = targetRef.current;
      if (t.n) go(mapHref({ c: t.c, s: t.s }));
    });
    if (!coarse) {
      sigma.on("enterNode", ({ node }) => {
        setHover(Number(node));
        el.style.cursor = "pointer";
      });
      sigma.on("leaveNode", () => {
        setHover(-1);
        el.style.cursor = "";
      });
    }
    // A device that draws slowly (no GPU, or a weak one) drops the links while the view
    // is moving and brings them back when it stops. Decided once, from the pace of frames
    // while the camera is actually moving: drawing happens off this thread, so timing the
    // draw call itself would say nothing.
    let lastFrame = 0;
    let lastRatio = 0;
    let lastX = 0;
    let slow = 0;
    let decided = coarse || model.edges.length / 3 < 3000;
    sigma.on("afterRender", () => {
      positionLabels();
      if (decided) return;
      const camera = sigma.getCamera();
      const now = performance.now();
      const moved = camera.ratio !== lastRatio || camera.x !== lastX;
      const gap = now - lastFrame;
      if (moved && gap < 1500) slow = gap > 50 ? slow + 1 : 0;
      lastFrame = now;
      lastRatio = camera.ratio;
      lastX = camera.x;
      if (slow >= 3) {
        decided = true;
        sigma.setSetting("hideEdgesOnMove", true);
        sigma.setSetting("hideLabelsOnMove", true);
      }
    });
    const resize = new ResizeObserver(() => sigma.refresh());
    resize.observe(el);
    return () => {
      resize.disconnect();
      sigma.kill();
      renderer.current = null;
    };
  }, [model, kb, clustering, hasXy, positionLabels]);

  // ── positions arriving from the worker ──
  useEffect(() => {
    const sigma = renderer.current;
    if (!sigma || !xy) return;
    sigma.getGraph().updateEachNodeAttributes((node, attrs) => {
      const i = Number(node);
      attrs.x = xy[2 * i];
      attrs.y = xy[2 * i + 1];
      return attrs;
    }, { attributes: ["x", "y"] });
  }, [xy]);

  // ── everything that changes how nodes look ──
  useEffect(() => {
    const sigma = renderer.current;
    if (!sigma || !model || !kb || !clustering) return;
    const n = model.pages.length;
    const colors = new Array<string>(n);
    const now = Date.now();
    for (let i = 0; i < n; i++) {
      const page = kb.pages[model.pages[i]];
      if (colorMode === "kind") {
        colors[i] = page.kind === "concept" ? theme.palette[2] : page.kind === "stub" ? theme.neutral : theme.palette[0];
      } else if (colorMode === "recency") {
        const age = page.date ? (now - Date.parse(page.date)) / 86_400_000 : Number.POSITIVE_INFINITY;
        const step = RECENCY_DAYS.findIndex((days) => age <= days);
        colors[i] = step < 0 ? theme.neutral : theme.recency[step];
      } else {
        // Inside a cluster the colours tell its sub-topics apart; outside, the clusters.
        const own = clustering.clusters[clustering.of[i]];
        const slot = cluster && own === cluster ? (own.subs[clustering.subOf[i]]?.slot ?? -1) : own.slot;
        colors[i] = slot >= 0 ? theme.palette[slot] : theme.neutral;
      }
    }
    const visible = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const kind = kb.pages[model.pages[i]].kind;
      const shown = kind === "concept" ? kinds.concept : kind === "stub" ? kinds.stub : kinds.article;
      const when = time.mode === "fresh" ? fresh.has(kb.pages[model.pages[i]].path) : inWindow(times[i], timeWindow);
      visible[i] = shown && when && model.adj[i].length >= minLinks ? 1 : 0;
    }
    let scope: Uint8Array | null = null;
    if (scopeNodes) {
      scope = new Uint8Array(n);
      for (const i of scopeNodes) scope[i] = 1;
    }
    const focus = path ? -1 : hover >= 0 ? hover : selected;
    let pathNodes: Uint8Array | null = null;
    let pathEdges: Set<string> | null = null;
    if (path) {
      pathNodes = new Uint8Array(n);
      pathEdges = new Set();
      path.forEach((node, k) => {
        pathNodes![node] = 1;
        if (k > 0) pathEdges!.add(`${path[k - 1]},${node}`);
      });
    }
    let near: Uint8Array | null = null;
    let labelled: Uint8Array | null = null;
    if (focus >= 0) {
      near = new Uint8Array(n);
      labelled = new Uint8Array(n);
      for (const m of model.adj[focus]) near[m] = 1;
      // Naming every neighbour of a hub would bury the picture: the best-connected ones only.
      [...model.adj[focus]].sort((a, b) => model.adj[b].length - model.adj[a].length).slice(0, 18).forEach((m) => (labelled![m] = 1));
    }
    const tinted = new Map<string, string>();
    const strength = (scope ? 0.34 : 0.2) * (theme.dark ? 1.25 : 1);
    const tints = colors.map((c) => {
      let tint = tinted.get(c);
      if (!tint) tinted.set(c, (tint = c === theme.neutral ? (scope ? theme.edgeScope : theme.edge) : mix(c, theme.bg, strength)));
      return tint;
    });
    view.current = { theme, colors, tints, visible, scope, focus, near, labelled, showInter, path: pathNodes, pathEdges };
    setShownCount(visible.reduce((sum, v) => sum + v, 0));
    sigma.setSetting("labelSize", Math.round(12 * (settings.fontSize / 17)));
    // Inside a single sub-topic there is room to name most pages; further out, only the big ones.
    sigma.setSetting("labelRenderedSizeThreshold", sub || focus >= 0 ? 4 : cluster ? 9 : 7.5);
    sigma.refresh({ skipIndexation: true });
  }, [model, kb, clustering, cluster, scopeNodes, selected, hover, colorMode, kinds, minLinks, showInter, theme, settings.fontSize, hasXy, sub, path, time, times, fresh]);


  // ── the camera follows the address ──
  const fit = useCallback((nodes: number[] | null, centre = -1) => {
    const sigma = renderer.current;
    if (!sigma) return;
    const camera = sigma.getCamera();
    const duration = still() ? 0 : 480;
    if (!nodes || nodes.length === 0) {
      void camera.animate({ x: 0.5, y: 0.5, ratio: 1.05, angle: 0 }, { duration });
      return;
    }
    const xs: number[] = [];
    const ys: number[] = [];
    for (const i of nodes) {
      const data = sigma.getNodeDisplayData(i);
      if (!data) continue;
      xs.push(data.x);
      ys.push(data.y);
    }
    if (!xs.length) return;
    xs.sort((a, b) => a - b);
    ys.sort((a, b) => a - b);
    // A few stragglers should not decide the frame.
    const lo = Math.floor(xs.length * 0.02);
    const hi = Math.max(lo, Math.ceil(xs.length * 0.98) - 1);
    const extent = Math.max(xs[hi] - xs[lo], ys[hi] - ys[lo]);
    const at = centre >= 0 ? sigma.getNodeDisplayData(centre) : undefined;
    if (at) {
      // A page: keep it in the middle, close enough to read the names around it.
      void camera.animate({ x: at.x, y: at.y, ratio: Math.min(0.45, Math.max(0.08, extent * 1.3)), angle: 0 }, { duration });
    } else {
      const ratio = Math.min(1.1, Math.max(0.05, extent * 1.45));
      void camera.animate({ x: (xs[lo] + xs[hi]) / 2, y: (ys[lo] + ys[hi]) / 2, ratio, angle: 0 }, { duration });
    }
  }, []);

  const ready = settled && hasXy && !!clustering;
  useEffect(() => {
    if (!ready || !model) return;
    // After sigma has taken in the final positions.
    const id = window.setTimeout(() => {
      if (path) fit(path);
      else if (selected >= 0) fit(model.adj[selected], selected);
      else fit(scopeNodes);
    }, 30);
    return () => window.clearTimeout(id);
  }, [ready, model, selected, scopeNodes, fit, path]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = targetRef.current;
      if (t.n) go(mapHref({ c: t.c, s: t.s }));
      else if (t.s) go(mapHref({ c: t.c }));
      else if (t.c) go(mapHref());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ── find a page on the map ──
  const [find, setFind] = useState("");
  const matches = useMemo(() => {
    if (!kb || !model || !find.trim()) return [];
    return titleMatches(kb, find, 40).filter((i) => model.nodeOf[i] >= 0).slice(0, 8);
  }, [kb, model, find]);

  useEffect(positionLabels);

  if (!kb || !model) return null;
  if (model.pages.length === 0) {
    return <div className="waiting"><h2>{t("No links to draw yet")}</h2><p className="muted">{t("The pages in this KB are not linked to each other yet.")}</p></div>;
  }

  // Names on the map itself: the clusters, or the sub-topics of the cluster in view.
  const named: { item: Cluster; href: string }[] = [];
  if (placed && selected < 0) {
    // Every sizeable group is named, with or without a colour of its own: the name is
    // what identifies it, the colour only helps.
    const sizeable = (list: Cluster[], least: number) => list.filter((c) => c.slot >= 0 || c.nodes.length >= least).slice(0, 14);
    if (cluster && !sub) sizeable(cluster.subs, 12).forEach((s) => named.push({ item: s, href: mapHref({ c: cluster.key, s: s.key }) }));
    else if (!cluster) sizeable(placed.clusters, Math.max(12, model.pages.length * 0.02)).forEach((c) => named.push({ item: c, href: mapHref({ c: c.key }) }));
  }
  const zoom = (factor: number) => {
    const camera = renderer.current?.getCamera();
    if (camera) void camera.animate({ ratio: camera.ratio * factor }, { duration: still() ? 0 : 200 });
  };

  return (
    <div className="map">
      <div className="map-stage">
        <div className="map-canvas" ref={stage} />
        <div className="map-labels" ref={labels} aria-hidden={colorMode !== "cluster"}>
          {colorMode === "cluster" && named.map(({ item, href }) => (
            <a key={item.key} href={href} className="map-label" data-x={item.x} data-y={item.y} title={tn(item.nodes.length, "{n} page · click to zoom in", "{n} pages · click to zoom in")}>
              <i style={{ background: item.slot >= 0 ? theme.palette[item.slot] : theme.neutral }} /><b lang={textLang(item.label)}>{short(item.label)}</b>
              <span className="count">{num(item.nodes.length)}</span>
            </a>
          ))}
        </div>

        <div className="map-top">
          <nav className="crumbs" aria-label={t("Location")}>
            <a href={mapHref()} className={!cluster && selected < 0 ? "here" : ""}>{t("Whole map")}</a>
            {cluster && <><span>›</span><a href={mapHref({ c: cluster.key })} className={!sub && selected < 0 ? "here" : ""}><Own text={short(cluster.label)} /></a></>}
            {sub && <><span>›</span><a href={mapHref({ c: cluster!.key, s: sub.key })} className={selected < 0 ? "here" : ""}><Own text={short(sub.label)} /></a></>}
            {selected >= 0 && <><span>›</span><b className="here" lang={langOf(kb.pages[model.pages[selected]])}>{short(kb.pages[model.pages[selected]].title)}</b></>}
          </nav>
          <div className="map-find">
            <Icon name="search" />
            <input
              type="search" placeholder={t("Find a page on the map…")} value={find} lang={textLang(find)} aria-label={t("Find a page on the map")}
              onChange={(e) => setFind(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches[0] !== undefined) {
                  go(mapHref({ n: kb.pages[matches[0]].path }));
                  setFind("");
                }
              }}
            />
            {matches.length > 0 && (
              <ul>
                {matches.map((i) => (
                  <li key={i}>
                    <a href={mapHref({ n: kb.pages[i].path })} onClick={() => setFind("")}><PageTitle page={kb.pages[i]} /></a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="map-tools">
          <div className="seg" role="group" aria-label={t("Colour by")}>
            {([["cluster", t("Topic##cluster")], ["kind", t("Type")], ["recency", t("Age")]] as [ColorMode, string][]).map(([id, text]) => (
              <button key={id} className={colorMode === id ? "on" : ""} aria-pressed={colorMode === id} onClick={() => setColorMode(id)}>{text}</button>
            ))}
          </div>
          <button className={`map-btn ${optionsOpen ? "on" : ""}`} onClick={() => setOptionsOpen((o) => !o)} aria-expanded={optionsOpen} title={t("Filter")}>
            <Icon name="filter" />
          </button>
          <button className="map-btn" onClick={() => zoom(1 / 1.6)} title={t("Zoom in")} aria-label={t("Zoom in")}>+</button>
          <button className="map-btn" onClick={() => zoom(1.6)} title={t("Zoom out")} aria-label={t("Zoom out")}>−</button>
          <button className="map-btn" onClick={() => fit(selected >= 0 ? null : scopeNodes)} title={t("Show all")} aria-label={t("Show all")}><Icon name="fit" /></button>
          {optionsOpen && (
            <div className="map-options">
              <label className="check"><input type="checkbox" checked={kinds.article} onChange={(e) => setKinds({ ...kinds, article: e.target.checked })} />{t("Articles")}</label>
              <label className="check"><input type="checkbox" checked={kinds.concept} onChange={(e) => setKinds({ ...kinds, concept: e.target.checked })} />{t("Concepts")}</label>
              <label className="check"><input type="checkbox" checked={kinds.stub} onChange={(e) => setKinds({ ...kinds, stub: e.target.checked })} />{t("Stubs (no content yet)")}</label>
              <label className="field">
                <span>{t("Minimum links: {n}", { n: minLinks })}</span>
                <input type="range" min={1} max={12} value={minLinks} onChange={(e) => setMinLinks(Number(e.target.value))} />
              </label>
              <label className="check"><input type="checkbox" checked={showInter} onChange={(e) => setShowInter(e.target.checked)} />{t("Show cross-topic links on the whole map")}</label>
            </div>
          )}
        </div>

        <div className="map-bottom">
          <div className="map-time" role="group" aria-label={t("Time")}>
            <div className="seg">
              <button className={time.mode === "all" ? "on" : ""} aria-pressed={time.mode === "all"} onClick={() => { setTime({ mode: "all" }); setPlaying(false); }}>{t("All")}</button>
              {fresh.size > 0 && (
                <button className={time.mode === "fresh" ? "on" : ""} aria-pressed={time.mode === "fresh"} onClick={() => { setTime({ mode: "fresh" }); setPlaying(false); }} title={t("Pages added since your last visit")}>{t("New##pages")}</button>
              )}
              {periods().map(([days, text]) => (
                <button
                  key={days}
                  className={time.mode === "days" && time.days === days ? "on" : ""}
                  aria-pressed={time.mode === "days" && time.days === days}
                  onClick={() => { setTime({ mode: "days", days }); setPlaying(false); }}
                >{text}</button>
              ))}
              {months.length > 2 && (
                <button
                  className={time.mode === "timeline" ? "on" : ""}
                  aria-pressed={time.mode === "timeline"}
                  onClick={() => { setTime({ mode: "timeline", month: 0 }); setPlaying(true); }}
                  title={t("Watch the KB grow month by month from the first month")}
                >▶ {t("Timeline")}</button>
              )}
            </div>
            {time.mode === "timeline" && (
              <div className="map-timeline">
                <button className="map-btn" onClick={() => {
                  if (!playing && time.month >= months.length - 2) setTime({ mode: "timeline", month: 0 });
                  setPlaying((p) => !p);
                }} aria-label={playing ? t("Pause") : t("Play")}>{playing ? "❚❚" : "▶"}</button>
                <input
                  type="range" min={0} max={Math.max(0, months.length - 2)} value={time.month} aria-label={t("Go to month")}
                  onChange={(e) => { setPlaying(false); setTime({ mode: "timeline", month: Number(e.target.value) }); }}
                />
                <b>{monthLabel(months[time.month])}</b>
              </div>
            )}
            {time.mode !== "all" && <span className="muted small">{tn(model.pages.length, "Showing {shown} / {n} page", "Showing {shown} / {n} pages", { shown: shownCount })}</span>}
          </div>
        {colorMode !== "cluster" && (
          <div className="map-legend">
            {colorMode === "kind" ? (
              <><span><i style={{ background: theme.palette[0] }} />{t("Article")}</span><span><i style={{ background: theme.palette[2] }} />{t("Concept")}</span><span><i style={{ background: theme.neutral }} />{t("Stub")}</span></>
            ) : (
              <>{[t("Within 7 days"), t("Within 30 days"), t("Within 90 days")].map((text, k) => <span key={text}><i style={{ background: theme.recency[k] }} />{text}</span>)}<span><i style={{ background: theme.neutral }} />{t("Older")}</span></>
            )}
          </div>
        )}
        </div>

        {progress !== null && !failed && (
          <div className="map-progress" role="status">
            {t("Building the map…")} {percent(progress)}
            <progress value={progress} max={1} />
          </div>
        )}
        {failed && <div className="map-progress notice error" role="alert">{t("Could not draw the map: {why}", { why: failed })}</div>}
      </div>

      {clustering && (
        <MapPanel
          model={model} clustering={clustering} cluster={cluster} sub={sub} selected={selected} target={target} path={path} toNode={toNode}
          palette={theme.palette} neutral={theme.neutral}
        />
      )}
    </div>
  );
}
