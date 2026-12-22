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

## Feedback de pruebas (2026-12-21, implementado salvo D1 físico)

> Plan de implementación detallado (lotes, archivos, snippets y criterios de aceptación): `documentacion/04-plan-y-riesgos/plan-feedback-2026-12-21.md`.

- [ ] `P1` FIX — LinkedIn OAuth: al volver del login de LinkedIn la página se ve muy pequeña en el móvil y hay que recargar para que el diseño se ajuste a la pantalla. Revisar `viewport` / layout tras la redirección OAuth (`/auth/oauth/linkedin/callback` → frontend) y reproducir en smartphone real. Mitigación aplicada (lote D): `.snes-input` a `font-size: 16px` (evita el auto-zoom de iOS al enfocar) y `window.scrollTo(0, 0)` al montar Login/Register. Pendiente validar en dispositivo físico.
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
- [x] `P1` FIX - Historial y Contactos paginados de 20 en 20 elementos por defecto, con el tamaño de página configurable desde `/admin/flags` («Ajustes generales»): `SettingsRepository` (`local` en `bilbostack_app_settings`, `api` en `GET/PATCH /settings`), migración `006_app_settings.sql` (tabla `app_settings`) y `Pagination` reutilizable. El panel Historial de la Home pagina todos los eventos (antes limitaba a 12); `/contacts` pagina la lista. Verificado: lint, tsc app/e2e, Vitest (218 passed, 14 skipped) y Playwright `iphone-14` (51/51 en `pw-participant` + `pw-admin`; tests nuevos de paginado y ajuste desde admin).

## Siguiente

- [x] `P1` ~~Redeploy del Worker (flags `results*`, `GET /dashboard/participants` y nombres del monstruo en `MonsterParams`) y suite de integración contra prod~~ (hecho el 17/12/2026: deploy `2c154c49`, suite **14/14**, BD limpia tras `purge-test-users`; nota: contra una BD no vacía hay que promocionar antes a `integ-admin@example.com` con `deno task promote-admin`).
- [ ] `P1` OAuth LinkedIn: configurar `LINKEDIN_CLIENT_ID/SECRET` + redirect URI en el Worker, aplicar migración `004` en prod si falta, redeploy y validar flujo real
  - [x] Migración `004` ya aplicada (la BD de `server/.env` es la misma que prod). Login real verificado en local (`App/.env.development.local` + `deno task dev`).
  - [ ] Faltan: secretos `LINKEDIN_*` en el Worker y redirect URI de prod (`https://bilbostack-2027.bilbostack-2027-server.workers.dev/auth/oauth/linkedin/callback`) en la consola de LinkedIn.
- [ ] `P1` R-05: prueba de carga de combates simultáneos (k6) — mín. 10 pares concurrentes (la carga del front estático ya está hecha)
- [ ] `P1` Validar QR firmado end-to-end en modo `api` (crear QR en `/admin/qrs`, escanear y resolver vía `POST /qr/resolve`)
- [ ] `P1` Validar OG dinámico end-to-end en modo `api` desplegado (`/share/:id` + `/share/:id/image`) y revisar preview en LinkedIn/X
- [ ] `P1` Validar en dispositivo físico: nuevo menú del admin, contraste de inputs, login real de LinkedIn en local y `/dashboard-public-results` en pantalla grande
- [x] `P1` Documento `documentacion/04-plan-y-riesgos/pruebas-con-usuarios.html`: guion completo de pruebas con clasificación de cobertura (Playwright / parcial / usuario real). Preparado el 19/12/2026; commiteado en `605367d`.
- [x] `P1` Tests Playwright de los 69 pasos 🤖 PW: `App/e2e/pw-helpers.ts` + `pw-public.spec.ts`, `pw-battle.spec.ts`, `pw-participant.spec.ts`, `pw-admin.spec.ts` (63 tests; se ejecutan solo en `iphone-14`, 63/63 green). Cubren U0–U6, sección 12, casos límite y criterios #2–#7. Hallazgo corregido: el timeout de 10 s en `BattlePage` no resolvía la ronda porque `startRound` (useCallback) capturaba `playerQuestions` vacío; añadida la dependencia `playerQuestions`. Commiteado en `605367d`.
- [x] `P2` Commitear el guion HTML y la suite Playwright PW (`605367d`).
- [x] `P1` Usuarios de prueba (8, uno por arquetipo) creados en el backend de producción con patrón `test-user-<código>@inetum.com` / `1928ñ<código>` (códigos `dv`, `ux`, `do`, `qa`, `pr`, `mg`, `ia`, `mc`); login y `POST /qr/resolve` verificados para las 8 cuentas. Listado con credenciales y QR de participante en `documentacion/04-plan-y-riesgos/usuarios-prueba-qr.html` (HTML autocontenido; commit preparado).
- [ ] `P1` Borrador de nota de privacidad (R-09, sin calendario fijo aún)
- [x] `P2` Botones SNES sin color de paleta (login/registro/admin): declarado el orden de capas `theme, base, components, snes, utilities` en `App/src/index.css` (la base de Tailwind dejaba sin borde/padding a SNES.CSS en el build) y redeclarado fondo/color base y variantes `has-*-color` de `.snes-button` sin capa con `:where()`. El botón de LinkedIn usa `has-ocean-color` (azul de marca) en login y registro. Verificado en local y preview con estilos computados (borde pixelado, padding y color); desplegado el 18/12/2026.
- [x] `P2` Admin: enlace a `/dashboard-public-results` ("Resultados públicos") en el menú superior de `AdminLayout`, visible desde todas las páginas `/admin/*`. Desplegado el 18/12/2026.
- [ ] `P2` Repetir la prueba de carga contra el deploy (`--url https://bilbostack-2027.bilbostack-2027-server.workers.dev`) tras el redeploy (R-01/R-02/R-03 ya verificados en deploy 9/12/2026)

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

