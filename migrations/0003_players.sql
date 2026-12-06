-- Daily game players. A player is a username and a secret token; the server
-- keeps only the token's SHA-256, as hex.
CREATE TABLE players (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  token_hash TEXT NOT NULL UNIQUE,
  country TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
-- The visitor ids (from putting_scores) a player claimed, so their old scores
-- stay theirs. A visitor id belongs to the first player that claims it.
CREATE TABLE player_visitors (
  visitor TEXT PRIMARY KEY NOT NULL,
  player_id INTEGER NOT NULL REFERENCES players (id)
);
