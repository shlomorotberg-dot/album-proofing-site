-- The studio's list of all work, from waiting for photo picks to delivered. album_id links a project to its proof.
CREATE TABLE projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'Couple album', stage TEXT NOT NULL DEFAULT 'design',
  lab TEXT NOT NULL DEFAULT '', photos TEXT NOT NULL DEFAULT '', next TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', album_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
