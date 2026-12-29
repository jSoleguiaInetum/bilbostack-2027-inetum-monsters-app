# TODO — BilboStack 2027 Monsters App

> To-do viva del proyecto. Fuente operativa de verdad.
> **Uso (obligatorio):** leer al inicio de sesión; actualizar en el mismo cambio cuando se complete, agregue, bloquee o descarte una tarea; revisar al cerrar la sesión.

## Convenciones

- `[ ]` pendiente · `[x]` hecho · `[!]` bloqueado / decisión pendiente · `[?]` por confirmar
- Prioridad: `P0` crítico · `P1` importante · `P2` mejora
- Mantener este archivo corto: si una tarea completada ya no aporta contexto, moverla al histórico colapsado.

## Ahora (próximo foco)

- [ ] `P0` Ensayo general (Fase 4) — historias 29-30 · **guía paso a paso: `documentacion/04-plan-y-riesgos/guia-ensayo-general.md`**; checklist: `documentacion/04-plan-y-riesgos/pruebas-con-usuarios.html`
  - [x] Guía completa de preparación, ejecución (bloques A–F), combate síncrono en dos móviles, acta, go/no-go y content freeze
  - [ ] 3 dispositivos reales (Android Chrome, iPhone Safari, gama media con datos móviles)
  - [ ] Flujo completo: registro → QR → escaneo → contacto → combate → logro → check-in → compartir
  - [ ] Modo incógnito y pérdida de red
  - [ ] Medir TTFMP y tiempo de carga (3G) y documentar
- [ ] `P0` Runbook del evento (historia 31) + congelación de contenido
  - [x] Runbook actualizado (`runbook-dia-del-evento.md`): flags `syncBattles`/inventario/misiones, reset de datos demo, QR v2, plan B y aviso de que `/rehearsal` solo funciona en modo `local`
  - [ ] Congelar catálogo de logros y umbrales tras el ensayo
  - [ ] Checklist previo y plan B (en la guía del ensayo; validar en campo)

## Ajustes UI de pruebas (2026-12-29)

- [x] `P2` FIX — Home › 3er contenedor (Accesos): reemplazar el botón «Logros» por «Contactos» (icono 🤝, enlace a `/contacts`). Tests unitarios y E2E actualizados; **desplegado el 29/12/2026** (versión `c24a9e5d-ae7d-4481-b5fb-c84906e76334`, bundle `index-DgzxeAGK.js`).
- [x] `P2` FIX — Home › Monstruo/Evolución: quitar «Evo n/3» junto al tipo (dejar solo «Nv. N»); añadir nodo **EVO 0** al stepper (EVO 0–3) para marcar la evolución actual; quitar el texto «Siguiente: Evolución n» (se mantiene el contador `(total/requisito)` bajo la barra). Tests unitarios y E2E actualizados; **desplegado el 29/12/2026** (versión `c24a9e5d-ae7d-4481-b5fb-c84906e76334`, bundle `index-DgzxeAGK.js`).
- [x] `P2` FIX — Home › stepper de evolución: la siguiente evolución ya no se marca en rosa (queda gris como las posteriores); se marca en rosa la **evolución actual** (las anteriores completadas siguen en amarillo). Test unitario actualizado; **desplegado el 29/12/2026** (versión `5dc5378e-ab6d-430c-a501-e6a89a65a24e`, bundle `index-DtkBuUoC.js`).
- [x] `P2` FIX — Home › 2º contenedor: dejar solo «Expertise» (sin «total») y colocar las etiquetas «Expertise» y «Aura Tech» encima de sus números. Tests unitarios/E2E actualizados; **desplegado el 29/12/2026** (versión `5dc5378e-ab6d-430c-a501-e6a89a65a24e`, bundle `index-DtkBuUoC.js`).
- [x] `P2` FIX — Contactos: quitar la fecha de conexión de cada fila (se mantiene el icono de origen). Ficha de contacto (`/user/:id`) rediseñada como la de usuario: cabecera con nombre + arquetipo (etiqueta «Contacto» o «QR escaneado»), panel «Monstruo» con rareza, Nv. y stepper de evolución, panel «Expertise» con totales y reparto por arquetipo, y acciones de contacto/combate. Tests unitario/E2E actualizados; **desplegado el 29/12/2026** (versión `a0dc08a1-cdf6-4d1a-a6fe-7787182c98c6`, bundle `index-WTH6PjDg.js`).
- [x] `P2` FIX — Ficha de contacto: botón «Ver tarjeta» que abre la tarjeta compartible del contacto (`ShareCardModal` con `isOwn={false}`: título «Tarjeta de <nombre>», texto «Comparte su monstruo…», mismo PNG/URL `/share/:id`). Test unitario añadido; **desplegado el 29/12/2026** (versión `cd803dd8-ff4b-423c-b3d1-8b5c2a556704`, bundle `index-DKJNz1Gd.js`).

## Ajustes UI de pruebas (2026-12-27) — implementados

