import { type ReactNode, useMemo, useState } from "react";
import { textLang } from "../lib/content-lang";
import { ghostHref, mapHref, type MapTarget, pageHref, tagHref } from "../lib/links";
import { type Cluster, type Clustering, findBridges, findGaps, type MapModel, wantedTopics } from "../lib/map";
import { titleMatches } from "../lib/search";
import { summaryOf } from "../lib/markdown";
import { KindBadge, PageDate } from "./common";
import { useApp } from "./ctx";
import { Icon } from "./Icon";
import { Own, OwnList, PageTitle, put, SLOT, usePageLang } from "./own";
import { go } from "./router";
import { num, t, tn } from "../lib/i18n";

interface Props {
  model: MapModel;
  clustering: Clustering;
  cluster: Cluster | null;
  sub: Cluster | null;
  /** Node id of the selected page, or -1. */
  selected: number;
  target: MapTarget;
  /** The chain of links from the selected page to `target.to`, when one was asked for. */
  path: number[] | null;
  toNode: number;
  palette: string[];
  neutral: string;
}

const askHref = (question: string) => `#/ask?q=${encodeURIComponent(question)}`;

/** Beside the map: what the current view is, what is in it, and where it could lead. */
export function MapPanel(props: Props) {
  const { selected, cluster } = props;
  // On a phone the panel is a sheet over the map; it can be folded away.
  const [open, setOpen] = useState(true);
  return (
    <aside className={open ? "map-panel" : "map-panel shut"}>
      <button className="map-grip" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? t("Hide details") : t("Show details")}><i /></button>
      <div className="map-panel-body">
        {selected >= 0 && props.target.to ? <PathCard {...props} />
          : selected >= 0 ? <PageCard {...props} /> : cluster ? <ClusterCard {...props} /> : <Overview {...props} />}
      </div>
    </aside>
  );
}

function Dot({ color }: { color: string }) {
  return <i className="map-dot" style={{ background: color }} />;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="map-sec">
      <h3>{title}</h3>
      {hint && <p className="muted small">{hint}</p>}
      {children}
    </section>
  );
}

function ClusterRow({ item, href, color }: { item: Cluster; href: string; color: string }) {
  return (
    <li>
      <a href={href} className="map-row">
        <Dot color={color} />
        <Own className="grow" text={item.label} />
        <span className="count">{num(item.nodes.length)}</span>
      </a>
    </li>
  );
}

