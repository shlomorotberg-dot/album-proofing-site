-- Clients can reopen what they submitted until the studio starts on it: seen_at is set when work starts, and locks the version.
ALTER TABLE versions ADD COLUMN seen_at TEXT NOT NULL DEFAULT '';
ALTER TABLE versions ADD COLUMN reopened INTEGER NOT NULL DEFAULT 0;
-- path: a freehand line as "x,y x,y" in percent of the page. outcome: what was done about the request, shown under What changed.
ALTER TABLE comments ADD COLUMN path TEXT NOT NULL DEFAULT '';
ALTER TABLE comments ADD COLUMN outcome TEXT NOT NULL DEFAULT '';
ALTER TABLE notes ADD COLUMN outcome TEXT NOT NULL DEFAULT '';
-- One row per lab, product and size, in inches. w and h are the full spread file with bleed. Lines are only drawn on the studio's side.
CREATE TABLE guides (
  id INTEGER PRIMARY KEY AUTOINCREMENT, lab TEXT NOT NULL, size TEXT NOT NULL, w REAL NOT NULL, h REAL NOT NULL,
  bleed REAL NOT NULL DEFAULT 0, safe REAL NOT NULL DEFAULT 0, fold REAL NOT NULL DEFAULT 0, spread_cost REAL,
  source TEXT NOT NULL DEFAULT '', checked TEXT NOT NULL DEFAULT ''
);
ALTER TABLE albums ADD COLUMN guide_id INTEGER NOT NULL DEFAULT 0;
-- pages_sold: what the client paid for, 0 means no limit. pages_kept: a page count the studio already accepted.
ALTER TABLE albums ADD COLUMN pages_sold INTEGER NOT NULL DEFAULT 0;
ALTER TABLE albums ADD COLUMN pages_kept INTEGER NOT NULL DEFAULT 0;
