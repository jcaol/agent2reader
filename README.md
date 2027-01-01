<p align="center">
  <img src="docs/assets/hero.svg" width="100%"
    alt="agent2reader: a web reader for your Markdown notes">
</p>

<p align="center">
  <b>Read your own notes in any browser: on your computer, or on your phone.</b><br>
  agent2reader turns a folder of Markdown notes into a private website with search,<br>
  a map of how your notes connect, and an AI you can ask about them.
</p>

<p align="center">
  <a href="#try-it"><b>Try it</b></a> ·
  <a href="#what-it-looks-like">Screenshots</a> ·
  <a href="#what-you-can-do">What you can do</a> ·
  <a href="#ways-to-run-it">On your phone</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#documentation">Docs</a>
</p>

<p align="center">
  <a href="https://github.com/jcaol/agent2reader/actions/workflows/ci.yml"><img
    src="https://github.com/jcaol/agent2reader/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg"
    alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/node-22%2B-2f5d50.svg" alt="Node 22 or newer">
  <img src="https://img.shields.io/badge/PWA-installable-0d9488.svg" alt="Installable PWA">
  <img src="https://img.shields.io/badge/works-offline-c2410c.svg" alt="Works offline">
</p>

<p align="center">
  <b>English</b> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt-BR.md">Português (Brasil)</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.zh-TW.md">繁體中文</a>
</p>

**It is for you if** you keep notes as Markdown (plain text files ending in `.md`) and want to read them
comfortably, away from the program you write them in. An Obsidian vault, a Logseq graph, a wiki that an AI
wrote for you or an ordinary folder will do.

**It is not** a place to write: you go on editing your notes where you do now. It is not a hosted service
either: you run it yourself, on your computer, a server or a Cloudflare account.

- **Nothing to import.** It reads the folder as it is, and by default it changes nothing in it.
- **Works offline.** After the first visit, a copy of your notes is in the browser. On other devices this
  needs an HTTPS address.
- **AI is optional.** Only the Ask screen needs an AI provider, with your own key. The rest works without
  it.

## Try it

What you need, honestly:

