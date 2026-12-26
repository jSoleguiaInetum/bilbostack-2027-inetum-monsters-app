# 2026-12-26 — Combate síncrono: lotes 3 y 4 (App, deploy y validación)

## Contexto

Cierre del **combate síncrono** (P1) siguiendo `documentacion/04-plan-y-riesgos/plan-combate-sincrono-2026-12-25.md`: tras los lotes 1–2 (backend Workers + Durable Objects, journal `2026-12-26-combate-sincrono-lotes-1-y-2.md`), se implementan el lote 3 (App) y el lote 4 (deploy, smoke, validación y documentación) con autorización explícita para desplegar. Sin push.

## Qué se hizo

### Ajuste mínimo de servidor (§14.0)

- `server/src/lib/sync-battles-ws.ts`: `stateViewFor` expone `opponent.id` y `finalized` en `StateView`; test actualizado. Commit `c7a3548`.
- Motivo: la sala necesita el id del rival para resolver su monstruo y `finalized` para saber si un snapshot `finished` ya está guardado.

### Lote 3 — App

**Capa de datos (`df791b2`):**

- `DataError`: códigos `OPPONENT_BUSY`, `ALREADY_FOUGHT`, `YOU_ARE_BUSY`, `ROOM_EXPIRED`, `NOT_YOUR_CHALLENGE`, `NOT_SUPPORTED` y `serverCode` opcional; `http-client` conserva `code` del JSON de error sin cambiar el mapeo por status (`CONFLICT` etc.).
- Puerto `SyncBattlesRepository` (`ports/sync-battles-repository.ts`) con tipos de reto, sala, final y handlers WS; `getChallenge` para la pantalla de espera; callbacks `onOpen`/`onClose`/`onServerNow`.
- `buildWsUrl` (`api/ws-url.ts`): deriva `ws/wss` de `VITE_API_BASE_URL` y, si está vacío, del origen actual.
- Adaptador `api` (`api/sync-battles-repository.ts`): HTTP con `HttpClient` + traducción de `serverCode` a `DataError`; WS de buzón y sala con ping de 25 s, ignorando `pong`/mensajes no JSON; sin reconexión en el adaptador.
- Stub `local` con `NOT_SUPPORTED` (la UI nunca lo usa en local); `Repositories.syncBattles` en ambos modos.
- Tests: `ws-url.test.ts`, `sync-battles-repository.test.ts` (HTTP + `FakeWebSocket`) y `data/index.test.ts`.

**Provider global y modales (`c5db8e4`):**

- `SyncBattlesProvider` (`lib/SyncBattlesProvider.tsx`): única conexión del buzón, activa solo con `DATA_MODE === 'api' && !flagsLoading && syncBattles && user`; reconexión con backoff (1/2/4/5 s), reconexión al volver a visible, cola de retos (`pending` reemplaza, `challenge` añade), `activeRoomId`, `clockOffset`, `subscribe` para eventos, `acceptChallenge` (acepta y navega a `/battle/sync/:roomId`; quita de la cola si caducó/no existe) y `declineChallenge` optimista.
- `ChallengeModal` (dlg accesible, cuenta atrás con `expiresAt - (Date.now() + clockOffset)`, Aceptar/Rechazar, errores inline, se oculta en la sala) y `ActiveRoomBanner` («¡Combate iniciado!» + Entrar/cerrar). Se renderizan dentro del provider.
- Tests: `SyncBattlesProvider.test.tsx` (12 casos).

**Regla del botón (`495c150`):**

- `UserCardPage`: `relationshipLoaded` evita el flash de botones; «Combatir» solo si payload escaneado, no contacto, no combatido y no es uno mismo; «Añadir contacto» solo si no es contacto; estados «✅ Ya es tu contacto» / «✅ Ya es tu contacto · ⚔️ Ya combatiste»; `handleCombat` usa el reto síncrono si `DATA_MODE === 'api' && syncBattles` (navega a espera o sala directa) y errores inline (`OPPONENT_BUSY` → «No es posible retar a {nombre}», `ALREADY_FOUGHT`, `YOU_ARE_BUSY`, `NOT_FOUND`, `VALIDATION`); si no, navega al combate simulado como antes.
- Tests: `UserCardPage.test.tsx` (10 casos).

