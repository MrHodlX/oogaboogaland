-- One current aggregate and one bounded reservation per account and capability.
-- The opaque session belongs to the host service. Never store viewer identities here.
CREATE TABLE ooga_plus_hosting (
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('chat.host','stream.host','screen.host','suite.host')),
  period_start INTEGER NOT NULL,
  reset_at INTEGER NOT NULL,
  limit_ms INTEGER NOT NULL,
  limit_bytes INTEGER NOT NULL,
  used_ms INTEGER NOT NULL,
  used_bytes INTEGER NOT NULL,
  session TEXT NOT NULL,
  lease TEXT NOT NULL UNIQUE,
  request_key TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  stop_at INTEGER NOT NULL,
  idle_since INTEGER NOT NULL,
  viewers INTEGER NOT NULL,
  reserved_bytes INTEGER NOT NULL,
  sent_ms INTEGER NOT NULL,
  sent_bytes INTEGER NOT NULL,
  closed INTEGER NOT NULL CHECK (closed IN (0,1)),
  PRIMARY KEY (player_id, action),
  CHECK (period_start <= started_at AND started_at < stop_at AND stop_at <= reset_at),
  CHECK (used_ms BETWEEN 0 AND limit_ms AND used_bytes BETWEEN 0 AND limit_bytes),
  CHECK (sent_ms BETWEEN 0 AND stop_at - started_at AND sent_bytes BETWEEN 0 AND reserved_bytes),
  CHECK (viewers >= 0 AND reserved_bytes >= 0)
);
CREATE INDEX ooga_plus_live_hosts ON ooga_plus_hosting(action, stop_at) WHERE closed = 0;
CREATE INDEX ooga_plus_session ON ooga_plus_hosting(session);
