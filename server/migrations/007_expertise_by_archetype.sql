-- 007_expertise_by_archetype.sql
-- Expertise por arquetipo (reunión 2026-12-23).
-- Política de datos: desglose a 0 para usuarios existentes, aura_tech se conserva.
-- `expertise` pasa a ser TOTAL derivado (columna generada): las consultas
-- existentes (rankings, dashboard, share) siguen funcionando sin cambios.
-- Nota: el runner envuelve cada migración en sql.transaction, así que no se
-- incluyen BEGIN/COMMIT explícitos.

ALTER TABLE user_metrics DROP COLUMN expertise;

ALTER TABLE user_metrics
  ADD COLUMN expertise_developer  integer NOT NULL DEFAULT 0 CHECK (expertise_developer  >= 0),
  ADD COLUMN expertise_ux         integer NOT NULL DEFAULT 0 CHECK (expertise_ux         >= 0),
  ADD COLUMN expertise_devops     integer NOT NULL DEFAULT 0 CHECK (expertise_devops     >= 0),
  ADD COLUMN expertise_qa         integer NOT NULL DEFAULT 0 CHECK (expertise_qa         >= 0),
  ADD COLUMN expertise_product    integer NOT NULL DEFAULT 0 CHECK (expertise_product    >= 0),
  ADD COLUMN expertise_management integer NOT NULL DEFAULT 0 CHECK (expertise_management >= 0),
  ADD COLUMN expertise_ia         integer NOT NULL DEFAULT 0 CHECK (expertise_ia         >= 0),
  ADD COLUMN expertise_multiclass integer NOT NULL DEFAULT 0 CHECK (expertise_multiclass >= 0);

ALTER TABLE user_metrics
  ADD COLUMN expertise integer GENERATED ALWAYS AS (
    expertise_developer + expertise_ux + expertise_devops + expertise_qa +
    expertise_product + expertise_management + expertise_ia + expertise_multiclass
  ) STORED;

-- DROP COLUMN ya elimina el índice original; se recrea sobre la columna generada.
CREATE INDEX IF NOT EXISTS idx_user_metrics_expertise ON user_metrics(expertise DESC);

-- Índices por arquetipo para los rankings del P1 (un panel por arquetipo).
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_developer  ON user_metrics(expertise_developer DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_ux         ON user_metrics(expertise_ux DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_devops     ON user_metrics(expertise_devops DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_qa         ON user_metrics(expertise_qa DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_product    ON user_metrics(expertise_product DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_management ON user_metrics(expertise_management DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_ia         ON user_metrics(expertise_ia DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_multiclass ON user_metrics(expertise_multiclass DESC);

-- Historial: arquetipo destino del delta de expertise de cada entrada.
ALTER TABLE metrics_history ADD COLUMN archetype text;
ALTER TABLE metrics_history
  ADD CONSTRAINT metrics_history_archetype_check
  CHECK (archetype IS NULL OR archetype IN
    ('developer','ux','devops','qa','product','management','ia','multiclass'));
