-- Only a checked, explicitly equipped model is public. Keep the repository
-- publication intact for Studio, sync, file cleanup and switching back.
ALTER TABLE ooga_designs ADD COLUMN label TEXT CHECK(length(label) BETWEEN 1 AND 32);
-- Remember that this exact linked file was put aside. An extras-only
-- return can erase moderation history but cannot publish a new pet.
ALTER TABLE character_published ADD COLUMN studio_switched INTEGER NOT NULL DEFAULT 0 CHECK(studio_switched IN (0,1));
CREATE TABLE ooga_body_worn (
  player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  handle TEXT NOT NULL UNIQUE COLLATE NOCASE REFERENCES character_published(handle) ON DELETE CASCADE,
  digest TEXT NOT NULL,
  body TEXT NOT NULL,
  data BLOB NOT NULL CHECK(length(data) BETWEEN 1 AND 1900000)
);
CREATE INDEX ooga_body_digest ON ooga_body_worn(digest);
CREATE VIEW ooga_appearances AS
  SELECT c.handle, c.player_id, COALESCE(w.digest,c.digest) AS digest,
    COALESCE(w.body,c.body) AS body, COALESCE(w.data,c.data) AS data, c.movements, c.pets
  FROM character_published c LEFT JOIN ooga_body_worn w ON w.handle = c.handle AND w.player_id = c.player_id;

-- A new publication takes precedence. Retain the exact look visitors saw
-- under 0042's existing rules, including the withdrawal of extras.
DROP TRIGGER appearance_replace;
CREATE TRIGGER appearance_replace BEFORE UPDATE OF digest, movements, pets ON character_published
WHEN NEW.digest <> OLD.digest OR NEW.movements IS NOT OLD.movements OR NEW.pets IS NOT OLD.pets
BEGIN
  DELETE FROM appearance_previous WHERE kind = 'character' AND subject = OLD.handle;
  INSERT INTO appearance_previous(kind, subject, player_id, digest, body, movements, pets, data, expires)
    SELECT 'character', handle, player_id, digest, body, movements, pets, data, unixepoch() + 604800
    FROM ooga_appearances WHERE handle = OLD.handle
      AND OLD.player_id = NEW.player_id AND OLD.handle = NEW.handle
      AND (OLD.movements IS NULL OR NEW.movements IS NOT NULL)
      AND (OLD.pets IS NULL OR NEW.pets IS NOT NULL);
  DELETE FROM ooga_body_worn WHERE handle = OLD.handle;
END;
CREATE TRIGGER ooga_body_rename BEFORE UPDATE OF player_id, handle ON character_published
WHEN OLD.player_id <> NEW.player_id OR OLD.handle IS NOT NEW.handle BEGIN
  DELETE FROM ooga_body_worn WHERE handle = OLD.handle;
END;
CREATE TRIGGER ooga_body_relink AFTER UPDATE OF repo_id ON character_repos
WHEN OLD.repo_id IS NOT NEW.repo_id BEGIN
  DELETE FROM ooga_body_worn WHERE player_id = OLD.player_id;
END;
CREATE TRIGGER ooga_body_unlink AFTER DELETE ON character_repos BEGIN
  DELETE FROM ooga_body_worn WHERE player_id = OLD.player_id;
END;
CREATE TRIGGER ooga_body_equipped AFTER INSERT ON ooga_body_worn BEGIN
  UPDATE character_published SET studio_switched = 1 WHERE handle = NEW.handle AND player_id = NEW.player_id;
  UPDATE appearance_decisions SET stamp = lower(hex(randomblob(16)));
END;
CREATE TRIGGER ooga_body_published AFTER UPDATE OF digest, handle, player_id ON character_published
WHEN OLD.studio_switched = 1 AND (OLD.digest <> NEW.digest OR OLD.handle IS NOT NEW.handle OR OLD.player_id <> NEW.player_id) BEGIN
  UPDATE character_published SET studio_switched = 0 WHERE handle = NEW.handle;
END;
CREATE TRIGGER ooga_body_removed AFTER DELETE ON ooga_body_worn BEGIN
  UPDATE appearance_decisions SET stamp = lower(hex(randomblob(16)));
END;
