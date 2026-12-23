# 2026-12-23 — Cambio de URL de producción y OAuth LinkedIn en prod

## Contexto

La URL pública de la app era `https://bilbostack-2027.bilbostack-2027-server.workers.dev`
(worker `bilbostack-2027`, subdominio de cuenta `bilbostack-2027-server`). Se pidió pasar a
una URL con marca de Inetum: `https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev`.
Aprovechando el cambio, se completó la configuración pendiente de OAuth LinkedIn en prod.

## Qué se hizo

### Cambio de URL (commit `ddf7cd2`)

1. `server/wrangler.jsonc`: nombre del worker → `bilbostack-2027-inetum-monsters` y vars
   `PUBLIC_APP_URL`, `MONSTER_ASSETS_URL`, `ALLOWED_ORIGINS` a la URL nueva.
2. Build del front en modo `api` con `VITE_API_BASE_URL` nueva (la URL va embebida en el bundle).
3. `npx wrangler deploy` (esto **crea un worker nuevo**; los secretos NO se copian) y
   `wrangler secret put DATABASE_URL` + `QR_SECRET` con los valores de `server/.env`.
4. Subdominio de cuenta `bilbostack-2027-server` → `powered-by-inetum` **desde el dashboard**:
   la API REST no renombra subdominios existentes (`PUT /accounts/:id/workers/subdomain`
   responde 409 con error `10036` "Account already has an associated subdomain"; ese endpoint
   solo crea el primero). Con un API token (permiso Workers Scripts:Edit) se pueden hacer las
   demás operaciones por comando, pero no esta.
5. Borrado del worker viejo `bilbostack-2027` (`npx wrangler delete`): tras el cambio de
   subdominio quedaba vivo en `bilbostack-2027.powered-by-inetum.workers.dev` como duplicado
   contra la misma BD.

### OAuth LinkedIn en prod

- Secretos `LINKEDIN_CLIENT_ID` y `LINKEDIN_CLIENT_SECRET` subidos al Worker (valores de
  `server/.env`).
- Redirect URI de prod añadido en la consola de LinkedIn (única parte manual):
  `https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev/auth/oauth/linkedin/callback`.
- El state OAuth firma con HMAC reutilizando `QR_SECRET` (fallback de `OAUTH_STATE_SECRET`),
  así que no hizo falta ningún secreto adicional.

## Verificación

- `/health` 200, SPA con el bundle nuevo, `GET /dashboard/participants` con datos reales,
  `/feature-flags` (5 claves) y OG dinámico `/share/:id/image` (PNG ~82 KB).
- Suite de integración **14/14** contra la URL nueva (`INTEGRATION_API_URL`), con el ritual
  habitual: 1ª pasada 5/14 (`integ-admin@example.com` con rol participant) →
  `deno task promote-admin integ-admin@example.com` → 14/14 → `deno task purge-test-users --yes`
  + borrado de las definiciones `origin = 'integration'`.
- `GET /auth/oauth/linkedin/start`: 302 a LinkedIn con `redirect_uri` nueva y scope
  `openid profile email`.
- Login real de LinkedIn completado en prod por el usuario el mismo día.

## Impacto y notas

- BD Neon sin cambios: datos, sesiones y usuarios intactos. La cookie es del dominio nuevo,
  así que quien tuviera sesión en la URL vieja debe re-login (incluidos los 8 usuarios de
  prueba `test-user-*@inetum.com`).
- QRs no afectados: los payloads (persona v1 y admin v2 firmados) no embeben la URL.
- La PWA instalada desde la URL vieja queda con un atajo muerto (irrelevante pre-evento).
- `CLOUDFLARE_TOKEN` en `server/.env` ya no es necesario para nada; revocable.
- El certificado `*.powered-by-inetum.workers.dev` tardó ~2 min en emitirse tras el cambio
  de subdominio (errores TLS transitorios esperables justo después).
- El worker viejo no se borra solo: si en el futuro se renombra otra vez, recordar eliminar
  el anterior para no dejar duplicados contra la misma BD.
