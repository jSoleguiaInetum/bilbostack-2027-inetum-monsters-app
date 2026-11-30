-- 001_initial_schema.sql
-- Esquema inicial del backend BilboStack 2027 (PostgreSQL 16+ / Neon).
-- Deriva del contrato REST de AGENTS.md §6 y del modelo de datos de
-- documentacion/02-arquitectura-y-diseno/arquitectura-tecnica.md (A.3).
--
-- Nota: el runner (scripts/migrate.ts) divide el archivo por `;`, así que no
-- uses punto y coma dentro de literales ni bloques `$$ ... $$` en migraciones.

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  name text NOT NULL,
  archetype text NOT NULL,
  role text NOT NULL DEFAULT 'participant',
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_unique UNIQUE (email),
  CONSTRAINT users_archetype_valid CHECK (
    archetype IN ('developer', 'ux', 'devops', 'qa', 'product', 'management', 'ia', 'multiclass')
  ),
  CONSTRAINT users_role_valid CHECK (role IN ('participant', 'admin'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS user_metrics (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  expertise integer NOT NULL DEFAULT 0 CHECK (expertise >= 0),
  aura_tech integer NOT NULL DEFAULT 0 CHECK (aura_tech >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_metrics_expertise ON user_metrics(expertise DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_aura ON user_metrics(aura_tech DESC);

CREATE TABLE IF NOT EXISTS metrics_history (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action text NOT NULL,
  expertise integer NOT NULL DEFAULT 0,
  aura_tech integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_metrics_history_user
  ON metrics_history(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  connected_at timestamptz NOT NULL DEFAULT now(),
  origin text,
  CONSTRAINT contacts_no_self CHECK (user_id <> contact_user_id),
  CONSTRAINT contacts_unique UNIQUE (user_id, contact_user_id)
);

CREATE INDEX IF NOT EXISTS idx_contacts_user ON contacts(user_id);

CREATE TABLE IF NOT EXISTS battles (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_name text NOT NULL,
  opponent_archetype text NOT NULL,
  outcome text NOT NULL,
  rounds jsonb NOT NULL DEFAULT '[]'::jsonb,
  fought_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT battles_no_self CHECK (user_id <> opponent_id),
  CONSTRAINT battles_outcome_valid CHECK (outcome IN ('win', 'loss', 'draw')),
  CONSTRAINT battles_unique_pair UNIQUE (user_id, opponent_id)
);

CREATE INDEX IF NOT EXISTS idx_battles_user ON battles(user_id, fought_at DESC);
CREATE INDEX IF NOT EXISTS idx_battles_opponent ON battles(opponent_id);

CREATE TABLE IF NOT EXISTS achievement_definitions (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT '',
  hidden boolean NOT NULL DEFAULT false,
  object_id text,
  is_active boolean NOT NULL DEFAULT true,
  condition_type text,
  condition_target integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_achievements (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id text NOT NULL REFERENCES achievement_definitions(id) ON DELETE CASCADE,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  object_id text,
  PRIMARY KEY (user_id, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_user_achievements_user ON user_achievements(user_id);

CREATE TABLE IF NOT EXISTS object_definitions (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  rarity text NOT NULL DEFAULT 'Inusual',
  benefit text NOT NULL DEFAULT '',
  benefit_type text NOT NULL DEFAULT 'Special',
  benefit_value integer NOT NULL DEFAULT 0,
  icon_url text NOT NULL DEFAULT '',
  origin text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_inventory (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  object_id text NOT NULL REFERENCES object_definitions(id) ON DELETE CASCADE,
  obtained_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'achievement',
  PRIMARY KEY (user_id, object_id)
);

CREATE TABLE IF NOT EXISTS mission_definitions (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  type text NOT NULL DEFAULT 'base',
  objective_type text NOT NULL,
  objective_target integer NOT NULL DEFAULT 1,
  reward_expertise integer NOT NULL DEFAULT 0,
  reward_aura_tech integer NOT NULL DEFAULT 0,
  reward_object_id text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_missions (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mission_id text NOT NULL REFERENCES mission_definitions(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active',
  progress integer NOT NULL DEFAULT 0,
  completed_at timestamptz,
  PRIMARY KEY (user_id, mission_id),
  CONSTRAINT user_missions_status_valid CHECK (status IN ('active', 'completed'))
);

CREATE TABLE IF NOT EXISTS talks (
  talk_id text PRIMARY KEY,
  title text NOT NULL,
  speaker text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  talk_id text NOT NULL,
  title text NOT NULL,
  speaker text NOT NULL,
  checked_in_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT checkins_unique UNIQUE (user_id, talk_id)
);

CREATE INDEX IF NOT EXISTS idx_checkins_user ON checkins(user_id);

CREATE TABLE IF NOT EXISTS feature_flags (
  key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_qrs (
  id text PRIMARY KEY,
  type text NOT NULL,
  label text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS qr_scans (
  id bigserial PRIMARY KEY,
  scanned_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  qr_id text,
  scanned_at timestamptz NOT NULL DEFAULT now(),
  result_action text
);

CREATE INDEX IF NOT EXISTS idx_qr_scans_user ON qr_scans(scanned_by_user_id, scanned_at DESC);
