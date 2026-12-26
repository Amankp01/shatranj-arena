-- ============================================================================
-- Shatranj Arena — PostgreSQL Database Schema
-- Authoritative storage for Telegram Mini App Chess
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users (keyed by verified Telegram user ID)
CREATE TABLE IF NOT EXISTS users (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  telegram_id         BIGINT NOT NULL UNIQUE,
  username            TEXT,
  first_name          TEXT NOT NULL,
  last_name           TEXT,
  photo_url           TEXT,
  rating              INTEGER NOT NULL DEFAULT 1200 CHECK (rating BETWEEN 100 AND 4000),
  peak_rating         INTEGER NOT NULL DEFAULT 1200,
  wins                INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses              INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
  draws               INTEGER NOT NULL DEFAULT 0 CHECK (draws >= 0),
  puzzle_streak       INTEGER NOT NULL DEFAULT 0 CHECK (puzzle_streak >= 0),
  best_puzzle_streak  INTEGER NOT NULL DEFAULT 0 CHECK (best_puzzle_streak >= 0),
  last_puzzle_date    DATE,
  language            TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi')),
  board_theme         TEXT NOT NULL DEFAULT 'royal-walnut',
  piece_set           TEXT NOT NULL DEFAULT 'staunton',
  unlocked_items      JSONB NOT NULL DEFAULT '["board:royal-walnut","piece:staunton"]'::jsonb,
  sound_enabled       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_rating ON users (rating DESC, wins DESC);
CREATE INDEX IF NOT EXISTS idx_users_telegram_id ON users (telegram_id);

-- 2. Friends / Rivals graph (populated automatically when users play via invite link)
CREATE TABLE IF NOT EXISTS friendships (
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, friend_id),
  CHECK (user_id <> friend_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_user ON friendships (user_id);

-- 3. Games (authoritative server record for online 1v1 and friend rooms)
CREATE TABLE IF NOT EXISTS games (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code       TEXT NOT NULL UNIQUE,
  mode            TEXT NOT NULL CHECK (mode IN ('online', 'friend')),
  status          TEXT NOT NULL CHECK (status IN ('waiting', 'active', 'finished', 'aborted')),
  time_control_id TEXT NOT NULL CHECK (time_control_id IN ('1+0', '3+2', '5+0', '10+0')),
  initial_ms      INTEGER NOT NULL,
  increment_ms    INTEGER NOT NULL,
  rated           BOOLEAN NOT NULL DEFAULT TRUE,
  white_user_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  black_user_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  fen             TEXT NOT NULL,
  pgn             TEXT NOT NULL DEFAULT '',
  white_ms        INTEGER NOT NULL,
  black_ms        INTEGER NOT NULL,
  winner          TEXT CHECK (winner IN ('w', 'b', 'draw')),
  result_reason   TEXT,
  white_delta     INTEGER,
  black_delta     INTEGER,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at      TIMESTAMPTZ,
  ended_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_games_status ON games (status);
CREATE INDEX IF NOT EXISTS idx_games_white ON games (white_user_id, ended_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_black ON games (black_user_id, ended_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_room_code ON games (room_code);

-- 4. Moves (immutable append-only log for reconnect & post-game review)
CREATE TABLE IF NOT EXISTS game_moves (
  id          BIGSERIAL PRIMARY KEY,
  game_id     UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  ply         INTEGER NOT NULL,
  color       TEXT NOT NULL CHECK (color IN ('w', 'b')),
  san         TEXT NOT NULL,
  uci         TEXT NOT NULL,
  from_sq     TEXT NOT NULL,
  to_sq       TEXT NOT NULL,
  promotion   TEXT,
  captured    TEXT,
  fen_after   TEXT NOT NULL,
  white_ms    INTEGER NOT NULL,
  black_ms    INTEGER NOT NULL,
  played_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (game_id, ply)
);

CREATE INDEX IF NOT EXISTS idx_game_moves_game ON game_moves (game_id, ply ASC);

-- 5. Daily puzzle attempts
CREATE TABLE IF NOT EXISTS puzzle_attempts (
  id           BIGSERIAL PRIMARY KEY,
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  puzzle_id    TEXT NOT NULL,
  puzzle_date  DATE NOT NULL,
  solved       BOOLEAN NOT NULL,
  attempts     INTEGER NOT NULL DEFAULT 1,
  solved_at    TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, puzzle_date)
);

CREATE INDEX IF NOT EXISTS idx_puzzle_attempts_user ON puzzle_attempts (user_id, puzzle_date DESC);

-- 6. Telegram Stars cosmetic purchases (idempotent via telegram_payment_charge_id)
CREATE TABLE IF NOT EXISTS star_purchases (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id                    TEXT NOT NULL,
  star_amount                INTEGER NOT NULL CHECK (star_amount > 0),
  currency                   TEXT NOT NULL DEFAULT 'XTR',
  telegram_payment_charge_id TEXT NOT NULL UNIQUE,
  invoice_payload            TEXT NOT NULL,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_star_purchases_user ON star_purchases (user_id);

-- Helper trigger to keep updated_at fresh
CREATE OR REPLACE FUNCTION touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION touch_updated_at();
