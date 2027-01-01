/* Runtime-neutral (no Node module): shared with the Cloudflare Worker. */

/** A storage that took too long: known by its name, as the runtime's own time-outs are. */
export const isTimeout = (e: unknown): boolean => e instanceof Error && e.name === "TimeoutError";
/** After so many reads that timed out no further file is tried: each would wait as long. */
export const GIVE_UP_AFTER_TIMEOUTS = 3;

/**
 * Why a storage call failed, for the app and the admin. Our own messages pass as they are.
 * Anything else is put in one of a few fixed classes and its text is dropped: an error from
 * a library or the runtime can carry an address, a path or a key, and this ends up on screen.
 */
export function reason(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (/^storage (answered \d{3}|gave something other than a listing|cut the listing short)$/.test(text)) return text;
  // fetch() in Node says only "fetch failed"; what happened is in its cause.
  const cause = e instanceof Error && e.cause instanceof Error ? `${e.cause.name} ${e.cause.message}` : "";
  const all = `${e instanceof Error ? e.name : ""} ${text} ${cause}`;
  const classes: [RegExp, string][] = [
    [/too many subrequests/i, "too many subrequests in one step"],
    [/timeout|timed out|TimeoutError/i, "timed out"],
    [/ENOENT|ENOTDIR|EACCES|EPERM/, "the folder or a file in it is missing or not readable"],
    [/dns|resolve|ENOTFOUND/i, "the storage's name did not resolve"],
    [/certificate|tls|ssl|handshake/i, "a TLS problem"],
    [/connect|connection|network|reset|refused|socket|lost|fetch failed/i, "the connection failed"],
    [/exceeded|cpu|memory/i, "a Worker limit was hit"],
  ];
  const found = classes.find(([re]) => re.test(all));
  return `storage could not be read (${found ? found[1] : "unexpected error"})`;
}