- **Sesión:** 2026-12-21 (pruebas con usuarios; documentación y commit preparados)
- **Hecho (2026-12-21):**
  - **Usuarios de prueba:** 8 cuentas de participante creadas en el backend de producción (una por arquetipo) con patrón `test-user-<código>@inetum.com` / `1928ñ<código>` (`dv`, `ux`, `do`, `qa`, `pr`, `mg`, `ia`, `mc`); login y `POST /qr/resolve` verificados. Listado con QRs en `documentacion/04-plan-y-riesgos/usuarios-prueba-qr.html` (autocontenido; contraseñas retiradas del HTML; desktop 4 columnas = 2 filas de 4, responsive).
  - **Feedback de pruebas:** recogidas 17 incidencias/mejoras durante las pruebas en el bloque «Feedback de pruebas (2026-12-21, en curso)» de `TODO.md` (pendientes de implementar).
  - **Diseño de avisos entre usuarios cerrado** (detalle en `documentacion/06-journals/2026-12-21-usuarios-prueba-feedback-y-avisos.md`): contactos espejados en servidor con recompensa para el receptor + aviso/CTA; combates sin espejar resultado (cada jugador combate contra el monstruo del otro; regla por dirección); sondeo cada ~30 s en `MetricsProvider` solo con pestaña visible (sin push ni realtime). Sin cambios de código de app/servidor.