> Ajustes visuales solicitados tras las pruebas del usuario en prod (Home, Login y tarjeta compartible). Implementados, verificados (lint, tsc, Vitest 278, Playwright iphone-14 31/31, journey 1/1), commiteados (`f58c45f`) y **desplegados el 27/12/2026** con `deno task deploy` (versión `33ad55d5-5812-47a8-8a14-59260a9aa53c`, bundle `index-CYMjfhVK.js`).

- [x] `P2` FIX — Login (`LoginPage`): icono del Space Invader más grande (`w-24 h-24 text-5xl`).
- [x] `P2` FIX — Monstruo (Home): quitado el prefijo «Tipo: » delante del tipo.
- [x] `P2` FIX — Monstruo (Home): quitada la etiqueta de rareza (`RarityBadge`).
- [x] `P2` FIX — Home: quitado el nivel duplicado del segundo contenedor (se mantiene «Nv. N» junto a «Evo n/n»).
- [x] `P2` FIX — Home › «Expertise por arquetipo»: tags en una sola columna (`flex-col`).
- [x] `P2` FIX — Home › botón «Logros»: sin contador de conseguidos.
- [x] `P2` FIX — Home › botón «Tarjeta compartible» → «Tu tarjeta» (también título y aria-label del modal).
- [x] `P2` FIX — «Tu tarjeta» (`share-card-canvas`): quitada la etiqueta de rareza (y campos de rareza del modelo).
- [x] `P2` FIX — «Tu tarjeta»: más espaciado entre nombre (y=472) y tipo (y=524), «de …» a 558 y píldora de evolución a 584.
- [x] `P2` FIX — «Tu tarjeta»: quitada la marca superior «BILBOSTACK 2027»; abajo a la izquierda «BilboStack 2027 Monsters App».

## Cambios acordados (reunión 2026-12-23)

> Decisiones cerradas en reunión con el equipo. Implementar en este orden (modelo/BD primero; luego combates/rankings/UI). Detalle en `documentacion/06-journals/2026-12-23-reunion-cambios-de-producto.md`.
> **Plan P0 (métricas por arquetipo + reset): `documentacion/04-plan-y-riesgos/plan-p0-metricas-2026-12-23.md`.**
> **Plan P1 (reglas de combate, nivel, rankings 11, flags 13, Home/nav/tarjeta, pantalla de evento): `documentacion/04-plan-y-riesgos/plan-p1-cambios-2026-12-23.md`.**

