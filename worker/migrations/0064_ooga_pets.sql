-- Private provenance for the one public bake. Neither the library nor
-- the public view depends on a saved copy surviving its own deletion.
ALTER TABLE ooga_body_worn ADD COLUMN model_digest TEXT CHECK(length(model_digest) = 64);
ALTER TABLE ooga_body_worn ADD COLUMN pet_digest TEXT CHECK(length(pet_digest) = 64);

-- Keep the exact previous public appearance, as in 0063. Changing only
-- species or sizes in an existing collection preserves a fitted pair.
-- A withdrawal, moderation restriction or older wear always detaches it.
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
  DELETE FROM ooga_body_worn WHERE handle = OLD.handle AND (
    model_digest IS NULL OR pet_digest IS NULL OR NEW.digest <> OLD.digest
    OR NEW.movements IS NOT OLD.movements OR OLD.pets IS NULL OR NEW.pets IS NULL
    OR EXISTS (SELECT 1 FROM appearance_quarantine
      WHERE kind = 'character' AND player_id = OLD.player_id AND subject = OLD.handle));
END;
