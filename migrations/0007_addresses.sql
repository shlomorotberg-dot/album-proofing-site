-- Where each part of an order goes. Clients enter it when they approve. It is never sent back to the client page, because that link can be shared.
CREATE TABLE addresses (
  album_id TEXT NOT NULL, item TEXT NOT NULL, address TEXT NOT NULL, by_who TEXT NOT NULL DEFAULT 'client',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (album_id, item)
);
-- one item per line, in words the client sees. Empty means one album.
ALTER TABLE albums ADD COLUMN ship_items TEXT NOT NULL DEFAULT '';
