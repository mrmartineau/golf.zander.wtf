-- The daily board: a player's first round of each day, under each rules
-- version. The key means the first round posted wins; a rules change mid-day
-- starts a new board, which the old round mustn't block. holes is a JSON array of 18 stroke counts;
-- strokes is their sum. version is the rules version (green.ts RULES_VERSION).
CREATE TABLE daily_rounds (
  player_id INTEGER NOT NULL REFERENCES players (id),
  day INTEGER NOT NULL,
  course TEXT NOT NULL,
  holes TEXT NOT NULL,
  strokes INTEGER NOT NULL,
  version INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (player_id, day, version)
);
CREATE INDEX daily_rounds_board ON daily_rounds (day, version, strokes, created_at);
