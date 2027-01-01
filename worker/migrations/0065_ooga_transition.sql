-- One private acknowledgement. Never rewrite a design, term or active choice.
CREATE TABLE ooga_transition (
  player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  receipt TEXT NOT NULL CHECK (length(receipt) = 64),
  expanded INTEGER NOT NULL CHECK (expanded IN (0, 1)),
  reviewed_at INTEGER NOT NULL
);
