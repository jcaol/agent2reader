# Contributing

Contributions are welcome, including bug reports, documentation fixes, new layouts and reports
from real deployments. For a larger change, please open an issue first; [ROADMAP.md](ROADMAP.md)
lists what may come next.

## Development setup

Node 22 or newer. Some script tests also use `python3` and `bash`.

```bash
git clone https://github.com/jcaol/agent2reader.git && cd agent2reader   # or your fork
npm ci --ignore-scripts

npm run typecheck      # the app and the Worker, then the gateway
npm test               # unit tests: app, gateway, Worker; no network, no account needed
npm run build          # the app into dist/, the gateway into server/dist/
```

### Everyday commands

```bash
npm run dev                                  # http://localhost:5173
npm run gateway -- --allow-origin http://localhost:5173 ~/Notes
npm test                                     # unit tests: app, gateway, Worker
npm run build && npm run demo                # two synthetic agent2kb KBs, in English, on :8791
DEMO_NOTES=mixed npm run demo                # 3,300 pages in Chinese and English instead, for the next three checks
npm run e2e                                  # browser checks against the mixed demo (needs Chrome)
node dev/e2e-i18n.mjs                        # every screen in every language, against the mixed demo
node dev/e2e-place.mjs                       # a reload keeps the tab, the list and the scroll position; mixed demo
node dev/e2e-layouts.mjs                     # browser checks on an Obsidian vault, an LLM wiki, plain Markdown
node dev/e2e-attachments.mjs                 # pictures and other files of a KB: drawn, refused, offline, gone after signing out
node dev/e2e-features.mjs                    # new since the last visit, highlights, the map's timeline, saving an answer
node dev/e2e-users.mjs                       # several people on one gateway: who sees what, signing out
node dev/e2e-lang.mjs                        # Chinese, Japanese and Korean notes keep their own glyphs (needs Noto Sans CJK)
node dev/e2e-worker.mjs                      # sign-in, limits and reading through a Worker (needs the mixed demo and wrangler dev, see below)
node dev/e2e-cloud.mjs                       # the Cloudflare-only reader: sync, roles, saving (starts its own wrangler dev, D1 and S3 stand-in)
scripts/package-check.sh                     # after a build: what the image ships, run without node_modules
```

The demo's token is `demo-token-demo-token`. Its notes are the English ones of `dev/demo_english.py`;
`DEMO_NOTES=mixed` serves the larger set instead, which the browser checks expect. `DEMO_PORT` picks
another port.

`dev/e2e-worker.mjs` and `dev/e2e-cloud.mjs` need Chrome and a build, but no Cloudflare account. The first
also needs the mixed demo running, and the Worker in front of it:

```bash
node dev/write-dev-vars.mjs                  # a demo sign-in for the Worker, in worker/.dev.vars
npx wrangler dev -c worker/wrangler.jsonc --port 8799
```

### The tests

- `tests/` covers the app, `tests/server/` the gateway and the scripts, `worker/test/` both
  Workers. D1 is replaced by Node's built-in SQLite with the real migrations
  (`worker/test/sqlite-d1.ts`), so no Cloudflare account is involved.
- `tests/integration/` reads a real S3 server (listing pages, encoded keys, a read-only key, a wrong
  secret) and is skipped unless `READER_IT_S3_ENDPOINT` is set; the header of
  `tests/integration/s3.test.ts` shows how to start a throwaway SeaweedFS for it. Never point it at
  a server holding real data. CI runs it against the SeaweedFS image agent2kb's Docker stack uses.
- `scripts/package-check.sh`, after a build, runs what the image ships without `node_modules`, and
  checks that `third-party-notices.txt` has the licence of every package in the bundles
  (`scripts/notices-check.mjs`). A package published without its licence file stops the build until
  its text, from the source repository, is in `third-party/`.

CI runs all of these, the browser checks and an image build on every pull request, but not
`dev/e2e-worker.mjs` and `dev/e2e-cloud.mjs`: run those two after a change to `worker/`.

### What is where

