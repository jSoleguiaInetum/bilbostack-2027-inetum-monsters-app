# BilboStack 2027 — Backend: Deno (dev) + Cloudflare Workers (prod) + Neon

Diario de la implementación del backend real. Rama: `backend-w-deno-deploy-neon`.
Fecha de inicio: 30 de noviembre de 2026.

Este documento complementa a `server/README.md` (operativa y comandos) y a
`AGENTS.md` §6 (contrato REST). Aquí se registran las decisiones, la arquitectura
y el estado del trabajo. El plan de hosting original (Deno Deploy) se cambió a
Cloudflare Workers el 4 de diciembre de 2026 al anunciarse su cierre (ver §15).

---

## 1. Contexto y decisión

### Punto de partida

La documentación original (`02-arquitectura-y-diseno/arquitectura-tecnica.md`)
planteaba **Supabase free tier** como backend all-in-one (PostgreSQL, Auth,
Realtime, Storage y Edge Functions) con coste 0 €/mes. Esa decisión quedó
derogada por la regla actual de `AGENTS.md` §6: **el backend no será Supabase** y
el frontend debe ser backend-agnóstico (puertos + adaptadores `local`/`api`).

El riesgo documentado que motivaba el cambio es **R19 (vendor lock-in)**: todo el
backend dependía de un único proveedor en free tier, sin alternativa si cae o
cambia condiciones el día del evento.

### Opciones evaluadas

| Opción | Estado | Motivo |
|---|---|---|
| Supabase | Descartada | Lock-in total a un proveedor (R19); regla actual del repo |
| Firebase | Descartada | Firestore NoSQL complica las queries relacionales del juego |
| Backend propio en VPS | Descartada en el plan original | "Sin presupuesto para hosting" |
| Redis | Descartada | Con ~1000 usuarios, PostgreSQL indexado resuelve los rankings |
| Next.js (SSR) | Descartada | No hay necesidad de SEO; SPA + PWA es suficiente |
| React Native / Flutter | Descartada | La PWA evita la fricción de instalar una app |
| Cloudflare Workers + D1 | Descartada | 100 000 peticiones/día con fallo duro; los rankings con polling podrían agotarlo a media tarde |
| Render free | Descartada | Auto-suspensión y cold start de ~50 s; inviable para el evento |
| **Deno Deploy + Neon** | **Elegida** | Era el **plan B ya documentado en R19**; 1 M peticiones/mes, sin cold starts, sin tarjeta y con PostgreSQL en la UE |

### Stack elegido

- **Runtime:** Deno 2 (TypeScript nativo, sin build).
- **Framework:** Hono 4.
- **Base de datos:** PostgreSQL en Neon free tier, región Frankfurt (GDPR, R09).
- **Driver:** `@neondatabase/serverless` (HTTP one-shot; sin pool persistente).
- **Coste:** 0 €/mes. Plan de escape: Deno Pro ~20 € por un mes si el evento
  supera los límites.

---

## 2. Arquitectura

```
server/
├── main.ts                  Deno.serve(app.fetch)
├── deno.json                tareas, imports (JSR + npm) y opciones de TS
├── migrations/              esquema y seeds idempotentes
├── scripts/migrate.ts       runner transaccional
└── src/
    ├── app.ts               Hono + CORS + manejo de errores + montaje de rutas
    ├── db.ts                cliente Neon lazy + helper queryRows
    ├── env.ts               configuración por variables de entorno (lazy)
    ├── errors.ts            AppError (400/401/404/409/501)
    ├── lib/                 lógica de dominio
    └── routes/              endpoints REST
```

### Modelo de datos

Migración `001_initial_schema.sql` (adaptada del modelo A.3 de la arquitectura):

- `users`, `sessions`
- `user_metrics`, `metrics_history`
- `contacts`, `battles`
- `achievement_definitions`, `user_achievements`
- `object_definitions`, `user_inventory`
- `mission_definitions`, `user_missions`
- `talks`, `checkins`
- `feature_flags`, `admin_qrs`, `qr_scans`

Índices para rankings (`expertise`, `aura_tech`), búsquedas por usuario y pares
únicos (`contacts`, `battles`).

### Autenticación y sesión

- **Registro/login con email + contraseña.** PBKDF2-SHA256, 210 000 iteraciones
  y sal por usuario mediante Web Crypto.
- **Cookie `bs_session` `HttpOnly`.** El token es opaco (32 bytes aleatorios); en
  la tabla `sessions` solo se guarda su `SHA-256`.
- **TTL de 7 días** (`SESSION_TTL_DAYS`). El TTL se aplica en la consulta
  (`expires_at > now()`).
