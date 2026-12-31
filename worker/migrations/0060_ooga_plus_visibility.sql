-- Only an explicit choice creates a row. Keep the revision on opt-out so
-- an older tab cannot restore consent. Removing the account forgets both.
CREATE TABLE ooga_plus_visibility (
  player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  visible INTEGER NOT NULL CHECK (visible IN (0, 1)),
  revision INTEGER NOT NULL CHECK (revision > 0)
);
