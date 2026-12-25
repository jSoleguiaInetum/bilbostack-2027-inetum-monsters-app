-- 010_sync_battles.sql
-- Combates síncronos: salas de reto/combate, flag y trazabilidad de finalización.

INSERT INTO feature_flags (key, enabled) VALUES ('syncBattles', false) ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS battle_rooms (
  id uuid PRIMARY KEY,
  challenger_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending', 'active', 'finished', 'declined', 'expired', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  winner_id uuid REFERENCES users(id),
  CONSTRAINT battle_rooms_no_self CHECK (challenger_id <> opponent_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS battle_rooms_live_pair
  ON battle_rooms (LEAST(challenger_id, opponent_id), GREATEST(challenger_id, opponent_id))
  WHERE status IN ('pending', 'active');

CREATE INDEX IF NOT EXISTS idx_battle_rooms_opponent_pending
  ON battle_rooms (opponent_id, expires_at) WHERE status = 'pending';

ALTER TABLE battles ADD COLUMN IF NOT EXISTS sync_room_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS battles_sync_room_user
  ON battles (sync_room_id, user_id) WHERE sync_room_id IS NOT NULL;