- **Primer usuario registrado = admin**, igual que en el adaptador `local`.
- **OAuth** (`POST /auth/oauth/:provider`) devuelve **501** por ahora.
- **Cookies same-site:** con frontend en `app.dominio.com` y API en
  `api.dominio.com` (mismo dominio registrable) basta `SameSite=Lax`, que es lo
  que funciona en Safari/iOS. Con dominios distintos haría falta `SameSite=None`
  y se asumiría el riesgo de bloqueo de cookies de terceros.

### Autorización

- Endpoints **propia/admin**: exigen sesión y que el `:id` de la ruta coincida
  con el usuario de la cookie (o ser admin).
- Endpoints **admin**: exigen `role = 'admin'`.
- Públicos: rankings, dashboard público, charlas, feature flags, definiciones
  activas, objetos activos y `GET /users/:id`.

### CORS y errores

- CORS con `credentials: true` y lista exacta en `ALLOWED_ORIGINS`.
- Errores normalizados `{ message, code }` con los códigos que ya mapea
  `App/src/data/api/http-client.ts` (400/401/404/409/501).

---

## 3. Migraciones y seeds

| Migración | Contenido |
|---|---|
| `001_initial_schema.sql` | Esquema completo (17 tablas + `schema_migrations`, índices y constraints) |
| `002_seed_feature_flags.sql` | `inventory=false`, `missions=false` |
| `003_seed_content.sql` | 16 objetos, 12 logros, 7 misiones y 10 charlas |

El runner (`deno task db:migrate`) divide cada archivo por `;`, ejecuta todas las
sentencias en una transacción y registra la versión en `schema_migrations`.

Verificado en la base real: **16 objetos, 12 logros, 7 misiones, 10 charlas y 2
flags**.

---

## 4. Endpoints implementados

Detalle completo en `server/README.md`. Resumen:

- **Auth:** register, login, logout, session, oauth (501).
- **Usuarios:** `GET /users/:id` (público), `GET /users` y `PATCH /users/:id/role`
  (admin).
- **Métricas:** leer/inicializar y aplicar recompensas de la tabla (incluido el
  bonus por arquetipo distinto).
- **Contactos, combates y check-ins:** listar y añadir, con `409` en duplicados.
- **Logros:** CRUD de definiciones (admin), listar/reemplazar desbloqueados y
  `check` que evalúa en servidor.
- **Inventario y objetos:** CRUD de objetos (admin), listar inventario y entrega
  idempotente.
- **Misiones:** progreso y completado con recompensas y entrega de objetos.
- **Rankings:** 4 categorías (`expertise`, `aura`, `contacts`, `wins`) con top N
  y posición del usuario actual.
- **Dashboards:** público (stats, 4 rankings y evoluciones recientes) y admin
  (stats + medias).
- **Feature flags:** listar (público) y activar/desactivar (admin).
- **QRs de admin:** listar, crear y eliminar.

### Paridad con el frontend

Los DTOs replican exactamente lo que esperan los 17 adaptadores de
`App/src/data/api/`:

- camelCase en usuarios, métricas, logros, misiones, rankings y dashboards.
- snake_case en objetos (`benefit_type`, `icon_url`, `is_active`) e inventario
  (`object_id`, `obtained_at`).
- `{ message, code }` en errores.

---

## 5. Reglas de negocio replicadas

- **Tabla de recompensas** idéntica a `App/src/lib/metrics.ts` (registro,
  contactos, combates, charlas, logros, preguntas y misiones).
- **Bonus de rareza inicial** (Inusual 0 … Legendario +8).
- **Logros y misiones se evalúan en servidor**: no se confía en los contadores
  que envía el cliente. El cliente sigue aplicando la recompensa de logro
  (`metrics/rewards` con `achievement`) y entregando el objeto, tal como fija
  `AGENTS.md` §6.
- **Un combate por par**: `UNIQUE(user_id, opponent_id)` y `409` en duplicados.
- **Check-in y contacto idempotentes**: `ON CONFLICT DO NOTHING` y `409` para que
  el adaptador devuelva `false`.
- **Misiones**: completado atómico con `ON CONFLICT DO NOTHING RETURNING`; las
  recompensas se aplican solo a las misiones insertadas realmente.
- **Evoluciones recientes**: se recalculan sumando los deltas del historial de
  métricas y aplicando los umbrales 0/20/60/120.

---

## 6. Pruebas

Runner: Deno Test.

- **Unitarios:** hashing de contraseñas, validación de registro/login, tabla de
  recompensas, evaluación de logros, rutas/CORS.
