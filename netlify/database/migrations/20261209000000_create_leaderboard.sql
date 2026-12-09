-- Top-10 Global Leaderboard schema for 搖滾節拍！樂理英雄
-- Automatically applied by Netlify Database on deploy.

CREATE TABLE IF NOT EXISTS leaderboard_entries (
  id SERIAL PRIMARY KEY,
  stage_id TEXT NOT NULL CHECK (stage_id IN ('stage-1', 'stage-2', 'stage-3', 'stage-4')),
  player_name TEXT NOT NULL,
  player_name_norm TEXT NOT NULL,
  class_code TEXT NOT NULL DEFAULT '',
  score INTEGER NOT NULL CHECK (score >= 0),
  accuracy SMALLINT NOT NULL CHECK (accuracy >= 0 AND accuracy <= 100),
  rank TEXT NOT NULL CHECK (rank IN ('S', 'A', 'B', 'C')),
  max_combo INTEGER NOT NULL CHECK (max_combo >= 0),
  speed NUMERIC(3, 2) NOT NULL DEFAULT 1.00,
  client_ip_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_leaderboard_stage_player UNIQUE (stage_id, player_name_norm)
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_stage_score
  ON leaderboard_entries (stage_id, score DESC, accuracy DESC, created_at ASC);
