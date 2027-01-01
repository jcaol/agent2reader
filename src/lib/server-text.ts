import { locale, t, tn } from "./i18n";

/*
 * The gateway and the Worker explain a problem in English, for the log and for the app alike
 * (server/src/reason.ts, server/src/unread.ts, worker/src/cloud/kbindex.ts). These are their
 * sentences in the interface's language. What is not recognised is shown as it came: a newer
 * server's words are better than none. tests/server-text.test.ts runs what the servers say
 * through here.
 */

type Rule = [RegExp, (m: RegExpExecArray) => string];

const REASONS: Rule[] = [
  [/^too many subrequests in one step$/, () => t("too many subrequests in one step")],
  [/^timed out$/, () => t("timed out")],
  [/^the folder or a file in it is missing or not readable$/, () => t("the folder or a file in it is missing or not readable")],
  [/^the storage's name did not resolve$/, () => t("the storage's name did not resolve")],
  [/^a TLS problem$/, () => t("a TLS problem")],
  [/^the connection failed$/, () => t("the connection failed")],
  [/^a Worker limit was hit$/, () => t("a Worker limit was hit")],
  [/^unexpected error$/, () => t("unexpected error")],
  [/^storage answered (\d{3})$/, (m) => t("storage answered {status}", { status: m[1] })],
  [/^storage gave something other than a listing$/, () => t("storage gave something other than a listing")],
  [/^storage cut the listing short$/, () => t("storage cut the listing short")],
  [/^storage could not be read \(([^()]*)\)$/, (m) => t("storage could not be read ({why})", { why: said(REASONS, m[1]) })],
];

/** Paths are kept as they are; only what stands around them is language. */
function files(text: string): string {
  const m = /^(.*) and (\d+) more; see (.*)$/s.exec(text);
  if (!m) return text;
  const where = m[3] === "the gateway's log" ? t("the gateway's log")
    : m[3] === "`detail` in the answer to POST /api/admin/sync" ? t("`detail` in the answer to POST /api/admin/sync")
    : m[3];
  return tn(Number(m[2]), "{files} and {n} more; see {where}", "{files} and {n} more; see {where}", { files: m[1], where });
}

const deleted = (n: string) => tn(Number(n), "{n} page deleted from the storage", "{n} pages deleted from the storage");

const PROBLEMS: Rule[] = [
  [/^the folder "(.*)" can no longer be opened; nothing is updated until it can, or is left out with exclude$/s, (m) =>
    t("the folder {folder} can no longer be opened; nothing is updated until it can, or is left out with exclude", { folder: m[1] })],
  ...REASONS,
  [/^(\d+) files to go$/, (m) => tn(Number(m[1]), "{n} file to go", "{n} files to go")],
  [/^(\d+) of (\d+) files could not be read: (.*\))$/s, (m) => {
    if (!m[3].includes(" (")) return m[0];
    // The reason may end in brackets of its own.
    const [why, paths] = split(m[3]);
    return tn(Number(m[2]), "{failed} of {n} file could not be read: {why} ({files})", "{failed} of {n} files could not be read: {why} ({files})", { failed: Number(m[1]), why: said(REASONS, why), files: files(paths) });
  }],
  [/^not shown, because the storage refuses the file: (.*\))$/s, (m) => {
    const [paths, why] = refused(m[1]);
    return t("not shown, because the storage refuses the file: {files} ({why})", { files: files(paths), why: why.map((one) => said(REASONS, one)).join(" · ") });
  }],
  [/^shown as plain text, because the frontmatter or the links cannot be understood: (.*)$/s, (m) =>
    t("shown as plain text, because the frontmatter or the links cannot be understood: {files}", { files: files(m[1]) })],
  [/^(\d+) of (\d+) files could not be stored in the index; they are tried again \((.*)\)$/s, (m) =>
    tn(Number(m[2]), "{failed} of {n} file could not be stored in the index; it is tried again ({files})", "{failed} of {n} files could not be stored in the index; they are tried again ({files})", { failed: Number(m[1]), files: files(m[3]) })],
  [/^(\d+) page\(s\) keep the title, date and links an earlier version gave them: the text leaves no room for new ones in the index \((.*)\)$/s, (m) =>
    tn(Number(m[1]), "{n} page keeps the title, date and links an earlier version gave it: the text leaves no room for new ones in the index ({files})", "{n} pages keep the title, date and links an earlier version gave them: the text leaves no room for new ones in the index ({files})", { files: files(m[2]) })],
  [/^(\d+) pages? deleted from the storage still shown until the files waiting to be read have had their turn, in case one is the same page under a new name$/, (m) =>
    t("{deleted}, still shown until the files waiting to be read have had their turn, in case one is the same page under a new name", { deleted: deleted(m[1]) })],
  [/^(\d+) pages? deleted from the storage may still be shown for up to (\d+) minutes, in case a file that cannot be read is the same page under a new name$/, (m) =>
    tn(Number(m[2]), "{deleted}, may still be shown for up to {n} minute, in case a file that cannot be read is the same page under a new name", "{deleted}, may still be shown for up to {n} minutes, in case a file that cannot be read is the same page under a new name", { deleted: deleted(m[1]) })],
  [/^(\d+) pages? deleted from the storage removed, although not every new file could be read$/, (m) =>
    t("{deleted}, removed, although not every new file could be read", { deleted: deleted(m[1]) })],
  [/^storage listed (\d+) files but (\d+) of (\d+) indexed pages are missing; index kept, nothing removed\. If they were moved or deleted on purpose, an admin has to confirm it: (POST \S+)$/, (m) =>
    t("Files the storage lists now: {listed}. Of {total} indexed pages, {missing} are missing, so the index was kept and nothing removed. If they were moved or deleted on purpose, an admin has to confirm it: {call}", { listed: Number(m[1]), missing: Number(m[2]), total: Number(m[3]), call: m[4] })],
];

