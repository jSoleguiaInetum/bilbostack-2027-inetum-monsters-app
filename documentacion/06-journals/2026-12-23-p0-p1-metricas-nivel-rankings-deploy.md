# 2026-12-23 — P0 y P1 de los cambios de producto: métricas por arquetipo, nivel, rankings y deploy

## Contexto

Sesión de implementación de los bloques **P0** y **P1** acordados en la reunión del 23/12/2026 (`2026-12-23-reunion-cambios-de-producto.md`). Ambos con plan autocontenido, ejecutados, desplegados y verificados en producción el mismo día.

- Plan P0: `documentacion/04-plan-y-riesgos/plan-p0-metricas-2026-12-23.md` (estado de ejecución en §11).
- Plan P1: `documentacion/04-plan-y-riesgos/plan-p1-cambios-2026-12-23.md` (estado de ejecución en §11).

## Qué se hizo

### P0 — Modelo de métricas por arquetipo + reset (commits `310f441`, `06082ad`, `97ef436`)

- `PlayerMetrics` con `expertiseByArchetype` (8 claves siempre presentes) y `expertise` total **derivado**; `MetricsEntry.archetype` opcional. `localStorage` viejo se normaliza al leer (desglose a 0, `auraTech` conservado).
- BD (Neon): migración `007` — 8 columnas `expertise_<arquetipo>`, `expertise` recreada como columna **generada** (`STORED`), índices por arquetipo y `metrics_history.archetype` con CHECK.
- Server resuelve el arquetipo del usuario desde `users` (fuente autoritativa); `addReward` acepta `expertiseArchetype` (preparado para P1).
- Reset de datos: nuevo script permanente `deno task reset-all-users --yes` y `reset-user.ts` corregido para la columna generada.

### P1 — Cambios acordados (commits `3a09e0a`, `9c98c6a`, `ccb5544`)

**Juego**
- **Combate:** 3 preguntas (2 del arquetipo propio — `multiclass` usa el banco universal — y 1 de otro arquetipo aleatorio distinto, también con rival del mismo arquetipo). Acierto → `+1` expertise al **arquetipo de la pregunta**; fallo sin recompensa (`question_wrong` eliminado). Recompensa final solo Aura Tech: **+5 victoria / +3 empate / +1 derrota**. Límite 1 combate por par y dirección intacto.
- **Nivel:** `1 + floor((expertise + 2·victorias + 3·logros) / 10)`, derivado y sin persistencia (`lib/level.ts` en App y server). Visible en Home, tarjeta compartible, ficha (`GET /users/:id` devuelve `level`) y rankings (`RankingEntry.level`).
- **Tiempos y desempate:** migración `008` (`battles.player_total_time_ms`/`player_round_count`, calculados en `POST /battles` desde `rounds`). Desempate multinivel en los rankings (misma semántica en local y server): score → tiempo total → tiempo medio → tiempos concretos → nombre; sin tiempos = final del empate.
- **Evolución:** umbrales **0/20/60/120 revisados y mantenidos** (decisión de la sesión).

**UI**
- **Home** rediseñada a 3 contenedores: Monstruo (imagen, nombre, `Tipo: fullSpecies`, rareza, `Evo X/3`, `Nv. N`, barra de progreso) · Expertise (total + Aura Tech + nivel + desglose de los 8 arquetipos con el propio destacado) · Accesos (Logros con nº conseguidos + Tarjeta compartible). Los bloques antiguos (Contactos/Historial/Inventario/Misiones) salen de la Home y siguen accesibles por URL.
- **Nav inferior de 4 pestañas:** Monstruo, Escanear, QR, Logros (Contactos y Rankings fuera del nav, accesibles por URL).
- **Tarjeta compartible:** 3 columnas (NIVEL · EXPERTISE · AURA TECH) + rejilla 2×4 con el expertise por arquetipo; el texto compartido incluye `Nv. X`.
- **Rankings de 11 categorías** en `/rankings`, `/dashboard` y `/dashboard-public-results`: `expertise` (total), `expertise_<arquetipo>` ×8, `wins`, `aura` (sin `contacts`). Etiquetas cortas y pestañas desplazables en móvil.
- **Pantalla de evento** (`/dashboard-public-results`): carrusel con **deslizamiento suave a la izquierda** (pista `translateX` + slide clon para el bucle, respaldo por `setTimeout` del `transitionend`, `prefers-reduced-motion`), y **QR real que codifica la URL de la app** (`window.location.origin`) en el hueco antes reservado (decisión de la sesión).
- **13 flags de «Pantalla del evento»** agrupados en `/admin/flags` (migración `009`: `resultsRankings` sustituido por 11 flags de panel que heredan su valor; junto a `resultsMonsters` y `resultsQr`). Cada panel se apaga por separado; el overview solo se pide si hay algún panel activo.

