-- Final check before a client sees a version: checked holds the rev (upload count) that was checked. 0 means not yet.
ALTER TABLE versions ADD COLUMN checked INTEGER NOT NULL DEFAULT 0;