**Páginas y rutas (`3cc23f4`, `c573f57`):**

- `ChallengeWaitingPage` (`/battle/waiting/:roomId`): fases `waiting`/`declined`/`expired`, cuenta atrás con `clockOffset`, eventos del buzón, `getChallenge` una vez si no hay `expiresAt`, cancelación automática al vencer (una sola vez, no llama a `decline`) y botón Cancelar reto.
- `SyncBattlePage` (`/battle/sync/:roomId`): conexión WS con reconexión (hasta 3 intentos y backoff), reloj con `serverNow`, fases `waiting/question/result/final/cancelled`, snapshot `state` para recarga/reconexión, resaltado solo de la opción elegida (nunca se revela la correcta no elegida), `finalize` una sola vez si el final llega sin guardar, `refreshMetrics` una sola vez al recibir `finalized: true`, aviso de `FINALIZE_FAILED`.
- `SyncBattlesGuard`: en modo local redirige a `/`; en `api` aplica `FeatureFlagRoute flag="syncBattles"`. Rutas lazy protegidas sin `Layout` en `App.tsx`, con `SyncBattlesProvider` dentro de `MetricsProvider`.
- Tests: `ChallengeWaitingPage.test.tsx` (10) y `SyncBattlePage.test.tsx` (11).
- Fix necesario para E2E: `questions.ts` importa `shared/questions.json` con `with { type: 'json' }` (`bd3b536`) para que Playwright/Node puedan cargar `pw-helpers.ts`.

**E2E (`5780e5b`):**

- `pw-participant.spec.ts`: aserciones de «Combatir» tras añadir contacto pasan a `toHaveCount(0)` (3 sitios). `journey.spec.ts`: la ficha sin conectar se navega con payload de persona, tras añadir contacto no hay «Combatir» y el combate del recorrido usa otro usuario (`e2e-user-007`, Alan Kay) con payload.

### Lote 4 — deploy y validación

- **Pre-flight:** App lint/tsc/tests OK, server check/unit/integración OK; BD con flag `syncBattles=false`, 0 usuarios `@example.com`, 0 salas; `deno task db:migrate` → «Base de datos al día» (migración `010` ya aplicada en la BD de `server/.env`).
- **Build y deploy:** `VITE_DATA_MODE=api`, `VITE_API_BASE_URL=https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev`, `npm run build` (bundle `index-D6W9DRLz.js`); `npx wrangler deploy` desde `server/` → **versión `cef11765-d996-4627-8249-b7740e7fd5c5`**, bindings `BATTLE_ROOMS`/`USER_INBOX` y 28 assets nuevos. Verificado `/health` 200, `/feature-flags` 16 flags con `syncBattles:false` inicialmente y la SPA sirviendo el bundle nuevo.
- **Smoke real contra prod** (`scripts/sync-smoke.ts`): flag encendido temporalmente, dos usuarios `smoke-*`, dos buzones WS, reto → aceptar → 3 rondas → finalize HMAC → **`Smoke OK: sala finished, 2 battles, 2 contactos`**; flag restaurado y usuarios borrados.
- **Regresión API contra prod:** suite `api-repositories.integration.test.ts` **14/14** tras registrar y promocionar `integ-admin@example.com`; limpieza con `deno task purge-test-users --yes`.
- **Validación funcional con dos sesiones reales** (dos contextos Chromium contra la URL de prod, flag activo, script temporal no commiteado): registro de A y B → A navega a la ficha de B con payload de escaneo → «Combatir» → A en `/battle/waiting/:roomId`; B recibe el modal por WebSocket → Aceptar → ambos en `/battle/sync/:roomId` → 3 rondas respondidas por ambos → resultado final coherente en ambos (se observaron victoria/derrota y empate en ejecuciones distintas) → «Combatir» desaparece en ambas fichas con «Ya es tu contacto»; con un tercer usuario C, rechazo visible en A («{nombre} ha rechazado el combate»). Sin errores de página; únicos errores de consola: `401` preexistentes de `GET /users/:id/metrics` al abrir la ficha de otro usuario (restricción self/admin del backend, capturada por `UserCardPage`).
- **Estado final:** flag `syncBattles` **activado** en prod (interruptor de emergencia en `/admin/flags`); BD limpia (0 usuarios `@example.com`, 0 salas, 0 combates síncronos, 0 contactos de prueba). No se ejecutó `reset-all-users`. Sin push.