- **A computer with [Node.js](https://nodejs.org) 22 or newer, and git.** The automatic tests run on Linux
  only. The commands are the same on macOS, but it is untested there, and on Windows too.
- **A terminal**, to paste three commands into. There is no graphical installer.
- **About 400 MB of free disk**, and a few minutes for the first start.
- **A folder of notes.** If you have none at hand, use the sample below.

Put the path of your own notes in place of `~/Notes`. A name with a space in it needs quotes, like this:
`~/"My Notes"`.

```bash
git clone https://github.com/jcaol/agent2reader.git && cd agent2reader
npm install && npm run build
npm run gateway -- ~/Notes                # http://127.0.0.1:8780/
```

Open http://127.0.0.1:8780/ in your browser and press **Connect**. Leave "Gateway address" and "Token"
empty: you need them only when the notes are on another machine. Your notes appear, and only this computer
can open the address.

**Keep the terminal open** while you read; `Ctrl+C` in it stops the program. To start again another day,
go back to the folder (`cd agent2reader`) and run only the last of the three lines.

**No notes at hand?** Run `npm run demo` instead of the last line. It serves the sample from the
screenshots at http://127.0.0.1:8791/ with the token `demo-token-demo-token`, and needs `python3`.

**Several folders?** Name them all: `npm run gateway -- ~/Notes ~/Work/wiki`. Each becomes a *knowledge
base* (KB) of its own, and you switch between them in the app.

To read on your phone as well, see [Ways to run it](#ways-to-run-it).

## What it looks like

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/map-dark.webp">
  <img src="docs/assets/map-light.webp" width="100%"
    alt="The knowledge map of a sample KB: 268 pages in eight coloured, named clusters, with the
    list of topics and the pages that connect them beside it">
</picture>
</p>

<p align="center">
  <img src="docs/assets/feed.webp" width="405"
    alt="The feed: tabs, tags, and articles by month with their first paragraph">
  <img src="docs/assets/map-page.webp" width="405"
    alt="The map with the page Reranking in focus: lines to the pages it is linked with, each with its name, and the rest of the map pale">
  <br><i>The feed, with its tags; and one page in focus on the map, with the pages it is linked to.</i>
</p>

<p align="center">
  <img src="docs/assets/page.webp" width="405"
    alt="The end of a page: links to other pages, one of them dashed because the page does not exist yet, and the list of backlinks">
  <img src="docs/assets/ask.webp" width="405"
    alt="An answer on the Ask screen: three points, each with a numbered citation, and the pages sent to the model">
  <br><i>The end of a page: a dashed link has no page yet, and the backlinks follow. An answer from Ask, with its citations.</i>
</p>

<p align="center">
  <img src="docs/assets/page-files.webp" width="405"
    alt="A picture inside a page: a bar chart, and below it a link to a PDF file">
  <br><i>A picture from the notes, and a link that downloads a PDF.</i>
</p>

<p align="center">
  <img src="docs/assets/language.webp" width="100%"
    alt="The top of Settings in each of the eight interface languages: English, German, Spanish, French, Japanese, Korean, Cantonese and Traditional Chinese">
  <br><i>The top of Settings in the eight interface languages: English, German, Spanish and French, then Japanese, Korean, Cantonese and Traditional Chinese.</i>
</p>

<p align="center">
  <img src="docs/assets/phone-digest.webp" width="300"
    alt="On a phone-sized screen: the newest weekly digest, open in the feed">
  <img src="docs/assets/phone-page.webp" width="300"
    alt="On a phone-sized screen: a page in the dark theme">
  <br><i>On a phone: the newest weekly digest, and a page in the dark theme.</i>
</p>

*Screenshots of the synthetic sample KB. The answer on the Ask screen was written for the picture; no
model was called.*

## What you can do

| | |
|---|---|
| **Browse** | Newest articles first, by month and tag. Concepts, weekly digests, saved answers ("Q&A") and raw sources ("Sources", the original texts a wiki was made from) have tabs of their own, and so do pages that are new since your last visit |
| **Read** | Links between notes open inside the app, with a preview when you point at them. Each page lists its *backlinks* (the pages that link to it) and has a table of contents and a small graph of its neighbours. Obsidian's callouts and `==highlights==`, task lists and footnotes work too, except in `agent2kb` KBs |
| **Find** | Search the full text, also offline: a page is found when it has all the words you typed (the first eight count). `Ctrl/Cmd+K` or `/` jumps to a page by its title, and first offers your starred and recent pages |
| **See the map** | Your notes as named groups of linked pages: [more below](#the-map) |
| **Ask** | Put a question to an AI. It answers from your notes and says which pages it used: [more below](#ask) |
| **Mark** | Star a page, or highlight a passage and add a note. Kept on this device only |
| **Pictures and files** | PNG, JPEG, GIF, WebP and AVIF pictures are shown in the page. PDF, Word, Excel, PowerPoint and EPUB files (DOCX, XLSX, PPTX) are downloaded. Up to 25 MB each; SVG and anything else is shown by name only. You can [switch this off](docs/sources.md#pictures-and-other-files) for a KB |
| **Follow missing links** | A link to a page nobody has written yet opens a list of the pages that mention it |
| **Spot trends** | New articles per month, tags by month, and which tools and names come up more or less often (this last part needs an `entities:` field in the notes) |
| **Know who wrote it** | In wikis made by an AI, pages are marked as primary source or AI-derived. Your own notes carry no such label |
| **Make it yours** | A light or dark theme, or the one your system uses; text from 14 to 28 px |

**Languages.** The interface is in English, German, Spanish, French, Japanese, Korean, Cantonese and
Traditional Chinese. The last two are separate choices: Cantonese as it is spoken, in traditional
characters, and standard written Chinese. The interface starts in the first of your browser's languages
that it has, otherwise in English; change it in Settings. A browser set to Cantonese (`yue`) gets
Cantonese, and one set to any other Chinese gets Traditional Chinese. The German, Spanish, French,
Japanese, Korean and Traditional Chinese texts, and the translations of this page, were made by machine
and have not been checked by native speakers. Your notes are never translated. A page can name its own
language (`lang: ja`), so that Chinese, Japanese and Korean characters get their right shapes; without
that the app [works it out from the text](docs/sources.md#the-language-of-a-page).

### The map

A few thousand notes drawn as one web are a ball of string. This map is built to be read:

- **Topics.** Pages that link to each other are drawn together. A topic is named after its best-connected
  concept page or, if it has none, its best-connected page. The eight largest topics have a colour.
- **Zoom in** from the whole map to a topic, a sub-topic, then one page and its links. The Back button and
  `Esc` lead out again.
- **It stays the same.** The same notes give the same map, and when you add some, the rest stays about
  where it was.
- **Ideas.** Beside the map: pages that connect several topics, large topics with few links between them,
  topics you mention but never wrote about, and pages without links.
- **Filters.** Colour by topic, type or age; hide pages by type, number of links or date; or play the
  months as a timeline.

Raw sources, saved answers and digests are not on the map. The first drawing takes about 10 seconds for
3,000 pages; after that it is stored on the device.

### Ask

- **You need** a key from Anthropic (for Claude), or any service with an OpenAI-compatible address that
  accepts calls from a browser. Enter it in Settings, where you can also test it. The provider bills you.
- **What is sent:** your question and the 8 best-matching pages (you can set 3 to 15). The answer has
  numbered citations that open the page, and a list of everything that was sent. A follow-up question also
  sends the earlier questions and answers.
- **How pages are found:** by the words in your question, not by meaning. "log" also finds "logging", but
  a question about a car does not find a note that only says "automobile". [What is found and what is
  not](docs/sources.md#what-ask-finds).
- **Answers can be wrong.** Open the cited pages to check.
- **Keeping an answer:** download it as a `.md` file. Or let the app save answers into the KB: this is off
  until you start with `--save-answers` (in a configuration file, `save_answers: true` for the KB), and
  "Add answer to KB" is then ticked by default. Each answer becomes a new file; your pages are never
  changed. [Where it goes](docs/sources.md#saving-answers-into-a-kb).
- **Stay on the screen** while an answer is being written. If you leave, it is lost.

## Ways to run it

Start on your own computer. To read on your phone or other computers you need one of the other ways,
because they give the app an address with HTTPS (the lock in the address bar). Without HTTPS a browser
neither keeps the app for offline use nor installs it like an app.

| Way | Good for | What it takes |
|---|---|---|
| **Your own computer** | reading on that computer | the three commands [above](#try-it) |
| **A server, with Docker** | phone, other computers, other people | a server, and a domain name for HTTPS. [Guide](docs/docker.md) |
| **Together with agent2kb** | a wiki that an AI builds from your sources | agent2kb's Docker setup, which can start this reader for you. [First steps](https://github.com/jcaol/agent2kb/blob/main/docs/start-here.md), [reader](https://github.com/jcaol/agent2kb/blob/main/docs/reader.md) |
| **Cloudflare in front of your computer** | reading from anywhere while the notes stay at home | a Cloudflare account, and a computer that stays on. [Guide](docs/cloudflare.md) |
| **Cloudflare only** | no computer or server of your own to keep running | notes in online storage (an S3 bucket), and Cloudflare's paid plan (USD 5 a month). A copy of the text is stored at Cloudflare. [Guide](docs/cloudflare-d1.md) |

**Sign-in.** Outside your own computer the app does not start without a password sign-in or an access
token. A command creates the sign-in with a random password. For several people, give each a role: *admin*
(every KB), *editor* (some KBs, may save answers) or *reader* (some KBs, read only).
[Guide](docs/users.md).

**More settings.** `npm run gateway -- --help` lists the options.
[reader.example.yaml](reader.example.yaml) is a commented configuration file, for S3 buckets and settings
per KB.

## How it works

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.svg">
  <img src="docs/assets/architecture-light.svg" width="100%"
    alt="How agent2reader works: a gateway (a Node process or a Cloudflare Worker) reads your notes
    from a folder or an S3 bucket, read-only by default; the app in the browser keeps a copy on the
    device and can search through the gateway; Ask sends the question and the pages it needs from
    the device to your own LLM provider">
</picture>
</p>

There are two parts. The **gateway** is a small program that runs where your notes are and reads them. The
**app** runs in your browser: it gets the pages from the gateway, keeps a copy, and does the searching and
drawing on your device. On Cloudflare, a *Worker* (a small program that Cloudflare runs for you) takes the
gateway's place or stands in front of it.

The gateway looks for changed files every 60 seconds, and the app fetches only what changed. Raw sources
are fetched when you or Ask open one, and pictures when you look at them, so those are offline only after
that. Up to 200 MB of pictures and files are kept.

### What it can read

Folders on the computer, or any S3-compatible storage (AWS, Cloudflare R2, MinIO, SeaweedFS). The gateway
recognises these layouts by itself:

| Layout | What it is | Recognised by |
|---|---|---|
| `obsidian` | an Obsidian vault | a `.obsidian/` folder |
| `logseq` | a Logseq graph kept as Markdown | `logseq/` with `pages/` or `journals/` |
| `llm-wiki` | a wiki an AI maintains, after Andrej Karpathy's pattern | `wiki/`, usually with `raw/` or a file such as `CLAUDE.md` beside it |
| `llm-wiki-flat` | the same without the `wiki/` folder | `concepts/` or `entities/`, with files such as `index.md` and `log.md` |
| `agent2kb` | a KB made by [agent2kb](https://agent2kb.com) | `wiki/` and `outputs/` side by side |
| `markdown` | any other folder of Markdown | anything else |

This is a guess, and you can overrule it: write `layout: llm-wiki`, for example, for an AI's wiki that
lies inside your vault. `exclude:` leaves out files and folders. The exact rules, and where titles, dates
and tags come from: [docs/sources.md](docs/sources.md#layouts).

### Which part needs agent2kb

Only one: having saved answers improve the wiki. [agent2kb](https://github.com/jcaol/agent2kb) is a
separate program in which an AI turns your sources into a wiki. In an `agent2kb` KB, a saved answer is
taken into account when agent2kb next runs (`a2kb compile`). The reader cannot start that. In every other
layout a saved answer stays a page of its own. Everything else works without agent2kb.

## Privacy

The app has no tracking and needs no account with us. What leaves your device depends on what you use:

| What you do | What is sent | Where to |
|---|---|---|
| Read, browse, use the map | Nothing, once the pages are on the device | — |
| Sync, or open a raw source, picture or file for the first time | Which page or file you want | Your gateway |
| Search, with gateway search on (**the default**) | The search words | Your gateway |
| **Ask** | **Your question and the text of the pages found** (up to 15 pages, 12,000 characters each, 80,000 in total); for a follow-up, also the earlier questions, answers and page titles | **The AI provider you chose, straight from your device** |
| Ask, with gateway search on (**the default**) | The whole question, to find the pages | Your gateway |
| Open a page with pictures from other websites (loaded by default) | Your IP address | Those websites |

**If you use Cloudflare**, everything between you and the gateway passes through it, search words and
questions included. With *Cloudflare in front of your computer*, none of it is stored there. With
*Cloudflare only*, the Worker is the gateway: the text of your notes is **stored** at Cloudflare in a
database (D1), and Cloudflare holds the key to your storage; pictures and files only pass through. The
request log is switched off in both.

**To keep search words and questions off the gateway**, switch off "Also search on the gateway" in
Settings. Search and Ask then use the copy on the device, and Ask may pick other pages. The AI provider
still gets the question and the pages. A raw source that Ask needs is still fetched, and an answer you
save still goes to the gateway with its question.

**Your AI key and access token** are stored in this browser. The key goes only to the AI provider, the
token only to the gateway. If you sign in with a password there is no token in the browser. Anyone who can
use your browser profile can read them: on a shared computer, remove the connection and the key in
Settings when you are done.

**A cost to know about:** with Claude Opus 5.5, Sonnet 5.5 or Fable 5.2, a question that the model
declines for safety reasons is retried on another model, and both tries can be charged. See [Anthropic's
documentation](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback/pricing).

## Security notes

- **The app cannot edit or delete a page.** With `save_answers` on, it can add answer files, and nothing
  else.
- **Only what belongs to the KB is served:** its Markdown pages, and the pictures and documents that a
  page shows or links to. Hidden folders and links that lead out of the folder are left out.
- **Access is per KB, not per page.** Whoever may read a KB can read all of it. Anyone who can write a
  page in it can link to any picture or document in it, even where readers hardly notice the link.
  [Details](docs/sources.md#pictures-and-other-files).
- **Pages are treated as untrusted**, since they may come from the web: scripts, forms and frames are
  removed, from the AI's answers too, and the browser is told to run no scripts but the app's own.
- **The AI key is used in the browser**, on purpose: it stays with you instead of on a server.

[SECURITY.md](SECURITY.md) has the details, and says how to report a vulnerability privately.

## How it compares

agent2reader is for reading, not for writing. Your notes stay in your folder or storage, and you open them
at a web address. In return, you keep something running: a gateway or a Worker.

**Obsidian, with Sync or Publish**

- *Better for* writing, its main strength; for plugins; and on devices where it can be installed. It works
  offline and there is nothing to keep running. The app is free; Sync and Publish are paid add-ons.
- *Where the notes are:* on each device. On Obsidian's servers, Sync keeps an end-to-end encrypted copy
  and Publish the pages you choose.
- *Other readers:* Sync shares a vault with people who install the app and have a Sync subscription of
  their own. Publish is the closest alternative to agent2reader: a hosted site at a web address, for
  everyone or for those with a password, with search, a graph and hover previews.
- *Together:* write in Obsidian and read the same vault here, on a machine without it or with a different
  set of KBs for each person.

**A static-site generator, such as Quartz or MkDocs**

- *Better for* publishing to everyone: plain files, pages that search engines can find, themes, and only a
  web host to run. agent2reader is for notes that stay private: it has a sign-in, asks search engines to
  stay away, and needs no build after a change.
- *Where the notes are:* in your repository and on the web host. You write in your own editor, then
  rebuild.
- *Other readers:* everyone, unless the host restricts it. Not offline by default.
- *Link graph:* a plugin that is on by default in Quartz; none built into MkDocs.

**A hosted notes service**

- *Better for* a team that writes together, often several people at once, and wants nothing to run.
- *Where the notes are:* on the provider's servers. agent2reader keeps them as files in a place of your
  choosing.
- *Other readers:* accounts and sharing links, at a web address or in an app. Offline use and link graphs
  depend on the service.

## FAQ

**Do I need agent2kb?** No. Any folder of Markdown will do; see [which part needs
agent2kb](#which-part-needs-agent2kb).

**Do I need an AI or a key?** Only for Ask.

**Can Ask use an AI on my own computer?** The app can call any OpenAI-compatible address that accepts
calls from a browser (CORS), such as a local Ollama, and a key is optional there. No particular local
server has been tested.

**Can I edit a note in it?** No. Edit it where you always do; the change shows up here after the next
sync.

**Does it work in Safari or Firefox?** Not known yet: it has been tested in Chrome only. Reports are
welcome.

**How do I put it on my phone's home screen?** Open its HTTPS address in the phone's browser and choose
"Install" or "Add to Home Screen". The automatic tests use a phone-sized Chrome window, not a real phone.

**How many notes can it handle?** The largest KB it is tested with has 3,300 pages.

### Limits

- No editing, no importing, and no app in the app stores.
- Sound and video are shown by name only. A PDF is downloaded, not shown in the app.
- Math and Mermaid diagrams appear as they are written, code has no colours, and an embedded note
  (`![[note]]`) is a link.
- `#tags` in the text count only in Obsidian vaults and Logseq graphs; tags in the block of fields at the
  top of a file (the *frontmatter*) count everywhere.
- A Markdown file over 4 MB is left out.
- The map cannot be edited. How smoothly it moves on a real graphics card has not been measured.

What may come next is in [ROADMAP.md](ROADMAP.md).

## Documentation

| | |
|---|---|
| [docs/sources.md](docs/sources.md) | Folders and S3 buckets, the layouts, links, saving answers, what happens when the storage fails |
| [docs/docker.md](docs/docker.md) | On a server with Docker, HTTPS, the published image |
| [docs/users.md](docs/users.md) | Several people: roles, KBs per person, passwords |
| [docs/cloudflare.md](docs/cloudflare.md) | A Cloudflare Worker in front of your gateway |
| [docs/cloudflare-d1.md](docs/cloudflare-d1.md) | Cloudflare only: a Worker with a D1 index |
| [reader.example.yaml](reader.example.yaml) | A commented configuration file |
| [CHANGELOG.md](CHANGELOG.md) | What each release contains |
| [ROADMAP.md](ROADMAP.md) | What may come next |

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) has the setup, the commands, a map of the source and the checks to run.
Please follow the [Code of Conduct](CODE_OF_CONDUCT.md), and report security problems privately, as
[SECURITY.md](SECURITY.md) describes.

## Trademarks

agent2reader is an independent open-source project. It is not affiliated with, endorsed by or sponsored by
Obsidian, Anthropic, OpenAI, Google, Amazon Web Services, Cloudflare or any other company or product named
in this repository. All product names, logos and trademarks are the property of their respective owners
and are used only to describe compatibility.

## License

[MIT](LICENSE). agent2kb, the compiler, is a separate project and stays under the AGPL-3.0. The licences
of the packages built into the app are in `third-party-notices.txt`, next to the app's files.