function Overview({ model, clustering, palette, neutral }: Props) {
  const { kb } = useApp();
  const main = clustering.clusters.filter((c) => c.slot >= 0);
  const rest = clustering.clusters.filter((c) => c.slot < 0);
  const restPages = rest.reduce((sum, c) => sum + c.nodes.length, 0);
  const bridges = useMemo(() => findBridges(model, clustering, null, 6), [model, clustering]);
  const gaps = useMemo(() => findGaps(model, clustering, 4), [model, clustering]);
  const wanted = useMemo(() => (kb ? wantedTopics(model, kb, null, 10) : []), [model, kb]);
  if (!kb) return null;
  const path = (node: number) => kb.pages[model.pages[node]].path;
  return (
    <>
      <h2>{t("Knowledge map")}</h2>
      <p className="muted small">
        {[
          tn(model.pages.length, "{n} page", "{n} pages##on the map"), tn(model.edges.length / 3, "{n} link", "{n} links"),
          tn(main.length, "{n} main topic", "{n} main topics"),
        ].join(" · ")}
      </p>
      <p className="map-hint">{t("Click a topic name to zoom in; click a dot to see which pages it links to; double-click to open a page.")}</p>

      <Section title={t("Topics")}>
        <ul className="map-list">
          {main.map((c) => <ClusterRow key={c.key} item={c} href={mapHref({ c: c.key })} color={palette[c.slot]} />)}
        </ul>
        {rest.length > 0 && (
          <details className="map-more">
            <summary><Dot color={neutral} />{tn(rest.length, "{n} other small topic", "{n} other small topics")}<span className="count">{num(restPages)}</span></summary>
            <ul className="map-list">
              {rest.slice(0, 20).map((c) => <ClusterRow key={c.key} item={c} href={mapHref({ c: c.key })} color={neutral} />)}
            </ul>
          </details>
        )}
      </Section>

      <h2 className="map-idea"><Icon name="bulb" />{t("Ideas")}</h2>

      {bridges.length > 0 && (
        <Section title={t("Bridge pages")} hint={t("Pages that link several topics; new ideas often appear where they meet.")}>
          <ul className="map-list">
            {bridges.map((b) => (
              <li key={b.node}>
                <a href={mapHref({ n: path(b.node) })} className="map-row two">
                  <PageTitle className="grow" page={kb.pages[model.pages[b.node]]} />
                  <span className="muted small">
                    {put(t("Links to {topics}", { topics: SLOT }), <OwnList items={b.spans.slice(0, 3).map((s) => <Own text={clustering.clusters[s.cluster].label} />)} />)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {gaps.length > 0 && (
        <Section title={t("Unconnected topics")} hint={t("Neither is small, but they have far fewer links between them than expected. Worth asking why.")}>
          <ul className="map-list">
            {gaps.map((g) => {
              const a = clustering.clusters[g.a];
              const b = clustering.clusters[g.b];
              const question = t('The topics "{a}" and "{b}" are barely connected in my KB. How are they related? Are there approaches or conclusions one could borrow from the other?', { a: a.label, b: b.label });
              return (
                <li key={`${g.a}-${g.b}`} className="map-gap">
                  <div>
                    <a href={mapHref({ c: a.key })}><Dot color={palette[a.slot]} /><Own text={a.label} /></a>
                    <span className="muted"> × </span>
                    <a href={mapHref({ c: b.key })}><Dot color={palette[b.slot]} /><Own text={b.label} /></a>
                  </div>
                  <div className="muted small">
                    {tn(g.links, "{n} link (about {expected} expected for their size)", "{n} links (about {expected} expected for their size)", { expected: Math.round(g.expected) })} · <a href={askHref(question)}>{t("Ask AI")}</a>
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {wanted.length > 0 && (
        <Section title={t("Often mentioned, no page yet")} hint={t("The KB telling you what it is still missing.")}>
          <div className="chips">
            {wanted.map(([name, count]) => (
              <a key={name} className="tag ghost" href={ghostHref(name)}><Own text={name} /><span className="count">{num(count)}</span></a>
            ))}
          </div>
        </Section>
      )}

      {model.orphans.length > 0 && (
        <Section title={t("Pages with no links ({n})", { n: model.orphans.length })} hint={t("They are not on the map.")}>
          <ul className="map-list">
            {model.orphans.slice(0, 6).map((i) => (
              <li key={i}><a className="map-row" href={pageHref(kb.pages[i].path)}><PageTitle className="grow" page={kb.pages[i]} /></a></li>
            ))}
          </ul>
        </Section>
      )}

      <button
        className="btn wide"
        onClick={() => go(mapHref({ n: path(Math.floor(Math.random() * model.pages.length)) }))}
      >
        {t("Take me to a random page")}
      </button>
    </>
  );
}

function ClusterCard({ model, clustering, cluster, sub, palette, neutral }: Props) {
  const { kb } = useApp();
  const scope = sub ?? cluster!;
  const bridges = useMemo(() => findBridges(model, clustering, scope.nodes, 6), [model, clustering, scope]);
  const wanted = useMemo(() => (kb ? wantedTopics(model, kb, scope.nodes, 8) : []), [model, kb, scope]);
  if (!kb || !cluster) return null;
  const page = (node: number) => kb.pages[model.pages[node]];
  const here: MapTarget = { c: cluster.key, s: sub?.key };
  const color = sub ? (sub.slot >= 0 ? palette[sub.slot] : neutral) : cluster.slot >= 0 ? palette[cluster.slot] : neutral;
  const newest = scope.nodes
    .map(page)
    .filter((p) => p.kind === "article" || p.kind === "topic")
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);
  const question = t('Summarise the key points on the topic "{topic}" in my KB: what conclusions are shared, what claims contradict each other, and what deserves further research?', { topic: scope.label });
  return (
    <>
      <a className="map-up" href={mapHref(sub ? { c: cluster.key } : {})}><Icon name="back" />{sub ? <Own text={cluster.label} /> : t("Whole map")}</a>
      <h2><Dot color={color} /><Own text={scope.label} /></h2>
      <p className="muted small">{tn(scope.nodes.length, "{n} page, {articles} of them articles", "{n} pages, {articles} of them articles", { articles: scope.articles })}</p>
      <p className="row-actions"><a className="btn" href={askHref(question)}><Icon name="spark" />{t("Ask AI about this topic")}</a></p>

      {!sub && cluster.subs.length > 1 && (
        <Section title={t("Subtopics")} hint={t("Shown in different colours on the map. Click one to zoom in further.")}>
          <ul className="map-list">
            {cluster.subs.slice(0, 12).map((s) => (
              <ClusterRow key={s.key} item={s} href={mapHref({ c: cluster.key, s: s.key })} color={s.slot >= 0 ? palette[s.slot] : neutral} />
            ))}
          </ul>
        </Section>
      )}

      <Section title={t("Core pages")} hint={t("The most linked pages in this topic.")}>
        <ul className="map-list">
          {scope.hubs.slice(0, 8).map((n) => (
            <li key={n}>
              <a className="map-row" href={mapHref({ ...here, n: page(n).path })}>
                <PageTitle className="grow" page={page(n)} /><span className="count">{num(model.adj[n].length)}</span>
              </a>
            </li>
          ))}
        </ul>
      </Section>

      {newest.length > 0 && (
        <Section title={t("Latest articles")}>
          <ul className="map-list">
            {newest.map((p) => (
              <li key={p.path}>
                <a className="map-row" href={mapHref({ ...here, n: p.path })}>
                  <PageTitle className="grow" page={p} /><PageDate date={p.date} className="muted small" short />
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(bridges.length > 0 || wanted.length > 0) && <h2 className="map-idea"><Icon name="bulb" />{t("Ideas")}</h2>}
      {bridges.length > 0 && (
        <Section title={t("Paths to other topics")} hint={t("Pages in this topic with the most links outside it.")}>
          <ul className="map-list">
            {bridges.map((b) => (
              <li key={b.node}>
                <a href={mapHref({ ...here, n: page(b.node).path })} className="map-row two">
                  <PageTitle className="grow" page={page(b.node)} />
                  <span className="muted small">→ <OwnList items={b.spans.slice(0, 3).map((s) => <Own text={clustering.clusters[s.cluster].label} />)} /></span>
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {wanted.length > 0 && (
        <Section title={t("Pages this topic still lacks")}>
          <div className="chips">
            {wanted.map(([name, count]) => (
              <a key={name} className="tag ghost" href={ghostHref(name)}><Own text={name} /><span className="count">{num(count)}</span></a>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

function PageCard({ model, clustering, selected, target, palette, neutral }: Props) {
  const { kb, contents } = useApp();
  const [all, setAll] = useState(false);
  const langOf = usePageLang();
  if (!kb) return null;
  const page = kb.pages[model.pages[selected]];
  const content = contents.get(page.path)?.content;
  const home = clustering.clusters[clustering.of[selected]];
  const weight = (n: number) => {
    const kind = kb.pages[model.pages[n]].kind;
    return (kind === "article" || kind === "topic" ? 100_000 : 0) + model.adj[n].length;
  };
  const neighbours = [...model.adj[selected]].sort((a, b) => weight(b) - weight(a));
  const shown = all ? neighbours : neighbours.slice(0, 14);
  const reach = new Map<number, number>();
  for (const n of neighbours) reach.set(clustering.of[n], (reach.get(clustering.of[n]) ?? 0) + 1);
  const reaches = [...reach].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const colorOf = (c: Cluster) => (c.slot >= 0 ? palette[c.slot] : neutral);
  return (
    <>
      <a className="map-up" href={mapHref({ c: target.c, s: target.s })}><Icon name="back" />{target.c ? t("Back to topic") : t("Whole map")}</a>
      <div className="page-meta"><KindBadge page={page} />{page.date && <PageDate date={page.date} />}</div>
      <h2 lang={langOf(page)}>{page.title}</h2>
      {content && <p className="map-summary" lang={langOf(page)}>{summaryOf(content, 240, kb.notes)}</p>}
      {page.tags.length > 0 && (
        <div className="chips">{page.tags.slice(0, 6).map((t) => <a key={t} className="tag" href={tagHref(t)} lang={langOf(page)}>{t}</a>)}</div>
      )}
      <p className="row-actions">
        <a className="btn primary" href={pageHref(page.path)}>{t("Open page")}</a>
        <a className="btn" href={mapHref({ c: home.key })}><Dot color={colorOf(home)} /><Own text={home.label} /></a>
      </p>

      <PathFinder model={model} from={page.path} target={target} />

      <Section title={t("Linked topics")}>
        <ul className="map-list">
          {reaches.map(([c, count]) => (
            <li key={c}>
              <a className="map-row" href={mapHref({ c: clustering.clusters[c].key })}>
                <Dot color={colorOf(clustering.clusters[c])} />
                <Own className="grow" text={clustering.clusters[c].label} /><span className="count">{num(count)}</span>
              </a>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t("Linked pages ({n})", { n: neighbours.length })} hint={t("Click one to walk over to it and keep exploring.")}>
        <ul className="map-list">
          {shown.map((n) => {
            const other = kb.pages[model.pages[n]];
            return (
              <li key={n}>
                <a className="map-row" href={mapHref({ c: target.c, s: target.s, n: other.path })}>
                  <Dot color={colorOf(clustering.clusters[clustering.of[n]])} />
                  <PageTitle className="grow" page={other} />
                  {(other.kind === "article" || other.kind === "topic") && <span className="badge">{t("Article")}</span>}
                </a>
              </li>
            );
          })}
        </ul>
        {!all && neighbours.length > shown.length && (
          <button className="link-btn" onClick={() => setAll(true)}>{t("Show all {n}", { n: neighbours.length })}</button>
        )}
      </Section>
    </>
  );
}

/** "How does this page connect to that one?": pick the other end, the map draws the chain. */
function PathFinder({ model, from, target }: { model: MapModel; from: string; target: MapTarget }) {
  const { kb } = useApp();
  const [find, setFind] = useState("");
  const matches = useMemo(() => {
    if (!kb || !find.trim()) return [];
    return titleMatches(kb, find, 40).filter((i) => model.nodeOf[i] >= 0 && kb.pages[i].path !== from).slice(0, 6);
  }, [kb, model, find, from]);
  if (!kb) return null;
  const href = (to: string) => mapHref({ c: target.c, s: target.s, n: from, to });
  return (
    <Section title={t("How does it connect to another page?")} hint={t("Pick another page and the map draws the most direct chain of links between them.")}>
      <div className="map-find inline">
        <Icon name="search" />
        <input
          type="search" placeholder={t("Title of the other page…")} value={find} lang={textLang(find)} aria-label={t("Other page")}
          onChange={(e) => setFind(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches[0] !== undefined) {
              go(href(kb.pages[matches[0]].path));
              setFind("");
            }
          }}
        />
        {matches.length > 0 && (
          <ul>
            {matches.map((i) => (
              <li key={i}><a href={href(kb.pages[i].path)} onClick={() => setFind("")}><PageTitle page={kb.pages[i]} /></a></li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

function PathCard({ model, clustering, selected, toNode, path, target, palette, neutral }: Props) {
  const { kb } = useApp();
  if (!kb) return null;
  const titleOf = (n: number) => kb.pages[model.pages[n]].title;
  const pathOf = (n: number) => kb.pages[model.pages[n]].path;
  const colorOf = (n: number) => {
    const c = clustering.clusters[clustering.of[n]];
    return c.slot >= 0 ? palette[c.slot] : neutral;
  };
  const back = mapHref({ c: target.c, s: target.s, n: target.n });
  if (toNode < 0) {
    return (
      <>
        <a className="map-up" href={back}><Icon name="back" />{t("Back")}</a>
        <p className="muted">{t("The other page is not on the map (it may have no links).")}</p>
      </>
    );
  }
  const question = t('How are "{a}" and "{b}" related?', { a: titleOf(selected), b: titleOf(toNode) });
  return (
    <>
      <a className="map-up" href={back}><Icon name="back" /><span>{put(t('Back to "{title}"', { title: SLOT }), <PageTitle page={kb.pages[model.pages[selected]]} />)}</span></a>
      <h2>{t("Chain of links between the two pages")}</h2>
      {!path ? (
        <p className="muted">{t("No path of links connects these two pages: they are in separate parts of the map.")}</p>
      ) : (
        <>
          <p className="muted small">
            {tn(path.length - 1, "{n} step. The route avoids large overview pages that link to everything and prefers more specific pages.", "{n} steps. The route avoids large overview pages that link to everything and prefers more specific pages.")}
          </p>
          <ol className="path-chain">
            {path.map((n) => (
              <li key={n}>
                <Dot color={colorOf(n)} />
                <a href={pageHref(pathOf(n))}><PageTitle page={kb.pages[model.pages[n]]} /></a>
              </li>
            ))}
          </ol>
          <p className="row-actions">
            <a className="btn" href={mapHref({ c: target.c, s: target.s, n: pathOf(toNode), to: pathOf(selected) })}>{t("Reverse")}</a>
            <a className="btn" href={askHref(question)}>{t("Ask AI how they relate")}</a>
          </p>
        </>
      )}
    </>
  );
}
