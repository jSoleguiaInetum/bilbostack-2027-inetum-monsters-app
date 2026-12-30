-- 011_app_settings_share_texts.sql
-- Textos configurables desde admin de las tarjetas compartibles:
-- shareImageText: frase que se pinta arriba del todo dentro de la imagen.
-- shareClipboardText: plantilla del texto que se copia al portapapeles al compartir.
INSERT INTO app_settings (key, value)
VALUES
  ('shareImageText', '¡Esta es mi criatura en BilboStack 2027!'),
  ('shareClipboardText', '¡Esta es mi criatura {monsterName} en BilboStack 2027! ⚡ {expertise} Expertise · 🎖️ Nv. {level} · ✨ {auraTech} Aura Tech · {achievementCount} logros. #BilboStack2027 #Inetum')
ON CONFLICT (key) DO NOTHING;
