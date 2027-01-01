-- Private copies are independent of the public publication and current door.
-- Keep the version even after the last deletion so an old tab cannot write.
CREATE TABLE ooga_libraries (
  player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  version TEXT NOT NULL
);

CREATE TABLE ooga_designs (
  player_id INTEGER NOT NULL REFERENCES ooga_libraries(player_id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('oogas','pets','rooms','outfits')),
  repo_id INTEGER NOT NULL,
  source TEXT NOT NULL,
  name TEXT NOT NULL,
  revision TEXT,
  digest TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 2097152),
  chosen INTEGER NOT NULL DEFAULT 0 CHECK (chosen IN (0,1)),
  PRIMARY KEY (player_id, id),
  UNIQUE (player_id, kind, repo_id, source, digest)
);
CREATE UNIQUE INDEX ooga_primary_design ON ooga_designs(player_id, kind) WHERE chosen = 1;

-- A validated bake can reach 2 MiB. Never put a whole one on a D1 row
-- or read any of its parts when listing choices.
CREATE TABLE ooga_design_parts (
  player_id INTEGER NOT NULL,
  design TEXT NOT NULL,
  part INTEGER NOT NULL CHECK (part BETWEEN 0 AND 7),
  data BLOB NOT NULL CHECK (length(data) BETWEEN 1 AND 262144),
  PRIMARY KEY (player_id, design, part),
  FOREIGN KEY (player_id, design) REFERENCES ooga_designs(player_id, id) ON DELETE CASCADE
);
