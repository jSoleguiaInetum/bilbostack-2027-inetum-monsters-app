# Guía completa del ensayo general — BilboStack 2027 Monsters App

**Fecha de emisión:** 27 de diciembre de 2026  
**Estado:** Fase 4 · ensayo general (historias 29–30) + preparación del content freeze  
**URL bajo prueba (producción):** `https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev`  
**Versión desplegada:** Worker `cef11765-d996-4627-8249-b7740e7fd5c5` · migración `010` · flag `syncBattles` **activado**

> Objetivo: ejecutar **una vez, de principio a fin y en condiciones reales** todo lo que el usuario hará el día del evento, con especial atención a lo que Playwright no puede cubrir (cámara real, redes móviles, WebSocket en dos móviles, PWA, navegadores in-app y proyector).  
> Referencias: [`pruebas-con-usuarios.html`](pruebas-con-usuarios.html) (checklist de ~129 casillas por perfil), [`runbook-dia-del-evento.md`](runbook-dia-del-evento.md) (operativa del día D), [`plan-combate-sincrono-2026-12-25.md`](plan-combate-sincrono-2026-12-25.md) §13, [`TODO.md`](../../TODO.md).

---

## 1. Alcance, equipo y duración

### Qué se ensaya

| Bloque | Qué cubre | Por qué en físico |
|---|---|---|
| A · Público y guards | `/`, `/dashboard`, `/rankings`, `/dashboard-public-results`, rutas protegidas | Navegación real, 375 px, proyector |
| B · Onboarding | Registro email/contraseña + OAuth LinkedIn | Cuenta real de LinkedIn y viewport post-login |
| C · Ciclo del participante | Mi QR, escáner, contactos, combate simulado, charlas, logros, compartir | Cámara, permisos, luz, PNG/OG en redes |
| D · **Combate síncrono** | Retos WS, 3 rondas, recarga, modo avión, abandono, flag en caliente | Dos móviles, red real y temporización humana |
| E · Admin y flags | CRUD, `pageSize`, QRs v2 impresos, interruptor `syncBattles` | Impresión y escaneo de QRs físicos |
| F · Robustez | PWA, offline, webviews, datos móviles/3G, batería | Hardware y sistema operativo |

**Duración estimada:** 2–3 h con 3 dispositivos y 2–3 personas.

### Equipo mínimo

| Rol | Dispositivo | Responsabilidad |
|---|---|---|
| Persona A | **iPhone Safari** (iOS real) | Onboarding, cámara, PWA, retador del combate síncrono |
| Persona B | **Android Chrome** (gama media, datos móviles) | Retado, escáner, combate síncrono, viewport post-LinkedIn |
| Persona C / operador | Portátil + **tercer móvil** opcional + proyector/TV | Admin, `/dashboard-public-results`, tercer usuario (ocupado/rechazo), toma de notas |

Si solo hay 2 personas, el portátil puede hacer de A y un móvil de B; el bloque D **necesita dos sesiones simultáneas** (dos navegadores o dos móviles).

### Cuentas y datos de prueba

- Usa emails **reales de prueba** del equipo (`ensayo-a@…`, `ensayo-b@…`, `ensayo-admin@…`) con arquetipos distintos (p. ej. `developer`, `ux`, `product`). El email determina la criatura de forma determinista: **un email nuevo = criatura nueva**.
- **No ejecutes `reset-all-users`.** Para limpiar al final: `deno task purge-test-users --yes` (solo borra `@example.com`) o borra los usuarios concretos desde `/admin/users` / `deno task reset-user <email>`.
- Si los participantes comparten WiFi de oficina, el rate limit es **60 registros/min/IP** y **20 logins/min/IP** (`429 RATE_LIMIT`): escalona los registros o usa datos móviles para no confundir una limitación esperada con un fallo.
- El admin es el primer usuario registrado tras la purga, o se promociona con `deno task promote-admin <email>` desde `server/`.

---

## 2. Preparación (antes de empezar)

### 2.1 Comprobaciones técnicas (T−1 / 60 min antes)

Ejecutar desde la raíz del repo salvo indicación:

