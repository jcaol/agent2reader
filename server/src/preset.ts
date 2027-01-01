import { MARKDOWN_EXT } from "../../src/lib/links";

/**
 * How to read one kind of "second brain": which files are pages and what each page is.
 *
 * The app only knows page kinds (article, concept, topic, digest, ...), never folder
 * names, so supporting a new layout means writing a preset here and nothing else.
 */

export type Kind =
  | "article"
  | "concept"
  | "topic"
  | "stub"
  | "raw"
  | "digest"
  | "query_output"
  | "meta";

export const TRUST: Record<Kind, string> = {
  raw: "source",
  article: "source",
  topic: "source",
  concept: "derived",
  query_output: "derived",
  digest: "derived",
  stub: "placeholder",
  meta: "meta",
};

export type Frontmatter = Record<string, unknown>;

/**
 * How notes are read that nobody wrote for this app: their titles, dates and tags are where
 * their author's tool put them, not all in the frontmatter (see notes.ts).
 */
export interface NoteRules {
  /**
   * A page without `title:` is called by its first heading; in a vault by its file name, as in
   * Obsidian, and the heading counts only when it is the same name better written.
   */
  title: "heading" | "file name";
  /** `#tags` in the text are tags. Only where the tool says so: elsewhere `#fff` is a colour. */
  inlineTags: boolean;
}

export interface Preset {
  name: PresetName;
  /** Absent for agent2kb, whose compiler writes every field: its pages are taken as they are. */
  notes?: NoteRules;
  /** Who wrote the page, where its kind does not say so by itself (TRUST). */
  trustOf?(path: string, kind: Kind): string;
  /** The page's kind, or null when the file is not served at all. */
  kindOf(path: string, fm: Frontmatter): Kind | null;
  /** True for a path segment that hides everything under it. */
  hidden(segment: string): boolean;
}

export const PRESET_NAMES = ["agent2kb", "llm-wiki", "llm-wiki-flat", "obsidian", "logseq", "markdown"] as const;
export type PresetName = (typeof PRESET_NAMES)[number];

const lower = (path: string) => path.toLowerCase();
/** The name of a page's file, whatever its extension: `Index.markdown` is an `index.md`. */
const fileName = (path: string) => lower(path).replace(MARKDOWN_EXT, ".md").split("/").pop() ?? "";
/** node_modules: a folder source does not walk into it; in a bucket it can only be left out here. */
const dotHidden = (segment: string) => segment.startsWith(".") || segment === "node_modules";
/** agent2kb and LLM wikis keep machine state in `_meta/`, `_ops/`, `_embeddings/`. */
const machineHidden = (segment: string) => segment.startsWith(".") || segment.startsWith("_");
const wikiHidden = (segment: string) => machineHidden(segment) || segment === "node_modules";

const KINDS = new Set<string>(Object.keys(TRUST));

/** agent2kb: `source_kind` in the frontmatter, otherwise the storage layout. */
const agent2kb: Preset = {
  name: "agent2kb",
  hidden: machineHidden,
  kindOf(path, fm) {
    const top = path.split("/", 1)[0];
    if (top !== "wiki" && top !== "raw" && top !== "outputs") return null;
    if (!path.toLowerCase().endsWith(".md")) return null;
    const declared = typeof fm.source_kind === "string" ? fm.source_kind : "";
    if (KINDS.has(declared)) return declared as Kind;
    const key = lower(path);
    if (top === "raw") return "raw";
    if (key.startsWith("outputs/weekly/") || key.startsWith("outputs/monthly/")) return "digest";
    if (top === "outputs") return "query_output";
    if (key.includes("/concepts/")) return "concept";
    if (key.includes("/topics/")) return "topic";
    if (key === "wiki/index.md" || key === "wiki/log.md") return "meta";
    return "article";
  },
};

/**
 * Words people put in `type:` (or folder names) and what they mean here.
 * Default (2026-11-18): entities and people sit with concepts (things a page is about);
 * comparisons and syntheses are topics (pages that tie several concepts together);
 * sources and summaries are articles. Revisit if users want entities as their own kind.
 */
