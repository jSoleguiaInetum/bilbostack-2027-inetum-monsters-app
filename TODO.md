# TODO — BilboStack 2027 Monsters App

> To-do viva del proyecto. Fuente operativa de verdad.
> **Uso (obligatorio):** leer al inicio de sesión; actualizar en el mismo cambio cuando se complete, agregue, bloquee o descarte una tarea; revisar al cerrar la sesión.

## Convenciones

- `[ ]` pendiente · `[x]` hecho · `[!]` bloqueado / decisión pendiente · `[?]` por confirmar
- Prioridad: `P0` crítico · `P1` importante · `P2` mejora
- Mantener este archivo corto: si una tarea completada ya no aporta contexto, moverla al histórico colapsado.

## Ahora (próximo foco)

- [ ] `P0` Ensayo general (Fase 4) — historias 29-30
  - [ ] 3 dispositivos reales (Android Chrome, iPhone Safari, gama media con datos móviles)
  - [ ] Flujo completo: registro → QR → escaneo → contacto → combate → logro → check-in → compartir
  - [ ] Modo incógnito y pérdida de red
  - [ ] Medir TTFMP y tiempo de carga (3G) y documentar
- [ ] `P0` Runbook del evento (historia 31) + congelación de contenido
  - [ ] Congelar catálogo de logros y umbrales tras el ensayo
  - [ ] Runbook: cómo activar/desactivar inventario y misiones (feature flags), resetear datos demo, soporte in-situ
  - [ ] Checklist previo y plan B

## Siguiente

- [ ] `P0` Validar adaptadores `api` contra el backend real (en cuanto exista) — suite de integración `App/src/data/api/api-repositories.integration.test.ts` (`INTEGRATION_API_URL=...`, 12 tests) lista
- [ ] `P0` ~~Decidir/implementar contrato de sesión para modo `api`~~ (cookie `credentials: 'include'`, ya en server)
- [ ] `P1` OAuth LinkedIn (código listo en server+frontend, solo LinkedIn): configurar `LINKEDIN_CLIENT_ID/SECRET` + redirect URI, aplicar migración `004` en prod si falta, redeploy y validar flujo real
- [ ] `P1` R-05: prueba de carga de combates simultáneos (k6) — mín. 10 pares concurrentes (la carga del front estático ya está hecha)
- [ ] `P1` Validar QR firmado end-to-end en modo `api` (crear QR en `/admin`, escanear y resolver vía `POST /qr/resolve`)
- [ ] `P1` Validar OG dinámico end-to-end en modo `api` desplegado (`/share/:id` + `/share/:id/image`) y revisar preview en LinkedIn/X
- [ ] `P1` Borrador de nota de privacidad (R-09, sin calendario fijo aún)
- [ ] `P2` Desplegar frontend+API en el Worker de Cloudflare y repetir la prueba de carga con `--url https://bilbostack-2027.bilbostack-2027-server.workers.dev` (R-01/R-02/R-03 ya verificados en deploy 9/12/2026; suite integración 13/13 contra esa URL)
- [ ] `P2` Definir y ejecutar `npm run test:e2e` de humo (cuando aplique)

## Estado verificado (sesión 2026-12-15)

- Base: `bc26e6e` (rediseño completo) en `origin/backend-w-deno-deploy-neon`; esta sesión añade OAuth (solo LinkedIn) sin commitear.
- `npm run lint` (App) OK. `npx tsc -p tsconfig.app.json --noEmit` (App) OK. `npm test` (App) OK: 30 files / 166 passed / 13 skipped.
- `deno task check` (server) OK. `deno task test` (server) OK: 39 passed / 4 ignored (integración sin BD).
- Migración `004_oauth_password_nullable.sql` aplicada en la BD Neon configurada en `server/.env` local.
- Flujo LinkedIn verificado en local (modo `api`): `/start` → LinkedIn → `/callback` 302 → sesión creada. Ajuste necesario: usar el mismo hostname (`localhost`) en front y `VITE_API_BASE_URL` para que la cookie `SameSite=Lax` se envíe.
- E2E no re-ejecutado en esta sesión.
- BD Neon local depurada (operación puntual, sin cambios en el repo): eliminados todos los usuarios salvo `soleguia@gmail.com` (admin); contactos, combates, inventario, misiones y check-ins a 0 por cascada. No afecta a la BD de prod si difiere.
- Pendiente fuera de código: configurar redirect URI de prod en LinkedIn, secretos `LINKEDIN_*` en Worker, aplicar migración `004` en BD de prod si difiere, build `VITE_DATA_MODE=api` y redeploy.

## Decisiones / bloqueos

- [x] Backend real: Cloudflare Workers (Hono) + PostgreSQL en Neon (migrado desde Deno Deploy). `server/` desplegado y verificado en `https://bilbostack-2027.bilbostack-2027-server.workers.dev` (9/12/2026).
- [x] ~~Contrato de sesión en modo `api`~~ — cookie `credentials: 'include'` (implementada en server).
- [x] ~~Firma/versionado de payload QR y `POST /qr/resolve`~~ — HMAC v2 con `QR_SECRET`, lectura retrocompatible de v1 y validación de persona en BD.
- [!] OAuth: **solo LinkedIn** (Google eliminado a petición). Código listo (redirect/start+callback, state firmado HMAC, linking por email, creación de usuario sin contraseña). Falta config prod (redirect URI + secretos Worker) y redeploy.
- [?] Alcance exacto del "ensayo general" del 17 feb (si se hará o se sustituye por pruebas internas).
- [?] Decisión inventario/objetos: ¿se activa para el día del evento o se deja apagado? (flag ya existe).

