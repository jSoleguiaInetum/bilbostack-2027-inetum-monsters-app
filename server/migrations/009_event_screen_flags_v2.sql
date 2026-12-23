-- 009_event_screen_flags_v2.sql
-- Sustituye `resultsRankings` por un flag por panel de ranking (11 paneles):
-- Expertise total, Expertise por arquetipo x8, Victorias y Aura Tech.
-- Los 11 flags heredan el estado actual de `resultsRankings`.
-- Total de flags del bloque «Pantalla del evento»: 13
-- (carrusel + 11 paneles + QR).

INSERT INTO feature_flags (key, enabled)
SELECT candidates.key, COALESCE(
  (SELECT enabled FROM feature_flags WHERE key = 'resultsRankings'),
  true
)
FROM (VALUES
  ('resultsRankingsExpertise'),
  ('resultsRankingsExpertiseDeveloper'),
  ('resultsRankingsExpertiseUx'),
  ('resultsRankingsExpertiseDevops'),
  ('resultsRankingsExpertiseQa'),
  ('resultsRankingsExpertiseProduct'),
  ('resultsRankingsExpertiseManagement'),
  ('resultsRankingsExpertiseIa'),
  ('resultsRankingsExpertiseMulticlass'),
  ('resultsRankingsWins'),
  ('resultsRankingsAura')
) AS candidates(key)
ON CONFLICT (key) DO NOTHING;

DELETE FROM feature_flags WHERE key = 'resultsRankings';