const TYPE_WORDS: Record<string, Kind> = {
  concept: "concept",
  concepts: "concept",
  entity: "concept",
  entities: "concept",
  person: "concept",
  people: "concept",
  term: "concept",
  glossary: "meta",
  source: "article",
  sources: "article",
  summary: "article",
  summaries: "article",
  article: "article",
  articles: "article",
  note: "article",
  notes: "article",
  topic: "topic",
  topics: "topic",
  comparison: "topic",
  comparisons: "topic",
  synthesis: "topic",
  syntheses: "topic",
  analysis: "topic",
  analyses: "topic",
  overview: "topic",
  digest: "digest",
  digests: "digest",
  weekly: "digest",
  query: "query_output",
  queries: "query_output",
  answer: "query_output",
  answers: "query_output",
  stub: "stub",
};

/** Files that describe the wiki rather than add to it. */
const META_FILES = new Set(["index.md", "log.md", "hot.md", "readme.md", "claude.md", "agents.md"]);

/** The word's own entry only: `type: constructor` is not Object's. */
const kindWord = (word: string): Kind | null => (Object.hasOwn(TYPE_WORDS, word) ? TYPE_WORDS[word] : null);

function fromType(fm: Frontmatter): Kind | null {
  const type = typeof fm.type === "string" ? fm.type.trim().toLowerCase() : "";
  if (!type) return null;
  if (KINDS.has(type)) return type as Kind;
  return kindWord(type);
}

function fromFolders(path: string): Kind | null {
  const folders = lower(path).split("/").slice(0, -1).reverse();
  for (const folder of folders) {
    const kind = kindWord(folder);
    if (kind && kind !== "meta") return kind;
  }
  return null;
}

/** In an LLM wiki the place says who wrote a page: people put sources into `raw/`, everything else is the LLM's. */
const wikiTrust = (path: string, kind: Kind): string =>
  path.startsWith("raw/") ? "source" : kind === "meta" || kind === "stub" ? TRUST[kind] : "derived";

/**
 * The common layout of Karpathy-pattern wikis: `raw/` sources, a `wiki/` the LLM owns
 * (often with `sources/`, `concepts/`, `entities/`), `index.md` and `log.md`, a `type:`
 * in the frontmatter. Anything outside `raw/` and `wiki/` (the schema file, tooling) is
 * not served.
 */
const llmWiki: Preset = {
  name: "llm-wiki",
  notes: { title: "heading", inlineTags: false },
  trustOf: wikiTrust,
  hidden: wikiHidden,
  kindOf(path, fm) {
    const top = path.split("/", 1)[0];
    if (top === "raw") return "raw";
    return top === "wiki" ? wikiKind(path, fm) : null;
  },
};

function wikiKind(path: string, fm: Frontmatter): Kind {
  if (META_FILES.has(fileName(path))) return "meta";
  if (typeof fm.filed_from_query === "string" && fm.filed_from_query) return "query_output";
  const kind = fromType(fm) ?? fromFolders(path) ?? "article";
  // What the LLM wrote is no source, whatever it calls it: those are in raw/ (wikiTrust).
  return kind === "raw" ? "article" : kind;
}

/** The same wiki without the `wiki/` folder: `concepts/`, `entities/`, `index.md`, ... at the top. */
const llmWikiFlat: Preset = {
  name: "llm-wiki-flat",
  notes: { title: "heading", inlineTags: false },
  trustOf: wikiTrust,
  hidden: wikiHidden,
  kindOf(path, fm) {
    if (path.startsWith("raw/")) return "raw";
    // The schema file is for the LLM, as in llm-wiki.
    if (/^(claude|agents)\.md$/i.test(path)) return null;
    return wikiKind(path, fm);
  },
};

/**
 * Folders no compiler wrote: who wrote a page, and from what, nobody has said, whatever its folder
 * or `type:` is called. Only an answer saved by the reader is known to be a model's (store.ts).
 */
const unknownAuthor = (_path: string, kind: Kind): string => (kind === "meta" || kind === "stub" ? TRUST[kind] : "unknown");

/** An Obsidian vault: every note is a page; `type:` or the folder says what kind. */
const obsidian: Preset = {
  name: "obsidian",
  notes: { title: "file name", inlineTags: true },
  trustOf: unknownAuthor,
  hidden: (segment) => dotHidden(segment) || segment.toLowerCase() === "templates",
  kindOf(path, fm) {
    if (META_FILES.has(fileName(path))) return "meta";
    return fromType(fm) ?? fromFolders(path) ?? "article";
  },
};

/** A Logseq graph: `pages/` and `journals/`. `logseq/` holds settings and old copies of pages. */
const logseq: Preset = {
  name: "logseq",
  notes: { title: "heading", inlineTags: true },
  trustOf: unknownAuthor,
  hidden: dotHidden,
  kindOf(path, fm) {
    return path.startsWith("logseq/") ? null : (fromType(fm) ?? "article");
  },
};

