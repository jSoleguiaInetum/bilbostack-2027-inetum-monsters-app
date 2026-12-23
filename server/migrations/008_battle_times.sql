-- 008_battle_times.sql
-- Persistencia de los tiempos de respuesta del jugador por combate para el
-- desempate multinivel de rankings (reunión 2026-12-23). Los tiempos por
-- ronda ya viven en `battles.rounds` (jsonb); estas columnas son los
-- agregados del jugador que usa el ranking.

ALTER TABLE battles
  ADD COLUMN player_total_time_ms integer NOT NULL DEFAULT 0,
  ADD COLUMN player_round_count  integer NOT NULL DEFAULT 0;
