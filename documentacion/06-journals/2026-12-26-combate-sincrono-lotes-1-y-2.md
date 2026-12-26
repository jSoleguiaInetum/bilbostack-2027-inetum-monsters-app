# 2026-12-26 — Combate síncrono: lotes 1 y 2 (backend Workers + Durable Objects)

## Contexto

Implementación del backend del **combate síncrono** (P1) según el plan cerrado el 25/12/2026:
`documentacion/04-plan-y-riesgos/plan-combate-sincrono-2026-12-25.md` (estado de ejecución en §13).
Decisiones de producto: aviso de reto por WebSocket al escanear el QR de un no contacto (sin push del SO), retado ocupado → «No es posible retar a [B]», retos cruzados fusionados en una sala, TTL de pendiente 90 s, «Combatir» desaparece tras contacto/combate, modo `local` simulado y síncrono solo en modo `api` detrás del flag `syncBattles` (apagado por defecto). Infraestructura: **Durable Objects SQLite + WebSocket hibernable** sobre el Worker existente, sin servicios nuevos ni push del sistema operativo.

**Sin deploy a producción ni push.** La migración `010_sync_battles.sql` y el flag `syncBattles` no están desplegados; la versión vigente en prod sigue siendo `1c63d10b`.

## Qué se hizo

### Lote 1 — Groundwork (commits `340b787`, `8de8e1b`, `5af86bb`, `b923c4e`, `e1e3ada`)

- Banco de preguntas compartido `shared/questions.json`, importado por App y server, con `server/src/lib/questions.test.ts`.
- Flag `syncBattles` en App y server (apagado por defecto); migración `server/migrations/010_sync_battles.sql` (`battle_rooms`, flag e índice `battles.sync_room_id`); limpieza de `battle_rooms` en `reset-user.ts` y `reset-all-users.ts`.
- Máquina pura de sala `server/src/lib/battle-room-machine.ts` (13 tests): estados `waiting → question → revealing → finished|cancelled`, reloj de 10 s por ronda, gracia de 5 s para arrancar, abandono mutuo > 60 s y cálculo de recompensas/aciertos por jugador.
- Decisión pura de retos en `server/src/lib/sync-battles-decision.ts` (6 tests) y `finalizeRoom` idempotente en `sync-battles.ts` con CAS `active → finished` + lote atómico (sin `addReward()`).
- Stub de tipos `server/src/durable/cloudflare-workers-stub.ts` y mapeo `cloudflare:workers` en `server/deno.json` para type-chequear los DO desde Deno.

### Lote 2 — Durable Objects, WS y endpoints (commits `376d1f1`, `f3fcfd5`)

- **`BattleRoom`** (`server/src/durable/battle-room.ts`): un único blob JSON en storage bajo `state`, WS hibernable, un solo alarm activo, endpoints internos `/init`, `/ws`, `/retry-finalize`, `/cancel`, y `finalizePromise` para evitar finalizaciones concurrentes. Lee `QR_SECRET` y `PUBLIC_APP_URL` desde `env` del constructor (un DO puede despertar sin pasar por `worker.ts`).
- **`UserInbox`** (`server/src/durable/user-inbox.ts`): buzón stateless de retos por usuario (`/deliver`, `/ws`) con auto-respuesta `ping`→`pong`.
- **Bindings** en `server/wrangler.jsonc` (`BATTLE_ROOMS`, `USER_INBOX`, migración `v1 new_sqlite_classes`) y exportación de ambas clases en `server/worker.ts`.
- **Endpoints HTTP** (`server/src/routes/sync-battles.ts`, montado en `app.ts`): `/battles/challenges`, `/accept`, `/decline`, `/cancel`, `/rooms/:roomId/finalize` y `/internal/battles/...` protegidos con HMAC. `activateRoom` común para aceptación y fusión de retos cruzados (`sync-battles.ts`).
- **Autenticación WS**: `worker.ts` valida el upgrade por cookie `bs_session` usando `getUserFromToken`/`getSessionTokenFromCookieHeader` (`session.ts`) y reenvía `x-bs-user` al DO; `platform-env.ts` da acceso a bindings al adapter Hono.
- **Seguridad**: HMAC interno `x-bs-internal: hex(hmac_sha256(QR_SECRET, 'battle-room:' + roomId))` (`internal-hmac.ts`); las vistas WS (`sync-battles-ws.ts`) nunca exponen `correctIndex`.
- **Tests**: `sync-battles-ws.test.ts` (5/5 unit), `sync-battles.integration.test.ts` (1/1 contra Neon: retos, ocupado, fusión, HMAC y `finalizeRoom` idempotente) y fixture de flags actualizado en `flow.integration.test.ts` (`syncBattles: false`).
- **Smoke real** (`server/scripts/sync-smoke.ts`): dos usuarios registrados, buzones WS conectados, reto entregado por WS, aceptación, 3 rondas por WS (reloj y tiempos medidos en servidor), finalización vía HMAC y comprobación en Neon de sala `finished`, 2 filas en `battles` y 2 contactos espejo.

