-- Studio review: a version is seen by the studio first (status 'review'), then shown to the client ('open').
ALTER TABLE albums ADD COLUMN review_id TEXT NOT NULL DEFAULT '';
UPDATE albums SET review_id = lower(hex(randomblob(16))) WHERE review_id = '';
CREATE INDEX albums_review ON albums (review_id);
-- by_who: client, studio or claude. Clients only ever see their own comments.
ALTER TABLE comments ADD COLUMN by_who TEXT NOT NULL DEFAULT 'client';
ALTER TABLE comments ADD COLUMN reply TEXT NOT NULL DEFAULT '';
ALTER TABLE notes ADD COLUMN by_who TEXT NOT NULL DEFAULT 'client';
-- rev counts re-uploads of the same version, ready means the studio finished its review and is waiting for changes
ALTER TABLE versions ADD COLUMN rev INTEGER NOT NULL DEFAULT 1;
ALTER TABLE versions ADD COLUMN ready INTEGER NOT NULL DEFAULT 0;