## Deploys y migraciones (ventana de mantenimiento, 23/12/2026)

1. `cd server && deno task db:migrate` → `007` (P0) y después `008` + `009` (P1), cada una seguida de build+deploy inmediato del Worker (un solo Worker sirve API+SPA):
   ```powershell
   cd App
   $env:VITE_DATA_MODE='api'
   $env:VITE_API_BASE_URL='https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev'
   npm run build
   cd ..\server
   npx wrangler deploy
   ```
2. Versiones: P0 (post-`007`) y **P1 `1c63d10b`** (post-`008`+`009`, la vigente).
3. Verificación en prod: `/health`, `/feature-flags` (15 claves), `/rankings?category=expertise_qa` (200 con `level`; `contacts` → 400), `/dashboard/public` (11 rankings), smoke completo (registro → init → `question_correct` con `expertiseArchetype: 'ux'` → +1 a UX; `battle_win` → +5 aura; `GET /users/:id` con `level`; `POST /battles` con tiempos → 204 y ranking de victorias actualizado).
4. Limpieza tras las suites: `purge-test-users --yes`, borrado del usuario de smoke y `deno task reset-all-users --yes`. Estado final: 13 usuarios (roles intactos), todo a 0, 12 logros seed, 0 QRs, 0 sesiones, flags por defecto.

## Verificación

| Suite | Resultado |
|---|---|
| `npm run lint` + `tsc` (app y e2e) | OK |
| Vitest App | 222 passed · 14 skipped |
| Playwright funcional (`pw-public/battle/participant/admin`) iphone-14 | 88 passed |
| Playwright matriz visual (6 perfiles) | 132/132 |
| `deno task check` / `deno task test` / `deno task test:integration` | OK / 45 unit / 50 passed |
| Integración App contra prod (`INTEGRATION_API_URL`) | 14/14 (ritual: registro + `promote-admin integ-admin@example.com` → suite → `purge-test-users`) |
| `npm run e2e:journey` (recorrido con capturas) | 1 passed; capturas regeneradas con la nueva UI |

## Desviaciones y decisiones de la sesión

- **QR del evento:** contenido cerrado por el usuario: enlace a la URL de la app (no logro/objeto). Se elimina la tarea «contenido por definir».
- **Nivel en la ficha:** `GET /users/:id` público devuelve `level` (evita pedir rutas self-or-admin del otro usuario); en local se calcula con repositorios como fallback.
- **`selectBattleQuestions`** mantiene `_opponentArchetype` opcional por compatibilidad, pero el rival ya no influye en las preguntas.
- **Pantalla final del combate** muestra `+{aciertos}` como Expertise (1 por acierto) y `+{aura}` de la recompensa.
- **E2E:** `pw-helpers` construye el mapa de respuestas correctas desde `QUESTIONS` (exportado de `lib/questions.ts`) para cubrir la tercera pregunta de cualquier arquetipo. `journey.spec.ts` pierde la captura del panel «Historial» de la Home (el bloque ya no existe).

## Pendiente que queda de esta sesión

- **Combate síncrono** (P1 aparte): diseño preliminar en `plan-p1-cambios-2026-12-23.md` §8 (Durable Objects + WebSocket vs polling HTTP); pendiente de decisión de alcance.
- Viewport Android post-LinkedIn (heredado, sin resolver), R-05 (k6), OG HTML end-to-end, nota R-09, prueba de carga con la URL nueva, validación física del P1 y ensayo general + runbook (Fase 4).

## Commits (rama `backend-w-deno-deploy-neon`, pusheados)

- `310f441` feat(app): per-archetype expertise model
- `06082ad` feat(server): per-archetype expertise model with generated total
- `97ef436` docs: add p0 metrics plan and update todo
- `3a09e0a` feat(app): P1 battle rules, level, 11 rankings, home and share card
- `9c98c6a` feat(server): P1 battle times, archetype rankings, level and event flags
- `ccb5544` docs: add p1 plan and update todo