## Verificación

| Comprobación | Resultado |
|---|---|
| `deno task check` | OK (incluye `worker.ts` y `scripts/sync-smoke.ts`) |
| `deno task test` | 72 passed · 6 ignored |
| `deno task test:integration` (Neon local, migración `010` aplicada) | 78 passed |
| `npx wrangler deploy --dry-run` | OK (bindings DO + assets SPA) |
| `scripts/sync-smoke.ts` contra `wrangler dev` + Neon | **Smoke OK** |

Notas de ejecución del smoke: `wrangler dev` necesita `App/dist` construido; `server/.dev.vars` define `PUBLIC_APP_URL=http://127.0.0.1:8787` para que el DO llame al mismo origen (las `vars` de `wrangler.jsonc` apuntan a prod). `SMOKE_DEBUG=1` imprime los eventos WS recibidos.

## Desviaciones y decisiones técnicas

- `decideChallenge` se aisló en `sync-battles-decision.ts` para poder testear sin cargar `db.ts`/Neon; `sync-battles.ts` lo reexporta.
- `battle_rooms.status` no incluye `revealing`: ese estado existe solo en `RoomState` del DO; la CAS y la expiración perezosa operan sobre `status = 'active'`.
- En `metrics_history`, `battle_win`/`battle_loss`/`battle_draw` llevan `archetype = null` (paridad con `addReward`); `question_correct` lleva el arquetipo de la pregunta.
- El HMAC interno reutiliza `QR_SECRET` (sin secretos nuevos) y se firma por `roomId`, de modo que un `finalize` solo es aceptado para la sala correspondiente.
- El buzón `UserInbox` no persiste estado: los retos pendientes viven en `battle_rooms` con TTL de 90 s y se entregan por WS al iniciar sesión/abrir el buzón (`pending`).

## Pendiente

- **Lote 3 (App):** puerto/adaptador `api` para retos y sala, buzón WS, notificación de reto en el escáner, sala de combate síncrono detrás del flag `syncBattles` (modo `local` intacto).
- **Lote 4:** aplicar migración `010` en prod, deploy del Worker, validación en dos dispositivos y cierre de documentación.
- Globales aparte: R-05 (k6 combates simultáneos), viewport Android post-LinkedIn sin resolver, OG HTML end-to-end, nota R-09, prueba de carga con la URL nueva y ensayo general + runbook (Fase 4).

## Commits (rama `backend-w-deno-deploy-neon`, sin push)

- `340b787` docs: plan de combate síncrono y TODO enlazado
- `8de8e1b` feat: groundwork (preguntas compartidas, flag, migración `010`, máquina de sala, stub DO)
- `5af86bb` feat(server): reglas de decisión, tests y `finalizeRoom` idempotente
- `b923c4e` docs: progreso del lote 1
- `e1e3ada` docs: alinear plan con el lote 1
- `376d1f1` feat(server): Durable Objects, WS y endpoints del combate síncrono
- `f3fcfd5` docs: registrar lote 2 y estado de cierre en TODO y plan
