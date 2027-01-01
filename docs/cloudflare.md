# Hosting on Cloudflare Workers

For a gateway with no public address of its own (a home server, a laptop): the app and the
sign-in live on a Cloudflare Worker, and the Worker reaches the gateway through a
Cloudflare Tunnel, an outbound connection from your machine.

```
 browser ──session cookie──► Worker (sign-in, rate limits) ──bearer token──► tunnel ──► gateway ──► your notes
```

The reader signs in with a user name and password and never sees the gateway's address or
token: the Worker holds the token as a secret and adds it to each request. The app shell is
public (it is only code); everything under `/api/` needs a session.

Everything between the app and the gateway passes through Cloudflare, without being stored there: the
pages, the pictures and files that are opened, the search words and, by default, every question typed on the Ask screen, which goes to the
gateway's search to find the pages. Switching gateway search off in the app's Settings keeps search
words and questions on the device. See [Privacy](../README.md#privacy).

A picture is one more request to the gateway, counted in the limit of API requests below, and is
streamed through the Worker, which checks its type and sets the protecting headers again. Run the same
version on both sides.

## Steps

```bash
npm run build
worker/cf-env.sh npx wrangler deploy --config worker/wrangler.jsonc   # the app and the sign-in, no data yet
worker/cf-env.sh node worker/setup-login.mjs                          # the Worker's own login, its password in a 0600 file
(umask 077; openssl rand -hex 24 > ~/.secrets/reader-gateway-token)   # the token the two share
READER_TOKEN="$(cat ~/.secrets/reader-gateway-token)" npm run gateway -- \
  --allow-host gateway.example.net /srv/notes                         # the gateway, on loopback
cloudflared tunnel run ...                                            # gateway.example.net -> 127.0.0.1:8780
worker/set-gateway.sh https://gateway.example.net                     # connect the two
```

`worker/cf-env.sh` runs a command with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`
taken from `~/.secrets/cloudflare.env`; it reads only those two lines. `set-gateway.sh`
stores the gateway address and that token (from `~/.secrets/reader-gateway-token`, or the file
`READER_TOKEN_FILE` names) as Worker secrets. `setup-login.mjs` makes a random password, or takes
the one in `AGENT2READER_PASSWORD`, and writes the user name and password to
`~/.secrets/agent2reader-login.txt` (`--out` names another file); it never prints them.

These steps give one login, kept by the Worker; whoever has it sees every KB. For several
people, see [Sign-in](#sign-in-the-workers-or-the-gateways) below.

**`set-gateway.sh` is the step that makes your notes readable from the internet by whoever
can sign in.** Until it is run, a signed-in reader sees "not connected to a gateway".

A KB the gateway has never been able to read (a refused S3 key, say) is left out of the app's
list; the reason is in the gateway's log. One that it could read earlier stays, with a notice
([sources.md](sources.md#when-the-storage-fails-or-is-slow)).

## Alternatives

- **Cloudflare Access** in front of the gateway instead of the Worker's sign-in: one-time
  codes by e-mail or your identity provider, managed by Cloudflare. Serve the app from the
  gateway itself (`npm run gateway`) and protect the tunnel's hostname with an Access policy.
- **No Cloudflare**: the Docker route with Caddy and the gateway's own sign-in
  ([docker.md](docker.md)).

## What protects the sign-in

The same rules as the gateway's own sign-in (`shared/auth.ts` is shared by both):

| | |
|---|---|
| Password | 24 random characters (about 140 bits). Only its PBKDF2-SHA256 hash (100,000 rounds, the Workers maximum) is stored, as a Worker secret. |
| Rate limits | 5 sign-in attempts a minute per address, 30 a minute from all addresses together, 60 a minute per address on the public endpoints, 300 API requests a minute per signed-in user and address. Counted per Cloudflare location in 60 s windows: they slow guessing down; the password length is what stops it. |
| Scripts and spam | A signed form token at least 1.2 s old, a hidden field only scripts fill, JSON from this site's own origin; wrong user, wrong password and a tripped trap look the same. `robots.txt` and `X-Robots-Tag` keep the site out of search engines. |
| Session | A signed cookie (`__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`) valid for 7 days. Cross-site POSTs are refused. |
| Signing out | Clears the cookie on this device and removes what is personal from it: the copies of the site's KBs, the starred and recently read lists, the last address and the Ask settings with the API key. Other open tabs sign out too. If the site cannot be reached the app says so and tries again when it is back online and when it next starts. It does not end sessions elsewhere. Running `setup-login.mjs` again changes the password and signs every device out. |

Not in this version: a lockout that outlasts the 60 s window, a second factor, Cloudflare
Turnstile on the form. The Worker's own login is one person's; several people need the gateway's
users ([below](#sign-in-the-workers-or-the-gateways)).

## Trying it with a quick tunnel

`scripts/up.sh KB_DIR ...` starts the gateway on the KBs of agent2kb project folders
(`scripts/serve-reader.py`) and a Cloudflare quick tunnel to it (`quick-tunnel.sh`), each
kept running by `supervise.sh` in a tmux session called `agent2reader` (`AGENT2READER_TMUX` gives it
another name). Quick tunnels (`*.trycloudflare.com`) are for trying things out; their address changes
on every restart.

## Sign-in: the Worker's or the gateway's

By default (`worker/wrangler.jsonc` as it comes, and the steps above) the Worker has one login
of its own (`LOGIN_USER`, `LOGIN_PASSWORD_HASH`, `SESSION_SECRET`) and every signed-in person
sees every KB.

To have several people with roles and their own KBs, let the gateway keep the users:

1. Make a users file and start the gateway with it and a session secret, next to its token
   ([users.md](users.md)): `READER_TOKEN=... READER_SESSION_SECRET=... npm run gateway --
   --users users.yaml ...`.
2. Add `"SIGN_IN": "gateway"` to `vars` in `worker/wrangler.jsonc` and deploy.

The Worker then forwards sign-in to the gateway and needs only `GATEWAY_ORIGIN` and
`GATEWAY_TOKEN`. Everyone signs in once more after the switch. To go back, remove the var and
deploy.

The order matters: a gateway that has only a token cannot tell people apart, so it refuses
every request from a Worker in this mode (503, `gateway_has_no_sign_in`) until it is started
with `--users`.
