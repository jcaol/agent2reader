import { t } from "../lib/i18n";
import { pageHref } from "../lib/links";
import type { KbIndex } from "../lib/kb";
import { usePageLang } from "./own";

const MAX_NODES = 14;

/**
 * The page and its direct neighbours, nothing else. A whole-vault graph of thousands of
 * nodes is a hairball; the useful question while reading is "what is next to this page".
 */
export function LocalGraph({ kb, index }: { kb: KbIndex; index: number }) {
  const langOf = usePageLang();
  const out = kb.pages[index].links;
  const inc = kb.backlinks[index];
  const both = new Set(out.filter((i) => inc.includes(i)));
  // Articles first, then the best-connected neighbours.
  const neighbours = [...new Set([...inc, ...out])]
    .sort((a, b) => rank(kb, b) - rank(kb, a))
    .slice(0, MAX_NODES);
  if (neighbours.length === 0) return null;

  const size = 300;
  const c = size / 2;
  const r = 98;
  return (
    <svg className="graph" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t("Local link graph")}>
      {neighbours.map((n, k) => {
        const a = (2 * Math.PI * k) / neighbours.length - Math.PI / 2;
        const x = c + r * Math.cos(a);
        const y = c + r * Math.sin(a);
        const page = kb.pages[n];
        const cls = both.has(n) ? "both" : inc.includes(n) ? "in" : "out";
        const label = page.title.length > 8 ? `${page.title.slice(0, 7)}…` : page.title;
        return (
          <a key={n} href={pageHref(page.path)}>
            <title>{page.title}</title>
            <line x1={c} y1={c} x2={x} y2={y} className={`edge ${cls}`} />
            <circle cx={x} cy={y} r={page.kind === "concept" ? 5 : 7} className={`node kind-${page.kind}`} />
            <text x={x} y={y + (y > c ? 19 : -11)} textAnchor="middle" lang={langOf(page)}>{label}</text>
          </a>
        );
      })}
      <circle cx={c} cy={c} r={10} className="node self" />
    </svg>
  );
}

function rank(kb: KbIndex, i: number): number {
  const kind = kb.pages[i].kind;
  return (kind === "article" || kind === "topic" ? 1000 : 0) + kb.backlinks[i].length;
}