```powershell
# 1. Salud y estado de flags
curl https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev/health
curl https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev/feature-flags

# 2. Despertar Neon (free tier se suspende por inactividad; la 1ª petición tarda ~0,5 s)
curl https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev/dashboard

# 3. Regresión de la capa api contra prod (14/14)
cd App
$env:INTEGRATION_API_URL='https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev'
npx vitest run src/data/api/api-repositories.integration.test.ts

# 4. Smoke de dos WebSockets del combate síncrono (restaura flag y borra usuarios en finally)
cd ../server
deno run --allow-net --allow-env --allow-read --env-file=.env scripts/sync-smoke.ts https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev

# 5. Backup de la BD antes de tocar nada
pg_dump "$env:DATABASE_URL" -F c -f backup-ensayo.dump
```

**Checklist de pre-flight:**

- [ ] `/health` responde `{"status":"ok"}`.
- [ ] `/feature-flags` devuelve 16 flags; `syncBattles: true`.
- [ ] Integración API 14/14 y smoke `Smoke OK: sala finished, 2 battles, 2 contactos`.
- [ ] `npx wrangler tail` abierto en una terminal (`server/`) para ver logs en vivo.
- [ ] Sin usuarios de prueba previos que ensucien los rankings (`deno task purge-test-users --yes` si procede; no usar `reset-all-users`).
- [ ] **No hay deploy previsto durante el ensayo** salvo P0; la regla de oro del runbook aplica también aquí.

### 2.2 Decisiones que hay que cerrar antes del bloque E

Estas decisiones las toma el operador en `/admin/flags` y se anotan en el acta:

| Flag / ajuste | Estado actual en prod | Decisión del ensayo |
|---|---|---|
| `syncBattles` | **ON** | Probar ON y apagar en caliente en D.10; dejar **ON** al terminar |
| `inventory` | OFF | Probar acceso bloqueado; decidir si se enciende el día D |
| `missions` | OFF | Probar acceso bloqueado; decidir si se enciende el día D |
| `resultsMonsters`, `resultsQr`, 10 × `resultsRankings*` | ON | Verificar apagado/encendido individual en E.5 y F del proyector |
| `pageSize` (`/admin/flags` → Ajustes generales) | 20 | Verificar cambio (p. ej. 5) en Historial y Contactos; restaurar 20 |

---

## 3. Ejecución paso a paso

> Cada bloque tiene **resultado esperado**. Si un paso falla, anótalo en el acta (§5) con dispositivo, hora, URL y captura antes de seguir; no reintentes en silencio.

### Bloque A — Visitante y pantalla pública (10 min)

1. En el **portátil sin sesión** (o incógnito), abrir `/`: ver Home pública sin error ni redirección a login.
2. Abrir `/dashboard`: 4 rankings, estadísticas globales y evoluciones recientes.
3. Abrir `/rankings`: **11 categorías** (expertise total, 8 arquetipos, victorias, aura), top 20 y desempate por tiempos de respuesta.
4. Abrir `/dashboard-public-results` en el **proyector/TV a 1080p**: carrusel de monstruos (rota cada 6 s), rankings top 5 por panel y hueco del QR de la URL de la app. **Verificar que no aparece ningún email.**
5. Escanear el QR de la pantalla pública con un móvil: debe abrir la URL de producción de la app.
6. Intentar abrir rutas protegidas sin sesión: `/my-monster`, `/qr`, `/scan`, `/contacts`, `/achievements`, `/inventory`, `/missions`, `/admin`, `/battle/waiting/test`, `/battle/sync/test`, `/rehearsal`. **Resultado esperado:** redirección a `/login` o `/` (en `/battle/*` con `syncBattles` apagado, redirección a `/` sin romper la app).
7. Comprobar a **375 px** (iPhone SE o DevTools) que no hay desbordamiento horizontal y que el nav inferior tiene exactamente **4 tabs**: Monstruo, Escanear, QR, Logros.

### Bloque B — Onboarding y OAuth (20 min)

**B.1 · Registro con email (A en iPhone, B en Android)**

