-- `folded` = 1: `lc` was folded by the Worker (JavaScript, every script), as search terms are.
-- 0: by SQLite's lower(), which folds ASCII only (every row from before this migration). The
-- sync rewrites those a few at a time (kbindex.ts, refold); until then they are searched as
-- they were. The index holds only the rows still to do, so an empty one costs nothing.
ALTER TABLE pages ADD COLUMN folded INTEGER NOT NULL DEFAULT 0;
CREATE INDEX pages_to_fold ON pages (kb) WHERE folded = 0;

-- Why a file that is a page is not indexed (too large, refused by D1); null for a file that
-- is simply not a page. Shown to an admin who runs a sync step by hand.
ALTER TABLE skipped ADD COLUMN reason TEXT;
