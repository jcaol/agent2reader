# Roadmap

What may come next, roughly in order. Nothing here is promised; issues and pull requests that
pick one up are welcome (talk first about the larger ones).

## Reading

- **Share to the KB** from a phone (PWA share target): share a link and queue it for the
  KB's ingest. It needs its own permission design: today the reader is read-only by default,
  and with `save_answers` on editors and admins can add answer files, never overwrite or
  delete.
- **Attachments**: a PDF read inside the app, and sound and video. Today PDFs are downloaded.
- **Syntax highlighting** in code blocks.
- **Local graph** beside a page: a second hop. Today it shows up to 14 direct neighbours.

## Map

- Digests and saved answers on the map, as nodes of their own shape.
- Measure the map on real phones and tablets (Safari, Android) and decide on a lighter
  zoomed-out view from what is measured.

## Running it

- **Cloudflare Access** (one-time codes or single sign-on) as an alternative to the Worker's
  own sign-in.
- A native wrapper (Tauri) for the system keychain and a share target on desktop.

See [CHANGELOG.md](CHANGELOG.md) for what is already done.
