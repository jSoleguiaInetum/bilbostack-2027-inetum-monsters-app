-- 005_seed_event_screen_flags.sql
-- Flags de la pantalla pública de evento (/dashboard-public-results):
-- las secciones arrancan visibles (a diferencia de inventario/misiones),
-- y se gestionan desde /admin/flags.
INSERT INTO feature_flags (key, enabled)
VALUES
  ('resultsMonsters', true),
  ('resultsRankings', true),
  ('resultsQr', true)
ON CONFLICT (key) DO NOTHING;
