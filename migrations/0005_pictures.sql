-- Which stored picture each page uses. The same picture is saved once per album, so unchanged pages do not use the daily free limit again.
CREATE TABLE pictures (album_id TEXT NOT NULL, v INTEGER NOT NULL, n TEXT NOT NULL, key TEXT NOT NULL, PRIMARY KEY (album_id, v, n));
CREATE INDEX pictures_key ON pictures (key);
