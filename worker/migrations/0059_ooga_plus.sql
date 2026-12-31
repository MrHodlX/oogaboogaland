-- A private order or gift binds one term before either event can arrive.
-- Never reuse a deleted binding, even if the same GitHub ID comes back.
CREATE TABLE ooga_plus_terms (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id   INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  origin      TEXT NOT NULL UNIQUE CHECK (length(origin) BETWEEN 1 AND 128),
  source      TEXT NOT NULL CHECK (source IN ('payment', 'gift')),
  offer       TEXT NOT NULL,
  months      INTEGER NOT NULL,
  granted_at  INTEGER,
  reversed_at INTEGER,
  CHECK ((offer = 'monthly-v1' AND months = 1) OR (offer = 'annual-v1' AND months = 12)),
  CHECK (granted_at IS NULL OR (typeof(granted_at) = 'integer' AND granted_at BETWEEN 0 AND 8640000000000000)),
  CHECK (reversed_at IS NULL OR (typeof(reversed_at) = 'integer' AND reversed_at BETWEEN 0 AND 8640000000000000)),
  CHECK (reversed_at IS NULL OR granted_at IS NULL OR reversed_at >= granted_at)
);
CREATE INDEX ooga_plus_coverage ON ooga_plus_terms(player_id, granted_at);
