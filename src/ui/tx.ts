import { createElement, Fragment, type ReactNode } from "react";
import { fill, phrase, type Values } from "../lib/i18n";

/**
 * A sentence with a link or other element in it, as one text to translate:
 *   tx("Go to <a>Settings</a>.", { a: (text) => <a href="#/settings">{text}</a> })
 * Only the text's own tags count: a value that looks like one stays text.
 */
export function tx(en: string, tags: Record<string, (text: string) => ReactNode>, values?: Values): ReactNode {
  const parts: ReactNode[] = [];
  const text = phrase(en);
  let from = 0;
  for (const m of text.matchAll(/<(\w+)>(.*?)<\/\1>/g)) {
    parts.push(fill(text.slice(from, m.index), values), tags[m[1]]?.(fill(m[2], values)) ?? fill(m[2], values));
    from = m.index + m[0].length;
  }
  parts.push(fill(text.slice(from), values));
  return createElement(Fragment, null, ...parts);
}
