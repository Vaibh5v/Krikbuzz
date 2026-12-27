-- Krikbuzz Live — Initial Schema Migration (PostgreSQL)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schema_migrations (
  id SERIAL PRIMARY KEY,
  filename TEXT UNIQUE NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 1 AND char_length(name) <= 100),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email));

-- 2. Matches
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  venue TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT 'T20',
  overs_limit INTEGER NOT NULL DEFAULT 20 CHECK (overs_limit > 0),
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('scheduled', 'live', 'innings_break', 'completed')),
  current_innings INTEGER NOT NULL DEFAULT 1 CHECK (current_innings >= 1),
  batting_team_name TEXT NOT NULL,
  batting_team_abbr TEXT NOT NULL,
  bowling_team_name TEXT NOT NULL,
  bowling_team_abbr TEXT NOT NULL,
  runs INTEGER NOT NULL DEFAULT 0 CHECK (runs >= 0),
  wickets INTEGER NOT NULL DEFAULT 0 CHECK (wickets >= 0 AND wickets <= 10),
  legal_balls INTEGER NOT NULL DEFAULT 0 CHECK (legal_balls >= 0),
  overs_display TEXT NOT NULL DEFAULT '0.0',
  run_rate NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
  target INTEGER,
  innings_data JSONB NOT NULL DEFAULT '[]'::jsonb,
  next_seq INTEGER NOT NULL DEFAULT 1 CHECK (next_seq >= 1),
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  simulator_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  simulator_owner TEXT,
  simulator_lease_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Balls (immutable delivery ledger)
CREATE TABLE IF NOT EXISTS balls (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings INTEGER NOT NULL CHECK (innings >= 1),
  seq INTEGER NOT NULL CHECK (seq >= 1),
  over_number INTEGER NOT NULL CHECK (over_number >= 1),
  ball_in_over INTEGER NOT NULL CHECK (ball_in_over >= 1),
  batter_id TEXT,
  batter_name TEXT NOT NULL,
  bowler_id TEXT,
  bowler_name TEXT NOT NULL,
  batter_runs INTEGER NOT NULL DEFAULT 0 CHECK (batter_runs >= 0),
  extras INTEGER NOT NULL DEFAULT 0 CHECK (extras >= 0),
  extras_type TEXT CHECK (extras_type IS NULL OR extras_type IN ('wide', 'no_ball', 'bye', 'leg_bye')),
  total_runs INTEGER NOT NULL DEFAULT 0 CHECK (total_runs >= 0),
  is_wicket BOOLEAN NOT NULL DEFAULT FALSE,
  wicket_info JSONB,
  delivery_type TEXT NOT NULL CHECK (
    delivery_type IN ('dot', 'single', 'two', 'three', 'four', 'six', 'wicket', 'wide', 'no_ball', 'bye', 'leg_bye')
  ),
  is_legal BOOLEAN NOT NULL DEFAULT TRUE,
  score_snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_balls_match_seq UNIQUE (match_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls (match_id, seq ASC);
CREATE INDEX IF NOT EXISTS idx_balls_match_innings_over ON balls (match_id, innings, over_number);
CREATE INDEX IF NOT EXISTS idx_balls_match_batter ON balls (match_id, batter_name);
CREATE INDEX IF NOT EXISTS idx_balls_match_bowler ON balls (match_id, bowler_name);

-- 4. Predictions
CREATE TABLE IF NOT EXISTS predictions (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  innings INTEGER NOT NULL CHECK (innings >= 1),
  over_number INTEGER NOT NULL CHECK (over_number >= 1),
  bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  points_awarded INTEGER CHECK (points_awarded IS NULL OR points_awarded IN (0, 3, 10)),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'locked', 'scored')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  scored_at TIMESTAMPTZ,
  CONSTRAINT uq_predictions_user_over UNIQUE (match_id, user_id, innings, over_number)
);

CREATE INDEX IF NOT EXISTS idx_predictions_match_innings_over ON predictions (match_id, innings, over_number, status);
CREATE INDEX IF NOT EXISTS idx_predictions_match_leaderboard ON predictions (match_id, user_id) WHERE status = 'scored';

-- 5. Chat messages
CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  text TEXT NOT NULL CHECK (char_length(trim(text)) >= 1 AND char_length(text) <= 500),
  moderation_status TEXT NOT NULL DEFAULT 'approved' CHECK (moderation_status IN ('approved', 'blocked')),
  client_message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_match_created ON chat_messages (match_id, created_at DESC) WHERE moderation_status = 'approved';
CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_client_msg
  ON chat_messages (match_id, user_id, client_message_id)
  WHERE client_message_id IS NOT NULL;

-- 6. AI Commentary
CREATE TABLE IF NOT EXISTS commentary (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  ball_seq INTEGER NOT NULL CHECK (ball_seq >= 1),
  text TEXT NOT NULL,
  generation_status TEXT NOT NULL CHECK (generation_status IN ('ai', 'fallback')),
  provider TEXT NOT NULL DEFAULT 'fallback',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_commentary_match_seq UNIQUE (match_id, ball_seq)
);

CREATE INDEX IF NOT EXISTS idx_commentary_match_seq ON commentary (match_id, ball_seq ASC);