- **Hecho previo (2026-12-19):** Añadida suite funcional Playwright para los 69 pasos 🤖 PW del guion (`pw-helpers.ts`, `pw-public.spec.ts`, `pw-battle.spec.ts`, `pw-participant.spec.ts`, `pw-admin.spec.ts`): 63 tests que pasan en `iphone-14` (el resto de proyectos los saltan). Verificados `npm run lint`, `tsc` app/e2e y `npm test` (202 passed, 14 skipped). Corregido bug real de `BattlePage`: al vencer el timer de 10 s la ronda no avanzaba porque `startRound` retenía un closure con `playerQuestions` vacío (añadida dependencia `playerQuestions` al `useCallback`). Commiteado en `605367d` junto con TODO.md, el HTML del guion y el fix de BattlePage.
- **Hecho previo (2026-12-17):** Confirmados los defaults de "Ajustes solicitados (2026-12-16)". (1) Feature flags: `HomePage` oculta panel/enlace de Inventario cuando el flag está apagado (`FeatureFlagRoute` bloquea URL directa con redirect a `/`). (2) Reset `soleguia@gmail.com` ejecutado en la BD Neon de `server/.env` (local=prod) con `server/scripts/reset-user.ts` (cuenta/rol conservados, datos a cero). (3) Contraste de inputs corregido en `App/src/index.css` (regla `.snes-input` + placeholder/autofill/caret). (4) Home alineada con el prototipo anterior (`3-inicio.png`) y verificada con captura real: botón "Mi QR" azul (`pixel-button-ocean`), más espaciado, cajitas planas (`pixel-panel`), valores de métricas en amarillo de marca. (5) **Admin reestructurado en páginas con menú superior**: `/admin` (inicio con estadísticas y reparto por arquetipo/rol), `/admin/users`, `/admin/flags`, `/admin/achievements`, `/admin/objects`, `/admin/qrs`, con `AdminLayout` compartido y `NavLink` reales. (6) **Pantalla pública de evento `/dashboard-public-results`**: carrusel de monstruos (`GET /dashboard/participants`, params resueltos en servidor, sin emails), rankings top 5 y hueco de QR publicable; secciones configurables desde `/admin/flags` (flags `resultsMonsters`/`resultsRankings`/`resultsQr`, ON por defecto, migración `005` aplicada). (7) Login real de LinkedIn en local habilitado con `App/.env.development.local` (solo modo dev; el build de E2E/preview sigue en `local`). (8) **Deploy a prod el 17/12/2026** (versión `2c154c49`): build del front en modo `api` + `wrangler deploy`; verificado `/health`, flags (5 claves), `GET /dashboard/participants`, SPA en `/` y `/dashboard-public-results`; suite de integración **14/14** contra la URL (tras `deno task promote-admin integ-admin@example.com`); BD limpia tras `purge-test-users` y borrado de las definiciones `origin = 'integration'`.
- **Lote A (Home) hecho y commiteado (2026-12-21):** scroll suave a paneles, `QrIcon` SVG reutilizable, botones «Mi QR» + «Escanear» en línea con icono encima del texto (`gap-3`), «Tarjeta» como quinta cajita de una columna dentro de la section de paneles tras Contactos (sin `col-span`), historial sin nacimiento duplicado (hora izquierda/icono derecha), «Ver todos →» destacado, nombres de contactos enlazados a `/user/:id` (con `state`), barra de progreso en `EvolutionProgress`; specs PW ajustados (`Mi Código QR` sin `🔲`, botones Home). Verificado: lint, tsc app/e2e, vitest (204) y suite PW iphone-14 (63/63). Documentado en journal y plan. Desplegado a prod el 21/12/2026 (versión `ea5f78ea`): build `VITE_DATA_MODE=api`, assets nuevos subidos y `/health` 200.
- **Lote B (Combate) hecho y commiteado (2026-12-22):** token `--color-danger: #FF5A5F` en `@theme` y clases sin capa `.answer-correct`/`.answer-wrong` en `App/src/index.css`; en `BattlePage.tsx` marcas ✓/✗ junto a la opción y feedback verde/rojo (incluido timeout, donde solo se marca la correcta), `mx-auto` en `VersusHeader` y estado `addedContact` para mostrar «se ha añadido como contacto» solo si el combate añadió el contacto. Specs PW actualizados (`pw-battle.spec.ts`: aserciones de feedback por ronda, aviso ausente contra contacto ya existente y test nuevo de fallo con rojo+verde). Verificado: lint, tsc app/e2e, vitest (204 passed, 14 skipped), `pw-battle` iphone-14 (6/6). Commits `1b62dba` (código) y `0cd1aeb` (docs).
- **Lote C (Ficha y registro) hecho y commiteado (2026-12-22, commits `14ee708` y `0f31d00`):** `UserCardPage.tsx` con botones a `text-[11px]`, `gap-3` y `min-h-11`; la ficha consulta `battles.hasFought` y oculta «Añadir/Añadido» si ya es contacto y «Combatir» si ya combatió (en ese caso muestra «✅ Ya es tu contacto · ⚔️ Ya combatiste»); «Confirmar arquetipo» a `text-[11px]` y tarjetas de arquetipo con `gap-3`. Hallazgo colateral: los toasts de logro/misión invisibles (`opacity-0`) interceptaban toques (rompía el journey al pulsar tabs de rankings); añadido `pointer-events-none` a `AchievementToast` y `MissionToast`. Segundo hallazgo: los 5 botones de puntuación de `/rehearsal` desbordaban a 375 px (441 px) por el ancho mínimo de `.snes-button`; sustituido `w-full` por `flex-1 min-w-0 px-1`. Specs PW actualizados (`pw-participant` y `journey`). Verificado: lint, tsc app/e2e, vitest (204 passed, 14 skipped), suite PW completa iphone-14 (86/86) y `e2e:journey` (1/1).
- **Ajuste posterior (2026-12-22, `fix(app)`):** «Añadir contacto» se partía en dos líneas a 375 px y se solapaban; las etiquetas de los botones de la ficha («Añadir contacto» y «Combatir») llevan `leading-relaxed text-center`. Verificado lint, tsc y `pw-participant` (30/30).
- **Lote D (a11y/OAuth) hecho y commiteado (2026-12-22, `67e7d08`; D1 pendiente de validar en físico):** inputs `.snes-input` a 16 px (quitadas las utilidades `text-[9px]` de los 3 campos de `/rehearsal` que los pisaban); `window.scrollTo(0, 0)` en `LoginPage` y `RegisterPage`; auditoría automática de 19 rutas a 375 px y correcciones: `.snes-button { min-height: 44px }` global (arregla admin, flags, users, rehearsal, ficha, etc.), `min-h-[44px]`/`min-w-[44px]` en nav inferior, tabs de rankings, «Salir», «← Volver», «Abrir en el navegador» y cierres de toasts/modales (`min-h-11` daba 33 px porque SNES.CSS fija el root a 12 px); `text-gray-500` → `text-tech` en todos los `.tsx` (contraste ≥ 5:1); rankings ya usan `aria-selected`; sin botones sin nombre accesible. Verificado: lint, tsc app/e2e, vitest (204 passed, 14 skipped), suite PW iphone-14 (86/86).
- **Lote E (contactos espejados) hecho y commiteado (2026-12-22, `901c9d1`):** `server/src/routes/contacts.ts` espeja B→A con origen `'mirror'` (ON CONFLICT DO NOTHING) y aplica a B `addReward('contact_add', arquetipoA, arquetipoB)` solo si la fila espejo es nueva; `CONTACT_ORIGINS` incluye `'mirror'`. Cliente: `ContactOrigin` + icono 🤝, `rehearsal-data`. Test de integración nuevo en `flow.integration.test.ts` (también actualizada la expectativa de feature flags a las 5 claves actuales). Verificado: `deno task check`, `deno task test` (40 passed, 5 ignored sin env) y `deno task test:integration` (45/45). `AGENTS.md` §7 actualizado a «un combate por par y por dirección».
- **Lote F (sondeo y aviso) hecho y commiteado (2026-12-22, `81625bc`):** `STORAGE_KEYS.seenState` + `App/src/data/local/seen-state.ts` (+ test), sondeo cada 30 s en `MetricsProvider` (solo `api`, pestaña visible, check inmediato y en `visibilitychange`), `ContactNoticeToast` (CTA «Combatir» navega a `/user/:id`, cierre y auto-cierre a 8 s; montado solo con aviso para no exigir router en tests). Verificado: lint, tsc app/e2e, vitest (206 passed, 14 skipped) y suite PW iphone-14 (86/86). Pendiente verificación manual de dos sesiones contra prod tras deploy.
- **Deploy a prod el 22/12/2026** (versión `0127ade1-730b-4120-bd69-7913c0c63378`, build front `VITE_DATA_MODE=api` + `npx wrangler deploy`): `/health` 200, SPA sirviendo `index-*`, suite de integración API contra prod **14/14** (tras `deno task promote-admin integ-admin@example.com`; los primeros 9 fallos eran por rol participant del admin de integración) y `deno task purge-test-users --yes` (2 usuarios de prueba eliminados). Docs en `55a8970`. Redeploy del ajuste de line-height el mismo 22/12/2026: versión `f5ff46e0-3438-4f42-91be-988c1020c215`, `/health` 200.
- **En curso:** validar en prod/dispositivo físico: (1) aviso de dos sesiones (A añade a B → toast en B en ≤30 s, CTA Combatir y recompensa en métricas de B sin interacción); (2) D1 OAuth LinkedIn tras el redirect; (3) flujo D1/D2 a 375 px en dispositivo real.
- **Bloqueos y decisiones:** Hallazgo: `@layer(snes)` de SNES.CSS queda por debajo del preflight de Tailwind, así que los colores de fondo de `.snes-button` no se aplican (login/registro/admin los muestran sin color) y los marcos pixelados se solapan al encadenar botones. Resuelto con clases propias sin capa (`pixel-panel`, `pixel-button-ocean`, `pixel-button-phantom`) en Home y en el menú del admin. OAuth prod pendiente (secretos Worker + redirect URI en la consola de LinkedIn); la suite de integración contra una BD no vacía requiere promocionar antes a `integ-admin@example.com` (documentado en `server/README.md` y la propia suite). Decisiones de avisos: contactos espejados con recompensa en servidor; combates no espejados (por dirección); sondeo 30 s visible-only; descartados realtime y Web Push. Quedan por definir el `origin`/icono del contacto espejado y el diseño del toast/CTA. Contenido del QR reservado de `/dashboard-public-results` aún por decidir.
- **Primer paso al retomar:** validar en dispositivo físico/prod el aviso de dos sesiones y OAuth LinkedIn tras el redirect (D1) con los cambios ya desplegados.
- **Siguientes pasos:** (1) validar aviso de dos sesiones y D1 en físico; (2) decidir contenido del QR reservado de `/dashboard-public-results`; (3) secretos `LINKEDIN_*` en el Worker + redirect URI de prod y validación del login real; (4) ensayo general y runbook (Fase 4, historias 29-31).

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
