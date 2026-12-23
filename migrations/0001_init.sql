CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE albums (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 0, emailed_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- status: pending (uploading), open (client can comment), sent (changes submitted), approved
CREATE TABLE versions (
  album_id TEXT NOT NULL, v INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  count INTEGER NOT NULL DEFAULT 0, cover INTEGER NOT NULL DEFAULT 0, start INTEGER NOT NULL DEFAULT 2, ratio REAL NOT NULL DEFAULT 2.7,
  closed_by TEXT, closed_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (album_id, v)
);
-- state is the studio's own tracking: new, done, ask (question holds what needs answering)
CREATE TABLE comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, album_id TEXT NOT NULL, v INTEGER NOT NULL,
  s INTEGER NOT NULL, x REAL NOT NULL, y REAL NOT NULL, w REAL, h REAL,
  kind TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', to_s INTEGER, to_x REAL, to_y REAL,
  state TEXT NOT NULL DEFAULT 'new', question TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX comments_album ON comments (album_id, v);
CREATE TABLE notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, album_id TEXT NOT NULL, v INTEGER NOT NULL, body TEXT NOT NULL,
  late INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'new', question TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX notes_album ON notes (album_id, v);
