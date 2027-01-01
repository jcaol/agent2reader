import { textLang } from "../lib/content-lang";
import { gap, t, tn } from "../lib/i18n";
import { PageRow } from "./common";
import { useApp } from "./ctx";
import { Own, put, SLOT } from "./own";
import { tx } from "./tx";

/** A link with no page behind it: instead of a dead end, show who talks about it. */
export function GhostView({ name }: { name: string }) {
  const { kb } = useApp();
  if (!kb) return null;
  const refs = (kb.ghostRefs.get(name) ?? []).map((i) => kb.pages[i]);
  return (
    <div className="page-col">
      <header className="home-head">
        <p className="muted">{t("Topic without a page")}</p>
        <h1 lang={textLang(name)}>{name}</h1>
        <p className="muted">
          {tx("The KB has no page on this topic yet. It may appear after the next compile or <code>a2kb stubs</code>.", { code: (text) => <code>{text}</code> })}
          {gap(true)}{tn(refs.length, "{n} page mentions it:", "{n} pages mention it:")}
        </p>
      </header>
      <ul className="rows">
        {refs.map((p) => <PageRow key={p.path} page={p} showKind />)}
      </ul>
      {refs.length === 0 && <p className="muted empty">{t("No pages mention this topic yet.")}</p>}
      <p><a className="btn" href={`#/search?q=${encodeURIComponent(name)}`}><span>{put(t("Search all text for “{text}”", { text: SLOT }), <Own text={name} />)}</span></a></p>
    </div>
  );
}
