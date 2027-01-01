-- agent2reader on Cloudflare: an index of the KBs in S3, kept by the Worker's cron.
-- S3 stays the source of truth; every row here can be rebuilt from it (except users).

-- One row per KB the Worker knows (READER_KBS), with its sync state and the catalogue
-- now served.
CREATE TABLE kbs (
  name       TEXT PRIMARY KEY,
  layout     TEXT,                 -- preset in use, once known
  version    TEXT,                 -- catalogue version served (catalog_parts), null before the first build
  updated    TEXT,                 -- newest modification time of a non-raw page
  counts     TEXT,                 -- JSON {wiki, raw, outputs}
  pending    INTEGER NOT NULL DEFAULT 0, -- files still to read (first sync runs in steps)
  checked_at TEXT,                 -- last successful listing
  failure    TEXT                  -- last error, short and secret-free; null when fine
);

-- Every served page: its text, and what the catalogue needs (JSON: entry, aliases, targets).
CREATE TABLE pages (
  kb      TEXT NOT NULL,
  path    TEXT NOT NULL,
  sig     TEXT NOT NULL,
  size    INTEGER NOT NULL,
  meta    TEXT NOT NULL,
  content TEXT NOT NULL,
  PRIMARY KEY (kb, path)
) WITHOUT ROWID;

-- Files read once and found not to be pages (or too large): not read again until they change.
CREATE TABLE skipped (
  kb   TEXT NOT NULL,
  path TEXT NOT NULL,
  sig  TEXT NOT NULL,
  PRIMARY KEY (kb, path)
) WITHOUT ROWID;

-- The serialised catalogue, in parts: a row holds at most 2 MB and a large KB's
-- catalogue is about that size.
CREATE TABLE catalog_parts (
  kb      TEXT NOT NULL,
  version TEXT NOT NULL,
  seq     INTEGER NOT NULL,
  data    TEXT NOT NULL,
  PRIMARY KEY (kb, version, seq)
) WITHOUT ROWID;

-- Who may sign in. Same fields as the gateway's users file (server/src/users.ts).
CREATE TABLE users (
  name          TEXT PRIMARY KEY,
  role          TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'reader')),
  kbs           TEXT,              -- JSON list of KB names; null for an admin
  password_hash TEXT NOT NULL
);