1. Abrir `/register` en A; registrarse con email único, contraseña válida y arquetipo `developer`. Cronometrar: **objetivo < 90 s** hasta ver la criatura.
2. Comprobar que el SVG se carga (7 capas) y que la criatura es determinista: cerrar sesión y volver a entrar → **misma criatura, mismas métricas**.
3. Repetir en B con arquetipo `ux` y otro email.
4. Probar errores: email ya registrado, contraseña corta, campos vacíos, login con contraseña incorrecta. **Resultado esperado:** mensaje inline legible, sin errores de página.
5. Ajustar zoom/iOS: comprobar que los inputs no hacen auto-zoom al enfocar (16 px) y que la pantalla no queda “encogida” tras login/registro.

**B.2 · LinkedIn real (B o A)**

1. En `/login` pulsar **“in LinkedIn”** (botón azul de marca; solo LinkedIn, Google eliminado).
2. Autorizar con una cuenta real del equipo; verificar que vuelve a la app con sesión iniciada y **sin pedir contraseña**.
3. Probar dos casos: email ya existente (vincula a la misma criatura y métricas) y email nuevo (crea cuenta con la criatura derivada de ese email).
4. Cerrar sesión y volver a entrar con LinkedIn.
5. **Pendiente específico a resolver:** comprobar el **viewport Android post-LinkedIn** (no debe quedar encogido ni con zoom anómalo). Si falla, registrar prioridad P1 en el acta.

### Bloque C — Ciclo completo del participante (35 min)

Ejecutar en A y B, con cámara real:

1. **Home (`/`):** monstruo, ⚡ Expertise y ✨ Aura Tech, nivel derivado, próxima evolución con barra de progreso, 3 logros recientes y accesos de 1 tap. Abrir las cajitas Evolución, Inventario, Historial, Contactos y Tarjeta; comprobar scroll suave y sin solapamientos.
2. **Mi QR (`/qr`):** mostrar el QR personal en pantalla; B lo escanea desde ~30–50 cm con luz normal y con poca luz. **Resultado esperado:** se abre la ficha de A con su monstruo y botones correctos.
3. **Escaneo y contacto:** B escanea el QR de A → «Añadir contacto» → verificar en `/contacts` el icono 🤝 y el +2 Aura Tech (+3 extra si arquetipo distinto, que es el caso `developer`/`ux`). A escanea el de B para tener contacto mutuo.
4. **Combate simulado (comprobación del fallback):** en el portátil con build `local` (o apagando temporalmente `syncBattles` en D.10), librar un combate: 3 preguntas (2 del arquetipo propio + 1 de otro), timer 10 s, acierto +1 al arquetipo de la pregunta, recompensa final solo Aura (+5 victoria / +3 empate / +1 derrota). Verificar que «Combatir» desaparece de la ficha tras combatir o añadir contacto.
5. **Check-in de charla:** escanear un **QR impreso** de charla generado desde `/admin/qrs` (v2 firmado). **Resultado esperado:** `+5 Aura Tech`, check-in registrado y resolución vía `POST /qr/resolve`. Repetir el mismo QR: idempotente (sin recompensa duplicada). Probar también un QR manipulado: rechazado.
6. **Logros y tarjeta:** abrir `/achievements`, comprobar logros desbloqueados, toast de +2 Aura y entrega de objeto si aplica. Desde Mi Criatura y desde un logro, descargar la **tarjeta PNG** y compartir por LinkedIn/X; comprobar que el enlace compartido (`/share/:userId` en modo `api`) muestra el preview OG con la criatura y el nombre correctos.
7. **Rankings y dashboards:** abrir `/rankings` y `/dashboard` en A mientras B hace una acción; tras el refresco (30 s, solo pestaña visible) deben aparecer los datos nuevos y la posición propia.
8. **Flags apagados:** intentar abrir `/inventory` y `/missions` directamente → redirección a `/` y sin accesos en Home.

### Bloque D — Combate síncrono en dos móviles reales (45 min) ⭐

> **Prerrequisito:** `syncBattles: true` en prod (verificado en §2.1). A en iPhone Safari, B en Android Chrome, ambos con datos reales. El operador abre `npx wrangler tail` y `/admin/flags` en el portátil.