- [x] `P0` **Modelo de métricas (breaking):** sustituir Expertise/Aura Tech actuales por Aura Tech + expertise por arquetipo (8 claves: `developer, ux, devops, qa, product, management, ia, multiclass`) + `Expertise total = suma de los 8`. Aura Tech se mantiene como valor propio. Migración: inicializar expertise por arquetipo a 0 para usuarios existentes y conservar `auraTech`; el total queda derivado (sin inventar datos). Actualizar tipos, `localStorage`, puertos/adaptadores local+api, DTO/BD Neon (migración `007`) y tests. Ejecutado y desplegado el 23/12/2026 (ver `documentacion/04-plan-y-riesgos/plan-p0-metricas-2026-12-23.md`).
- [x] `P0` **Reset de datos de prueba:** resetear todos los valores y datos de los usuarios registrados ahora mismo (BD prod vía `deno task reset-all-users --yes`) para volver a un punto de inicio limpio para las pruebas (tras la migración de métricas). 13 cuentas y roles intactos; métricas, historial, contactos, combates, logros, inventario, misiones, check-ins y sesiones a 0.
- [x] `P1` **Evolución:** revisada con el nuevo modelo (total = expertise por arquetipos + Aura Tech): **se mantienen los umbrales 0/20/60/120** (decisión 23/12/2026, ver plan P1 §1).
- [x] `P1` **Combates (reglas):** 3 preguntas por combate: 2 del arquetipo propio (multiclass usa el banco universal) y 1 de otro arquetipo aleatorio distinto al propio (también con arquetipo rival igual). Cada acierto suma +1 al expertise del **arquetipo de la pregunta** (`expertiseArchetype` en `addReward`); el fallo no suma (se elimina `question_wrong`). Recompensa final solo Aura Tech: +5 victoria, +3 empate, +1 derrota. Límite de 1 combate por par y por dirección intacto. Desplegado el 23/12/2026 (versión `1c63d10b`).
- [x] `P1` **Combates síncronos:** ambos participantes en tiempo real cruzando resultados (sin oponente simulado), aviso de reto por WebSocket al escanear el QR (sin push del SO). **Plan y estado: `documentacion/04-plan-y-riesgos/plan-combate-sincrono-2026-12-25.md` (§13).** Implementados y desplegados el 26/12/2026 (Worker `cef11765-d996-4627-8249-b7740e7fd5c5`): Durable Objects SQLite + WS hibernable (`BattleRoom` + `UserInbox`), buzón WS + pendiente TTL 90 s, retos cruzados fusionados, retado ocupado → «No es posible retar a [B]», «Combatir» solo al escanear no contacto y desaparece tras contacto/combate, modo local simulado, flag `syncBattles` (activado en prod tras validar; interruptor de emergencia en `/admin/flags`). App: puerto/adaptador `api` con WS, `SyncBattlesProvider` + modal/banner, `ChallengeWaitingPage`, `SyncBattlePage`, regla del botón en `UserCardPage`. Verificado: Vitest 276, Playwright iphone-14 88, journey 1, server unit 72 / integración 78, smoke real de dos WS contra prod OK, regresión API contra prod 14/14, flujo completo y rechazo con dos contextos de navegador reales; BD limpia. Detalle en `documentacion/06-journals/2026-12-26-combate-sincrono-lotes-3-y-4.md`.
- [x] `P1` **Desempate por rapidez (rankings):** tiempos de respuesta persistidos (`battles.rounds` jsonb + agregados `player_total_time_ms`/`player_round_count`, migración `008`). Desempate multinivel en los 11 rankings (local y server, misma semántica): score → tiempo total → tiempo medio → tiempos concretos → nombre; quien no tiene tiempos queda al final del empate.
- [x] `P1` **Nivel de usuario:** fórmula cerrada `1 + floor((expertise + 2·victorias + 3·logros) / 10)` (derivado, no se persiste; `lib/level.ts` en App y server). Visible en Home, tarjeta compartible, ficha de participante (`GET /users/:id` incluye `level`) y junto al nombre en los rankings (`RankingEntry.level`).
- [x] `P1` **Home (rediseño):** 3 contenedores: (1) Monstruo (imagen, nombre, `Tipo: fullSpecies`, rareza, `Evo X/3`, `Nv. N` y barra de progreso), (2) Expertise (total + Aura Tech + nivel + desglose de los 8 arquetipos con el propio destacado), (3) Accesos (Logros con nº conseguidos + Tarjeta compartible). Los bloques antiguos salen de la Home; Contactos/Rankings/Inventario/Misiones siguen accesibles por URL.
- [x] `P1` **Menú inferior:** 4 pestañas: Monstruo (`/`), Escanear (`/scan`), QR (`/qr`), Logros (`/achievements`). Contactos y Rankings fuera del nav, accesibles por URL.
- [x] `P1` **Tarjeta compartible:** 3 columnas (NIVEL · EXPERTISE · AURA TECH) + rejilla 2×4 con el expertise por arquetipo; el texto compartido incluye `Nv. X`.
- [x] `P1` **Pantalla `/dashboard-public-results`:** carrusel con deslizamiento suave a la izquierda (pista `translateX` + slide clon para el bucle, sin parpadeo, respeta `prefers-reduced-motion`); 11 paneles de ranking (Expertise total, Expertise ×8 arquetipos, Victorias, Aura Tech; sin Contactos); `/rankings` y `/dashboard` con el mismo criterio; desempate por rapidez; el hueco del QR muestra un **QR real que codifica la URL de la app** (`window.location.origin`).
- [x] `P1` **Feature flags de pantalla de evento:** 13 flags del bloque «Pantalla del evento» agrupados en `/admin/flags`: `resultsMonsters`, 11 flags de panel (`resultsRankingsExpertise`, `resultsRankingsExpertiseDeveloper`…`resultsRankingsExpertiseMulticlass`, `resultsRankingsWins`, `resultsRankingsAura`) y `resultsQr`. `resultsRankings` sustituido por los 11 (migración `009`, heredan su valor). Cada panel se apaga por separado; la sección Rankings solo se pide si hay algún panel activo.

**Verificación P1 (23/12/2026):** `npm run lint`, `tsc` (app + e2e), Vitest 222 passed, Playwright funcional iphone-14 88 passed, matriz visual 132/132 (6 perfiles), `deno task check`, `deno task test` (50 unit), `deno task test:integration` 50 passed, suite de integración App contra prod 14/14. Migraciones `008`+`009` aplicadas en Neon y Worker desplegado (`1c63d10b`); BD limpia tras las suites (13 usuarios, 12 logros seed, 0 QRs, 0 sesiones, flags por defecto).

## Feedback de pruebas (2026-12-21, implementado salvo D1 físico)

> Plan de implementación detallado (lotes, archivos, snippets y criterios de aceptación): `documentacion/04-plan-y-riesgos/plan-feedback-2026-12-21.md`.