/** In a project, a folder's README or index is often its main text. */
const FOLDER_PAGES = new Set(["readme.md", "index.md", "log.md"]);

/**
 * Any folder of Markdown: every file is a page. Folder names are not taken for kinds here: a
 * `concepts/` folder in somebody's documentation is not a wiki's.
 */
const markdown: Preset = {
  name: "markdown",
  notes: { title: "heading", inlineTags: false },
  trustOf: unknownAuthor,
  hidden: dotHidden,
  kindOf(path, fm) {
    const name = fileName(path);
    // `_index.md`: Hugo's text above a list of pages. `MEMORY.md`: a coding agent's list of its notes.
    if (name === "_index.md" || path === "MEMORY.md") return "meta";
    if (META_FILES.has(name) && !(path.includes("/") && FOLDER_PAGES.has(name))) return "meta";
    return fromType(fm) ?? "article";
  },
};

export const PRESETS: Record<PresetName, Preset> = {
  agent2kb,
  "llm-wiki": llmWiki,
  "llm-wiki-flat": llmWikiFlat,
  obsidian,
  logseq,
  markdown,
};

export function isPresetName(name: string): name is PresetName {
  return (PRESET_NAMES as readonly string[]).includes(name);
}

/** Top-level folders of a flat LLM wiki. One of the first two, or it may be anybody's `sources/`. */
const WIKI_FOLDERS = ["concepts", "entities", "sources", "summaries", "comparisons", "synthesis", "syntheses"];

function looksLikeFlatWiki(names: Set<string>, folders: Set<string>): boolean {
  if (!folders.has("concepts") && !folders.has("entities")) return false;
  const index = names.has("index.md");
  const log = names.has("log.md");
  if (index && log) return true;
  return WIKI_FOLDERS.filter((f) => folders.has(f)).length >= 2 && (index || log || folders.has("raw"));
}

/** Beside an LLM wiki's `raw/` and `wiki/`, and nobody's notes: attachments, tools, code. */
const SUPPORT_FOLDERS = new Set([
  "raw", "wiki", "assets", "attachments", "files", "images", "img", "media", "figures", "templates",
  "scripts", "tools", "bin", "src", "lib", "test", "tests", "build", "dist", "node_modules",
]);
const PROJECT_FILES = new Set([...META_FILES, "gemini.md", "schema.md", "license.md", "changelog.md", "contributing.md"]);

/**
 * Whether the `wiki/` at the top is one an LLM keeps, or a folder of somebody's own notes that
 * happens to have the name. It matters twice: the layout leaves out what is beside it, and
 * says of every page in it that an AI wrote it. `raw/` or a file of instructions for an agent
 * speaks for the first, other folders or notes at the top for the second. When neither or both
 * are there, `.obsidian/` decides: a missing label is better than a false one.
 */
function isLlmWiki(names: Set<string>, folders: Set<string>): boolean {
  const signs = folders.has("raw") || [...names].some((n) => /^(claude|agents|gemini)\.md$/i.test(n));
  const ownNotes = [...names].some((n) => {
    const name = n.toLowerCase();
    if (/^[._]/.test(name)) return false;
    return folders.has(n) ? !SUPPORT_FOLDERS.has(name) : MARKDOWN_EXT.test(name) && !PROJECT_FILES.has(name);
  });
  return names.has(".obsidian") ? signs && !ownNotes : signs || !ownNotes;
}

/**
 * Guess the layout from the names at the top of the KB (no file is read).
 * agent2kb is the only layout with an `outputs/` area beside `wiki/`; an Obsidian vault
 * has its `.obsidian/` settings folder.
 */
export function detectPreset(topLevel: Iterable<string>): PresetName {
  const top = [...topLevel];
  const names = new Set(top.map((n) => n.replace(/\/$/, "")));
  const folders = new Set(top.filter((n) => n.endsWith("/")).map((n) => n.slice(0, -1)));
  if (names.has("wiki") && names.has("outputs")) return "agent2kb";
  if (names.has("wiki") && isLlmWiki(names, folders)) return "llm-wiki";
  if (names.has(".obsidian")) return "obsidian";
  if (folders.has("logseq") && (folders.has("pages") || folders.has("journals"))) return "logseq";
  if (looksLikeFlatWiki(names, folders)) return "llm-wiki-flat";
  return "markdown";
}
