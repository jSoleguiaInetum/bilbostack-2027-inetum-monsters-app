# Journal — 2026-12-15 (OAuth LinkedIn)

## Contexto

- Rama: `backend-w-deno-deploy-neon` (base `bc26e6e`).
- Objetivo de la sesión: solucionar OAuth y dejar login con LinkedIn.

## Cambios realizados

1. **OAuth en servidor (Authorization Code + redirect)**
   - `server/src/lib/oauth.ts`: flujo OAuth para LinkedIn (OIDC `openid profile email`).
   - Endpoints en `server/src/routes/auth.ts`:
     - `GET /auth/oauth/:provider/start`: genera `state` firmado (HMAC SHA-256, TTL 10 min, incluye `returnTo` validado contra `PUBLIC_APP_URL`/`ALLOWED_ORIGINS`) y redirige al proveedor.
     - `GET /auth/oauth/:provider/callback`: valida `state`, intercambia `code` por token, lee `/v2/userinfo`, verifica email, busca/crea usuario por email (rol `admin` si es el primero, si no `participant`, `archetype` por defecto `multiclass`, sin contraseña), crea sesión cookie y redirige al front. Errores → redirect a `/login?oauthError=...`.
     - `POST /auth/oauth/:provider`: compatibilidad legacy (501 informativo).
   - Rate limit de login aplicado también al flujo OAuth.

2. **Soporte de usuarios sin contraseña local (OAuth)**
   - Migración `server/migrations/004_oauth_password_nullable.sql`: `ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;`
   - `server/src/types.ts`: `password_hash` pasa a `string | null`.
   - Login por contraseña rechaza usuarios sin hash (`!row.password_hash`).

3. **Config/env**
   - `server/src/env.ts`: `linkedinClientId/linkedinClientSecret` y `oauthStateSecret` (por defecto reutiliza `QR_SECRET`).
   - `server/.env.example` documentado (solo LinkedIn). Secretos fuera de repo (`.env`/`.dev.vars`/`wrangler secret`).

4. **Frontend (modo `api`)**
   - `App/src/data/api/oauth.ts`: `getOAuthStartUrl('linkedin', returnTo)`.
   - `App/src/data/api/auth-repository.ts`: `signInWithOAuth` redirige al backend (`/auth/oauth/linkedin/start`) en lugar de `POST`.
   - `App/src/pages/LoginPage.tsx` y `RegisterPage.tsx`: botón LinkedIn (solo LinkedIn); en modo `api` navega al start; muestra `oauthError` del query.
   - `App/src/data/ports/auth-repository.ts` y `App/src/data/local/auth-repository.ts`: proveedor acotado a `'linkedin'` (mock local conservado).
   - `App/src/lib/MetricsProvider.tsx`: si el usuario autenticado no tiene métricas (primer login OAuth), las inicializa a partir de la rareza determinista del monstruo (genera `createInitialMetrics`).

5. **Pruebas**
   - Nuevos tests server: `server/src/lib/oauth.test.ts` (validación provider, roundtrip/tamper de state, sanitize returnTo).
   - Ajuste test app: `App/src/data/api/api-repositories.test.ts` (OAuth redirige a `/start`), `App/src/lib/MetricsProvider.test.tsx` adaptado a la inicialización de métricas.

## Verificación

- `npm run lint` (App): OK.
- `npx tsc -p tsconfig.app.json --noEmit` (App): OK.
- `npm test` (App): 30 files, 166 passed, 13 skipped.
- `deno task check` (server): OK.
- `deno task test` (server): 39 passed, 4 ignored (integración sin BD).
- Migración `004` aplicada en BD Neon local (`schema_migrations` verificado).
- Flujo real verificado en local (modo `api`): LinkedIn autorizó, callback creó sesión y redirigió; la sesión se mantuvo al usar el mismo hostname (`localhost`) para front y `VITE_API_BASE_URL`.

## Decisiones

- **Solo LinkedIn** (Google eliminado a petición del usuario).
- Flujo por redirect (GET start/callback) en vez de `POST /auth/oauth/:provider` que devolvía 501.
- Vínculo de cuenta por email (si el email ya existe, se inicia sesión sobre esa cuenta).
- Usuario OAuth nuevo: `archetype = multiclass`, `password_hash = null`.
- Sin librería OAuth (Arctic etc.): se mantiene implementación manual pequeña y sin dependencias nuevas, suficiente para 1 proveedor.

## Gotchas / operación

- La cookie `bs_session` es `SameSite=Lax`: front y API deben compartir sitio. En local, usar **el mismo hostname** (`localhost` con `localhost`, o `127.0.0.1` con `127.0.0.1`); mezclar hosts hace que el `/auth/session` devuelva 401 tras el callback.
- Redirect URI debe coincidir EXACTAMENTE con la registrada en LinkedIn:
  - local: `http://127.0.0.1:8000/auth/oauth/linkedin/callback` (o `http://localhost:8000/...` según el host que uses)
  - prod: `https://bilbostack-2027.bilbostack-2027-server.workers.dev/auth/oauth/linkedin/callback`
- `VITE_DATA_MODE`/`VITE_API_BASE_URL` se hornean en el build; para prod hay que construir con modo `api` apuntando al Worker.
- El `.env` local puede conservar vars de Google antiguas; el código ya no las usa.

## Pendiente

- Configurar en LinkedIn la redirect URI de prod y añadir secretos `LINKEDIN_CLIENT_ID/SECRET` en el Worker.
- Aplicar migración `004` en la BD de prod si no es la misma que la local.
- Build `VITE_DATA_MODE=api` + `wrangler deploy` desde `server/` y verificación end-to-end en prod.
- Confirmar si se quiere forzar selección de arquetipo en el primer login OAuth (hoy queda `multiclass`).

## Operación de datos (misma sesión)

- **Purga de usuarios en la BD Neon de `server/.env`** (a petición, confirmada por el usuario): eliminados todos los usuarios excepto `soleguia@gmail.com` (admin).
  - Eliminados (5): `josu.soleguia@inetum.com`, `integ-admin@example.com`, `integ-user@example.com`, `alberto.diez@inetum.com`, `mentecuadradablog@gmail.com`.
  - Cascada: `contacts`, `battles`, `user_inventory`, `user_missions`, `checkins` quedaron a 0. Quedan solo las filas del usuario conservado (8 sesiones, 1 `user_metrics`, 6 `metrics_history`, 1 `user_achievements`).
  - Salvaguarda: el script abortaba si el email a conservar no existía exactamente (1 fila).
  - Script temporal `server/scripts/tmp-purge-users-except.ts`, **borrado tras el uso** (no queda cambio en el repo).
  - Solo afecta a la BD de `DATABASE_URL` local; la BD de prod (si difiere) no se tocó.
- Gotcha PowerShell: `deno eval` dentro de comillas dobles interpola `$1` (parámetros SQL) a vacío y rompe la query. Solución: script temporal con template literals del driver Neon (`sql\`...\``) y `deno run`.
