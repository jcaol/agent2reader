import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { reason } from "../server/src/reason";
import { leftOutMessage, removedMessage, unparsedMessage, unreadMessage } from "../server/src/unread";
import { type Lang, LANGS, loadLang, setLang } from "../src/lib/i18n";
import { serverText } from "../src/lib/server-text";
import { expectLinear } from "./linear";

const LOG = "the gateway's log";
const DETAIL = "`detail` in the answer to POST /api/admin/sync";
const failed = (paths: string[], why = "fetch failed") => new Map(paths.map((p) => [p, new Error(why)]));
const four = ["wiki/a.md", "wiki/b (2).md", "wiki/c; d.md", "wiki/e.md"];

const REASONS = [
  "too many subrequests", "timed out", "ENOENT", "ENOTFOUND", "certificate", "fetch failed", "exceeded", "?",
  "storage answered 403", "storage gave something other than a listing", "storage cut the listing short",
].map((text) => reason(new Error(text)));

/** What the servers write, by way of their own code wherever it can be called. */
const MESSAGES = [
  ...REASONS,
  ...REASONS.map((why) => unreadMessage(failed(["wiki/a.md"], why.startsWith("storage answered") ? why : "fetch failed"), 12, LOG)),
  unreadMessage(failed(four, "storage answered 500"), 12, LOG),
  leftOutMessage(new Map(four.map((p) => [p, "storage answered 403"])), DETAIL),
  leftOutMessage(new Map([["wiki/a.md", reason(new Error("ENOENT"))]]), LOG),
  unparsedMessage(four, LOG),
  unparsedMessage(["wiki/a.md"], DETAIL),
  removedMessage(1, 0),
  removedMessage(3, 0),
  removedMessage(2, 3),
  removedMessage(0, 1, true),
  [unreadMessage(failed(four), 9, LOG), leftOutMessage(new Map([["wiki/a.md", "storage answered 404"]]), LOG), removedMessage(0, 2), unparsedMessage(four, LOG)].join("; "),
  `7 of 90 files could not be stored in the index; they are tried again (wiki/a.md, wiki/b.md, wiki/c.md and 4 more; see ${DETAIL})`,
  "2 page(s) keep the title, date and links an earlier version gave them: the text leaves no room for new ones in the index (wiki/a.md, wiki/b.md)",
  'the folder "wiki; old (2)" can no longer be opened; nothing is updated until it can, or is left out with exclude',
  "storage listed 3 files but 40 of 42 indexed pages are missing; index kept, nothing removed. If they were moved or deleted on purpose, an admin has to confirm it: POST /api/admin/sync?allow_removals=notes",
];
const NOT_READY = [
  ...MESSAGES.map((m) => `this KB has not been indexed completely yet (12 files to go; ${m}); try again in a few minutes`),
  ...MESSAGES.map((m) => `this KB has not been read yet: it could not be read completely (${m}), and is tried again by itself; try again in a minute`),
  "this KB has not been indexed completely yet (1 files to go); try again in a few minutes",
  "this KB has not been indexed completely yet; try again in a few minutes",
  "this KB has not been read yet: it is large, or its storage does not answer; try again in a minute",
  "the catalogue is being rebuilt; try again",
  "the KB's storage could not be read",
  "the KB's storage did not accept the file (is its key read-only?)",
  '"answer" is too long (max 100000 characters)',
  '"question" is too long (max 500 characters)',
  "q is too long (max 500 characters)",
  "request body is too large",
  "too many files at once; try again in a moment",
  "too many long pages at once; try again in a minute",
  "the knowledge base gateway answered 500",
];

