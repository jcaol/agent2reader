# Sources and layouts

The gateway reads Markdown from a **source** (where the files are) according to a **layout**
(what each file is). The app never sees either: it receives a catalogue of pages with a
kind each (article, concept, topic, digest, saved answer, raw source, system page) and the
links between them. It keeps a copy of the pages on the device, except raw sources: one of those is
copied only when it is opened, or when Ask picks it for a question.

## Sources

### A folder

```yaml
kbs:
  notes:
    folder: /srv/notes        # relative to the config file, or absolute
```

Or on the command line: `npm run gateway -- /srv/notes` (the KB is named after the folder).

Any folder works: an Obsidian vault, a git checkout of a wiki, a synced Dropbox folder. The
gateway walks it for `*.md`, `*.markdown` and `*.mdx`, skips folders whose name starts with a
dot, `node_modules` and `__pycache__`, never follows a symbolic link (so nothing outside the
folder can be served), and skips files over 4 MB. A subfolder it may not open is left out; if
its pages were read before, they stay, nothing in the KB is updated until it opens again or is
left out with `exclude`, and `problem` names it. The log says how many
Markdown files are not shown, and why. Files are read as UTF-8, as UTF-16 when they start with
its mark, and as Windows-1252 when they are neither and look like a western European language in it
(English, French, German, Spanish, Portuguese, Italian, the Nordic ones). No other old encoding is
read: a page in Big5, GBK, Shift_JIS or Windows-1251 shows `�` where its letters were, and is
called by its file name. It is told by how the bytes follow each other, so a very short text, or one
in an encoding that looks much the same (Czech in Windows-1250), may show wrong letters instead.
Convert such files to UTF-8. (`agent2kb` KBs and files from S3: UTF-8 only.)
Changes are picked up within `refresh_seconds` (default 60): one directory walk, and only
files whose size or modification time changed are read again.

#### Leaving things out

```yaml
kbs:
  notes:
    folder: /srv/notes
    exclude: [private, vendor, archive/2019]
```

A name leaves out every file or folder called that, anywhere in the KB; a path (or a name after
a `/`) only the one at that place. Upper and lower case count. Patterns (`*.md`, `draft?`), `\` and
`..` are refused. The log names a rule that leaves nothing out, which may be misspelt (in the
Worker, `detail` in the answer to `POST /api/admin/sync` does). What is left out is not read, not
listed and not served. On the command line: `--exclude private --exclude vendor`, for all the
folders given there. The same key works for S3 KBs and in the Worker's `READER_KBS`; there,
leaving out more than a fifth of an indexed KB has to be confirmed like any mass removal
([cloudflare-d1.md](cloudflare-d1.md)).

### An S3 bucket

```yaml
kbs:
  research:
    s3:
      endpoint: https://s3.example.org      # path-style addressing
      region: us-east-1                     # whatever your provider expects; R2 uses "auto"
      bucket: kb-data
      prefix: research/                     # the KB's folder in the bucket; empty for all of it
      access_key_env: RESEARCH_S3_ACCESS_KEY
      secret_key_env: RESEARCH_S3_SECRET_KEY