- [x] `P1` FIX (2026-12-27, pruebas del usuario) — Combate síncrono: al terminar el combate y salir, reaparecía el banner «¡Combate iniciado! Tu sala está lista» y al pulsar «Entrar» la sala mostraba «Esperando al rival» y acababa en «No se pudo conectar con el combate». Causa doble: (1) el provider nunca retiraba `activeRoomId` al terminar la sala (no existía evento de fin) y (2) el Worker solo permitía el upgrade WS a salas `active`, con lo que re-entrar/recargar una sala `finished` daba 404. Fix: aviso `challenge_resolved` con razón `finished`/`cancelled` a ambos buzones desde los endpoints internos de finalize/cancel, nueva razón `finished` en `ChallengeResolvedReason`, `endRoom(roomId)` en el provider (limpieza defensiva desde `SyncBattlePage` al llegar el final/cancelación) y `getRoomForParticipant` en el Worker para permitir entrar a salas `finished`/`cancelled` y ver el resultado. Verificado: server check/unit 72/integración 78, App lint/tsc/Vitest 278. **Desplegado en prod el 27/12/2026** (`aaeae19`, versión `a25a8e74`, seguido de `reset-all-users` conservando 13 usuarios).
- [x] `P0` INCIDENTE (2026-12-27) — **Deploy con build en modo `local`**: el deploy del fix anterior se hizo con `npm run build` sin `VITE_DATA_MODE=api`/`VITE_API_BASE_URL`, así que la SPA desplegada corría con el adaptador local (OAuth mock que crea «Usuario LinkedIn» en `localStorage`, sin tocar la BD). Detectado por el usuario al probar LinkedIn. Corregido: rebuild con `VITE_DATA_MODE=api` + `VITE_API_BASE_URL=<URL prod>` y redeploy (versión `28f0cf30`, bundle `index-CwZfvo-l.js`, `DataProvider` apunta a la API). Verificado: HTML sirve el bundle nuevo, chunk con URL de prod y `GET /auth/oauth/linkedin/start` → 302 a `linkedin.com` con `state` firmado. BD intacta (13 usuarios, 0 mocks: los usuarios falsos solo existían en el `localStorage` del dispositivo). **Lección**: el deploy de prod siempre requiere construir con las variables de entorno del modo `api` (ver `documentacion/06-journals/2026-12-26-combate-sincrono-lotes-3-y-4.md` § build). **Mitigación implementada:** `server/scripts/deploy.ts` (`deno task deploy` / `--check`) fija `VITE_DATA_MODE=api` y `VITE_API_BASE_URL` desde `wrangler.jsonc`, aborta si el build no apunta a la API y verifica prod tras desplegar (bundle, `/health`, `DataProvider` y redirect 302 a LinkedIn).**⚠️ Segunda lección (mismo día):** `server/.env` apunta a la **BD de Neon de prod**, así que `deno task test:integration` y cualquier script con `--env-file=.env` mutan el estado real (los tests asumen flags por defecto y dejaron `syncBattles=false` en prod, con el combate síncrono caído hasta reactivarlo). **Regla:** tras ejecutar la suite de integración, restaurar `syncBattles` (y revisar `/feature-flags` de prod); idealmente usar una rama de Neon separada para tests.
- [ ] `P1` FIX — LinkedIn OAuth: al volver del login de LinkedIn la página se ve muy pequeña en el móvil y hay que recargar para que el diseño se ajuste a la pantalla. Revisar `viewport` / layout tras la redirección OAuth (`/auth/oauth/linkedin/callback` → frontend) y reproducir en smartphone real. Mitigación previa: `.snes-input` a `font-size: 16px` y `scrollTo(0,0)` al montar Login/Register. 2026-12-23: se reforzó (reset de meta viewport `maximum-scale` + `pageshow`/montaje en `App.tsx`, login y registro) y se desplegó (`eef90865`), pero **no se solucionó** (reproducido en Android). **Pendiente**: investigar causa real (Android WebView/Chrome, restore de viewport tras navegación cross-origin) y corregir.
- [x] `P1` FIX — Home: al tocar los botones inferiores que despliegan contenido (Evolución, Historial, Contactos) el panel se abre fuera de la pantalla. Hacer scroll suave automático para dejar visible el contenido desplegado.
- [x] `P1` FIX — Historial de usuario (`soleguia@gmail.com`): aparecen dos eventos y ambos son el nacimiento de la criatura. Comprobar si el evento de nacimiento se duplica para todos los usuarios y corregirlo (dejar uno solo; revisar también datos ya persistidos en la BD de prod si aplica).
- [x] `P2` FIX — Botón «Mi QR»: el icono actual es un cuadrito blanco sin significado. Sustituirlo por un emoji más representativo de QR o crear un icono SVG sencillo y reutilizable.
- [x] `P1` FEAT — Home: junto al botón «Mi QR», mostrar dos botones en línea («Mi QR» y «Escanear») para dar acceso directo y claro al escáner.
- [x] `P1` FIX — Home: quitar el enlace a la tarjeta del monstruo desde donde está ahora y añadirlo como botón junto a los enlaces inferiores, después de «Contactos».
- [x] `P1` FIX — Pantalla «Añadir contacto» (tarjeta de usuario escaneado): reducir el tamaño de fuente de los botones (demasiado grande) y aumentar la separación entre el icono y el texto.
- [x] `P1` FIX — Combate: al responder una pregunta, la respuesta errónea tocada debe marcarse en rojo y la correcta en verde, con colores claramente diferenciados e inconfundibles.
- [x] `P1` FIX — Home › Contactos desplegable: el enlace/botón «Ver todos» debe ser más identificable visualmente como botón o enlace.
- [x] `P1` FIX — Home › lista de Contactos: al tocar el nombre de un contacto debe navegar a la ficha de ese contacto.
- [x] `P1` FIX — Ficha de contacto ya añadido: no mostrar los botones «Combatir» ni «Añadido».
- [x] `P2` FIX — Tarjeta «Progreso de evolución»: acompañar los números del progreso con una barra de progreso para hacerlo más visual.
- [x] `P2` FIX — Historial: mostrar la hora a la izquierda y el icono a la derecha en cada fila.
- [x] `P2` FIX — Pantalla de combate: centrar la cabecera con los dos participantes cuando aparecen la pregunta y las respuestas (ahora está alineada a la izquierda).
- [x] `P1` FIX — Combate: al terminar un combate contra alguien que ya era contacto se muestra el mensaje «Se ha añadido el contacto». Ese mensaje solo debe aparecer cuando el combate es la interacción inicial que añade el contacto, no si ya lo era antes.
- [x] `P2` FIX — Elegir arquetipo: reducir el tamaño de fuente del botón «Confirmar arquetipo» (se ve demasiado grande) y aumentar el espacio entre el icono y el texto de cada arquetipo.
- [x] `P1` Revisión de UI y accesibilidad: auditados los tamaños de fuente y áreas táctiles con un script sobre 19 rutas a 375 px. `.snes-button { min-height: 44px }` global, `min-h-[44px]` en nav, tabs de rankings, ficha, cabeceras «Volver»/«Salir» y cierres de modales; inputs `.snes-input` a 16 px (sin utilidades `text-[9px]` que los pisaran); `text-gray-500` sustituido por `text-tech` (contraste ≥ 5:1); estado de rankings con `aria-selected`; sin botones sin nombre accesible. Nota: el root de SNES.CSS es 12 px, así que `min-h-11` daba 33 px; se usa `min-h-[44px]`.
- [x] `P1` Contactos: espejados en servidor (`server/src/routes/contacts.ts`): `CONTACT_ORIGINS` incluye `'mirror'`; tras insertar A→B se inserta B→A como `'mirror'` (idempotente) y, solo si esa fila es nueva, se aplica a B `addReward(target, 'contact_add', archetypeA, archetypeB)` (+2 Aura, +3 extra si arquetipos distintos). Cliente: `ContactOrigin` con `'mirror'`, icono 🤝 en `ContactsPage`, `rehearsal-data` actualizado. Tests de integración nuevos (espejo + recompensa + no duplicar); `deno task test:integration` 45/45.
- [x] `P1` Combates: cada jugador combate contra el monstruo del otro en su propio dispositivo (simulado); **no se espeja el resultado**. Regla documentada en `AGENTS.md` §7 como «un combate por par y por dirección».
- [x] `P1` Refresco periódico: sondeo cada 30 s en `MetricsProvider` (solo modo `api` y con pestaña visible, más comprobación inmediata al montar y en `visibilitychange`); estado visto por usuario en `src/data/local/seen-state.ts` (`bilbostack_seen_state_<userId>`) y `ContactNoticeToast` con CTA «⚔️ Combatir» y cierre; al detectar contactos mirror nuevos refresca métricas. Test unitario de `seen-state` (`npm test`: 206 passed, 14 skipped). Sin test de polling (verificación manual de dos sesiones pendiente).
- [x] `P1` FIX — Logros: mostrar primero los logros completados y después los bloqueados, manteniendo el orden de definición dentro de cada grupo (`AchievementsPage.tsx`; aserción E2E en `pw-participant.spec.ts`).
- [x] `P1` FIX - Tipografía de botones coherente: `.snes-button` global a 11 px con `line-height: 1.5` en `index.css` (antes 16/18 px de SNES.CSS); acciones densas de admin a `text-[9px]`; eliminadas las tallas sueltas (`text-[9px]`/`text-[10px]`/`text-[11px]`/`text-xs`) de los botones normales, incluidos los de la tarjeta compartible; botón «Recargar» de `ErrorBoundary` pasa a `snes-button`.
- [x] `P1` FIX - Historial y Contactos paginados de 20 en 20 elementos por defecto, con el tamaño de página configurable desde `/admin/flags` («Ajustes generales»): `SettingsRepository` (`local` en `bilbostack_app_settings`, `api` en `GET/PATCH /settings`), migración `006_app_settings.sql` (tabla `app_settings`) y `Pagination` reutilizable. El panel Historial de la Home pagina todos los eventos (antes limitaba a 12); `/contacts` pagina la lista. Verificado: lint, tsc app/e2e, Vitest (218 passed, 14 skipped) y Playwright `iphone-14` (51/51 en `pw-participant` + `pw-admin`; tests nuevos de paginado y ajuste desde admin). Migración `006` aplicada en Neon y desplegado el 22/12/2026 (versión `43b35fe4`, `/health` 200, `/settings` → `{ pageSize: 20 }`, bundle `index-BfTmz3Is.js`; suite de integración API contra prod **14/14** tras `promote-admin` + `purge-test-users --yes`). Commits `d730f45` y `680266f`.
- [x] `P2` FIX - `documentacion/07-assets/prototipos/preview-archetypes.html`: corregida la ruta de assets a `App/public/monster-assets/` (antes apuntaba al mismo directorio y no cargaba ningún SVG) y añadido fallback SHA-256 en JS puro para que el generador funcione también al abrirlo como `file://` (con aviso si se usa `crypto.subtle` no disponible). El listado generado de preguntas de combate (`documentacion/04-plan-y-riesgos/preguntas-combate-bilbostack-2027.html`) queda ignorado en `.gitignore`.