const WHOLE: Rule[] = [
  [/^this KB has not been indexed completely yet \((.*)\); try again in a few minutes$/s, (m) => parts(m[1])],
  [/^this KB has not been read yet: it could not be read completely \((.*)\), and is tried again by itself; try again in a minute$/s, (m) => parts(m[1])],
  [/^this KB has not been read yet: it is large, or its storage does not answer; try again in a minute$/, () => t("it is large, or its storage does not answer")],
  [/^this KB has not been indexed completely yet; try again in a few minutes$/, () => t("it is still being indexed")],
  [/^the catalogue is being rebuilt; try again$/, () => t("the catalogue is being rebuilt")],
  [/^the KB's storage did not accept the file \(is its key read-only\?\)$/, () => t("the KB's storage did not accept the file (is its key read-only?)")],
  [/^the KB's storage could not be read$/, () => t("the KB's storage could not be read")],
  [/^"answer" is too long \(max (\d+) characters\)$/, (m) => t("the answer is too long (at most {n} characters)", { n: Number(m[1]) })],
  [/^(?:"question"|q) is too long \(max (\d+) characters\)$/, (m) => t("the question is too long (at most {n} characters)", { n: Number(m[1]) })],
  [/^request (?:body is )?too large$/, () => t("request too large")],
  [/^request failed$/, () => t("request failed")],
  [/^(?:the Worker|this site) is set to SIGN_IN "gateway", but (?:this|the) gateway has no users; .*$/, () => t('the Worker is set to SIGN_IN "gateway", but the gateway has no users')],
  [/^no (?:login|sign-in) has been set up for this site$/, () => t("no sign-in has been set up for this site")],
  [/^too many files at once; try again in a moment$/, () => t("too many files at once; try again in a moment")],
  [/^too many long pages at once; try again in a minute$/, () => t("too many long pages at once; try again in a minute")],
  [/^the knowledge base gateway answered (\d{3})$/, (m) => t("the knowledge base gateway answered {status}", { status: m[1] })],
  [/^gateway returned no pages$/, () => t("the gateway returned no pages")],
];

function said(rules: Rule[], text: string): string {
  for (const [pattern, say] of rules) {
    const m = pattern.exec(text);
    if (m) return say(m);
  }
  return text;
}

/** "the reason (paths)", where the reason may have brackets too: apart. */
function split(text: string): [string, string] {
  for (const [pattern] of REASONS) {
    // The same pattern, for a text that goes on.
    const m = new RegExp(`^(${pattern.source.slice(1, -1)}) \\((.*)\\)$`, "s").exec(text);
    if (m) return [m[1], m[m.length - 1]];
  }
  const at = text.indexOf(" (");
  return [text.slice(0, at), text.slice(at + 2, -1)];
}

const REASONS_AT_MOST = 2000;
/** "paths (reasons)", where both may have brackets of their own: apart at the first one after which only reasons follow. */
function refused(text: string): [string, string[]] {
  // The reasons are short, and each stands there once.
  const from = Math.max(0, text.length - REASONS_AT_MOST);
  let at = text.indexOf(" (", from);
  const why = () => text.slice(at + 2, -1).split("; ");
  while (at >= 0 && !why().every((one) => REASONS.some(([pattern]) => pattern.test(one)))) at = text.indexOf(" (", at + 1);
  if (at < 0) at = text.lastIndexOf(" (");
  return [text.slice(0, at), why()];
}

/** How a problem begins. */
const START = /^(?:the folder "|\d+ (?:of \d+ )?(?:files?|pages?|page\(s\)) |not shown, because |shown as plain text, |storage )/;

/** So many beginnings may stand inside one problem, in its paths; a text with more is shown as it came. */
const INSIDE = 4;
/** No server names so many problems at once. */
const MOST = 100;

/** Several problems in one text, joined with "; ", which may also stand inside one (a path, "and 2 more; see ..."). */
function parts(text: string): string {
  const pieces = text.split("; ");
  if (pieces.length > MOST) return text;
  const out: string[] = [];
  for (let i = 0; i < pieces.length; ) {
    let taken = 1;
    let words = pieces[i];
    for (let end = i + 1, tried = 0; end <= pieces.length && tried <= INSIDE; end++) {
      if (end < pieces.length && !START.test(pieces[end])) continue;
      tried++;
      const whole = pieces.slice(i, end).join("; ");
      const mine = PROBLEMS.find(([pattern]) => pattern.test(whole));
      if (!mine) continue;
      words = said([mine], whole);
      taken = end - i;
      break;
    }
    out.push(words);
    i += taken;
  }
  return out.join(" · ");
}

/** A server's explanation in the interface's language. In English: exactly what it said. */
export function serverText(text: string): string {
  if (locale().startsWith("en")) return text;
  for (const rule of WHOLE) if (rule[0].test(text)) return said([rule], text);
  return parts(text);
}
