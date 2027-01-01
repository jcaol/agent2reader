import { leadingHeading, pathKey } from "../../src/lib/links";
import { inlineTags, linkedFiles, slugify, wikiTargets } from "./links.js";
import type { Frontmatter, NoteRules } from "./preset.js";

/**
 * What a page says about itself, for every layout but agent2kb. Pages come from people,
 * their note tools and LLMs with no schema in common, so each fact is looked for in the places
 * where those really put it, the plainest statement first. Nothing is guessed: a note that
 * gives no date has none.
 *
 * Raise NOTES_VERSION with any change that gives an unchanged file another title, date, tag,
 * link, kind or trust (preset.ts): it is part of what `Page.rules` says, which makes the Cloudflare-only site read
 * its stored pages again and every device fetch the catalogue.
 */
export const NOTES_VERSION = 4;

/** `Date Created`, `date-created`: one field, written as people do. An exact name wins. */
export function fieldNames(fm: Frontmatter): Frontmatter {
  const out = Object.create(null) as Frontmatter;
  for (const [key, value] of Object.entries(fm)) {
    const name = key.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (name === key || !(name in out)) out[name] = value;
  }
  return out;
}

/** Logseq's page properties: `name:: value` lines at the very top. */
export function pageProperties(body: string): Frontmatter {
  const out = Object.create(null) as Frontmatter;
  for (const line of body.split("\n", 50)) {
    const m = /^(?:- )?([A-Za-z][\w-]*):: ?(.*)$/.exec(line.trimEnd());
    if (!m) break;
    out[m[1]] = m[2].trim();
  }
  return out;
}

const DATE_FIELDS = [
  "date", "created", "date_published", "date_ingested",
  "published", "publishdate", "pubdate", "created_at", "date_created", "ingested",
  "updated", "last_updated", "updated_at", "date_updated", "date_modified", "modified", "last_modified", "lastmod",
];

/** Year, month and day as a date, if there is such a day. */
function day(y: string, m: string, d: string): string {
  const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const at = new Date(`${iso}T00:00:00Z`);
  return +y >= 1900 && +y < 2100 && !Number.isNaN(at.getTime()) && at.toISOString().startsWith(iso) ? iso : "";
}

/** A field's date: ISO or `2026/1/5`, `20260105`, `[[2026-01-05]]`, or a time stamp (Dendron: milliseconds). */
function dateOf(value: unknown): string {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  const s = typeof value === "number" || typeof value === "string" ? String(value).trim().replace(/^\[\[/, "") : "";
  const m = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?!\d)/.exec(s);
  if (m) return day(m[1], m[3], m[4]);
  const c = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (c) return day(c[1], c[2], c[3]);
  if (!/^\d{10}(\d{3})?$/.test(s)) return "";
  const [y, mo, d] = new Date(Number(s) * (s.length === 10 ? 1000 : 1)).toISOString().slice(0, 10).split("-");
  return day(y, mo, d);
}

/** `2026-01-05 stand-up`, `2026_01_05` (Logseq), `20260105`, `202601051230` (a Zettelkasten number). */
const DATE_IN_NAME = /^(\d{4})([-_.]?)(\d{2})\2(\d{2})(?:\d{4}|\d{6})?(?!\d)/;
/** `**Date:** 2026-02-03`, `> Updated: 2026-04-03`: how an LLM dates a page when it writes no frontmatter. */
const DATE_LINE = /^[\s>*_-]*(?:date|created|published|updated|last updated|last modified)\b[\s*_]*:[\s*_]*(\d{4}-\d{2}-\d{2})(?!\d)/i;

function noteDate(fields: Frontmatter, stem: string, body: string): string {
  const nested = fields.metadata && typeof fields.metadata === "object" ? (fields.metadata as Frontmatter).modified : undefined;
  for (const value of [...DATE_FIELDS.map((f) => fields[f]), nested]) {
    const date = dateOf(value);
    if (date) return date;
  }
  const m = DATE_IN_NAME.exec(stem);
  const named = m ? day(m[1], m[3], m[4]) : "";
  if (named) return named;
  for (const line of body.slice(0, 2000).split("\n", 15)) {
    const date = DATE_LINE.exec(line)?.[1];
    if (date) return dateOf(date);
  }
  return "";
}

/** Tags as people write them in a field: a list, `a, b`, `#a #b`, `[[a]]`. */
function fieldTags(value: unknown, list: (value: unknown) => string[]): string[] {
  const text = typeof value === "string" && /^#\S+(\s+#\S+)+$/.test(value.trim()) ? value.trim().split(/\s+/) : value;
  return list(text).map((t) => t.replace(/^#/, "").replace(/^\[\[(.*)\]\]$/, "$1"));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** What `2026_01_05.md`, a Logseq journal, is called in links: `Jan 5th, 2026` unless set otherwise. */
function journalNames(stem: string): string[] {
  const m = /^(\d{4})_(\d{2})_(\d{2})$/.exec(stem);
  if (!m || !day(m[1], m[2], m[3])) return [];
  const d = Number(m[3]);
  const th = d > 10 && d < 14 ? "th" : (["th", "st", "nd", "rd"][d % 10] ?? "th");
  return [`${m[1]}-${m[2]}-${m[3]}`, `${MONTHS[Number(m[2]) - 1]} ${d}${th}, ${m[1]}`];
}

/** The name in a file name: Notion puts a page's number after it. */
const nameOf = (stem: string) => stem.replace(/ [0-9a-f]{32}$/, "") || stem;

export interface NoteFacts {
  title: string;
  date: string;
  tags: string[];
  aliases: string[];
  targets: string[];
  weak: string[];
  files: string[];
}

export function noteFacts(rules: NoteRules, path: string, stem: string, fields: Frontmatter, body: string, helpers: { list: (v: unknown) => string[]; text: (v: unknown) => string }): NoteFacts {
  const { list, text } = helpers;
  // What could not be decoded (an old Chinese or Japanese encoding) names nothing.
  const readable = (s: string) => (s.includes("\ufffd") ? "" : s);
  const given = readable(text(fields.title));
  const heading = readable(leadingHeading(body)?.text ?? "");
  const name = nameOf(stem);
  const weak = journalNames(stem);
  let title = given;
  if (rules.title === "heading") {
    // `name:` is what a coding agent's memory files are linked by.
    const called = readable(text(fields.name));
    title ||= heading || called || weak[0] || name.replace(/___|%2F/gi, "/");
    if (!given && heading) weak.push(heading);
    if (called) weak.push(called);
  } else {
    const same = slugify(heading).toLowerCase() === slugify(name).toLowerCase();
    title ||= heading && same ? heading : name;
  }
  if (name !== stem) weak.push(name);
  const tags = new Map<string, string>();
  for (const tag of [...fieldTags(fields.tags ?? fields.tag, list), ...(rules.inlineTags ? inlineTags(body) : [])]) {
    if (readable(tag) && !tags.has(tag.toLowerCase())) tags.set(tag.toLowerCase(), tag);
  }
  return {
    title,
    date: noteDate(fields, stem, body),
    tags: [...tags.values()],
    aliases: list(fields.aliases ?? fields.alias),
    targets: wikiTargets(body),
    weak,
    files: linkedFiles(path, body).filter((f) => pathKey(f) !== pathKey(path)),
  };
}
