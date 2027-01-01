# Security policy

## Reporting a vulnerability

Please report security problems **privately** through GitHub's private vulnerability
reporting: open the repository's **Security** tab and choose **Report a vulnerability**
(a GitHub security advisory). Do not open a public issue or pull request for a
vulnerability.

Please include the version (at the foot of the app's side menu), how the reader is hosted (the
gateway, the Worker in front of a gateway, or Cloudflare only), the steps you performed, the
expected result and the actual result. A proof of concept is helpful; please make it with a
knowledge base of your own, not with somebody else's site. This is a volunteer-run project: the
maintainers aim to acknowledge a report within 7 days and will keep the reporter informed about
the fix. Reporters are credited in the advisory unless they ask not to be.

Only the latest release receives security fixes.

## Scope

In scope:

- Reading a knowledge base, a page or the list of KBs without a sign-in or token, or as a person
  who may not see that KB (`server/src/http.ts`, `server/src/login.ts`, `worker/src/`)
- Forging, extending or reusing a session after it should have ended; guessing passwords faster
  than the documented limits allow; finding out which user names exist
- Script injection from page content, a model's answer or a file name (Markdown rendering, the
  content security policy)
- Writing outside what saving an answer allows: with `save_answers` off, or as a reader, or over
  or outside the KB's own files (`server/src/answers.ts`, `server/src/source.ts`)
- Reading files outside a KB's folder or prefix, through links, encoded paths or symbolic links;
  fetching a file of a KB through a page that has no picture or link leading to that very file, or
  having one shown as anything but a picture (`server/src/files.ts`, `src/lib/render.ts`,
  `src/ui/attachments.tsx`)
- Leaking a storage key, the gateway's token or address, a password hash or a session secret, in
  a response, a log or an error message
- Cross-site requests that act with a signed-in person's cookie

Out of scope:

- Weaknesses in Cloudflare, the S3 server, the LLM provider or the browser themselves (report
  those upstream)
- What someone with access to the unlocked device or browser profile can read: the offline copy
  of the KBs with the pictures looked at and, if they were entered there, the LLM key and the gateway token
- A gateway on the loopback address without a token, which is open to that machine on purpose
- Notes that are wrong or misleading, including answers a model wrote
- Denial of service by someone who may sign in, or through very large KBs of your own

## What to know when you host it

- **Off by default:** a gateway that others can reach does not start without a token or a sign-in,
  and nothing is written to a KB unless `save_answers` is on for it.
- **Give the smallest key.** A read-only S3 key limited to the KB's prefix is enough, unless
  answers are saved into it.
- **Sessions are signed cookies.** Signing out clears the cookie on that device. A new password,
  or removing the person, ends all of their sessions at once; do that when a device is lost.
- **On Cloudflare only, the KBs' text is stored in your D1 database**, and the storage keys are a
  Worker secret. See [docs/cloudflare-d1.md](docs/cloudflare-d1.md#privacy).
- **Ask sends the question and pages to the LLM provider you configured**, straight from the browser.
  By default the question also goes to the gateway, to find the pages; a switch in Settings stops
  that. See [Privacy](README.md#privacy).