## Siguiente

- [x] `P1` URL de producción cambiada a `https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev` (23/12/2026): worker renombrado `bilbostack-2027` → `bilbostack-2027-inetum-monsters` (`wrangler.jsonc` con vars nuevas, rebuild del front con `VITE_API_BASE_URL` nueva, secretos `DATABASE_URL`/`QR_SECRET` repuestos), subdominio de cuenta → `powered-by-inetum` (desde el dashboard: la API REST no renombra subdominios existentes, error 10036) y worker viejo borrado. Verificado: `/health`, SPA con bundle nuevo, `GET /dashboard/participants`, `/feature-flags` y **suite de integración 14/14** (tras `promote-admin`; BD limpia con `purge-test-users` + definiciones `origin = 'integration'` borradas); BD Neon intacta y QRs no afectados (los payloads no embeben la URL).
- [x] `P1` ~~Redeploy del Worker (flags `results*`, `GET /dashboard/participants` y nombres del monstruo en `MonsterParams`) y suite de integración contra prod~~ (hecho el 17/12/2026: deploy `2c154c49`, suite **14/14**, BD limpia tras `purge-test-users`; nota: contra una BD no vacía hay que promocionar antes a `integ-admin@example.com` con `deno task promote-admin`).
- [x] `P1` OAuth LinkedIn: configurar `LINKEDIN_CLIENT_ID/SECRET` + redirect URI en el Worker, aplicar migración `004` en prod si falta, redeploy y validar flujo real
  - [x] Migración `004` ya aplicada (la BD de `server/.env` es la misma que prod). Login real verificado en local (`App/.env.development.local` + `deno task dev`).
  - [x] Secretos `LINKEDIN_CLIENT_ID/SECRET` subidos al Worker, redirect URI de prod (`https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev/auth/oauth/linkedin/callback`) añadido en la consola de LinkedIn y **login real verificado en prod el 23/12/2026**. El state OAuth firma con `QR_SECRET` (fallback de `OAUTH_STATE_SECRET`), sin secretos extra.