- **Integración (Neon):** registro, cookie, sesión, logout, login, duplicados y
  un flujo completo de métricas → contactos → combates → check-in → logros →
  misiones → rankings → flags → CRUD de logros → CRUD de QRs → dashboards.

Resultado: **22 tests, 0 fallos** (`deno task test:integration`).

Comandos:

```powershell
deno task check
deno task test
deno task test:integration
deno task db:migrate
deno task dev
```

---

## 7. Operación y despliegue

### Local

```powershell
cd server
Copy-Item .env.example .env   # DATABASE_URL pooled de Neon
deno task db:migrate
deno task dev                 # http://localhost:8000
```

### Deno Deploy

- Proyecto con **root directory** `server` y **entrypoint** `server/main.ts`.
- Variables: `DATABASE_URL`, `ALLOWED_ORIGINS`, `COOKIE_SECURE=true`,
  `COOKIE_SAME_SITE=lax`.
- Dominio personalizado (`api.dominio.com`) para que la cookie sea same-site.

### Notas de operación

- **Neon free tier:** auto-suspensión; la primera consulta tras inactividad puede
  tardar ~0,5 s. Durante el evento el tráfico la mantiene despierta.
- **Sesiones expiradas:** pendiente de limpieza periódica.
- **Rate limit de registro:** pendiente (R04: ~800 registros en 30 min).
- **`/qr/resolve`:** no implementado porque el frontend resuelve los QR en
  cliente; hará falta si se firma el payload en servidor.

---

## 8. Decisiones y gotchas

- **`--env-file-if-exists` no existe en Deno 2.9.x.** Las tareas usan
  `--env-file=.env`.
- **Conexión pooled.** Neon ofrece conexión directa y pooled; se usa la pooled
  (recomendada para serverless). El `.env` debe llevar `sslmode=require`.
- **El driver HTTP no soporta sesiones/transacciones interactivas.** Las
  migraciones usan `sql.transaction([...])` con sentencias divididas por `;`.
- **`ReturnType<typeof neon>` pierde los genéricos.** `db.ts` tipa explícitamente
  `NeonQueryFunction<false, false>` y ofrece `queryRows<T>()` para `Promise.all`.
- **El `deno` instalado vía npm es un shim `.ps1`.** `deno task` funciona, pero
  herramientas que hagan `Start-Process` deben apuntar al `deno.exe` real.
- **CORS con credenciales** exige origen exacto y `Access-Control-Allow-Credentials`.
- **Primer usuario admin** se resuelve en el propio `INSERT` con
  `CASE WHEN EXISTS (SELECT 1 FROM users)`.

---

## 9. Pendiente (fase B3)

1. ~~Validar los 17 adaptadores de `App/src/data/api/` contra la API real con
   `VITE_DATA_MODE=api`.~~ (hecho el 3 de diciembre de 2026; ver §11)
2. ~~Firmar/versionar el payload QR (HMAC v2, lectura retrocompatible de v1).~~
   (hecho el 4 de diciembre de 2026; ver §12)
3. ~~OG dinámicos de tarjetas compartibles.~~
   (hecho el 4 de diciembre de 2026; ver §13)
4. ~~Rate limit de registro y limpieza de sesiones.~~
   (hecho el 4 de diciembre de 2026; ver §14)
5. ~~Deploy en Deno Deploy + dominio y repetir la prueba de carga con `--url`.~~
   (cambiado a **Cloudflare Workers** el 4 de diciembre de 2026; migración hecha
   y validada en local, ver §15; falta el `wrangler deploy` con cuenta real)
6. OAuth (Google/LinkedIn) si se decide mantenerlo.

---

## 10. Archivos clave

- `server/README.md` — puesta en marcha, endpoints, deploy y operación.
- `server/migrations/001_initial_schema.sql` — esquema.
- `server/src/lib/session.ts` — cookie y sesión.
- `server/src/lib/metrics.ts` — recompensas.
- `server/src/lib/achievements.ts` — condiciones y desbloqueo.
- `server/src/lib/missions.ts` — progreso y recompensas.
- `server/src/routes/flow.integration.test.ts` — flujo completo contra Neon.
- `App/src/data/api/api-repositories.integration.test.ts` — adaptadores `api`
  contra el server real (§11).

---

## 11. Validación de los adaptadores `api` contra la API real

Fecha: 3 de diciembre de 2026. Cierra el punto B3-1 (validar los adaptadores de
`App/src/data/api/`, hasta ahora solo probados con `fetch` mockeado).

### Entorno

- Deno 2.9.8 instalado en Windows vía el script oficial (`deno.exe` en
  `~/.deno/bin`).
- `server/.env` con la `DATABASE_URL` de Neon (región Frankfurt) y migraciones
  001–003 aplicadas; `deno task check` y `deno task test:integration` en verde.

