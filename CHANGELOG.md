# Changelog

## 0.3.4 — 2027-01-01

This is the first public release of agent2reader, a web reader for a folder of Markdown notes, with
search, a map of how the notes connect, and an AI you can ask about them. The licence is MIT.

### Reading and marking

- The newest articles come first, by month and tag. Concepts, weekly digests, saved answers, raw sources
  and the pages that are new since your last visit have tabs of their own.
- Links between notes open in the app, with a preview when you point at them. A page lists its backlinks
  and has a table of contents and a small graph of its neighbours.
- Obsidian's callouts and `==highlights==`, task lists and footnotes are shown, except in `agent2kb` KBs.
- The browser keeps a copy of the pages, and of raw sources and pictures once they have been opened. On
  any device but the gateway's own computer, reading offline and installing the app need an HTTPS address.
- Star a page, or highlight a passage and add a note: kept on the device only, and highlights can be
  exported as Markdown. Light and dark theme, text from 14 to 28 px.

### Finding

- Full-text search on the device, also offline, and by default on the gateway too, which covers the raw
  sources as well. `Ctrl/Cmd+K` or `/` jumps to a page by its title.
- A link to a page nobody has written yet opens a list of the pages that mention it.
- Insights: new articles per month, tags by month, and which tools and names come up more or less often
  (this last part needs an `entities:` field in the notes).

### The map

- Pages that link to each other are drawn together as named topics. Zoom from the whole map to a topic, a
  sub-topic, then one page and its links. The same notes give the same map.
- Beside it: pages that connect several topics, large topics with few links between them, topics without a
  page, pages without links, and the chain of links from one page to another.
- Colour by topic, type or age; hide pages by type, number of links or date; play the months as a timeline.

### Asking

- Ask answers a question from your notes, with your own key from Anthropic or a service with an
  OpenAI-compatible address. The answer has numbered citations and a list of the pages that were sent.
- Answers come in the language of the interface (for Cantonese, in written Chinese), in the question's or
  in a fixed one. They can be downloaded as Markdown and, where the KB allows it, saved as new pages.

### Files and languages

- Reads folders and S3-compatible storage, and recognises Obsidian vaults, Logseq graphs, LLM wikis,
  agent2kb KBs and plain Markdown folders. `exclude:` leaves out files and folders.
- PNG, JPEG, GIF, WebP and AVIF pictures are shown in the page; PDF, DOCX, XLSX, PPTX and EPUB files can be
  downloaded; up to 25 MB each. This can be switched off for a KB.
- The interface is in English, German, Spanish, French, Japanese, Korean, Cantonese and Traditional
  Chinese, and starts in the first of the browser's languages that it has, otherwise in English.
- A page can name its language (`lang: ja`); otherwise the app works it out from the text, so that Chinese,
  Japanese and Korean characters get their right shapes, whatever the interface is in.

### Ways to run it, and for whom

- **The gateway** on your own computer, with Node.js 22 or newer.
- **Docker**: one image for amd64 and arm64, and a compose file with optional HTTPS through Caddy.
  agent2kb's Docker setup can start the reader too.
- **Cloudflare**: a Worker in front of your gateway, or a Worker alone that reads the storage itself and
  keeps the text of the notes in a D1 database.
- **Several readers**, each with a role: *admin* (every KB), *editor* (some KBs, may save answers) or
  *reader* (some KBs, read only).

### Privacy and safety

- No tracking. Ask sends the question and the pages it found straight from the device to the AI provider.
  Search words and questions also go to your gateway's search, unless you switch that off.
- Read-only by default. With `save_answers` on, answer files can be added; no page is edited or deleted.
- Outside your own computer the gateway does not start without a sign-in or an access token.
- Pages are treated as untrusted: scripts, forms and frames are removed.
- Signing out removes the copy of the site's KBs with its highlights, and the AI key, from the device.
