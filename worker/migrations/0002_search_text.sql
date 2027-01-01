-- The page text folded to lower case once, when written, so a search does not fold the
-- whole KB on every query (search.ts). SQLite's lower() folds ASCII only ("É" stays "É"), so
-- 0003 has the Worker fold the text instead and marks the rows filled in here for rewriting.
ALTER TABLE pages ADD COLUMN lc TEXT NOT NULL DEFAULT '';
UPDATE pages SET lc = lower(content);
