-- 004_oauth_password_nullable.sql
-- Permite usuarios creados por OAuth (Google/LinkedIn) sin contrasena local.

ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