<details>
<summary>Histórico (completado)</summary>

- [x] Fase 0 — base React + Vite + Tailwind v4 + SNES.CSS + router + PWA mínima + assets 152 SVG.
- [x] Fase 1 — auth mock, criatura determinista (7 capas), QR personal, escáner, card de usuario.
- [x] Fase 2 — métricas, evolución 4 estadios, combates, contactos, 12 logros, check-in charlas, seed/dev.
- [x] Fase 3 — rankings (4 categorías + `/rankings`), dashboard público (`/dashboard`), roles admin, dashboard privado (`/admin` con feature flags), inventario (`/inventory` + flag), misiones base (flag), tarjetas compartibles PNG (canvas + share), Home real y navegación 1 tap.
- [x] Fase 3.5 — backend-agnostic: `src/data/` (ports/local/api), providers consumen repos, `VITE_DATA_MODE`, adaptadores `api` + tests.
- [x] Hardening de sesión 2026-05-08: limpieza `localStorage` legacy, README/AGENTS alineados, `MetricsContext` muerto eliminado, 404 (`NotFoundPage`), ErrorBoundary, skip link, `html lang="es"`, modal accesible, `useMemo` MonsterCard, `loading="lazy"`, a11y SVG/combate/avatar, rutas unknown → 404.
- [x] Normalización de roles `participant|admin` (tipos, puertos, local/api, guards, tests).
- [x] CRUD admin: logros (incluye `objectId` de recompensa) + objetos + QRs por tipo (admin/persistencia, `QrRepository`, formularios, tests). `/qr-info` tipado.
- [x] Backend (Fase 3 base, `server/`): Hono+Deno+Neon, migraciones, auth/usuarios/rate limit, métricas/contactos/combates/check-ins/rankings, logros+objetos+inventario+misiones (contexto server-side), dashboards/feature flags/QRs admin/`POST /qr/resolve`, OG share `/share/:userId`, suite de integración API (`INTEGRATION_API_URL`) pasando.
- [x] PWA endurecida: manifest completo, iconos 192/512/maskable/apple-touch, SW `public/sw.js` (network-first navegaciones + offline, cache-first assets, SWR fonts) registrado solo en prod, `offline.html`, meta iOS.
- [x] Firma QR v2 HMAC + validación persona v1 contra BD en `/qr/resolve`; tests de firma.
- [x] OG dinámicos en server (`/share/:userId` + `/share/:userId/image`) con resvg-wasm/fuente embebida; share apunta a OG en modo api.
- [x] Prueba de carga frontend estático (k6, 2026-12-04): 200 VUs/2 min, p95 7.74 ms, 0% fallos (R-01/R-02). Scripts `App/loadtest/`.
- [x] Migración deploy a Cloudflare Workers (Deno Deploy cierra abr 2027): `worker.ts` + `wrangler.jsonc` (assets SPA + API mismo dominio, cookie Lax), wasm precompilado, `platform-env` portable. Validado local con wrangler.
- [x] Suite integración API 13/13 contra deploy real (2026-12-09) + k6 200 VUs 0% errores (R-02 p95 ~150 ms, R-03 escrituras p95 ~483 ms < 800 ms) sobre `https://bilbostack-2027.bilbostack-2027-server.workers.dev`. PBKDF2 100k (límite Workers) y assets OG vía binding `ASSETS` (fix 1042).
- [x] Documentación/journals de fases 1-2 y deploy Workers; `promote-admin` y seed de charlas/idempotencia.
- [x] E2E visual Playwright: 90 tests (15 páginas × 6 perfiles iPhone SE/14, Galaxy A, iPad; Chromium+WebKit) sin overflow/errores consola. Capturas en `App/e2e/screenshots/` (gitignored). Fix: `min-w-0 w-full` en selects de AdminQrs.
- [x] Recorrido E2E completo con capturas iPhone 14 (55 pantallas) en `documentacion/app-full-journey/` (gitignored), manifiesto/galería/README. Spec `App/e2e/journey.spec.ts`.
- [x] Datos demo ensayo: `/dev-seed` (+6 contactos, +2 combates, charla, logros) y `/rehearsal` (guía 29-30 + reset + feedback en `localStorage`, flag `VITE_ENABLE_REHEARSAL_TOOLS`, solo local).
- [x] Rediseño visual alineado a marca BilboStack (Home-first, nav 5 tabs, header palabra+asterisco, tokens `#E20074/#F5F340`, botones 3D). Commits `a522c8f` + `bc26e6e`.
- [x] OAuth LinkedIn (solo LinkedIn): start/callback con state HMAC, linking por email, creación de usuario sin contraseña (`004_oauth_password_nullable.sql` aplicada en Neon local), botón en login/registro (redirect en modo api), init de métricas en primer login OAuth, tests server+app verdes. Verificado en local (cookie same-site requiere mismo hostname front/API).

</details>