- [ ] `P1` R-05: prueba de carga de combates simultáneos (k6) — mín. 10 pares concurrentes (la carga del front estático ya está hecha)
- [ ] `P1` Validar QR firmado end-to-end en modo `api` (crear QR en `/admin/qrs`, escanear y resolver vía `POST /qr/resolve`)
- [ ] `P1` Validar OG dinámico end-to-end en modo `api` desplegado (`/share/:id` + `/share/:id/image`) y revisar preview en LinkedIn/X (nota 23/12/2026: `/share/:id/image` ya verificado HTTP 200 tras el cambio de URL; falta el HTML de `/share/:id` y la preview en LinkedIn/X)
- [ ] `P1` Validar en dispositivo físico: nuevo menú del admin, contraste de inputs, login real de LinkedIn en local y `/dashboard-public-results` en pantalla grande. **23/12/2026:** acceso URL nueva OK (login normal y LinkedIn) y toast A→B OK; viewport post-LinkedIn sigue roto en Android (tarea pendiente).
- [x] `P1` Documento `documentacion/04-plan-y-riesgos/pruebas-con-usuarios.html`: guion completo de pruebas con clasificación de cobertura (Playwright / parcial / usuario real). Preparado el 19/12/2026; commiteado en `605367d`.
- [x] `P1` Tests Playwright de los 69 pasos 🤖 PW: `App/e2e/pw-helpers.ts` + `pw-public.spec.ts`, `pw-battle.spec.ts`, `pw-participant.spec.ts`, `pw-admin.spec.ts` (63 tests; se ejecutan solo en `iphone-14`, 63/63 green). Cubren U0–U6, sección 12, casos límite y criterios #2–#7. Hallazgo corregido: el timeout de 10 s en `BattlePage` no resolvía la ronda porque `startRound` (useCallback) capturaba `playerQuestions` vacío; añadida la dependencia `playerQuestions`. Commiteado en `605367d`.
- [x] `P2` Commitear el guion HTML y la suite Playwright PW (`605367d`).
- [x] `P1` Usuarios de prueba (8, uno por arquetipo) creados en el backend de producción con patrón `test-user-<código>@inetum.com` / `1928ñ<código>` (códigos `dv`, `ux`, `do`, `qa`, `pr`, `mg`, `ia`, `mc`); login y `POST /qr/resolve` verificados para las 8 cuentas. Listado con credenciales y QR de participante en `documentacion/04-plan-y-riesgos/usuarios-prueba-qr.html` (HTML autocontenido; commit preparado).
- [x] `P1` Reset de datos de prueba en BD Neon/prod (23/12/2026): conservados los 13 usuarios y roles; puestos a 0 métricas/historial/contactos/combates/logros/inventario/misiones/check-ins y sesiones. Script puntual ejecutado y borrado (sin commit).
- [ ] `P1` Borrador de nota de privacidad (R-09, sin calendario fijo aún)
- [x] `P2` Botones SNES sin color de paleta (login/registro/admin): declarado el orden de capas `theme, base, components, snes, utilities` en `App/src/index.css` (la base de Tailwind dejaba sin borde/padding a SNES.CSS en el build) y redeclarado fondo/color base y variantes `has-*-color` de `.snes-button` sin capa con `:where()`. El botón de LinkedIn usa `has-ocean-color` (azul de marca) en login y registro. Verificado en local y preview con estilos computados (borde pixelado, padding y color); desplegado el 18/12/2026.
- [x] `P2` Admin: enlace a `/dashboard-public-results` ("Resultados públicos") en el menú superior de `AdminLayout`, visible desde todas las páginas `/admin/*`. Desplegado el 18/12/2026.
- [ ] `P2` Repetir la prueba de carga contra el deploy (`--url https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev`) tras el redeploy (R-01/R-02/R-03 ya verificados en deploy 9/12/2026)

