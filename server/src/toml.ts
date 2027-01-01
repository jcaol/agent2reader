import type { Frontmatter } from "./preset.js";

/** No page describes itself at greater length; what comes after is not looked at. For YAML too (store.ts). */
export const MAX_FIELDS = 64_000;

/** A quoted string that starts at `at`, and where it ends. One that is not closed ends with its line. */
function quoted(s: string, at: number): { value: string; end: number } {
  const quote = s[at];
  let end = at + 1;
  while (end < s.length && s[end] !== quote && s[end] !== "\n") end += quote === '"' && s[end] === "\\" && s[end + 1] !== "\n" ? 2 : 1;
  end = Math.min(end, s.length);
  const raw = s.slice(at + 1, end);
  const next = s[end] === quote ? end + 1 : end;
  if (quote === "'" || !raw.includes("\\")) return { value: raw, end: next };
  try {
    return { value: JSON.parse(`"${raw}"`) as string, end: next };
  } catch {
    return { value: raw, end: next }; // an escape JSON does not have
  }
}

const lineEnd = (s: string, at: number): number => {
  const nl = s.indexOf("\n", at);
  return nl < 0 ? s.length : nl;
};

/**
 * The fields of a Hugo or Zola page's `+++` block that a page is described by: strings, lists
 * of strings, dates and numbers at the top level, and Zola's `[taxonomies]`. Not a TOML parser:
 * other tables, and whatever else a theme keeps there, are stepped over. It goes through the
 * text once and never back: a page is untrusted, and one that is not closed properly must not cost more.
 */
export function tomlFields(source: string): Frontmatter {
  const s = source.slice(0, MAX_FIELDS);
  const out: Frontmatter = Object.create(null) as Frontmatter;
  let table = "";
  let at = 0;
  const skip = (what: RegExp) => {
    while (at < s.length && what.test(s[at])) at++;
  };
  while (at < s.length) {
    skip(/\s/);
    if (s[at] === "[") {
      const end = lineEnd(s, at);
      table = s.slice(at, end).split("#", 1)[0].trim();
      at = end;
      continue;
    }
    let key = "";
    if (s[at] === '"' || s[at] === "'") ({ value: key, end: at } = quoted(s, at));
    else {
      const from = at;
      skip(/[\w-]/);
      key = s.slice(from, at);
    }
    skip(/[ \t]/);
    if (!key || s[at] !== "=") {
      at = lineEnd(s, at);
      continue;
    }
    at++;
    skip(/[ \t]/);
    const value = readValue();
    // A field of the page itself comes before the same one in a table.
    if (!table || (table === "[taxonomies]" && !(key in out))) out[key] = value;
    at = lineEnd(s, at);
  }
  return out;

  function readValue(): unknown {
    const long = s.startsWith('"""', at) || s.startsWith("'''", at) ? s.slice(at, at + 3) : "";
    if (long) {
      const end = s.indexOf(long, at + 3);
      const text = s.slice(at + 3, end < 0 ? s.length : end);
      at = end < 0 ? s.length : end + 3;
      return text.trim();
    }
    if (s[at] === "[") return readList();
    if (s[at] === '"' || s[at] === "'") {
      const { value, end } = quoted(s, at);
      at = end;
      return value;
    }
    const text = s.slice(at, lineEnd(s, at)).split("#", 1)[0].trim();
    return /^\d+$/.test(text) ? Number(text) : text;
  }

  /** The strings of a list; numbers and lists in it are no tags. */
  function readList(): string[] {
    const list: string[] = [];
    for (let depth = 0; at < s.length; ) {
      if (s[at] === '"' || s[at] === "'") {
        const { value, end } = quoted(s, at);
        list.push(value);
        at = end;
      } else if (s[at] === "#") at = lineEnd(s, at);
      else if (s[at] === "[") (depth++, at++);
      else if (s[at++] === "]" && --depth === 0) break;
    }
    return list;
  }
}