```
src/lib/      api.ts (gateway client)  db.ts (IndexedDB)  sync.ts (one-way sync)
              legacy.ts (the names of the browser data, and carrying over what is stored under the
              earlier name)
              kb.ts (backlinks, tags, feeds)  markdown.ts (sanitise)
              render.ts (Markdown to HTML and the files a page names; the servers use it too)
              search.ts (local search; scoreMatch() is the ranking rule)
              map.ts (map model, clusters, bridges, gaps)  map-layout.ts + map.worker.ts
              (communities and layout, in a worker)
              question.ts (what a question is about)  note-syntax.ts (callouts, highlights, ...)
              attachments.ts (types and limits of pictures and files)  attachment-loader.ts and
              files-db.ts (fetching them, and the copies on the device)
              ask.ts (retrieval budget, Claude via the SDK, OpenAI-compatible endpoints)
src/ui/       views (Home, Page, Map + MapPanel, Search, Ask, Settings) and the shell
src/lang/     the interface's texts in every language but English, which is in the code
public/sw.js  app-shell cache (never caches /api/ or /auth/)
server/src/   the gateway: source.ts (folder, S3)  preset.ts (layouts)  links.ts (link rules)
              notes.ts (titles, dates and tags of notes no compiler wrote)
              files.ts (pictures and other files: which, for whom, how sent)
              store.ts (pages and catalogue)  http.ts (API, guard)  login.ts (sign-in)
shared/       auth.ts: password hashes, session cookies, form tokens (gateway and Worker)
              login-header.ts: the sign-in header, under both names (gateway, Worker and app)
worker/       Cloudflare Worker: login, sessions, rate limits, proxy to a gateway
docker/       compose.yml and Caddyfile; the Dockerfile is at the top
scripts/      run the gateway on agent2kb folders, quick tunnel, Cloudflare KB and user setup
dev/          demo KBs (npm run demo), browser checks, README screenshots
third-party/  licence texts of packages that are published without one
docs/assets/  the README's pictures and the script that draws its diagrams
```