```

The keys are read from the named environment variables; the config file refuses a key
written in it. **Give the gateway a read-only key** unless the KB has `save_answers: true`: it
writes nothing else, and a read-only key makes sure it cannot. One listing per refresh; only objects whose ETag changed are
downloaded again.

### When the storage fails or is slow

A request to S3 may take 30 seconds and is tried again twice after a dropped connection, a 429
or a 5xx. A KB that was read once stays available, with the pages of the last good read: the
app shows that they may be out of date and since when (`problem` and `checked_at` in
`/api/kbs`), and the gateway tries again every `refresh_seconds`. While a refresh runs, a
request waits for it at most four seconds and then gets the pages there are. The gateway's log
names every file that could not be read, with the reason (up to 50, and again when they
change); `problem` names the first three. Once three files have timed out in one refresh, the files
not begun yet wait for the next.

A device keeps the pages the catalogue lists and deletes its copy of any other, so the gateway
never serves a catalogue that lacks a page only because it could not be read:

- **The first read after a start** must get every page. Until it has, the KB is listed as not
  available, with the reason (`problem`), and a request for it gets a 503 (`not_indexed`) after
  at most four seconds. What was read is kept; the rest is tried again by itself after 5, 10, 20
  seconds and so on, up to `refresh_seconds`.
- **Later**, a page that cannot be read keeps its previous text. Pages that left the storage stay
  until all new files were read, because a renamed page is a removed one and a new one, but for
  ten minutes at most: the first refresh after that removes them, whatever it could read. (Files that
  were not even tried, because others timed out before them, get their turn first, within a day.) So a
  page you delete is gone from the gateway after about ten minutes even if another file is broken
  (and at the next refresh if none is). If a listing fails, nothing is removed.
- **An edited page whose new version cannot be read keeps its old text without a time limit**, as long
  as the gateway runs. If you took something out of a page, check that the change has arrived.
  `problem` names the file (the first three; the log has up to 50). To take the old text down,
  repair the file so that it can be read, or delete it: a deleted page goes as described above,
  after about ten minutes at most.
- **A file that is refused by itself** (a 403 or 404 for this object, a file without read
  permission) is left out, and `problem` names it. For that, at most 20 files may be refused,
  each a second time, while another file can still be read. More than that is taken for a
  problem of the key or the storage, and the KB waits as above: a KB with 21 files the gateway
  may not read is not available after a restart. Make them readable, or move them out of the KB
  (a folder whose name starts with a dot is never read); the gateway then goes on by itself.
- A single file that always times out or gives a 5xx is not in that group: after a restart it
  keeps its KB unavailable until it is repaired or removed.
- **A page whose frontmatter or links the parser cannot take** is shown as plain text, under its file
  name, without tags or links, and `problem` names it. (Frontmatter that is merely not valid YAML is
  ignored without a message.)

Saving an answer: when the storage does not confirm the file, the gateway looks whether it is
there. If that cannot be told either, the app gets the error `save_unconfirmed`: the answer may
have been saved. Saving the same answer again is safe, it is not stored twice.

## Layouts

`layout: auto` (the default) looks at the top level of the KB and picks one of these. Set it
explicitly when the guess is wrong.

### `agent2kb`

The storage layout of [agent2kb](https://github.com/jcaol/agent2kb). Areas `wiki/`, `raw/`
and `outputs/`; everything else, including `_meta/` and `_ops/`, is not served. The kind is
the page's `source_kind`, otherwise its place: `wiki/concepts/` concept, `wiki/topics/`
topic, `outputs/weekly/` and `outputs/monthly/` digest, `outputs/` saved answer, `raw/` raw
source, `wiki/index.md` and `wiki/log.md` system pages, the rest of `wiki/` articles. Link
resolution follows agent2kb's linter, so the reader and `a2kb lint` agree on what is a broken
link.

### `llm-wiki`

The layout most implementations of Andrej Karpathy's
[LLM wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) pattern have
settled on: `raw/` for sources, a `wiki/` the LLM maintains, `index.md`, `log.md`, and a
schema file (`CLAUDE.md`, `AGENTS.md`) at the top, which is not served. Inside `wiki/`, the
kind comes from the frontmatter `type:` first, then from the folder:

| `type:` or folder | Shown as |
|---|---|
| `concept`, `entity`, `person`, `concepts/`, `entities/` | concept |
| `source`, `summary`, `note`, `sources/`, `summaries/` | article |
| `comparison`, `synthesis`, `analysis`, `overview` (and their folders) | topic |
| `digest`, `weekly` | digest |
| a page with `filed_from_query:` | saved answer |
| `index.md`, `log.md`, `hot.md` | system page |

Everything outside `raw/` and `wiki/` is left out, and every page in `wiki/` is called
AI-derived. A `wiki/` folder is therefore taken for an LLM's only when what is beside it at the
top agrees (`outputs/` beside it makes it `agent2kb` in any case):

| At the top, beside `wiki/` | With `.obsidian/` | Without |
|---|---|---|
| `raw/` or an agent's file, no notes of your own | `llm-wiki` | `llm-wiki` |
| `raw/` or an agent's file, and notes of your own | `obsidian` | `llm-wiki` |
| only notes of your own | `obsidian` | `markdown`, or `logseq` or `llm-wiki-flat` if it looks like one |
| neither | `obsidian` | `llm-wiki` |

An agent's file is `CLAUDE.md`, `AGENTS.md` or `GEMINI.md`. Notes of your own are any other
folder, or any other Markdown file, except names that start with `.` or `_`; folders for
attachments, templates and code (`assets`, `attachments`, `files`, `images`, `img`, `media`,
`figures`, `templates`, `scripts`, `tools`, `bin`, `src`, `lib`, `test`, `tests`, `build`,
`dist`, `node_modules`); and `index.md`, `log.md`, `hot.md`, `README.md`, `schema.md`,
`LICENSE.md`, `CHANGELOG.md` and `CONTRIBUTING.md`. Where the guess is wrong, set `layout:`:
`llm-wiki` for an LLM wiki kept inside a vault, `obsidian` or `markdown` to see everything
without the label.

### `llm-wiki-flat`

The same wiki without the `wiki/` folder. It is found by what lies at the top: `concepts/` or
`entities/`, and beside it either

- both `index.md` and `log.md`, or
- at least one more of the wiki's folders (`concepts/`, `entities/`, `sources/`, `summaries/`,
  `comparisons/`, `synthesis/`, `syntheses/`) and one of `index.md`, `log.md` and `raw/`.

With less than that, for example `concepts/` and `raw/` alone, the folder is read as `markdown`,
where nothing is said about who wrote a page: set `layout: llm-wiki-flat` if it is such a wiki.
Notes of your own beside those folders do not change the guess; set `layout: markdown` if they
should not be called AI-derived. A folder with `.obsidian/` in it is taken for a vault, which
knows the same words.

Kinds are as above. Folders whose name starts with `_` are left out, and so is a `CLAUDE.md` or
`AGENTS.md` at the top.

### `obsidian`

Every note in the vault is a page. `type:` (as above) or the folder name sets the kind;
everything else is an article. `Templates/` and dot folders are skipped.

### `logseq`

A Logseq graph kept as Markdown files: `logseq/` with `pages/` or `journals/` beside it.
Properties at the top of a page (`title::`, `alias::`, `tags::`, `type::`) count like
frontmatter, `a___b.md` is the page `a/b`, and a journal is found by its date and by the name
Logseq gives it (`Jan 5th, 2026`). `logseq/` itself, with its old copies of pages, is left out.
Block references (`((...))`) and `{{embed}}` are shown as they are written.

### `markdown`

Every file is a page: an article, unless its `type:` says otherwise. `README.md`, `index.md`,
`log.md` at the top, and any `CLAUDE.md`, `AGENTS.md`, `MEMORY.md` (at the top) or `_index.md`,
are system pages: they can be opened and linked to, but are not in the feed or in search.
Folder names are not taken for kinds.

## Saving answers into a KB

The gateway is read-only by default. With `save_answers: true` on a KB (or
`--save-answers` for folders given on the command line), editors and admins can add answer files
to it, never overwrite or delete: the app's Ask screen can save a finished answer as a new page.
"Add answer to KB" is then ticked by default; untick it for an ad-hoc question, or add a single
answer afterwards with its "Add to KB" button.

| Layout | Where the answer goes |
|---|---|
| `agent2kb` | `outputs/<yyyymmdd-hhmmss>-<slug>.md`, as `a2kb query --save` writes it (`source_kind: query_output`), so the next compile reads it as derived context |
| `llm-wiki` | `wiki/answers/…` with `type: answer` (the pattern files good answers back into the wiki) |
| every other layout | `answers/…` with `type: answer` |

The file holds the question, the answer as the model wrote it, and the pages it cited
(titles taken from the KB, not from the browser). A save never replaces a file. For an S3
KB the key needs write access to that prefix; with a read-only key the save fails with
"storage refused" and nothing else changes. With users (docs/users.md) only admins and
editors can save; a reader cannot. With a single token, anyone who has it can save, so turn
it on only for KBs whose readers you trust to add to them.

**What happens next.** Saving never edits a page and never starts a compile. In an
`agent2kb` KB the answer waits in `outputs/` until the KB's compiler next runs
(`a2kb compile`, on whatever machine runs agent2kb's backend); the compiler reads the newest
saved answers as derived context when it compiles related sources, and counts their
`[[links]]` towards concept pages. Until then the answer is a page of its own, shown in
the app's Q&A tab and found by search. In the other layouts it stays a page of its own;
nothing in the reader folds it into other pages. The app says which of the two applies
right after a save.

## Links

Both `[[wikilinks]]` and relative Markdown links (`[text](../other.md)`) count. Except in
`agent2kb` KBs, so do links without an extension, to a folder (its README or index) and through
definitions (`[text][name]` with `[name]: other.md`), and a page can be found by its first
heading or its `name:` when no other page has that name. A relative link to a file that is not a
page is one to an attachment ([below](#pictures-and-other-files)). A wikilink
finds its page by, in turn: the path or any trailing part of it (`concepts/redis`,
`redis`), the file name slugified, the title, an alias from `aliases:`, and the slugified
title. When two pages claim the same name, the one nearer the top wins (Obsidian's rule);
at the same depth, the later path in sort order (agent2kb's). Links inside code are ignored;
links to images and PDFs are attachments. A link that finds no page is a
*ghost*: the app lists the pages that mention it, and the map counts it as a topic waiting
to be written. In an `agent2kb` KB that holds for `[[wikilinks]]` only: a relative link to a `.md`
file that is not there opens a "not found" in a new tab.

## Page fields

Frontmatter is YAML between `---` or, for the title, date, tags and other plain fields, TOML
between `+++`.

| Field | Taken from |
|---|---|
| title | `title:`; else the `# heading` the page opens with; else `name:`; else the file name. In a vault the file name comes first, as in Obsidian, unless the heading is the same name better written (`vector-databases.md`, "Vector Databases") |
| date | `date:`, `created:`, `date_published:`, `date_ingested:`, then other usual names (`published`, `updated`, `last_updated`, `modified`, ...); else a date at the start of the file name (`2026-01-05`, `2026_01_05`, `20260105`); else a line such as `**Date:** 2026-01-05` near the top |
| tags | `tags:` (a list, `a, b` or `#a #b`); a leading `#` is dropped. In `obsidian` and `logseq` also `#tags` in the text |
| language | `lang:` or `language:` (`ja`, `zh-Hant`, `pt-BR`); else worked out from the text: see [below](#the-language-of-a-page) |
| original link | `original_link:`, `url:` or `source_url:`, the first that is an `http://` or `https://` address; anything else is dropped |

Names of fields are read in any case, with spaces or hyphens for `_` (`Date Created`). A page
that gives no date has none: the time a file was changed is often only the time it was copied.
Pages without a date come last in the feed, the last changed first (by day, then by title).

Search, the jump-to-page box and Ask find a page by its title and also by the name of its file
(without folder and extension), since a note's title may come from its heading.

`agent2kb` pages are not read this way: they have `title:`, `date:` and `tags:` in fixed places,
and else are called by their file name.

### The language of a page

One and the same character is drawn differently in Chinese, Japanese and Korean, so the browser has to
know which language a text is in. The language of the interface says nothing about the notes. For a
page, and for its title, tags and summary wherever they are listed:

1. **What the page says**: `lang:` or `language:` at the top level of its frontmatter, as a language
   code. `zh-CN` or `zh-Hans` gives the Simplified Chinese forms. `jp`, `kr` and `cn` are taken as the
   languages they are meant to be (`cn-TW` as `zh-TW`), and `zh_CN` as `zh-CN`. What is no language code (`lang: xx`,
   `lang: chinese`) counts as not said.
2. **Otherwise what its text shows**: Japanese when at least a fifth of it is kana, Korean when a fifth
   is Hangul (in a short text a tenth). A word in Latin letters counts as one character, and only the
   first 2,000 characters are looked at.
3. **Otherwise as in a Chinese or English interface**, whatever the interface is in: Traditional
   Chinese forms first.

This holds for `agent2kb` pages too. A text that belongs to no single page (a question, an answer, a
note on a highlight, the name of a topic, the list of all tags) is judged by itself, from step 2, and a
part of a page that has a `lang` of its own in the page's HTML (`<span lang="ko">`) keeps that. The
name and the words of a picture are in the language of the place where it stands. So a
Japanese title without kana (骨董市場案内) is recognised once the page is on the device, or by its
`lang:`; a tag in the list of all tags is not. Nothing in the KB is changed, and Search and Ask do not
use the language.

## What Ask finds

A question in Ask is not searched for as it stands: its words are taken out of it, without those
that only do the asking ("how does ... work"), and pages are ranked by how many of them they
have, and how rare those are. This holds for every layout, `agent2kb` too.

- **Other forms of an English word count**, in both directions: `log` finds a page that only says
  "logs", "logging" or "logged", and `logging` finds one that says "log". Likewise `tax` and
  "taxes", `query` and "queries", `cache` and "caching". A page that has the word as you typed it
  comes before one that has only another form of it.
- **Words of up to three letters are found as words**, never inside others: `log` does not find
  "catalog" or "blog". Longer ones are also found inside longer words: `form` finds "platform".
- **Chinese, Japanese and Korean** are compared two characters at a time. Particles and endings (は,
  です, 은/는, 에서) are not looked for.
- **German, French and Spanish**: the words that do the asking are left out ("wie funktioniert",
  "qu'est-ce que", "¿cuál es") when the question is clearly in that language. Other forms of a word
  are not known: `Buch` finds "Buchhandlung", for it is part of it, but not "Bücher".
- **Not found**: synonyms ("car" for "automobile"), irregular forms ("ran" for `run`, "indices"
  for `index`), words in `-er` and their verb ("logger" for `log`, `parser` for "parsing"), other
  spellings, and Traditional characters for Simplified ones or the reverse. Letters count as they are
  typed, here and in Search: `cafe` does not find "café", `ue` not "ü", hiragana not katakana, and
  half-width not full-width characters.
- **Only the first 24 words count**, in up to four forms each. Of a long question, put what it is
  about first.

The Search view is another matter: it takes what you type literally, and wants every word.

## Who wrote a page

The app says who wrote a page only where the layout knows:

| Layout | "Primary source" | "AI-derived", with a notice | Nothing is said |
|---|---|---|---|
| `agent2kb` | articles, topics, raw sources | concepts, digests, saved answers | |
| `llm-wiki`, `llm-wiki-flat` | everything in `raw/` | every other page: the LLM writes the wiki, whatever a page's `type:` (`type: raw` outside `raw/` is an article) | |
| `obsidian`, `logseq`, `markdown` | | answers saved from Ask, known by `source: agent2reader ask` | every other note, whatever its folder or `type:` |

System pages (an index, a log) and placeholders are called that in every layout.

## What a page can contain

CommonMark with tables, strikethrough and HTML (sanitised), and the KB's own pictures
([next section](#pictures-and-other-files)). Except in `agent2kb` KBs also:

| Written | Shown |
|---|---|
| `> [!note] Title` (Obsidian, GitHub) | a callout, always open |
| `==text==`, `- [ ]`, `- [x]`, `[^1]`, `^[text]` | a highlight, boxes, footnotes |
| `%%comment%%`, `^block-id` | left out of the page, in vaults only. They are in the file the browser gets, and search finds them |
| `![[note]]` | a link to the note |
| `![[image.png]]` | the picture (in `agent2kb` KBs too) |
| `$math$`, Mermaid, `((block))`, Hugo and Jekyll shortcodes | as they are written |

## Pictures and other files

In every layout, a picture that lies in the KB is shown in the page, and a PDF or office file that a
page links to can be downloaded.

| File | What the app does |
|---|---|
| PNG, JPEG, GIF, WebP, AVIF | shown in the page where it is embedded, never wider than the column; a click opens it larger. A plain link (`[[plan.png]]`, `[plan](plan.png)`) opens it when clicked |
| PDF, DOCX, XLSX, PPTX, EPUB | downloaded when clicked |
| SVG, HTML and everything else | shown by name. The server does not send these, not even as a download: an SVG or HTML file can hold a script, which would run when the saved file is opened |

**How a page can name one.** `![words](img/plan.png)`, `![[plan.png]]`, `<img src="img/plan.png">`,
`[words](files/spec.pdf)`, with spaces and other letters as they are or encoded (`%20`), which is how
Notion's exports write them. A width counts: `![[plan.png|300]]`, `![[plan.png|300x200]]` (the
height follows from the picture), `<img ... width="300">` and, except in `agent2kb` KBs,
`![words|300](plan.png)`. A width below 16 after a `|` is taken as 16, and in a
table cell narrower than 16 pixels a picture may still be 16 pixels wide. One that is smaller by itself
stays as it is.

**Which file is meant.** A path in a Markdown link or HTML starts at the page's folder, or at the top
of the KB when it begins with `/`. In a `[[wikilink]]` it is a name, or the end of a path: the file is
found wherever it lies, so Obsidian's setting for the attachment folder does not matter. Of several
files with that name, one in or below the page's folder comes first, then the one nearest the top. In
`obsidian`, a Markdown path that leads nowhere is looked for in that way too. Upper and lower case do
not count when there is no exact match. Not found: files that a site generator moves
(`/images/a.png` for `static/images/a.png` in Hugo).

**What is served, and to whom.**

- The same people who may read the page, and only the very file that **a picture or link on that page
  leads to**, found as above. A page that shows `img/plan.png` opens no other `plan.png`; `![[plan.png]]`
  opens the one file the rule picks for that page. A name in the text, in code, in a comment or in the
  frontmatter opens nothing. The picture or link has to be **part of the page** as the app
  shows it. In a closed `<details>` it is, since the reader can open that. In an HTML comment, a
  `<template>`, a `<script>` or anything else that the browser or the app's sanitiser takes away, or
  under the `hidden` attribute, it is not, and neither is a link without words. A `style` in a page
  hides nothing: the app removes it, `display:none` with it, and shows what is there. An `<img>` in HTML
  with a `width` or `height` below 2 does not count. A link around a picture does (a badge), whether remote
  pictures are loaded or not: without a text of its own the picture gets the name of the linked file. So a file that no page shows or links to cannot be fetched, whoever asks: a
  folder of notes often holds things that were never meant for its readers. But whoever can write a
  page of the KB can link to any file in it of the types above. An answer saved from Ask opens no files,
  since its text comes from the browser of whoever saved it.
- **This decides which files of the folder leave it at all. It does not keep a file from somebody who
  may read the KB.** Access is per KB, not per page or file. Whoever may read a KB receives the whole
  text of its pages, with the comments, the frontmatter and what is under `hidden`, since the app turns the Markdown into a page on
  the device. So the name of a file that stands anywhere in a page is no secret from them, and any page
  that shows a file gives it to all of them. What some of them must not see belongs in another KB, or
  outside every KB.
- **Part of the page does not always mean easy to see.** Whoever writes a page can lay it out so that a
  linked file is hard or impossible to see: covered by something else in a table, in tiny print, in the
  colour of the paper, or pushed far away by something huge. The server looks at what the page is made
  of, not at how it looks, and the app leaves the layout as it was written. Readers get nothing this way
  that an ordinary link by the same writer would not give them.
- The server reads the page with the same code as the app, once for each state of it. A page that is too
  much work is not looked through: more than 2 million characters, 100,000 `[` or 150,000 lines, or
  several tens of thousands of list items or table cells. It opens as usual, with its pictures and
  files shown by name only, and nothing to click. There is room for 30,000 pictures, and for a million
  characters in their names. Somebody who opens many very long pages in a short time (8 million
  characters, then 40,000 more each second) is told to try the pictures again a little later, on short
  pages too if those were not looked through before. That usually lasts a second or two, 50 seconds at
  the most. The pages come as always, and so do pictures of pages looked through already. Other people
  have an allowance of their own. All they may notice is a wait while a page is being looked through:
  about 0.7 seconds for the worst page we could make, once.
- By the same rules as pages: not in a dot folder, what `exclude` leaves out or, in `agent2kb` KBs and
  LLM wikis, a folder that begins with `_`; never through a symbolic link. And not in `node_modules` or
  `__pycache__`, in a folder and in a bucket alike.
- From a bucket only what its own address answers: a storage that sends the server elsewhere (a
  redirect) counts as failed, for pages too.
- Only when the first bytes of the file are those of a type in the table. The type sent is the server's
  own, not the file's or the bucket's.
- At most 25 MB a file, and 50,000 files a KB (or 2.5 million characters of paths); the log says when
  there are more. Eight at a time for one person, 32 for all: the app waits and asks again.

**When pictures are shown by name only from some point of a page on**, look for HTML just before it. A
`<` with a name after it is a tag, also in a sentence: in ``Copy <file> to <path>`` a browser sees two
elements. **Write such words in backticks or in a code block.** Without them:

- `<path>`, `<text>`, `<filter>`, `<option>` and other names from SVG or HTML take the rest of their
  paragraph with them, words and all. At the beginning of a line, with nothing else on it, they can take
  the rest of the page.
- After `<button>`, `<select>`, `<form>`, `<object>`, `<math>`, an `<svg>` that is not
  closed or has HTML in it, or a tag that is never finished, what a browser makes of the page is no
  longer certain enough to give out files by it. The words are shown, and pictures and files only by
  name, up to the end of the page.

A closed `<svg>…</svg>` is left out of the page, and changes nothing after it.

**On the device.** A picture is fetched when it comes near the screen, not by the sync. What was shown
or downloaded is kept for reading offline, up to 200 MB over all KBs, the longest unused going first. A
copy is shown for ten minutes without asking, after that the server is asked whether it still is the
same. It goes with the pages: on signing out, when the connection is removed, or when the KB is no
longer yours to read.

**Switching it off**, for one KB:

```yaml
kbs:
  notes:
    folder: /srv/notes
    attachments: false        # pictures and files are shown by name only
```

`--no-attachments` on the command line, for all KBs given there; `"attachments": false` for a KB in the
Worker's `READER_KBS`.
