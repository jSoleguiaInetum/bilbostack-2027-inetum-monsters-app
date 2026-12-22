-- 006_app_settings.sql
-- Ajustes globales de la aplicación configurables desde el panel de admin.
-- pageSize: elementos por página en Historial y Contactos (por defecto 20).
CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO app_settings (key, value)
VALUES ('pageSize', '20')
ON CONFLICT (key) DO NOTHING;
