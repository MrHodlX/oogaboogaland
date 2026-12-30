-- One unredeemed visit per session and reviewed land. Logout removes it.
-- The raw code, verifier and public character bytes never enter this table.
CREATE TABLE land_travel_grants (
  session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  land_id TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  challenge TEXT NOT NULL,
  destination TEXT NOT NULL,
  appearance TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (session_hash, land_id)
);
CREATE INDEX land_travel_expiry ON land_travel_grants(expires_at);