| Paso | Acción | Resultado esperado |
|---|---|---|
| D.1 | A muestra su QR; **B escanea el QR de A** y entra en la ficha de A | «Combatir» visible en B (A es no contacto, no combatido, no self) |
| D.2 | B pulsa **«Combatir»** | B en `/battle/waiting/:roomId` con cuenta atrás de **90 s**; **A recibe el modal por WebSocket** del buzón |
| D.3 | A pulsa **Aceptar** | Ambos entran en `/battle/sync/:roomId`; 3 rondas de **10 s** con reloj de servidor (`serverNow`) |
| D.4 | Ambos responden las 3 rondas | Resultado coherente en ambos; solo se resalta la **opción elegida** (nunca se revela la correcta no elegida ni las respuestas del rival antes del reveal) |
| D.5 | Volver a la ficha del otro en ambos móviles | «Combatir» **desaparece** en ambas; estado «Ya es tu contacto» / «Ya combatiste»; 2 filas en `battles` y contactos espejo en servidor |
| D.6 | Con un tercer usuario C: A reta a B mientras B está ocupado | A ve **«No es posible retar a [B]»** (`OPPONENT_BUSY`) |
| D.7 | C reta a B; B pulsa **Rechazar** | C ve **«[nombre] ha rechazado el combate»** en la pantalla de espera |
| D.8 | A y B se retan de forma cruzada casi simultánea (A→B y B→A) | Las dos peticiones **fusionan una sola sala**; no se crean dos salas ni se duplican recompensas |
| D.9 | A cancela un reto antes de 90 s; dejar otro expirar sin aceptar | Cancelación inmediata / expiración a los 90 s sin recompensas; en espera aparece el estado `expired` |
| D.10 | **Recarga en mitad de una ronda** en B (F5 / recargar PWA) | B vuelve a la sala desde el **snapshot del servidor** con la ronda correcta, sin perder el turno ni duplicar recompensas |
| D.11 | **Modo avión 5 s** en A durante una ronda, luego desactivar | Reconexión automática del buzón/sala con backoff; reloj ajustado por `serverNow`; Bloqueo/Reveal coherentes en A y B |
| D.12 | **Abandono mutuo > 60 s** (ambos cierran la sala sin responder) y una sala estancada > 10 min (si el tiempo lo permite; si no, verificar por logs/alarmas del DO) | Sala cancelada **sin recompensas**; salas estancadas expiran por alarmas del Durable Object |
| D.13 | En `/admin/flags`, **apagar `syncBattles` en caliente** y retar de nuevo | Sin deploy, los nuevos combates vuelven al **simulado** y `/battle/waiting|sync/*` deja de ser accesible; **volver a encender `syncBattles`** restaura el flujo síncrono |
| D.14 | Revisar `wrangler tail` | Sin 500, sin errores de `finalizeRoom` HMAC, sin escrituras duplicadas |

**Nota conocida (no bloqueante):** al abrir la ficha de otro usuario puede aparecer en consola un `401 GET /users/:id/metrics` preexistente (el backend restringe métricas a self/admin y la ficha lo captura). No es regressions del combate síncrono; documentarlo en el acta.

### Bloque E — Admin, ajustes y QRs impresos (25 min)

1. Entrar con cuenta admin y recorrer `/admin`, `/admin/users`, `/admin/flags`, `/admin/achievements`, `/admin/objects`, `/admin/qrs` y «Resultados públicos» del menú superior.
2. En `/admin/users`: buscar por nombre/email, filtrar por rol y arquetipo, promocionar un participante a admin y revertirlo.
3. En `/admin/achievements`: crear, editar, activar/desactivar y eliminar un logro de prueba, asignar objeto de recompensa. Comprobar que el cambio se refleja en el participante.
4. En `/admin/objects`: crear, editar, activar/desactivar y eliminar un objeto de prueba.
5. En `/admin/flags`: alternar `inventory`, `missions`, `syncBattles` y flags de pantalla de evento (`resultsMonsters`, `resultsQr`, y al menos uno de los 10 `resultsRankings*`); comprobar en la app que ocultan el acceso directo y el bloque correspondiente. **Restaurar valores al finalizar.**
6. En «Ajustes generales»: cambiar `pageSize` a 5, comprobar paginación en Historial y `/contacts`, y **restaurar a 20**.
7. En `/admin/qrs`: generar QRs de **charla, NPC, misión, objeto y evento**, descargar PNG e **imprimir al menos 2** (una charla y un objeto). Verificar en físico que el QR v2 firmado resuelve al escanearlo y que los de persona siguen siendo v1.
8. Comprobar que `/admin` refresca sus estadísticas cada 30 s y que al cerrar sesión deja de ser accesible.