## Ajustes solicitados (2026-12-16)

- [x] `P1` Feature flags: si un flag está deshabilitado, no mostrar esa funcionalidad al usuario (ej. inventario apagado → no mostrar opción/panel/enlace; aplicar también a misiones y cualquier otro flag). Alcance confirmado: ocultar en menús/Home **y** bloquear acceso directo por URL (redirect `/` vía `FeatureFlagRoute`).
- [x] `P1` Inputs: revisar y corregir contraste de texto/placeholder en todos los inputs (reportado en registro: no se ve placeholder ni lo escrito). Revisar login, registro y formularios de admin. Fix global en `App/src/index.css` (`.snes-input`: color/text-fill/caret/placeholder/autofill), cubre login, registro, admin y rehearsal.
- [x] `P1` Home (`/`): ajustes visuales alineados al prototipo anterior (`documentacion/prototipo-anterior/3-inicio*.png`)
  - [x] Botón "Mi QR": fondo azul. Requiere clase propia `pixel-button-ocean` (`App/src/index.css`, sin capa): el color de SNES.CSS (`@layer(snes)`) no gana al preflight de Tailwind (`@layer(base)`), que pone `background-color: transparent` en botones.
  - [x] Más espaciado entre elementos (gap/padding en secciones y grid; `max-w-xs` → `max-w-sm`).
  - [x] Cajitas "Evolución / Inventario / Historial / Contactos": panel plano con borde fino (clase `pixel-panel`) en vez del marco pixelado de SNES.CSS; valores en amarillo de marca como el prototipo.
  - [x] Bonus: panel de métricas y valores de EXPERTISE/AURA TECH en el mismo tono del prototipo (`App/src/components/MetricsDisplay.tsx`).
- [x] `P1` Reset datos usuario `soleguia@gmail.com` en BD: dejarlo como usuario nuevo (conservar cuenta/rol; borrar logros, historial/métricas, contactos, combates, check-ins, inventario, misiones y sesiones). Alcance confirmado: ambas BDs.
  - [x] Neon reseteada con `server/scripts/reset-user.ts` (la `DATABASE_URL` de `server/.env` apunta a la misma BD usada en local y prod).
- [x] `P1` Admin: reestructurar en páginas con menú superior.
  - [x] Inicio admin (`/admin`): estadísticas del evento + reparto por arquetipo y por rol.
  - [x] Página propia: Feature flags (`/admin/flags`).
  - [x] Página propia: Usuarios (`/admin/users`) con búsqueda, filtros y cambio de rol.
  - [x] Página propia: Logros (`/admin/achievements`).
  - [x] Página propia: Objetos (`/admin/objects`).
  - [x] Página propia: QRs (`/admin/qrs`).
  - [x] Menú superior con enlaces reales (`NavLink`) y `AdminLayout` compartido (`App/src/components/admin/AdminLayout.tsx`).
- [x] `P2` Nuevo dashboard público de evento `/dashboard-public-results` (pantalla grande, acceso por URL propia).
  - [x] Secciones: carrusel de monstruos de participantes activos (`GET /dashboard/participants`, sin exponer emails; orden por puntos totales, 60 por defecto); rankings (top 5 por categoría); hueco reservado para un QR publicable (placeholder estático).
  - [x] Configuración de secciones desde `/admin/flags`: flags `resultsMonsters`, `resultsRankings`, `resultsQr` (encendidos por defecto; apagados ocultan la sección y evitan la petición).
  - [x] Convive con `/dashboard` (este sigue igual).
  - [x] "Participantes activos" = todos los registrados, ordenados por puntos (criterio fácil de ajustar luego).
  - [ ] Contenido del QR reservado por definir (p. ej. logro especial al escanear).

