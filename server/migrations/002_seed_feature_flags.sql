-- 002_seed_feature_flags.sql
-- Los flags arrancan apagados (MVP inicial), igual que en el adaptador local.
INSERT INTO feature_flags (key, enabled)
VALUES ('inventory', false), ('missions', false)
ON CONFLICT (key) DO NOTHING;