### Bloque F — PWA, redes, webviews y proyector (25 min)

1. **PWA install:** en A (Safari iOS) y B (Chrome Android), «Añadir a pantalla de inicio»; cerrar y abrir desde el icono; verificar sesión persistente, icono, pantalla de arranque y que el service worker está registrado (solo en producción).
2. **Offline:** tras el primer arranque, activar modo avión y abrir la PWA: debe mostrar el shell cacheado / `offline.html` legible. Volver a conectar y comprobar que recupera datos.
3. **Navegadores in-app:** abrir la URL desde un enlace en LinkedIn, WhatsApp o Instagram; comprobar el aviso «Abrir en navegador», que el login/cookie funciona al abrir en Safari/Chrome externo y que la cámara pide permiso.
4. **Red móvil / 3G:** en B con datos móviles (o limitación de red a 3G), medir tiempo hasta primer render útil (TTFMP) y probar registro, escaneo y un reto síncrono. Anotar latencias.
5. **Cámara física:** QR impreso a 30–50 cm, QR en pantalla de otro móvil, poca luz y distancia corta.
6. **Proyector/TV:** `/dashboard-public-results` a 1080p, legibilidad a distancia, rotación cada 6 s, refresco a los 30 s con pestaña visible y **sin refresco en segundo plano**; apagar y encender secciones desde `/admin/flags` y comprobar que desaparecen sin peticiones innecesarias.

---

## 4. Criterios de aceptación del ensayo (Go / No-Go)

**GO** para el día del evento si:

- [ ] Bloques A–F completados sin **incidencias bloqueantes** (P0: registro/imposible jugar; P1: combate síncrono inestable en dos móviles).
- [ ] Registro + criatura en < 90 s en ambos sistemas operativos.
- [ ] Cámara real resuelve QR de persona y QR v2 impresos, incluido check-in de charla.
- [ ] Combate síncrono completo en dos móviles reales: reto → WS → 3 rondas → resultado cruzado → desaparición de «Combatir», **más recarga, modo avión, abandono y flag en caliente**.
- [ ] OAuth LinkedIn real (cuenta del equipo) y viewport Android post-login correcto, o decisión explícita de dejarlo documentado como limitación conocida.
- [ ] PWA instalada y sesión persistente en iOS y Android; offline legible.
- [ ] `/dashboard-public-results` legible en el proyector y sin emails.
- [ ] Backups hechos, flags restaurados a los valores acordados y BD de prueba limpia.

**NO-GO / plan B** si falla algo bloqueante:

| Síntoma | Acción inmediata |
|---|---|
| Inestabilidad del combate síncrono en móviles reales | **Apagar `syncBattles` en `/admin/flags`**: toda la app vuelve al combate simulado sin deploy |
| Caída del Worker / 500 masivo | `npx wrangler rollback` desde `server/` (segundos); no investigar durante el pico |
| Neon dormida / lentitud | 2–3 peticiones a `/health` y `/dashboard`; si el free tier se satura, activar plan de 5 €/mes desde el dashboard de Cloudflare |
| 429 masivos en registro | Comprobar NAT compartido (60/min/IP es esperado); si no cede, valorar `REGISTER_RATE_MAX` (P1, solo fuera del evento) |
| Cámara bloqueada en webview | Banner «Abrir en navegador» + QR impreso como alternativa física |
| PWA/SW roto en iOS | Usar Safari normal (URL directa) y anotar incidencia |

---

## 5. Acta del ensayo y recogida de feedback

> **Importante:** `/rehearsal` (siembra, reset y export de feedback) **solo funciona en `VITE_DATA_MODE=local`**. En producción (`api`), `RehearsalRepository` devuelve `NOT_IMPLEMENTED`. Por tanto, en el ensayo sobre prod el feedback se recoge en un formulario/hoja compartida; no intentes usar `/rehearsal` para exportar opiniones ni para sembrar datos.