## Estado de la última sesión

- **Cerrada:** 2026-12-27
- **Hecho:**
  - **Documentación Fase 4 (`779c3e8`):** `pruebas-con-usuarios.html` (129 casillas, §14 combate síncrono), `guia-ensayo-general.md` (bloques A–F, acta, go/no-go, content freeze), `runbook-dia-del-evento.md`, `documentacion/README.md` y `TODO.md`.
  - **Fix combate síncrono (`aaeae19`):** notificación `challenge_resolved` con razón `finished`/`cancelled` a ambos buzones, `endRoom(roomId)` en `SyncBattlesProvider`/`SyncBattlePage` y `getRoomForParticipant` en el Worker (WS permitido en salas `finished`/`cancelled`). Desplegado (`a25a8e74`).
  - **Incidente OAuth LinkedIn:** un deploy con build en modo `local` hacía que LinkedIn creara «Usuario LinkedIn» solo en `localStorage`. Corregido con rebuild `api` + redeploy (`28f0cf30`). Mitigación (`fb70322`): `server/scripts/deploy.ts` + `deno task deploy` / `--check` fija `VITE_DATA_MODE=api` y `VITE_API_BASE_URL` desde `wrangler.jsonc`, aborta si el build no apunta a la API y verifica prod tras desplegar. Documentado en `server/README.md`, runbook y `TODO.md`.
  - **Incidente `syncBattles` apagado:** `server/.env` apunta a la BD de Neon de prod y `deno task test:integration` dejó el flag en `false`. Reactivado y verificado; regla anotada en `TODO.md` (`e3c6770`). Ideal: rama de Neon separada para tests.
  - **Ajustes UI de pruebas (`04a8d88`, `f58c45f`):** los 10 ajustes de Login/Home/«Tu tarjeta» implementados, tests unitarios/E2E actualizados y **desplegados** con `deno task deploy` (versión `33ad55d5-5812-47a8-8a14-59260a9aa53c`, bundle `index-CYMjfhVK.js`).
  - **Reset de BD:** `deno task reset-all-users --yes` ejecutado dos veces; 13 usuarios y roles conservados, estado de juego y sesiones a 0. Hay que volver a iniciar sesión en los dispositivos.
  - **Journal:** `documentacion/06-journals/2026-12-27-ensayo-deploy-seguro-y-ajustes-ui.md`.
  - **Verificación:** App lint OK, tsc app+e2e OK, Vitest 278 passed (14 skipped), Playwright iphone-14 participante 31/31, `e2e:journey` 1/1; server `check`/`lint`/`fmt --check` OK, unit 72, integración 78; `deno task deploy --check` OK y guard negativo probado (`exit=1`).
- **Bloqueos y decisiones:** (1) `server/.env` apunta a la BD de prod: los tests/scripts mutan estado real; revisar `/feature-flags` tras la suite de integración (o usar rama de Neon para tests). (2) Todo deploy de prod debe hacerse con `deno task deploy` (nunca `npm run build` + `wrangler deploy` a mano). (3) `syncBattles` sigue **ON** como interruptor de emergencia; apagarlo en `/admin/flags` revierte al combate simulado sin deploy. (4) Viewport Android post-LinkedIn sin resolver. (5) Heredados: R-05 k6, OG HTML end-to-end, nota R-09, prueba de carga con URL nueva (P2), validación física P1, contenido del QR publicable, decisión `inventory`/`missions`.
- **Primer paso al retomar:** ejecutar la guía `documentacion/04-plan-y-riesgos/guia-ensayo-general.md` con 3 dispositivos reales (bloques A–F, incluido el combate síncrono en dos móviles y OAuth LinkedIn real) y registrar incidencias; hacer `git push` de los commits pendientes.
- **Siguientes pasos:** (1) ensayo general en 3 dispositivos reales y content freeze; (2) R-05 (k6 combates simultáneos) y prueba de carga estática con la URL nueva; (3) validación física del P1/OG y viewport Android post-LinkedIn; (4) valorar rama de Neon separada para tests.

## Decisiones / bloqueos

- [x] Backend real: Cloudflare Workers (Hono) + PostgreSQL en Neon (migrado desde Deno Deploy). `server/` desplegado y verificado en `https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev` (desde el 23/12/2026; URL original `https://bilbostack-2027.bilbostack-2027-server.workers.dev`, 9/12/2026).
- [x] ~~Contrato de sesión en modo `api`~~ — cookie `credentials: 'include'` (implementada en server).
- [x] ~~Firma/versionado de payload QR y `POST /qr/resolve`~~ — HMAC v2 con `QR_SECRET`, lectura retrocompatible de v1 y validación de persona en BD.
- [x] OAuth: **solo LinkedIn** (Google eliminado a petición). Config prod completa y **login real verificado en prod el 23/12/2026** (secretos `LINKEDIN_*` en el Worker, redirect URI en la consola de LinkedIn). Código: redirect/start+callback, state firmado HMAC (reutiliza `QR_SECRET`), linking por email, creación de usuario sin contraseña.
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