### Suite de integración

`App/src/data/api/api-repositories.integration.test.ts` — 13 tests que ejercen
los 14 repositorios con sesión real de cookie:

- **Cookie jar de `fetch`:** los adaptadores usan `credentials: 'include'`; en
  Node las cookies no fluyen solas, así que el test envuelve `fetch` para
  inyectar la cookie de sesión y capturar el `Set-Cookie` de cada respuesta. Dos
  jars independientes (admin y participante) intercambiados antes de cada grupo
  de llamadas.
- **Activación opcional:** `describe.skipIf(!process.env.INTEGRATION_API_URL)`.
  Sin la variable, `npm test` sigue siendo hermético (180 tests con `fetch`
  mockeado); con ella, corre contra el server vivo:
  `deno task start` + `INTEGRATION_API_URL=http://127.0.0.1:8000 npx vitest run
  src/data/api/api-repositories.integration.test.ts`.
- **Re-ejecutable:** emails fijos (`integ-admin@example.com` /
  `integ-user@example.com`); si ya existen, el registro devuelve 409 y el test
  hace login. El admin fijo queda como primer usuario de la BD (rol admin) y se
  reutiliza en ejecuciones posteriores. Contactos, combates y check-ins usan
  ramas según "ya existe" para tolerar repeticiones.
- **Cobertura:** registro/login/cookie, endpoints públicos, métricas con bonus
  por arquetipo distinto, contactos, combates (409 por par), check-ins, logros,
  misiones, rankings, dashboards público y admin, inventario, feature flags,
  CRUD de logros/objetos/QRs y normalización de errores 400/401/403/409/501.

### Resultado

- **13/13 en verde, dos ejecuciones más una re-ejecución** (segunda pasada
  valida la rama de login y las ramas "ya existe"). Server Deno: 22/22.
  Frontend hermético: 180 pasados / 13 saltados.
- **Cero desviaciones de contrato.** La sospecha inicial de divergencia en
  `contact_diverse` era un error de aserción del test: tanto el server como el
  `applyReward` local fusionan el bonus en una única entrada `contact_add`
  (+5 Aura Tech).
- **Seeds verificados idénticos** (12 logros, 16 objetos, 7 misiones,
  10 charlas en ambos lados).

### Gotchas de la sesión

- `Start-Process` con `deno task start` dejó procesos zombis y el health check
  fallaba; la solución fue invocar directamente `deno.exe run ... main.ts` y
  hacer el health check contra `127.0.0.1` (no `localhost`, que puede resolver
  IPv6 en Windows).
- El server y el generador de la prueba de carga comparten CPU: el arnés de
  integración no interfere porque corre en paralelo al server sin generar
  carga.

### Siguiente

Firma HMAC v2 del payload QR, OG dinámicos, rate limit de registro y deploy en
Deno Deploy (tarea detallada en `TODO.md` → "Próximo foco").

---

## 12. Firma del payload QR (v2 HMAC)

Fecha: 4 de diciembre de 2026. Cierra el punto B3-2 y el ítem 1 del "Próximo
foco" de `TODO.md`. Motivación: el riesgo R14 (trampas) — hasta ahora el QR era
base64 de JSON sin firma y cualquiera podía fabricar uno válido con un editor
de texto (autofabricarse contactos, combates u objetos).

### Formato v2 y decisiones

- **Sobre firmado:** `{v: 2, iat, payload, sig}` en base64 de JSON UTF-8, con
  `sig = HMAC-SHA256(QR_SECRET, canonicalJson({v, iat, payload}))`. El JSON
  canónico ordena las claves recursivamente para que la firma sea estable
  aunque el JSON atraviese `jsonb` (que no preserva el orden de claves).
- **Solo se firman los QR de admin** (charla, NPC, misión, objeto, evento), que
  se generan en `POST /admin/qrs` con el secreto en el server. **Los QR de
  persona siguen siendo v1 sin firmar:** se generan en el navegador y firmarlos
  exigiría publicar el secreto. La validez de una persona la garantiza el
  server al resolver el QR (comprueba que el usuario existe y devuelve sus
  datos frescos, ignorando el name/archetype codificados) y al añadir el
  contacto.
- **`POST /qr/resolve` (con sesión)** es el punto de verificación del escáner:
  v2 con firma inválida → 400; base64/JSON inválido → 400; persona v1 inexistente
  → 404. El DTO de admin gana `content` (la cadena exacta a renderizar, con
  firma) además de `payload` (campos visibles para la tabla de `/admin`).
