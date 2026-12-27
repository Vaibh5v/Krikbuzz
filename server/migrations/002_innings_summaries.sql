-- G2: AI Innings Summaries (3 highlights per completed innings)

CREATE TABLE IF NOT EXISTS innings_summaries (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings INTEGER NOT NULL CHECK (innings >= 1),
  headline TEXT NOT NULL,
  highlights JSONB NOT NULL,
  stats_snapshot JSONB NOT NULL,
  generation_status TEXT NOT NULL CHECK (generation_status IN ('ai', 'fallback')),
  provider TEXT NOT NULL DEFAULT 'fallback',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_innings_summaries_match_innings UNIQUE (match_id, innings)
);

CREATE INDEX IF NOT EXISTS idx_innings_summaries_match_innings
  ON innings_summaries (match_id, innings DESC);
