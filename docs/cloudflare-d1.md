# Cloudflare only: Worker + D1, no gateway

The reader can run entirely on Cloudflare: no gateway process, no tunnel, nothing on your
own machine. The Worker reads the KBs from their S3-compatible storage itself and keeps an
index in a D1 database.

```
browser ──cookie──► Worker (worker/src/cloud) ──► D1: pages, catalogue, users
                          │
                          └── SigV4 ──► S3 (the KBs; the source of truth): cron, every 5 min;
                                        a picture when somebody looks at it
```

- **Sync.** A cron step lists each KB's storage, reads new and changed files (by ETag),
  drops removed ones and rebuilds the catalogue with the gateway's own code
  (`server/src/store.ts buildCatalog`), so the catalogue is the same page for page and
  link for link. One step reads at most 500 files across all KBs (the Worker's subrequest
  limit; a KB with many new files leaves the others what they are waiting for, up to an equal
  share each) and 24 MB of text per KB (its memory); a first sync of a large KB takes a few steps.
  Until every page is in, the KB is listed as not available, with the number of files to go
  (`indexing`): a device deletes its copy of a page the catalogue does not list, so a part of a
  KB is never published. An admin can run a step at once: `POST /api/admin/sync`.
- **Files that cannot be read** are handled as by the gateway
  ([sources.md](sources.md#when-the-storage-fails-or-is-slow)): a page keeps the text it had, and a
  file refused by itself is left out by name. `failure` in the answer to `POST /api/admin/sync`
  (`problem` in the app) names three such files, `detail` up to 50.
- **An edited page whose new version cannot be read or stored keeps its old text without a time
  limit.** If you took something out of a page, check that the change has arrived. `detail` in the
  answer to `POST /api/admin/sync` names the file (up to 50 of them). To take the old text down,
  repair the file, or delete it: it then goes as any deleted page does, described next.
- **Deleted pages** are removed by the next step, unless new files are still missing from the index:
  those may be the same pages under new names. New files that were tried and could not be read or
  stored hold a deleted page for ten minutes: the first step after that removes it (so within about
  15 minutes with the cron), even if such a file can never be read. New files that had no turn yet,
  because a step reads a limited number, hold it until each had one, and for a day at most; `detail`
  says so. There is **one exception, without a time limit**:
- **Many pages gone at once.** When a listing lacks more than 20 pages *and* more than 20% of those in
  the index, nothing is changed, because the listing itself may be wrong: the deleted pages stay
  readable, new ones are not indexed, and `failure` says so, until an admin confirms the removal.
  This can also stop a first sync, if many files are moved between its steps: the KB is then
  not available until the same confirmation. Signed in to the site as an admin, in the browser's
  console (here for a KB called `alpha`):

  ```js
  await (await fetch("/api/admin/sync?allow_removals=alpha", { method: "POST" })).json()
  ```

  It runs one step that removes every page the listing lacks, so look at the storage first.
- **Pages that are too large.** A D1 row holds 2 MB and a page is stored twice in it (the text,
  and a copy folded to lower case for search), so a page over about 0.97 MB is not indexed.
  The rest of the KB is not affected; `detail` in the answer to `POST /api/admin/sync` names each
  page left out and why. It is looked at again when the file or the limit changes. A page D1
  does not take for any other reason (it is busy or unreachable, say) keeps its place in the
  index, with the text it had, and is tried again by every step until it is stored; the app and
  `failure` in that answer say so.
- **Requests** are answered from D1: catalogue (stored in parts, a D1 row holds 2 MB),
  pages, batches, search, saving answers. Same API as the gateway; the app is unchanged.
- **Search** uses the app's scorer. SQLite first picks the 80 pages that hold every term
  most often (a column `lc` with the text already in lower case, in every script), then those
  are scored in full. Results match the
  gateway's closely (same first hit, 11-12 of 12 shared in our checks).
- **Users** live in the D1 `users` table, with the same roles and per-KB access as the
  gateway (docs/users.md). A new password or a removed user ends their sessions at once.
- **Saving answers** writes a new file to storage (`If-None-Match: *`, never overwrites) and
  indexes it at once.
- **Why D1 and not R2:** the index is rows (a page each), updated a few at a time; D1 is
  SQLite, so `wrangler d1 export` gives a `.sql` file that any SQLite, Turso or Postgres
  can take. The files of attachments are not stored, only the list of their paths.
- **Pictures and other files** ([sources.md](sources.md#pictures-and-other-files)) are read from the
  storage when somebody looks at them and passed on piece by piece. The Worker keeps none, and asks
  Cloudflare's cache to keep none. Each one costs a Worker request, one request to the storage (with its
  traffic, where your provider charges for that) and four D1 statements; a new instance of the Worker
  reads the list once more. A device that has the picture sends its ETag, and the storage then answers
  without the bytes. When the storage does not begin to answer within 30 seconds or refuses, the app
  leaves the name and offers to try again; pages are not affected.
- **The list of their paths** comes from the listing the sync makes anyway: no further request to the
  storage, one D1 statement a step to compare it, and a write only when it changed. It is kept in the
  table `catalog_parts`, under a `version` that begins with `files:`, so there is no migration, and
  neither pages nor the catalogue change. `"attachments": false` for a KB in `READER_KBS` switches it
  all off, and the next step removes the list.

Everything in D1 except `users` can be rebuilt from storage: delete the rows and the cron
reindexes.

## What it costs and needs

- **Workers Paid** (USD 5 a month): a sync step needs more CPU time and subrequests than the
  free plan allows (`limits.cpu_ms` is 120 s in `worker/wrangler.cloud.jsonc`).
- The storage must be reachable over HTTPS from Cloudflare.
- **The storage keys are given to Cloudflare** (a Worker secret). Prefer a key that can read
  the KB and write only where answers go.

## Privacy

Unlike the gateway setup, **the KBs' text is stored at Cloudflare** (in D1), not only passed
through. Pictures and other files that somebody opens pass through without being stored; the list of their
names is in D1. Choose the D1 location near you (`--location`). The Worker does the searching too: search
words, and by default every question typed on the Ask screen, go to it in the URL. Switching gateway
search off in the app's Settings keeps both on the device. The Worker's request log stays off (page
paths, search words and questions are in URLs).

## Set up

All commands from the repository root. `CF_ENV_PREFIX` picks which pair of
`CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` lines `worker/cf-env.sh` reads from
`~/.secrets/cloudflare.env` (e.g. `WORK_` for `WORK_CLOUDFLARE_API_TOKEN`); nothing else in
that file is read, and nothing is printed.

```bash
export CF_ENV_PREFIX=WORK_                              # or empty for the plain names
worker/cf-env.sh npx wrangler d1 create agent2reader --location apac
cp worker/wrangler.cloud.jsonc worker/wrangler.cloud.local.jsonc   # your copy, gitignored
#   put the database_id in worker/wrangler.cloud.local.jsonc
worker/cf-env.sh npx wrangler d1 migrations apply agent2reader --remote -c worker/wrangler.cloud.local.jsonc
npm run build
worker/cf-env.sh npx wrangler deploy -c worker/wrangler.cloud.local.jsonc

# Secrets, straight from this machine to Cloudflare on stdin:
python3 -c 'import secrets;print(secrets.token_urlsafe(48))' | \
  worker/cf-env.sh npx wrangler secret put SESSION_SECRET -c worker/wrangler.cloud.local.jsonc
scripts/cloud-kbs.py --check /srv/projects/alpha /srv/projects/beta     # what would be sent, keys hidden
scripts/cloud-kbs.py --save-answers /srv/projects/alpha /srv/projects/beta
```

`scripts/cloud-kbs.py` finds each folder's KB with agent2kb's config resolution, as
`scripts/serve-reader.py` does. For storage that is not an agent2kb KB, write `READER_KBS`
yourself (format in `worker/src/cloud/config.ts`) and `wrangler secret put` it.

The first sync starts with the next cron step (within 5 minutes); an admin can also run
steps from the API.

### Users

**In the app:** an admin opens Settings → Users to add people (a role and the KBs they may
see), change either, give a new password or remove them. A password is made by the Worker,
shown to the admin once and stored only as a hash; hand it over privately. Changes apply on
the person's next request. Nobody can remove or demote themselves, and the last admin stays.
D1 is then the master copy of the users.

**How long a sign-in lasts.** "Remember me" on the sign-in form: 30 days from the last time
the app was opened (`SESSION_REMEMBER_DAYS` in `vars`, 1-90), and never more than 90 days from
the sign-in itself (`SESSION_MAX_DAYS`, 1-365): then the person signs in again, however often
they used the app. Without it: until the browser closes, and at most `SESSION_DAYS` (default 7).

**Ending a session.** Signing out clears the cookie on this device and nothing else: a session is
a signed cookie, not a row the server could delete, so a copy of the cookie taken earlier would
still work until it ends. If a device or a cookie may be in someone else's hands, give the
person a new password (or remove them): that ends every session they have, on every device, at
once.

**From the command line** (first admin, or bulk changes): the gateway's users file
(docs/users.md), pushed to D1. By itself a push only adds people. It stops and names them when D1
has someone the file lacks, or has another role, KB list or password for someone in it: the
change may have been made in the app since. `--replace` makes D1 exactly what the file says, so
it also undoes such changes; use it after you changed someone in the file on purpose:

```bash
node server/dist/gateway.mjs users add alice --role reader --kbs alpha \
  --file ~/.secrets/reader-users.yaml --password-out ~/alice.txt
node scripts/cloud-users.mjs push ~/.secrets/reader-users.yaml             # new people only
node scripts/cloud-users.mjs push ~/.secrets/reader-users.yaml --replace   # everything as in the file
node scripts/cloud-users.mjs list                                # names, roles, KBs
```

The push refuses a file with no admin. Hashes go to wrangler in an owner-only temporary
file, never on a command line.

### Own domain

Uncomment `routes` in your `worker/wrangler.cloud.local.jsonc` (`custom_domain: true`) and deploy:
Cloudflare adds the DNS record and the certificate for that one host name and nothing else.

## Updating

```bash
worker/cf-env.sh npx wrangler d1 migrations apply agent2reader --remote -c worker/wrangler.cloud.local.jsonc
npm run build
worker/cf-env.sh npx wrangler deploy -c worker/wrangler.cloud.local.jsonc
```

Apply the migrations first. In the other order the site keeps serving what it has, but nothing
new is indexed until they are applied. No other step is needed: sessions stay valid, and the cron
brings the rows up to date.

## Removing a KB

Taking a KB out of `READER_KBS` hides it from everybody at once, but its text stays in D1:
nothing is deleted automatically, so that a mistake in the secret costs nothing. To delete it
(here a KB called `alpha`; it cannot be undone, but adding the KB again indexes it anew):

```bash
worker/cf-env.sh npx wrangler d1 execute agent2reader --remote -c worker/wrangler.cloud.local.jsonc --command \
  "DELETE FROM pages WHERE kb = 'alpha'; DELETE FROM skipped WHERE kb = 'alpha'; DELETE FROM catalog_parts WHERE kb = 'alpha'; DELETE FROM kbs WHERE name = 'alpha'"
```

Do it after the new `READER_KBS` is in place, or the next cron step fills the rows again. The
KB's name may also remain in the `kbs` list of users; it grants nothing while no KB has that
name, but remove it (Settings → Users) before you give the name to another KB.

## Local test

`node dev/e2e-cloud.mjs` runs the Worker in `wrangler dev` with a local D1 and a fake S3
(`dev/fake-s3.mjs`) over throwaway demo KBs: sync, sign-in with roles, reading, a
picture and a PDF from the bucket, search, saving. Unit tests: `worker/test/cloud.test.ts` (a SQLite stand-in for D1).

## Undo

Delete the custom domain (or the `routes` entry and redeploy), the Worker and the D1
database. Nothing else in the account is touched by this setup.
