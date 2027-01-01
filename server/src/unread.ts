/* Runtime-neutral (no Node module): shared with the Cloudflare Worker. */
import { reason } from "./reason.js";

/*
 * Files that a listing names and that could not be read. A device keeps exactly the pages the
 * catalogue lists and deletes its copy of any other, so a catalogue must not lack a page only
 * because the storage failed for a moment: it is held back until every file was read, or was
 * refused for a reason of its own (refusedForGood).
 */

/** With more files refused than this, it is the storage or its key that has a problem, not the files. */
export const MAX_LEFT_OUT = 20;

/**
 * The storage answered, and said no to this file: gone, or not for this key. By itself that
 * proves nothing (a revoked key gets the same answer for every file). 408, 425 and 429 only
 * mean "later".
 */
function isRefusal(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  if (["ENOENT", "EACCES", "EPERM", "ELOOP"].includes((e as { code?: string }).code ?? "")) return true;
  return /^storage answered 4(?!08|25|29)\d\d$/.test(e.message) || e.message === "path outside the KB";
}

/**
 * Of the files that could not be read, those that may be left out of the catalogue, with why:
 * all of `failed`, or none. They are few, each is refused a second time, and after that the
 * storage still gives us `control`, a file it gave before. Anything else may pass: try later.
 */
export async function refusedForGood(failed: Map<string, unknown>, control: string | undefined, read: (path: string) => Promise<unknown>): Promise<Map<string, string>> {
  const none = new Map<string, string>();
  if (!failed.size || failed.size > MAX_LEFT_OUT || control === undefined || ![...failed.values()].every(isRefusal)) return none;
  const out = new Map<string, string>();
  try {
    for (const path of failed.keys()) {
      const again = await read(path).then(() => null, (e: unknown) => e);
      if (!isRefusal(again)) return none;
      out.set(path, reason(again));
    }
    await read(control);
  } catch {
    return none;
  }
  return out;
}

/**
 * How long pages that left the listing stay while new files cannot be read. They may be the
 * same pages, renamed, and devices would drop them; or somebody deleted them for good reason,
 * and then they must not stay because of a broken file that has nothing to do with them.
 * The first refresh after this removes them, whatever it could read.
 */
export const HOLD_REMOVED_MS = 10 * 60_000;

/**
 * A file that had no turn yet is worth waiting for longer: on the Cloudflare-only site a step reads
 * a limited number, and both give up a step after some time-outs. Its turn comes; but this is
 * the end of it, whatever happens.
 */
export const HOLD_QUEUED_MS = 24 * 60 * 60_000;

/** Files named in a log or an admin's answer; a message for the app names three. */
export const MAX_NAMED = 50;

/** A path on one line, whatever its name holds. */
const plain = (path: string): string => path.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, "?");

/**
 * The first few paths, how many more there are, and where to `see` them. For people who may
 * read the KB; they could see these paths in the catalogue.
 */
export function someOf(paths: string[], see: string): string {
  const few = paths.slice(0, 3).map(plain).join(", ");
  return paths.length > 3 ? `${few} and ${paths.length - 3} more; see ${see}` : few;
}

export function unreadMessage(failed: Map<string, unknown>, tried: number, see: string): string {
  // null: not tried any more, so there is nothing to say against that file.
  const paths = [...failed].sort(([, a], [, b]) => Number(a === null) - Number(b === null)).map(([path]) => path);
  return `${failed.size} of ${tried} files could not be read: ${reason(failed.get(paths[0]))} (${someOf(paths, see)})`;
}

export function leftOutMessage(refused: Map<string, string>, see: string): string {
  return `not shown, because the storage refuses the file: ${someOf([...refused.keys()], see)} (${[...new Set(refused.values())].join("; ")})`;
}

export function unparsedMessage(paths: string[], see: string): string {
  return `shown as plain text, because the frontmatter or the links cannot be understood: ${someOf(paths, see)}`;
}

/** Without their names: somebody may have deleted them so that nobody sees them. */
export function removedMessage(removed: number, held: number, queued = false): string {
  const pages = (n: number) => `${n} page${n === 1 ? "" : "s"} deleted from the storage`;
  return [
    held && queued ? `${pages(held)} still shown until the files waiting to be read have had their turn, in case one is the same page under a new name` : "",
    held && !queued ? `${pages(held)} may still be shown for up to ${HOLD_REMOVED_MS / 60_000} minutes, in case a file that cannot be read is the same page under a new name` : "",
    removed ? `${pages(removed)} removed, although not every new file could be read` : "",
  ].filter(Boolean).join("; ");
}

/** Reads end in any order; what is said about them should not change with it. */
export const byPath = <T>(failed: Map<string, T>): Map<string, T> => new Map([...failed].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

/**
 * For the log: files that failed, one per line, with why. Said once per file and reason, not on
 * every refresh, for MAX_NAMED files at a time; when some of those are repaired others follow.
 */
export class FailureLog {
  private said = new Map<string, string>();
  private more = false;

  /** What is new in `failed` (null: a file that was not tried this time, nothing new about it). */
  news(failed: Map<string, unknown>): string[] {
    this.said = new Map([...this.said].filter(([path]) => failed.has(path)));
    const lines: string[] = [];
    let unsaid = 0;
    for (const [path, e] of byPath(failed)) {
      if (e === null) continue;
      const code = (e as { code?: unknown } | undefined)?.code;
      const line = `${plain(path)}: ${reason(e)}${typeof code === "string" ? ` [${code}]` : ""}`;
      if (this.said.get(path) === line) continue;
      if (!this.said.has(path) && this.said.size >= MAX_NAMED) {
        unsaid += 1;
        continue;
      }
      this.said.set(path, line);
      lines.push(line);
    }
    if (unsaid && !this.more) lines.push(`and ${unsaid} more`);
    this.more = unsaid > 0;
    return lines;
  }
}
