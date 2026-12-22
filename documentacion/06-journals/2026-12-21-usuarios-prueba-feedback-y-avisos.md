# Journal — 2026-12-21 (usuarios de prueba, feedback de pruebas y avisos)

## Contexto

- Rama: `backend-w-deno-deploy-neon` (base `c35c6b4`).
- Sesión de pruebas con usuarios reales sobre el deploy de producción (`https://bilbostack-2027.bilbostack-2027-server.workers.dev`).
- Objetivo: preparar usuarios de prueba con sus QRs, recoger el feedback que va saliendo durante las pruebas y cerrar el diseño de avisos entre usuarios (contactos/combates).

## Usuarios de prueba

- 8 cuentas de participante, una por arquetipo, creadas en el backend de **producción** vía `POST /auth/register` (rol `participant`).
- Patrón: email `test-user-<código>@inetum.com` y contraseña `1928ñ<código>`.

| Código | Arquetipo | Email |
|---|---|---|
| `dv` | Developer | `test-user-dv@inetum.com` |
| `ux` | UX / Design | `test-user-ux@inetum.com` |
| `do` | DevOps / Platform | `test-user-do@inetum.com` |
| `qa` | QA | `test-user-qa@inetum.com` |
| `pr` | Product | `test-user-pr@inetum.com` |
| `mg` | Management | `test-user-mg@inetum.com` |
| `ia` | IA Engineer | `test-user-ia@inetum.com` |
| `mc` | Multiclass | `test-user-mc@inetum.com` |

- Verificación: login real OK en las 8 cuentas y `POST /qr/resolve` OK con el contenido de cada QR (devuelve el `userId`/`email` reales de la BD).
- Listado con credenciales y QR de participante: `documentacion/04-plan-y-riesgos/usuarios-prueba-qr.html`.
  - HTML autocontenido (8 SVG embebidos, sin recursos externos), apto para abrir sin conexión o imprimir.
  - Contraseñas retiradas del HTML a petición del usuario (solo quedan email/ID/arquetipo + QR).
  - Tarjetas en desktop a 4 columnas (8 tarjetas = 2 filas de 4), 2 columnas en tablet y 1 en móvil; QR escalables al ancho de la tarjeta.
- Al ser `@inetum.com`, `server/scripts/purge-test-users.ts` (que borra `%@example.com`) no las elimina.
- Los QR de persona son payload v1: `base64(JSON UTF-8)` con `{ type: 'person', userId, name, email, archetype }`.

## Feedback de pruebas recogido (pendiente de implementar)

Todo convertido en tareas `[ ]` en `TODO.md` → «Feedback de pruebas (2026-12-21, en curso)»:

1. LinkedIn OAuth: al volver de LinkedIn la página se ve muy pequeña en el móvil hasta recargar (ajuste de `viewport`/layout tras la redirección).
2. Home: al desplegar Evolución / Historial / Contactos el panel queda fuera de pantalla; hacer scroll suave hasta el contenido.
3. Historial (`soleguia@gmail.com`): aparecen dos eventos de nacimiento de la criatura; revisar si se duplica para todos y dejar uno (revisar también datos persistidos en prod).
4. Botón «Mi QR»: el icono es un cuadro blanco sin significado; usar emoji representativo o SVG sencillo.
5. Home: dos botones en línea «Mi QR» y «Escanear».
6. Home: mover el enlace a la tarjeta del monstruo a los enlaces inferiores, después de «Contactos».
7. Pantalla «Añadir contacto»: reducir tamaño de fuente de botones y aumentar espacio icono-texto.
8. Combate: marcar en rojo la respuesta errónea seleccionada y en verde la correcta, con colores claramente identificables.
9. Home › Contactos: «Ver todos» más identificable como botón/enlace.
10. Home › lista de Contactos: tocar un nombre navega a la ficha de ese contacto.
11. Ficha de contacto ya añadido: no mostrar los botones «Combatir» ni «Añadido».
12. Tarjeta «Progreso de evolución»: añadir barra de progreso junto a los números.
13. Historial: hora a la izquierda e icono a la derecha.
14. Pantalla de combate: centrar la cabecera con los dos participantes cuando aparecen pregunta y respuestas.
15. Combate: el mensaje «Se ha añadido el contacto» solo debe salir si el combate es la interacción inicial que añade el contacto (no si ya lo era).
16. Elegir arquetipo: reducir fuente del botón «Confirmar arquetipo» y aumentar espacio icono-texto por arquetipo.
17. Revisión transversal de UI y accesibilidad: tamaños de fuente de botones y espaciados (legibilidad, contraste, área táctil mínima ~44 px, WCAG).

## Debate: aviso al oponente cuando A añade a B o combate contra B

### Diagnóstico

