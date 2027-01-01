# Running the reader in Docker

One image holds the app and the gateway: a single bundled script and the static app, no
`node_modules`, no package manager, running as an unprivileged user on a read-only root
filesystem.

## 1. Say what to serve

```bash
cp reader.example.yaml docker/reader.yaml
```

Edit `docker/reader.yaml`. Folders are paths **inside the container**: the compose file
mounts `NOTES_DIR` read-only at `/kb/notes`; add a volume line for each further folder.
S3 keys go in `docker/s3.env` (one `NAME=value` per line, the names your config gives in
`access_key_env` / `secret_key_env`), mode 600.

## 2. Create the sign-in

```bash
NOTES_DIR=/srv/notes docker compose -f docker/compose.yml run --rm setup setup-login --out /config/login.env
```

This writes `docker/login.env` with a random 24-character password, its PBKDF2 hash and a
session secret, mode 600. The password is in a comment line in that file and is never
printed; copy it into your password manager and delete the line. Run it again (after
removing the file) to change the password, which signs every device out.

`setup` is a service of its own for commands that write into `docker/`: the running reader has
that folder mounted read-only, so nothing that goes wrong in it can change the configuration, the
sign-in or the users. For several people use it for the users file as well (`run --rm setup users
add alice --role admin --file /config/users.yaml --password-out /config/alice.txt`, with
`users_file: users.yaml` in `reader.yaml`; see [users.md](users.md)). The reader notices a
changed users file by itself.

The container runs as user `node` (uid 1000): if `docker/` belongs to another user, create
the file as yourself instead, with Node 22 or newer on the host:
`npm run build:gateway && node server/dist/gateway.mjs setup-login --out docker/login.env`.

Without `login.env` the gateway falls back to a bearer token (`READER_TOKEN` in an env
file) or, if neither is set, refuses to start on a non-loopback address.

## 3. Start it

```bash
NOTES_DIR=/srv/notes docker compose -f docker/compose.yml up -d
```

The reader listens on `127.0.0.1:8780` of the host only. Browsers send the sign-in cookie
only over HTTPS (or to `localhost`), so for any other device continue with step 4.

## 4. HTTPS and a public name (optional)

Point a DNS name at the server, open ports 80 and 443, then:

```bash
DOMAIN=read.example.org NOTES_DIR=/srv/notes docker compose -f docker/compose.yml --profile https up -d
```

Without `DOMAIN` the `caddy` container does not start serving: it repeats a message that says so
(`docker compose logs caddy`) and restarts until you set it or stop it. Everything else works
without it.

Caddy gets a certificate from Let's Encrypt and forwards to the reader. The gateway accepts
requests for that name only (`--allow-host`), and takes the client address from Caddy for
its rate limits (`--trust-proxy`).

No public address? Use a private network (Tailscale, WireGuard) and keep the loopback
binding, or the Cloudflare route in [cloudflare.md](cloudflare.md).

## With agent2kb's Docker backend

agent2kb's compose stack can run this reader for you: with `COMPOSE_PROFILES=reader` in its
`.env`, its `kb-init` step makes a **read-only** S3 key per KB, a sign-in, and a
`reader.yaml` with an `env_file:` next to it, and starts this image beside SeaweedFS. No
key is copied by hand. See agent2kb's docs/docker.md, "Read in a browser".

To run the reader on its own against that stack instead, use the same values in an `s3:`
entry with `layout: agent2kb` (`docker compose exec kb a2kb connect obsidian <kb>` prints
the endpoint, bucket and prefix; that key can also write, so prefer the reader key the
profile makes) and put the reader on the same Docker network as SeaweedFS, or point
`endpoint:` at its published address.

## A published image instead of a local build

Each release tag publishes `ghcr.io/jcaol/agent2reader:<version>` (amd64 and arm64, with
build provenance, a signed attestation and an SBOM). To use it, replace `build: ..` in `docker/compose.yml` with
that `image:`, or run it directly:

```bash
docker run --rm -p 127.0.0.1:8780:8780 -v "$PWD/notes:/kb/notes:ro" ghcr.io/jcaol/agent2reader:0.3.4 /kb/notes
```

The workflow publishes under the repository owner's account (a fork under its own). GitHub
creates a new package as **private**: after the first release, make it public in the
package's settings, or a `docker pull` without a login fails with "denied".

Check that an image was built by this repository's workflow, then pin that exact build (a
tag can be moved, a digest cannot):

```bash
gh attestation verify oci://ghcr.io/jcaol/agent2reader:0.3.4 --owner jcaol
docker buildx imagetools inspect ghcr.io/jcaol/agent2reader:0.3.4 --format '{{json .Manifest.Digest}}'
# then use ghcr.io/jcaol/agent2reader:0.3.4@sha256:<that digest>
```

## What protects it

| | |
|---|---|
| Read-only by default | Knowledge is mounted `:ro` and S3 keys should be read-only keys. With `save_answers` on for a KB, editors and admins can add answer files to it, never overwrite or delete; that KB's mount or key must then allow writing. The configuration folder is mounted read-only always. |
| Sign-in | 24 random characters, PBKDF2-SHA256 hash (100,000 rounds); a signed `__Host-` cookie (`HttpOnly`, `Secure`, `SameSite=Lax`), 7 days by default (`READER_SESSION_DAYS`, 1 to 30). |
| Rate limits | 5 sign-in attempts a minute per address, 30 a minute overall, 60 a minute per address on the public endpoints, 600 API requests a minute per user and address. In memory, per gateway process. |
| Scripts and spam | A signed form token at least 1.2 s old, a honeypot field, JSON from this site's own origin only; wrong user, wrong password and a tripped trap get the same answer. |
| Requests | `Host` header checked (DNS rebinding), browser `Origin` checked, cross-site POSTs with the cookie refused, request bodies capped. |
| Container | Non-root user, read-only root filesystem, all capabilities dropped, `no-new-privileges`. |