- **Retrocompatibilidad total de lectura:** el decoder acepta v1 y v2; las
  filas v1 creadas en Neon antes del firmado siguen servibles (el server
  reconstruye su `content` sin firma).
- **Sin `QR_SECRET` el server arranca** (env perezoso), pero crear/resolver QR
  firmados falla con error claro. Los tests fijan un secreto de prueba si el
  `.env` no lo trae.

### Frontend (backend-agnóstico, sin ramas de modo en la UI)

- `App/src/qr/qr-codec.ts`: `decodeQrContent` devuelve `{payload, signed}` en
  cualquier versión (la verificación de firma solo es posible server-side, así
  que aquí solo se detecta la versión). Exportado `toQrPayload` para validar
  la forma de un payload decodificado.
- Puerto `QrRepository.resolve(content)` con dos adaptadores: `local` decodifica
  y confía (no hay secreto en el cliente); `api` llama a `POST /qr/resolve` y
  mapea el DTO.
- `ScanPage` resuelve siempre vía repositorio (spinner "Verificando QR...") y
  rearma la cámara (`key` del scanner) si la verificación falla, mostrando el
  mensaje del server ("Firma del QR no válida", ...).
- `AdminQrs` renderiza `qr.content ?? encodeQRPayload(qr.payload)` (en modo
  `local` no hay firma y el QR es el v1 de siempre).

### Verificación

- Server: `deno check` + 27 tests contra Neon (25 unit + 2 de integración), con
  el flujo completo de resolve (QR firmado ok, payload falsificado → 400,
  garbage → 400, persona v1 conocida → datos frescos, persona inexistente → 404,
  sin sesión → 401).
- Frontend: 187 tests unitarios (codec v1/v2/UTF-8, adaptadores `local`/`api`
  con `fetch` mockeado), `lint` y `tsc -b` en verde; suite de integración 13/13
  contra el server vivo con `INTEGRATION_API_URL`.

### Gotchas de la sesión

- **`btoa(JSON.stringify(...))` no es base64 de UTF-8.** `btoa` opera en
  Latin-1: etiquetas con acentos ("Guardián") quedaban en mojibake al
  decodificar. Toda la codificación pasa por `TextEncoder` → bytes → `btoa`
  (igual que el `qr-codec` del frontend, que siempre lo hizo bien).
- **El roundtrip por `atob` para almacenar el sobre rompía UTF-8** por el mismo
  motivo; `signQrEnvelope` devuelve el objeto y se serializa una sola vez.
- **El test "ejerce el CRUD de admin" desbordaba el timeout de 5 s** tras
  añadirle ~8 roundtrips a Neon (~250-400 ms cada uno); subido a 20 s (su
  fallo en cascada dejaba `keptObjectId` sin asignar y rompía el test de
  inventario).

---

## 15. Migración de Deno Deploy a Cloudflare Workers

Fecha: 4 de diciembre de 2026. Deno anunció (9 oct 2026) que se une a
Cloudflare y que **Deno Deploy se apaga en abril de 2027**, antes del evento;
además el runtime Deno pierde desarrollo activo pasado 2027. Se decide migrar
la API a **Cloudflare Workers** (ruta oficial de migración de Deno, Hono nació
ahí, free tier 100k req/día) con **un solo Worker sirviendo API y SPA**: todo
en el mismo `*.workers.dev` → cookie `SameSite=Lax` same-site en iOS/Safari
sin comprar dominio, y assets estáticos dentro del mismo presupuesto de
peticiones.

### Qué cambió

- `worker.ts` (entrypoint de Workers): envía los prefijos de la API a la app
  Hono y todo lo demás al binding `ASSETS` con fallback a `index.html` (SPA).
- `src/lib/platform-env.ts`: env portable — bindings del Worker registrados
  por request vs `Deno.env` en dev/tests. `env.ts` lee a través de ahí;
  `cookieSecure` por defecto `true` en Workers (HTTPS).
- Fuente del OG **embebida en base64** (`og-font-b64.ts`, generada del TTF
  OFL): Workers no tiene sistema de archivos.
- Wasm de resvg **precompilado en build-time** (`assets/wasm/resvg.wasm.bin` +
  regla `CompiledWasm` de `wrangler.jsonc`): Workers no permite compilar wasm
  en runtime.
- `server/package.json`: deps npm (hono, neon, resvg-wasm) **solo para el
  bundling de wrangler**; Deno sigue usando `deno.json` para dev/tests.
- Mitigación del free tier: rankings y dashboard público pasan de 30 s a
  **60 s y solo refrescan con la pestaña visible** (más refresco inmediato al
  volver a ella); `/admin` se queda a 30 s (pocos usuarios).

### Conflictos y decisiones