Plantilla por incidencia:

| Campo | Ejemplo |
|---|---|
| Hora y bloque | 11:42 · D.11 (modo avión) |
| Dispositivo / SO / navegador | iPhone 14 · iOS 18 · Safari |
| Red | WiFi venue / 4G / 3G simulada |
| Paso y URL | `/battle/sync/<roomId>` |
| Esperado vs observado | Reconexión automática vs pantalla bloqueada 8 s |
| Evidencia | captura + `wrangler tail` (hora) |
| Severidad | P0 / P1 / P2 / cosmético |
| Decisión | arreglar antes del evento / mitigar con flag / aceptar |

Preguntas de percepción para los participantes del ensayo (1–5 + comentario):
1. ¿Entendí qué hacer nada más abrir la app sin ayuda?
2. ¿Fue fácil encontrar Mi QR y Escanear?
3. ¿El combate (simulado y síncrono) se sintió claro y justo?
4. ¿Entendí para qué sirven ⚡ Expertise y ✨ Aura Tech y mi evolución?
5. ¿El escáner respondió rápido y dio feedback claro?
6. ¿Quise compartir mi criatura / tarjeta?

---

## 6. Cierre del ensayo y content freeze

1. **Restaurar flags** a los valores decididos para el día D (`syncBattles` y pantalla de evento ON; `inventory`/`missions` según decisión; `pageSize=20`).
2. **Limpiar datos de prueba:** `cd server && deno task purge-test-users --yes` (solo `@example.com`) o borrar los correos de ensayo uno a uno; **nunca `reset-all-users`**. Verificar 0 salas activas y 0 combates síncronos de prueba.
3. **Backup de cierre:** `pg_dump "$env:DATABASE_URL" -F c -f backup-post-ensayo.dump`.
4. **Content freeze:** a partir de este momento no se tocan charlas, preguntas, logros, objetos, misiones ni QRs salvo P0. Cualquier cambio pasa por el runbook del día del evento.
5. **Tareas derivadas a `TODO.md`:** mover incidencias P0/P1 a la lista viva con responsable; confirmar la decisión de `inventory`/`missions` y el alcance final del ensayo del 17 feb (`[?]` en `TODO.md`).
6. **Pendientes técnicos que el ensayo no sustituye:**
   - **R-05:** prueba de carga k6 de combates simultáneos (mín. 10 pares, objetivo 100) contra `/battles/challenges` + WS.
   - Prueba de carga del build estático servido por el Worker con la URL nueva (`node App/loadtest/loadtest.mjs --url <URL> --users 200 --duration 120`).
   - Validación del preview HTML/OG end-to-end en LinkedIn/X.
   - Nota de privacidad R-09.

---

## 7. Apéndice: comandos y mapa rápido

```powershell
# Desde server/
npx wrangler tail                              # logs en vivo de prod
deno task db:migrate                           # estado de migraciones (010 aplicada)
deno task promote-admin <email>                # dar rol admin
deno task purge-test-users --yes               # borrar usuarios @example.com
deno run --allow-net --allow-env --allow-read --env-file=.env scripts/sync-smoke.ts https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev

# Desde App/
npm run lint; npm test; npx tsc -p tsconfig.app.json --noEmit
npm run e2e; npm run e2e:journey
node loadtest/loadtest.mjs --url https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev --users 200 --duration 120
```

**Rutas clave:** `/` Home · `/my-monster` · `/qr` · `/scan` · `/user/:id` · `/contacts` · `/rankings` · `/achievements` · `/inventory` (flag) · `/missions` (flag) · `/battle/:id` simulado · `/battle/waiting/:roomId` y `/battle/sync/:roomId` síncrono · `/talk-checkin` · `/qr-info` · `/dashboard` · `/dashboard-public-results` · `/admin` (+ `/users`, `/flags`, `/achievements`, `/objects`, `/qrs`).

**Flags en `/admin/flags` (16):** `inventory`, `missions`, `syncBattles`, `resultsMonsters`, `resultsQr`, `resultsRankingsExpertise`, `resultsRankingsExpertise<arquetipo>` ×8, `resultsRankingsWins`, `resultsRankingsAura`.