- El combate es una simulación en el dispositivo de quien lo lanza. El QR es un contenedor pasivo: no hay canal entre dispositivos.
- Al combatir A contra B, la app de A guarda solo su registro (`POST /users/:id/battles` → `battles.user_id = A`) y aplica las recompensas a A. El servidor no escribe nada para B y no hay push ni realtime: la app de B solo lee sus propios datos al abrir/refrescar.
- Igual ocurre con contactos: A añade a B (`POST /users/:id/contacts`), pero la lista de B no gana a A ni recibe recompensa.
- En modo `local` cada navegador tiene su propio `localStorage`; no hay sincronización posible.

### Modelo confirmado (2026-12-21)

- El combate es **de cada jugador contra el monstruo del otro**, simulado en su propio dispositivo. A y B pueden ganar puntos cada uno con su propio combate.
- **Contactos: sí se espejan en servidor.** Cuando A añade a B, en `POST /users/:id/contacts`:
  - se crea también la fila de contacto para B (A aparece en la lista de B),
  - se aplica a B la recompensa de contacto (+2 Aura, +3 si arquetipo distinto) en servidor (evita doble aplicación desde el cliente),
  - B ve un aviso con CTA: «A te ha añadido como contacto, puedes iniciar un combate para ganar puntos».
- **Combates: no se espeja el resultado.** B no recibe el combate resuelto ni los puntos de A; simplemente se le notifica que puede combatir contra A desde su lista de contactos.
  - «Un combate por par» se mantiene **por dirección**: A tiene su combate contra B y B tiene el suyo contra A. El unique `(user_id, opponent_id)` de la tabla `battles` ya lo garantiza.
- **Avisos sin push:** sondeo periódico en `MetricsProvider` cada ~30 s (mismo intervalo que rankings/admin/pantalla pública) solo con la pestaña visible, pausado con `visibilitychange`, y refresco al abrir la app o volver a la pestaña.
  - Con los endpoints actuales basta: se comparan contactos/combates nuevos con una marca de «últimos vistos» del usuario; el volumen por usuario es pequeño.
  - En modo `local` no hay nada que sondear (un solo dispositivo).
- **Descartado:**
  - Combate realtime simultáneo (WebSocket, turnos/timers sincronizados, ambos online): contradice el diseño de oponente simulado y es esfuerzo alto.
  - Web Push (permisos, VAPID, service worker, soporte irregular en in-app de iOS): coste alto para un evento de un día.

### Decisiones menores pendientes

- `origin`/icono del contacto espejado en la lista de B.
- Diseño concreto del toast/CTA de aviso (y deep-link al combate desde contactos).
- Detalle de almacenamiento de la marca de «últimos vistos» respetando la regla de que `localStorage` solo vive en `src/data/local/`.

## Lote A (Home) — implementado (2026-12-21)

- **Archivos:** `App/src/pages/HomePage.tsx`, `App/src/components/EvolutionProgress.tsx`, `App/src/pages/MyQrPage.tsx`, `App/src/pages/UserCardPage.tsx`, `App/src/components/icons/QrIcon.tsx` (nuevo), `App/src/index.css` (`.pixel-button-turquoise`), `App/src/pages/HomePage.test.tsx`, specs `App/e2e/{pw-participant,visual,journey}.spec.ts`, `TODO.md`, este journal y `AGENTS.md`.
- **Cambios:**
  - Scroll suave al abrir paneles (`panelRef` + `scrollIntoView` a 60 ms).
  - Icono SVG propio `QrIcon` (24×24, `currentColor`, `aria-hidden`) en «Mi QR» y en la cabecera de `MyQrPage` («Mi Código QR», sin `🔲`).
  - Dos botones en línea «Mi QR» y «Escanear» (`gap-3`, `min-h-16`), cada uno con su icono encima del texto (`flex-col`); el emoji 📷 va con `aria-hidden` para que el nombre accesible sea «Escanear».
  - «Tarjeta» sale de junto al monstruo y pasa a ser la quinta cajita (`pixel-panel`, mismo `min-h-24` y estructura icono+texto) dentro de `section aria-label="Paneles de la criatura"`, después de Contactos y sin `col-span`; abre `ShareCardModal`.
  - Historial: hora a la izquierda, etiqueta en medio, icono a la derecha; `buildHistory` ya no añade fila sintética de nacimiento (solo `metrics.history`, sin duplicar `register`).
  - Contactos: «Ver todos →» destacado como enlace (`text-crystal underline font-bold`); cada nombre es un `Link` a `/user/:id` con `state` `{ name, email, archetype }` (soportado como fallback en `UserCardPage`).
  - `EvolutionProgress`: barra `role="progressbar"` con `aria-valuemin/max/now`, ancho proporcional y color `accent`; no se pinta en evolución máxima.