- **`/rankings` es a la vez página del frontend y endpoint de la API.** Se
  resuelve por content negotiation: navegación de navegador
  (`Accept: text/html`) → SPA; cualquier otro cliente → JSON. `/dashboard`,
  `/qr` y `/admin` son páginas del frontend pero solo sus *subrutas* son API
  (`/dashboard/public`, `/qr/resolve`, `/admin/qrs`), así que no colisionan.
- **El free tier (100k req/día) cubre assets + API.** La carga local previa
  (200 VUs realistas: 885 req/s pico) es una cota que hay que re-validar con
  `loadtest --url` tras el deploy; el plan de 5 $/mes elimina el techo si el
  día del evento se queda corto.
- **CORS irrelevante en producción** (mismo origen), se mantiene para dev
  con Vite y para la suite de integración.

### Gotchas de la sesión

- **Workers prohibe compilar wasm en runtime** ("Wasm code generation
  disallowed by embedder"): `initWasm(url)` con fetch/CDN es imposible. La
  única vía es importar el wasm precompilado en build-time.
- **Vender el wasm como `.wasm.bin` + regla `CompiledWasm`**: con extensión
  `.wasm` a secas, Deno lo resuelve como módulo ES al caminar el import
  (`deno check` falla en `Import "wbg" not a dependency`). Con `.wasm.bin` +
  declaración ambiental global (`types/wasm-modules.d.ts`, script global sin
  imports/exports), Deno tipa el import sin resolver el binario, y esbuild lo
  compila. El `exclude` de `deno.json` NO corta el grafo de `deno check`.
- **Añadir `package.json` al server cambia la resolución de Deno**: con
  `worker.ts` en el grafo, Deno prioriza node_modules sobre el import map y
  exige `npm install`; la versión npm de resvg declara `initWasm(input)`
  obligatorio (la del caché Deno lo tenía opcional).
- **Múltiples `wrangler dev` zombis pugnando por el puerto**: matar
  genéricamente procesos `node` mató también al wrapper del harness de la
  sesión ("ChildProcess.kill"); hay que filtrar por línea de comando
  (`Win32_Process.CommandLine -match 'wrangler|workerd'`).
- `npx wrangler` lanzado vía `cmd /c` desde `Start-Process` no resuelve el
  binario local y queda colgado en el prompt de instalación: invocar
  `node node_modules/wrangler/bin/wrangler.js` directamente.

### Verificación

- Camino Deno intacto: `deno check` (main + worker + migrate), 34 unit y
  38/38 de integración contra Neon.
- `wrangler dev` local, end-to-end: `/health`, SPA (`/`, `/login`,
  assets/SVG), `/rankings` JSON vs SPA por `Accept`, registro con cookie y
  sesión mantenida, y **`/share/:id/image` devolviendo PNG 1200×630** (wasm
  precompilado + fuente base64 + assets self-served) en ~0,75 s.
- Frontend: `lint`, `tsc -b` y 188 tests en verde (polling 60 s cubierto por
  los tests de Rankings/Dashboard actualizados).

### Pendiente

El `wrangler deploy` real (requiere `npx wrangler login` de una cuenta) y la
re-validación de carga con `--url` contra la URL pública.

---

## 16. Deploy real en Cloudflare Workers

Fecha: 9 de diciembre de 2026. Con `wrangler login` hecho por el usuario, la
API y la SPA quedaron desplegadas en

**`https://bilbostack-2027.bilbostack-2027-server.workers.dev`**

(un solo Worker: `DATABASE_URL` y `QR_SECRET` como secrets; `PUBLIC_APP_URL`,
`MONSTER_ASSETS_URL`, `ALLOWED_ORIGINS`, cookies y rate limits como vars en
`wrangler.jsonc`; build de Vite con `VITE_DATA_MODE=api` apuntando a la URL).

### Gotchas de la sesión (los tres rompieron producción hasta encontrarlos)

- **PBKDF2: Workers limita WebCrypto a 100 000 iteraciones** ("Pbkdf2 failed:
  iteration counts above 100000 are not supported"). Teníamos 210 000 (norma
  OWASP para Node/Deno): el registro daba 500 en el edge aunque en
  `wrangler dev` local pasaba (workerd local no aplica el mismo tope).
  Fix: `ITERATIONS = 100_000` en `password.ts` (el formato ya embebe las
  iteraciones, así que los hashes 210k siguen verificables en Deno; en
  Workers `verifyPassword` los rechaza con catch en vez de tumbar el login).
  Los usuarios de test creados antes del fix se purgaron con el script nuevo
  `scripts/purge-test-users.ts`.
- **Error 1042 al self-fetch**: un Worker no puede hacer fetch a su propia URL
  pública en `*.workers.dev` (zona compartida de Cloudflare) — los assets del
  OG devolvían 404 con body "error code: 1042". Funcionó en local porque no
  hay edge en medio. Fix: servir los assets del OG desde el **binding `ASSETS`
  directamente** (`setPlatformAssets` en platform-env), sin salto HTTP; el
  OG pasó de 500 a PNG 1200×630 en ~1,5 s.
- **Un `wrangler.jsonc` accidental en la raíz del repo** (artefacto del login o
  de un init, con `name` = nombre del repo y `assets: "App"`, sin `main`)
  desplegó dos veces un worker duplicado que servía la carpeta fuente como
  estática. Borrado (verificando con `Test-Path`, porque un `Remove-Item`
  fallido no detiene el script) y worker duplicado eliminado con
  `wrangler delete`. Lección: ejecutar `wrangler` SIEMPRE desde `server/` y
  comprobar el nombre en la salida del deploy.

### Verificación en producción

- SPA (`/`, `/user/x`), assets SVG, `/rankings` JSON vs HTML por `Accept`,
  registro → cookie `Secure`+`Lax` → sesión mantenida → login reabierto: todo
  200 en HTTPS.
- **Suite de integración 13/13 contra la URL pública** (dos ejecuciones: antes
  y después de la purga de usuarios de test).
- **OG real**: `/share/:id/image` → PNG 88 KB en ~1-1,7 s, estable en 3
  intentos consecutivos.
- **Carga contra producción** (`loadtest --url`):
  - 50 VUs realistas 60 s: 15.680 peticiones, 0 errores, p95 209 ms — PASS.
  - 200 VUs realistas 30 s: 21.892 peticiones, 0 errores, 664 req/s, p95
    545 ms (descarga de assets desde el equipo, saturada por el ancho de
    banda; sin criterio de fallo real).
- **Criterios medidos directamente sobre la API** (keep-alive):
  - R-02 lecturas (`/talks`, `/rankings`, `/dashboard/public`): p50 ~75 ms,
    p95 ~150 ms → **✓ < 200 ms**.
  - R-03 escrituras (`POST /auth/login`: PBKDF2 + SELECT + INSERT sesión):
    p50 304 ms, p95 483 ms → **✓ < 500 ms**.
  - R-05 (100 combates simultáneos): pendiente de un test específico.

### Presupuesto del free tier

Las pruebas de hoy consumieron ~40-50k de las 100k peticiones/día. Los
informes quedan en `App/loadtest/results/prod-workers-*.json`. El día del
evento: si el techo se queda corto, el plan de 5 €/mes lo elimina.

---

## 13. OG dinámicos por tarjeta (`/share/:userId`)

Fecha: 4 de diciembre de 2026. Cierra el remanente de la story 27 y el punto
B3-3. Objetivo: que compartir el enlace de un asistente en LinkedIn/X muestre
su tarjeta (monstruo, métricas, rareza) como vista previa, sin JS en el
crawler.

### Decisiones

- **URL compartible = `${API}/share/:userId`**: HTML mínimo con `og:*`,
  `twitter:card` y `meta http-equiv=refresh` hacia `${PUBLIC_APP_URL}/user/:id`
  (los crawlers leen los metadatos; los humanos aterrizan en el perfil de la
  app). En modo `local` el frontend sigue compartiendo `/dashboard` (no hay
  server que sirva OG).
- **PNG 1200×630 renderizado al vuelo** con `@resvg/resvg-wasm` (sin satori:
  layout fijo, no hace falta flexbox). El SVG compone las **7 capas del
  monstruo como `<image>` con data URIs base64** (resvg las rasteriza), los
  textos en Press Start 2P (TTF OFL incluido en `server/assets/fonts/`), la
  paleta del `@theme` y las métricas reales de la BD.
- **Generación determinista duplicada** en `server/src/lib/monster.ts` (mismos
  segmentos del hash, mismas rarezas, mismos umbrales 0/20/60/120): mismo
  email → mismo monstruo que el frontend. Documentado en el archivo: cualquier
  cambio del generador del frontend debe reflejarse aquí.
- **Assets**: en dev se leen de `../App/public` (repo local); en producción,
  `MONSTER_ASSETS_URL` apunta al frontend desplegado con caché en memoria por
  asset.
- **Caché**: `Cache-Control: public, max-age=300` en la imagen; render
  bajo demanda (~200 ms), sin caché de PNG (1000 usuarios, no vale la pena).

### Gotchas de la sesión

- **`initWasm()` sin argumentos falla en Deno** ("Invalid URL: index_bg.wasm"):
  el paquete no deduce la base. Hay que pasarle la URL explícita, resuelta con
  `import.meta.resolve('@resvg/resvg-wasm')` cambiando `index.mjs` por
  `index_bg.wasm`.
- **`font.fontFiles` (paths) no carga fuentes en el build wasm** (renderiza sin
  texto, silenciosamente). El `.d.ts` público está desactualizado: el paquete
  2.6.2 sí acepta **`font.fontBuffers`** con los bytes TTF, y eso funciona.
  Verificado por diferenciación de renders (con/sin texto) porque el PNG no se
  puede inspeccionar visualmente desde el agente.
- **`new URL(relativePath, base)` con path absoluto (`/monster-assets/...`)
  descarta el directorio base**: hay que quitar la barra inicial y que el base
  termine en `/`.
- **Hono exige `Uint8Array<ArrayBuffer>`** como BodyInit: `resvg.render().asPng()`
  devuelve `Uint8Array<ArrayBufferLike>`; se copia a un buffer propio.

### Verificación

- PoC empírico de resvg (init + fuentes + capas) antes de escribir la ruta.
- Server: 30 unit (5 nuevos de `monster.ts`) + integración 33/33 contra Neon
  (HTML con OG, PNG con magic bytes y cabeceras, 404 de uuid desconocido y de
  basura).
- End-to-end manual: server vivo, registro, `GET /share/:id` con OG correctos
  y PNG de 43 KB / 1200×630.
- Frontend: 187 tests, `lint` y `tsc -b` en verde (el modo `local` no cambia de
  comportamiento, así que `ShareCardModal.test.tsx` pasa sin cambios).

### Pendiente (al desplegar)

Verificar en Deno Deploy: la resolución del wasm del paquete npm, la lectura de
la fuente desde disco y `MONSTER_ASSETS_URL` apuntando al frontend real. Si el
fs de Deploy no sirve, embeber la fuente en base64 (cambio de una línea).

---

## 14. Rate limit de auth y limpieza de sesiones

Fecha: 4 de diciembre de 2026. Cierra el punto B3-4 (riesgo R04 + deuda
operativa de sesiones).

### Decisiones

- **Ventana deslizante por IP en memoria** (`lib/rate-limit.ts`), sin
  dependencias ni tabla en BD. Registro: `REGISTER_RATE_MAX`/`WINDOW` (default
  60/min). Login: `LOGIN_RATE_MAX` (default 20/min). El umbral de registro es
  deliberadamente generoso: el WiFi institucional del venue comparte IP
  pública entre cientos de asistentes legítimos; el objetivo de R04 es frenar
  scripts (cientos/seg), no personas.
- **429 con `Retry-After` y código `RATE_LIMIT`** (nuevo `tooManyRequests` en
  errores). El frontend mapea 429 → `DataError('RATE_LIMIT')` y las páginas de
  login/registro muestran el mensaje del server tal cual.
- **IP del cliente**: primer hop de `x-forwarded-for` (lo inyecta el edge de
  Deno Deploy), fallback `cf-connecting-ip`, else `unknown` (dev local).
- **Sesiones expiradas sin cron**: cada `SESSION_CLEANUP_MINUTES` (default 60),
  un login exitoso dispara el `DELETE` (índice `idx_sessions_expires` ya
  existía en la migración 001). Best-effort: un fallo no tumba el login. En
  Deploy, el estado "última limpieza" es por isolate y se resetea al reciclar:
  aceptable.
- **Límite por isolate en Deploy**: documentado como limitación; suficiente
  para el modelo de amenaza.

### Gotchas de la sesión

- **Interpolación `${...}` dentro del texto de un template `sql`** convierte el
  valor en parámetro de Postgres aunque esté dentro de un literal SQL
  ('expired-hash-$1'): Neon responde "could not determine data type". Sacar los
  literales a variables antes de interpolar.
- **Los tests de integración comparten proceso y limitadores**: para ejercer
  el 429 sin contaminar a otros tests, se usa una "IP" única por ejecución vía
  `x-forwarded-for` (el limitador la usa verbatim como clave) y los umbrales
  se ajustan con `Deno.env.set` dentro del test, restaurando en `finally`.
  El resto de suites registra ~8 usuarios desde `unknown`, muy por debajo del
  default de 60.

### Verificación

- Server: 4 unit del limiter + 38/38 de integración contra Neon (429 en
  registro y login con `Retry-After` y código, aislamiento por IP, login
  limpia la sesión expirada y respeta la vigente).
- Frontend: 188 tests, `lint` y `tsc -b` en verde; suite de integración 13/13
  contra el server vivo con los limiters activos (los defaults no interfieren
  con el flujo de la suite).
