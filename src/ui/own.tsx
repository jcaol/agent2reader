import { Fragment, type ReactNode } from "react";
import { pageLang, textLang } from "../lib/content-lang";
import { comma } from "../lib/i18n";
import type { CatalogPage } from "../lib/types";
import { useApp } from "./ctx";

/** A text of the KB or of the person who reads, in its own language and fonts, not the interface's (lib/content-lang.ts). */
export const Own = ({ text, className }: { text: string; className?: string }) => <span lang={textLang(text)} className={className}>{text}</span>;

/** The language of a page, for what is shown of it. */
export function usePageLang(): (page: CatalogPage) => string | undefined {
  const { contents, kb } = useApp();
  return (page) => pageLang(page, contents.get(page.path), kb?.notes);
}

export function PageTitle({ page, className }: { page: CatalogPage; className?: string }) {
  return <span lang={usePageLang()(page)} className={className}>{page.title}</span>;
}

/** Stands in a sentence for something that is not a plain text: `put` puts it there. */
export const SLOT = "\ufffc";
/** put(t('Back to "{title}"', { title: SLOT }), <PageTitle ... />) */
export function put(sentence: string, node: ReactNode): ReactNode {
  const at = sentence.indexOf(SLOT);
  return at < 0 ? sentence : <>{sentence.slice(0, at)}{node}{sentence.slice(at + SLOT.length)}</>;
}

/** Names in a row, each in its own language. */
export const OwnList = ({ items }: { items: ReactNode[] }) => (
  <>{items.map((item, i) => <Fragment key={i}>{i > 0 && comma()}{item}</Fragment>)}</>
);