## Verificación

| Comprobación | Resultado |
|---|---|
| App `npm run lint` | OK |
| App `tsc` app + e2e | OK |
| App Vitest (`npm test`) | 276 passed · 14 skipped |
| Playwright `--project=iphone-14` | 88 passed |
| Playwright `e2e:journey` | 1 passed |
| Server `deno task check` | OK |
| Server `deno task test` | 72 passed · 6 ignored |
| Server `deno task test:integration` | 78 passed |
| `wrangler deploy` (prod) | OK — versión `cef11765-d996-4627-8249-b7740e7fd5c5` |
| `scripts/sync-smoke.ts` contra prod | Smoke OK |
| Integración App contra prod | 14/14 |
| Validación dos sesiones reales contra prod | Flujo completo + rechazo OK |

## Desviaciones y notas técnicas

- `SyncBattlesProvider.declineChallenge` devuelve `Promise<void>` (contrato) y absorbe errores del rechazo optimista.
- `SyncBattlePage` muestra la pantalla de espera solo con `phase === 'waiting'` (no con `connection === 'connecting' && !view`), para no tapar fases ya iniciadas si el flag `onOpen` no se dispara en tests o en reconexiones raras.
- La opción correcta no elegida nunca se marca en `round_result` porque el servidor no envía `correctIndex`; si el resultado se reconstruye desde un snapshot `revealing`, no se marca ninguna opción (`resultFromState`).
- El `401` de `/users/:id/metrics` al abrir la ficha de otro usuario es comportamiento preexistente del backend (`requireSelfOrAdmin`), no del combate síncrono; se captura y la ficha muestra el nivel calculado con los datos disponibles.
- `shared/questions.json` necesita `with { type: 'json' }` para que Playwright cargue `e2e/pw-helpers.ts` con Node 24.
- El flag `syncBattles` queda encendido en prod; si se detecta cualquier incidencia, apagarlo desde `/admin/flags` devuelve al instante el combate simulado sin deploy.

## Pendiente

- Validación física en dos móviles reales: recarga en mitad de ronda, modo avión 5 s, abandono mutuo >60 s, flag apagado en caliente. (El flujo completo y el rechazo ya se validaron con dos contextos reales contra prod.)
- R-05 (k6 de combates simultáneos), ensayo general + runbook + content freeze (Fase 4), validación física P1/OG, viewport Android post-LinkedIn, nota R-09, prueba de carga con la URL nueva.
- `git push` pendiente de autorización (rama `backend-w-deno-deploy-neon`).

## Commits (rama `backend-w-deno-deploy-neon`, sin push)

- `e5a677c` docs: detail sync battle lotes 3 and 4 implementation guide
- `c7a3548` feat(server): expose opponent id and finalized flag in sync battle state view
- `df791b2` feat(app): sync battle data layer
- `c5db8e4` feat(app): challenge inbox modal and active room banner
- `495c150` feat(app): apply combat button rule and inline challenge errors
- `3cc23f4` feat(app): challenge waiting page
- `c573f57` feat(app): sync battle room page and routes
- `bd3b536` fix(app): use json import attribute so Playwright can load question bank
- `5780e5b` test(e2e): align remaining combat button assertion