The map is drawn with [sigma.js](https://www.sigmajs.org) on
[graphology](https://graphology.github.io). sigma is pinned to 3.0.3 on purpose: 4.0 came out weeks
before this was written and was still changing every few days.

### The interface's texts

English is the only language in the code, written where a text is used. Every other language is a
dictionary in `src/lang/`, keyed by the English text, and is fetched when somebody chooses it:

```ts
t("Weekly digest")
t("Could not reach {url}", { url })
tn(n, "{n} page", "{n} pages")                                               // a count
tx("Go to <a>Settings</a>.", { a: (text) => <a href="#/settings">{text}</a> })
```

The dictionaries are `de`, `es`, `fr`, `ja`, `ko`, `yue` (Cantonese, in Traditional Chinese
characters) and `zh-Hant` (standard written Traditional Chinese).

- A sentence is one text with placeholders, never glued together from parts: the order of words
  differs between languages. The texts are plain string literals, so that they can be read out of the
  source.
- **To add or change a text**, write `t("English")`, then run
  `npx vitest run tests/i18n-catalogue.test.ts`. It lists what each of the seven dictionaries lacks,
  what it holds that is no longer used (a changed English text is a new key), placeholders that got
  lost, and plural forms the language needs. A text without a translation is shown in English.
- When one English text needs two translations, add what tells them apart after `##`, which is never
  shown: `"New##badge"`. The key in the dictionaries includes it.
- Counts use the language's own plural rules: an entry of `tn` is one text, or one per category
  (`{ one: "{n} Seite", other: "{n} Seiten" }`).
- Dates, numbers, percentages and rows of names go through `day`, `month`, `moment`, `timeAgo`, `num`,
  `percent` and `comma` in `src/lib/i18n.ts`.
- **What comes from the KB or from the person who reads is not in the interface's language.** An element
  that shows it gets its `lang` from `usePageLang()` (a page's title, tags, summary, text) or
  `textLang()` (anything else); inside a sentence use `<Own>` and `<PageTitle>` (`src/ui/own.tsx`).
  Without it, Chinese notes are drawn with Japanese glyphs in a Japanese interface. The rule is in
  [docs/sources.md](docs/sources.md#the-language-of-a-page); `dev/e2e-lang.mjs` measures the fonts.
- The gateway and the Workers explain themselves in English; `src/lib/server-text.ts` recognises those
  sentences and translates them. `tests/server-text.test.ts` reads the messages out of the servers'
  source and fails when the app could show one that is not known.
- **To add a language** (`it`, say):
  1. `src/lib/i18n.ts`: a line in `LANGS` (English first, the others by id; a `tag` only where the
     page's `lang` is not the id) and one in `LOADERS`.
  2. `src/lang/it.ts`: copy the dictionary nearest to it and translate every value. Style and form of
     address belong at the top of the file.
  3. `src/lib/ask.ts`: its name in `ANSWER_IN`.
  4. `src/lib/question.ts`: its words for asking, and questions in `ELSEWHERE` and `ROWS` of
     `tests/question.test.ts`. Without them Ask works, but also looks for "come" and "funziona".
  5. `src/styles.css`: its fonts, if the script needs others. A language in Latin letters joins the rule
     for `de`, `fr` and `es`.
  6. `npm run typecheck` names what is missing of 1 and 3, `npm test` what is missing of 2. The
     dictionary tests find the language by themselves; the lists in `tests/i18n.test.ts` need a line
     for it. Then, with the mixed demo running, `LANGS=it node dev/e2e-i18n.mjs`.
- `dev/e2e-i18n.mjs` walks every screen in each language, on a desktop and a phone, and fails on a text
  that is not translated or is cut off. `LANGS=ja` picks languages; `SHOTS=dir` keeps pictures.

All dictionaries but the Cantonese one were made by machine and have not been read by native speakers
yet: corrections are very welcome.

### The README's pictures

```bash
npm run build && node dev/shots.mjs          # the screenshots, from the English demo (needs Chrome)
python3 docs/assets/diagrams.py              # the banner and the architecture diagram
```

`dev/shots.mjs` starts its own gateway on a fresh copy of the demo KB and answers the Ask question
itself: no key, and nothing leaves the machine. Look at every picture before committing it, and never
take one of real notes.

A change to `README.md` belongs in all seven translations too: `README.ja.md`, `README.de.md`,
`README.es.md`, `README.pt-BR.md`, `README.fr.md`, `README.ko.md` and `README.zh-TW.md`. Keep the
same headings, tables, code blocks and pictures in all of them.

## Code rules

- What the gateway and the Cloudflare-only Worker both do lives in one place (`shared/`,
  `server/src/entry.ts`, `store.ts`, `answers.ts`, `roles.ts`, `reason.ts`): the app must not be
  able to tell the two apart. Code the Worker imports uses no Node module, except `node:crypto`.
- An existing Cloudflare deployment keeps working after `wrangler deploy` and the pending
  migrations: no manual step for the data, and sessions stay valid. Never edit what a published
  migration does; add a new one.
- Never log or return a secret, an address of the storage, or a page's path or search words.
  Errors that reach the app name a kind of failure (`server/src/reason.ts`), not the original text.
- Page content is untrusted. It reaches the screen only through the sanitiser.
- Match the surrounding code in naming and comment density. Comments explain why, not what.
- Use neutral example names (`notes`, `alpha`, `example.org`), never real people, hosts or paths.

## Pull requests

- Keep a pull request to one logical change, with tests; a fix comes with a test that fails
  without it.
- `npm run typecheck` and `npm test` must pass.
- Update `CHANGELOG.md` for anything a user would notice, and the page in `docs/` that describes it.
- Never include real credentials, a real `reader.yaml` or users file, or real KB content.

Security problems go through [SECURITY.md](SECURITY.md), not public issues.

## Licence

agent2reader is licensed under the [MIT License](LICENSE). Contributions are accepted under the same
licence; there is no contributor agreement to sign. Name the source and licence of any third-party
code in the pull request; code under a copyleft licence (GPL, AGPL) cannot be included. The build
collects the licences of the packages it bundles into `dist/third-party-notices.txt`.

## Conduct

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).