/** Codes and statuses the app has a sentence of its own for (describeError in src/App.tsx, explain in src/ui/UsersPanel.tsx, whyNot in src/ui/attachments.tsx). */
const OWN = /^(?:wrong_type|login_required|gateway_not_configured|gateway_unreachable|rate_limited|saving_disabled|save_unconfirmed|exists|bad_name|no_kbs|self|last_admin|unknown_kb|401|403|404|421)$/;
/** What only another program than the app is told: the app sends no such request. The sign-in page is not the app and has words of its own. */
const NEVER_SHOWN = [
  /^use (?:GET|POST|7)/, /^not allowed$/, /^bad (?:path|address|request)$/, /^bad KB name in the address$/, /^invalid host$/, /^expected JSON$/, /^the form expired /, /^body must be /,
  /^"paths" must be /, /^at most 7 paths /, /^q must not be empty$/, /^"7" must be a non-empty string$/, /^"sources" must be /, /^each source is /, /^role must be /, /^kbs must be /, /^saving is off /,
  /^the file is over 7 MB$/, // whyNot has a sentence for it
];
/** Every message in the servers' source, as [code, status, text], with 7 for what is filled in. */
function written(): [string, string, string][] {
  const TEXT = String.raw`("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\x60(?:[^\x60$]|\$\{(?:[^{}\x60]|\x60[^\x60]*\x60)*\})*\x60)`;
  const CODED = new RegExp(String.raw`(?:\bfail|\brefusal|\brefused|new ApiError|new Bad)\((\d{3}|res\.status), "(\w+)", ${TEXT}`, "g");
  const BARE = new RegExp(String.raw`new (?:Incomplete|Error)\(${TEXT}`, "g");
  const files = ["server/src", "worker/src", "worker/src/cloud"].flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith(".ts")).map((f) => `${dir}/${f}`));
  const plain = (text: string) => text.slice(1, -1).replace(/\$\{(?:[^{}`]|`[^`]*`)*\}/g, "7").replace(/\\(.)/g, "$1");
  return files.flatMap((file) => {
    const source = readFileSync(file, "utf8");
    const coded = [...source.matchAll(CODED)].map((m): [string, string, string] => [m[2], m[1], plain(m[3])]);
    // Errors without a code reach the app from these two: a refused answer, and a KB that could not be read.
    const bare = /(?:answers|store)\.ts$/.test(file) ? [...source.matchAll(BARE)].map((m): [string, string, string] => ["", "", plain(m[1])]) : [];
    return [...coded, ...bare];
  });
}

/** English words the servers use and none of the other languages (Cantonese keeps "storage"); paths, code and addresses are taken out first. */
const ENGLISH = /\b(?:the|files?|could|not|be|been|read|because|still|removed|answered|again|this|more|see|failed)\b/;
const without = (text: string) => text.replace(/wiki\/[\w ();.]*?\.md/g, "").replace(/POST \S+|`detail`|SIGN_IN "gateway"/g, "");

beforeAll(async () => void (await Promise.all(LANGS.map((l) => loadLang(l.id)))));
afterEach(() => setLang("en"));

describe("what a server explains", () => {
  it("is in the interface's language, whatever it is", () => {
    for (const { id } of LANGS.filter((l) => l.id !== "en")) {
      setLang(id);
      for (const text of [...MESSAGES, ...NOT_READY]) {
        const shown = serverText(text);
        expect([id, text, ENGLISH.exec(without(shown))?.[0]]).toEqual([id, text, undefined]);
        // The paths come through as they were.
        for (const path of four.slice(0, 3)) if (text.includes(path)) expect(shown).toContain(path);
      }
    }
  });

  it("is known, whatever a server may send that the app shows", () => {
    setLang("ja");
    const all = written();
    expect(all.length).toBeGreaterThan(100);
    const unknown = all
      .filter(([code, status, text]) => !OWN.test(code) && !OWN.test(status) && !NEVER_SHOWN.some((p) => p.test(text)))
      // Filled in as the servers do.
      .map(([, , text]) => text.replace("the folder 7 ", 'the folder "7" ').replace(/^"7" is too long/, '"answer" is too long').replace(/yet7;/, "yet (7 files to go);").replace(/gateway answered 7$/, "gateway answered 500"))
      .filter((text) => serverText(text) === text);
    expect([...new Set(unknown)]).toEqual([]);
  });

  it("takes no longer than its length", async () => {
    setLang("ja");
    const shapes = ["; ", "storage ; ", "2 of 7 files ; ", "not shown, because ; ", "a (b; "];
    const inside = ["a (", ")", " (", "a) (", "timed out) (", " and 1 more; see ", "1", "storage could not be read (", "\"", "; storage answered 500"];
    const around = [["2 of 5 files could not be read: ", ""], ["2 of 5 files could not be read: ", ")"], ["not shown, because the storage refuses the file: ", ")"], ["7 of 9 files could not be stored in the index; they are tried again (", ")"], ["the folder \"", ""], ["this KB has not been indexed completely yet (", "); try again in a few minutes"], ["this KB has not been indexed completely yet (", ""], ["shown as plain text, because the frontmatter or the links cannot be understood: ", ""]];
    await expectLinear((size) => [...shapes.map((s) => s.repeat(size / s.length)), ...around.flatMap(([a, b]) => inside.map((s) => a + s.repeat(size / s.length) + b))], (texts) => texts.forEach(serverText), 16_000);
  });

  it("stays word for word in English", () => {
    setLang("en");
    for (const text of [...MESSAGES, ...NOT_READY]) expect(serverText(text)).toBe(text);
  });

  it("is shown as it came when it is not known", () => {
    for (const lang of ["ja", "yue", "zh-Hant"] as Lang[]) {
      setLang(lang);
      expect(serverText("access denied")).toBe("access denied");
      expect(serverText("something new; and more of it (a; b)")).toContain("something new");
    }
  });

  it("reads well", () => {
    setLang("de");
    expect(serverText(unreadMessage(failed(four, "storage answered 500"), 1200, LOG))).toBe(
      "4 von 1200 Dateien nicht lesbar: der Speicher antwortete mit 500 (wiki/a.md, wiki/b (2).md, wiki/c; d.md und 1 weitere; siehe Protokoll des Gateways)");
  });
});
