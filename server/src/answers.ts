import { stringify } from "yaml";
import { jsonObject } from "../../shared/auth";
import { MARKDOWN_EXT } from "../../src/lib/links";
import type { PresetName } from "./preset.js";

/** An answer from the app's Ask screen, as the browser sends it. */
export interface AnswerInput {
  question: string;
  answer: string;
  /** Pages sent to the model, numbered as the answer cites them ([1], [2], ...). */
  sources: { n: number; path: string; title: string }[];
  /** The model that wrote it, for the record. */
  model?: string;
}

/** The `source:` of an answer saved from Ask: by it the page is known to be a model's. */
export const ANSWER_SOURCE = "agent2reader ask";

export const ANSWER_LIMITS = { question: 500, answer: 100_000, sources: 50, model: 80 };

/** The file was written, but the catalogue could not be updated with it yet. */
export const SAVED_NOT_LISTED = "the answer was saved; it will appear in the list after the next update";

/** The storage did not say whether it took the file (error code `save_unconfirmed`). */
export const SAVE_UNCONFIRMED =
  "the storage did not confirm the answer; it may have been saved. You can save it again: the same answer is not stored twice";

/** Same rule as agent2kb's `slugify`: letters (any script), digits, `_` and `-`; at most 60 characters. */
export function answerSlug(question: string): string {
  const slug = question
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\p{M}_\s-]/gu, "")
    .replace(/[-\s]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return slug || "untitled";
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Where a saved answer goes, by layout. agent2kb: `outputs/`, exactly where `a2kb query
 * --save` puts a person's answer, so the next compile reads it as derived context. The
 * LLM-wiki pattern files good answers back into the wiki; other layouts get a folder of
 * their own. The name is timestamped, so two saves never meet.
 */
export function answerPath(layout: PresetName, question: string, now: Date): string {
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const name = `${stamp}-${answerSlug(question)}.md`;
  if (layout === "agent2kb") return `outputs/${name}`;
  if (layout === "llm-wiki") return `wiki/answers/${name}`;
  return `answers/${name}`;
}

/** When the answer at `path` was saved, from its name; null for a file with another kind of name. */
function answerTime(path: string): Date | null {
  const m = path.match(/(?:^|\/)(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-[^/]*$/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
}

/**
 * What `input` would be as the file at `path`; null when that is not a name it would get. Equal
 * to what is there: this answer was saved before, and saving it again (after an error, or by a
 * second click) must not make a second copy.
 */
export function answerAt(layout: PresetName, input: AnswerInput, path: string): string | null {
  const at = answerTime(path);
  return at && answerPath(layout, input.question, at) === path ? answerFile(layout, input, at) : null;
}

/** The file: frontmatter the layout understands, the answer verbatim, the pages it drew on. */
export function answerFile(layout: PresetName, input: AnswerInput, now: Date): string {
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const cited = input.sources.length > 0;
  const fm: Record<string, unknown> = {
    title: input.question,
    source: ANSWER_SOURCE,
    date,
    tags: cited ? ["output", "query", "has-citations"] : ["output", "query"],
  };
  // agent2kb reads source_kind; the other layouts go by `type`.
  if (layout === "agent2kb") fm.source_kind = "query_output";
  else fm.type = "answer";
  fm.source_meta = {
    actor: "user",
    via: "agent2reader",
    ...(input.model ? { model: input.model } : {}),
    sources: input.sources.map((s) => s.path),
  };
  const lines = [`---\n${stringify(fm, { lineWidth: 0 }).trimEnd()}\n---`, "", `# Query: ${input.question}`, "", input.answer.trim(), ""];
  if (cited) {
    lines.push("## Sources", "");
    for (const s of input.sources) {
      const target = s.path.replace(MARKDOWN_EXT, "").replace(/^wiki\//, "");
      lines.push(`${s.n}. [[${target}|${s.title.replace(/[|\]]/g, " ")}]]`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

/** The body of POST .../answers, checked field by field. Errors are safe to show. */
export function parseAnswerBody(body: string): AnswerInput {
  const raw = jsonObject(body || "{}");
  if (!raw) throw new Error("body must be a JSON object");
  const text = (key: "question" | "answer", required: boolean) => {
    const value = raw[key];
    if (typeof value !== "string" || (required && !value.trim())) throw new Error(`"${key}" must be a non-empty string`);
    if (value.length > ANSWER_LIMITS[key]) throw new Error(`"${key}" is too long (max ${ANSWER_LIMITS[key]} characters)`);
    return value;
  };
  const question = text("question", true).replace(/\s+/g, " ").trim();
  const answer = text("answer", true);
  const list = raw.sources ?? [];
  if (!Array.isArray(list) || list.length > ANSWER_LIMITS.sources) throw new Error(`"sources" must be a list of at most ${ANSWER_LIMITS.sources}`);
  const sources = list.map((s: unknown) => {
    const item = s as { n?: unknown; path?: unknown };
    if (!Number.isInteger(item?.n) || typeof item?.path !== "string") throw new Error('each source is {"n": 1, "path": "..."}');
    return { n: item.n as number, path: item.path, title: "" };
  });
  const model = typeof raw.model === "string" ? raw.model.slice(0, ANSWER_LIMITS.model).replace(/[^\w.:/-]/g, "") : undefined;
  return { question, answer, sources, model };
}
