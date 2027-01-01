-- Private provenance for the one public bake. Neither the library nor
-- the public view depends on a saved copy surviving its own deletion.
ALTER TABLE ooga_body_worn ADD COLUMN model_digest TEXT CHECK(length(model_digest) = 64);
ALTER TABLE ooga_body_worn ADD COLUMN pet_digest TEXT CHECK(length(pet_digest) = 64);
