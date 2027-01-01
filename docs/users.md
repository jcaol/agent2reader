# Users and access

One gateway can serve several people, each seeing only some KBs.

## Roles

| Role | KBs | Save Ask answers |
|---|---|---|
| `admin` | every KB | yes, where the KB has `save_answers: true` |
| `editor` | the KBs listed for them | yes, where the KB allows it |
| `reader` | the KBs listed for them | no |

A KB someone may not see does not exist for them: it is not in their list, and every
request for it answers "no such KB", the same as a KB that is not there at all. This holds for its
pictures and other files too.

**The KB is the only line drawn between readers.** Whoever may read one gets the whole text of all its
pages, HTML comments and hidden parts included, because the app turns the Markdown into pages on the
device. Its pictures and other files can be fetched only through a page that shows or links to them
([sources.md](sources.md#pictures-and-other-files)). That keeps files no page mentions from being served
to anybody; it is not a way to keep a file from some of the KB's readers. For that, make two KBs. Nor
does it promise that a file is easy to see on the page: the writer of a page decides on its layout, and
can link to a file where hardly anybody will notice it.

## Managing users

Users live in a YAML file (mode 600) that only the gateway's host can read. Manage it
with the gateway's `users` command; passwords are generated, written to a new file only
you can read, and never shown on screen:

```bash
reader-gateway users add alice --role admin --file users.yaml --password-out alice.txt
reader-gateway users add bob --role reader --kbs research,handbook --file users.yaml --password-out bob.txt
reader-gateway users set bob --kbs research --file users.yaml                  # take a KB away
reader-gateway users passwd bob --file users.yaml --password-out bob-new.txt   # new password; ends every session of bob
reader-gateway users remove bob --file users.yaml                              # ends every session of bob
reader-gateway users list --file users.yaml                                    # names, roles, KBs (no hashes)
```

`--password-out` must name a file that does not exist yet; if it does, nothing is changed.

Hand each password over by a private channel, then delete the file. Run the gateway with
the file and a session secret:

```bash
READER_SESSION_SECRET=$(openssl rand -base64 48) \
  reader-gateway --config reader.yaml --users users.yaml
```

(or `users_file: users.yaml` in `reader.yaml`). The gateway looks at the file every two
seconds: changes apply to the next request, with no restart. A removed user, a new
password or a shorter KB list takes effect on sessions already open.

A sign-in lasts `READER_SESSION_DAYS` (default 7, at most 30) and is not renewed. Signing out
clears the cookie on that device only; a new password ends every session the person has, on
every device.

The single sign-in from `setup-login` (`READER_PASSWORD_HASH`) is one admin; use one or
the other.

## Behind the Cloudflare Worker

Start the gateway with `--users` first, then set the Worker's `SIGN_IN` var to `gateway`
(`vars` in `worker/wrangler.jsonc`; it is not set by default) and deploy. The Worker then keeps no users of its own:
it checks the origin, rate limits, and forwards sign-in and every API request to the
gateway with its token, the browser's session and the browser's address. The gateway
trusts those forwarded headers only together with its token. The Worker's `LOGIN_*`
secrets and `SESSION_SECRET` are not used in this mode; existing sessions end once.
A gateway without users refuses requests from a Worker in this mode (503).