- **Tests:** nuevos unitarios en `HomePage.test.tsx` (botones nuevos, «Tarjeta» dentro de la región de paneles, un solo «Nacimiento», enlace de contacto). Specs PW ajustados a «Mi Código QR» y a los botones de Home.
- **Verificación:** `npm run lint`, `tsc` app/e2e, `npm test` (204 passed, 14 skipped) y suite PW `iphone-14` (63/63; `pw-participant` 30/30 tras las correcciones finales de layout).
- **Deploy a prod (2026-12-21):** build de `App/` con `VITE_DATA_MODE=api` y `VITE_API_BASE_URL=https://bilbostack-2027.bilbostack-2027-server.workers.dev`, `npx wrangler deploy` desde `server/` (versión `ea5f78ea-1280-4542-9497-95430c596589`, 21 assets nuevos). Verificado contra la URL de prod: `/health` 200 (`{"status":"ok"}`), HTML SPA con los nuevos hashes (`index-ByGcmUCh.js`, `index-CN-MKHJ0.css`), `DataProvider` apunta a la API de prod, CSS con `.pixel-button-turquoise` y chunk `MyQrPage` con `QrIcon` y «Mi Código QR».

## Lote B (Combate) — implementado (2026-12-22)

- **Archivos:** `App/src/pages/BattlePage.tsx`, `App/src/index.css`, `App/e2e/pw-battle.spec.ts`, `TODO.md`, este journal y `plan-feedback-2026-12-21.md`.
- **Cambios:**
  - `@theme`: nuevo token `--color-danger: #FF5A5F`. Clases sin capa `.answer-correct` (fondo `#2E7D32`, borde `#4DBF61`) y `.answer-wrong` (fondo `#8B1E2D`, borde `#FF5A5F`).
  - Opciones de `BattlePage`: la correcta se marca con `answer-correct` y ` ✓`; la errónea pulsada con `answer-wrong` y ` ✗`; si salta el temporizador solo se marca la correcta en verde.
  - `VersusHeader` con `mx-auto` para centrar la fila de participantes en fase de pregunta y final.
  - Nuevo estado `addedContact`: el mensaje «se ha añadido como contacto» solo se muestra si `contacts.add` se ejecutó en ese combate.
- **Tests:** `pw-battle.spec.ts` añade aserciones de clases/marcas por ronda, comprueba que el aviso no aparece contra un contacto ya existente (Alan UX lo es en el seed de Ada) y un test nuevo B1 para el fallo (rojo + verde simultáneos).
- **Verificación:** `npm run lint`, `tsc` app/e2e, `npm test` (204 passed, 14 skipped) y `pw-battle` iphone-14 (6/6).

## Lote C (Ficha y registro) — implementado (2026-12-22)

- **Archivos:** `App/src/pages/UserCardPage.tsx`, `App/src/pages/RegisterPage.tsx`, `App/src/pages/RehearsalPage.tsx`, `App/src/components/ArchetypeSelector.tsx`, `App/src/components/AchievementToast.tsx`, `App/src/components/MissionToast.tsx`, specs `App/e2e/pw-participant.spec.ts` y `App/e2e/journey.spec.ts`, `TODO.md`, este journal y el plan.
- **Cambios:**
  - Botones «Combatir» / «Añadir contacto» a `text-[11px]`, `gap-3` entre icono y texto y `min-h-11` (≈44 px táctiles).
  - `UserCardPage` consulta `battles.hasFought`: si ya es contacto no se muestra «Añadir/Añadido»; «Combatir» se oculta solo cuando ya se combatió (un contacto recién espejado debe poder combatir). En ese caso aparece «✅ Ya es tu contacto · ⚔️ Ya combatiste».
  - «Confirmar arquetipo» a `text-[11px]` y selector de arquetipos con `gap-3`.
  - **Hallazgo colateral:** los toasts de logro/misión seguían en el DOM con `opacity-0` y capturaban toques (el journey no podía pulsar los tabs de rankings). Añadido `pointer-events-none` a ambos toasts.
  - **Segundo hallazgo:** los 5 botones de puntuación de `/rehearsal` desbordaban a 375 px (441 px) por el ancho mínimo de `.snes-button`; sustituido `w-full` por `flex-1 min-w-0 px-1`.
- **Tests:** specs actualizados para el nuevo estado de la ficha (sin «Añadido»; «Combatir» visible tras añadir; sin botones si ya es contacto y ya combatió).
- **Verificación:** `npm run lint`, `tsc` app/e2e, `npm test` (204 passed, 14 skipped), suite PW completa iphone-14 (86/86) y `npm run e2e:journey` (1/1).

## Pendiente / próximo foco

- Implementar los lotes D–F restantes de `documentacion/04-plan-y-riesgos/plan-feedback-2026-12-21.md` (a11y/OAuth, espejo de contactos en servidor y sondeo/avisos).
- Mantener `TODO.md` como fuente operativa; el detalle de las decisiones de avisos queda aquí y en las tareas de `TODO.md`.
- El lote A no tocó el servidor; en esta sesión solo se modificó código de la app (Home y componentes asociados) y documentación.
