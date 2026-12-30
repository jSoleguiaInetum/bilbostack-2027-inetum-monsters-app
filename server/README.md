# Backend — BilboStack 2027 API

Servidor REST de la app de BilboStack 2027. Implementa el contrato de `AGENTS.md` §6 para que el
frontend funcione con `VITE_DATA_MODE=api`.

- **Runtime:** [Deno](https://deno.com/) 2 (TypeScript nativo, sin build).
- **Framework:** [Hono](https://hono.dev/) 4 (router y middlewares).
- **Base de datos:** PostgreSQL en [Neon](https://neon.com/) free tier (región Frankfurt por GDPR) + Durable Objects SQLite (Cloudflare) para el combate síncrono.
- **Sesión:** cookie `HttpOnly` opaca; en la tabla `sessions` solo se guarda el `SHA-256` del token.
- **Contraseñas:** PBKDF2-SHA256 (100 000 iteraciones en Workers por límite de WebCrypto; el formato embebe las iteraciones) con sal por usuario.
- **Coste:** 0 €/mes (Cloudflare Workers Free + Neon Free; el mes del evento, 5 €/mes elimina el tope de peticiones si hiciera falta).

> Rama: `backend-w-deno-deploy-neon`.

## 1. Lo que tienes que hacer tú (una sola vez)

1. **Instalar Deno** (recomendado, en PowerShell):
   ```powershell
   irm https://deno.land/install.ps1 | iex
   ```
   Cierra y reabre la terminal y comprueba con `deno --version`.

2. **Crear la base de datos en Neon:**
   - Entra en <https://console.neon.tech/> con GitHub (no pide tarjeta).
   - Crea un proyecto en **Frankfurt (eu-central-1)**.
   - En **Connection Details**, copia la **Pooled connection** (`...-pooler...`, `sslmode=require`).

3. **Configurar el servidor:**
   ```powershell
   cd server
   Copy-Item .env.example .env
   # pega tu connection string en DATABASE_URL
   deno task db:migrate
   deno task dev
   ```

4. **Comprobar que vive:**
   ```powershell
   curl http://localhost:8000/health
   # {"status":"ok","service":"bilbostack-api"}
   ```

5. **(Opcional) conectar el frontend en local:** crea `App/.env.local`:
   ```
   VITE_DATA_MODE=api
   VITE_API_BASE_URL=http://localhost:8000
   ```
   y arranca el frontend con Node 20+ (`npm run dev`).

## 2. Endpoints implementados (fases B1–B2)

Públicos: `/`, `/health`, `/talks`, `/rankings`, `/dashboard/public`, `/objects`,
`/achievements/definitions`, `/feature-flags` y `/settings`.

| Método            | Ruta                                 | Auth         | Descripción                                    |
| ----------------- | ------------------------------------ | ------------ | ---------------------------------------------- |
| POST              | `/auth/register`                     | —            | Registro; el primer usuario es `admin`         |
| POST              | `/auth/login`                        | —            | Login con email + contraseña                   |
| POST              | `/auth/logout`                       | cookie       | Cierra sesión (204)                            |
| GET               | `/auth/session`                      | cookie       | Usuario de la cookie o 401                     |
| GET               | `/auth/oauth/:provider/start`        | —            | Inicia OAuth (redirect al proveedor)           |
| GET               | `/auth/oauth/:provider/callback`     | —            | Callback OAuth: crea sesión y redirige al front |
| POST              | `/auth/oauth/:provider`              | —            | Compatibilidad legacy (501; usar GET /start)   |
| GET               | `/users/:id`                         | —            | Usuario por id o 404                           |
| GET               | `/users`                             | admin        | Listado de usuarios                            |
| PATCH             | `/users/:id/role`                    | admin        | Cambiar rol participante ↔ admin               |
| GET/POST          | `/users/:id/metrics`                 | propia/admin | Leer o inicializar métricas                    |
| POST              | `/users/:id/metrics/rewards`         | propia/admin | Aplicar recompensa de la tabla                 |
| GET/POST          | `/users/:id/contacts`                | propia/admin | Listar o añadir contacto                       |
| GET/POST          | `/users/:id/battles`                 | propia/admin | Listar o guardar combate                       |
| GET/POST          | `/users/:id/checkins`                | propia/admin | Listar o registrar check-in                    |
| GET               | `/users/:id/achievements`            | propia/admin | Logros desbloqueados                           |
| PUT               | `/users/:id/achievements`            | propia/admin | Reemplazar logros desbloqueados                |
| POST              | `/users/:id/achievements/check`      | propia/admin | Evaluar y desbloquear logros                   |
| GET/POST          | `/users/:id/inventory`               | propia/admin | Inventario del usuario                         |
| GET               | `/users/:id/missions`                | propia/admin | Progreso de misiones                           |
| POST              | `/users/:id/missions/check`          | propia/admin | Completar misiones pendientes                  |
| GET               | `/achievements/definitions`          | —            | Definiciones activas (`?includeInactive=true`) |
| POST/PATCH/DELETE | `/achievements/definitions[/:id]`    | admin        | CRUD de logros                                 |
| GET               | `/objects`                           | —            | Objetos activos (`?includeInactive=true`)      |
| POST/PATCH/DELETE | `/objects[/:id]`                     | admin        | CRUD de objetos                                |
| GET               | `/talks`                             | —            | Charlas del evento                             |
| GET               | `/rankings?category=&limit=&userId=` | —            | Ranking por categoría + posición propia        |
| GET               | `/dashboard/public`                  | —            | Stats, 4 rankings y evoluciones recientes      |
| GET               | `/dashboard/admin`                   | admin        | Stats y medias de Expertise/Aura               |
| GET               | `/feature-flags`                     | —            | Flags globales                                 |
| PATCH             | `/feature-flags/:key`                | admin        | Activar/desactivar flags (`inventory`, `missions`, `syncBattles`, evento) |
| GET               | `/settings`                          | -            | Ajustes globales (`pageSize`, `shareImageText`, `shareClipboardText`) |
| PATCH             | `/settings`                          | admin        | Actualizar parcialmente `pageSize` (1–100), `shareImageText` (≤80) y/o `shareClipboardText` (≤280) |
| GET/POST          | `/admin/qrs`                         | admin        | Listar o crear QR de admin (v2 firmado)        |
| DELETE            | `/admin/qrs/:id`                     | admin        | Eliminar QR                                    |
| POST              | `/qr/resolve`                        | cookie       | Verifica firma v2 y valida personas v1         |
| GET               | `/share/:userId`                     | —            | HTML con OG dinámico + redirect al perfil     |
| GET               | `/share/:userId/image`               | —            | PNG 1200×630 de la tarjeta (og:image)         |
| POST              | `/battles/challenges`                | cookie       | Crear reto síncrono (TTL 90 s; fusión/ocupado) |
| GET               | `/battles/challenges/:roomId`        | participante | Estado de un reto/sala                         |
| POST              | `/battles/challenges/:roomId/accept` | retado       | Aceptar reto e iniciar la sala                 |
| POST              | `/battles/challenges/:roomId/decline` | retado      | Rechazar reto                                  |
| POST              | `/battles/challenges/:roomId/cancel` | retador      | Cancelar reto (410 si ya expiró)               |
| POST              | `/battles/rooms/:roomId/finalize`    | participante | Empujar la finalización al DO (204)            |
| WS                | `/battles/inbox/ws`                  | cookie       | Buzón de retos/avisos del usuario              |
| WS                | `/battles/rooms/:roomId/ws`          | participante | Sala de combate síncrono                       |
| POST              | `/internal/battles/rooms/:roomId/finalize` | HMAC DO | Escritura final idempotente en Neon           |
| POST              | `/internal/battles/rooms/:roomId/cancel`   | HMAC DO | Cancelar sala en Neon                         |

Los errores siguen el formato `{ "message": "...", "code": "..." }` y los códigos HTTP que espera
`App/src/data/api/http-client.ts` (400/401/404/409/501).

### Reglas de autorización

- Los endpoints marcados **propia/admin** exigen sesión y que el `:id` de la ruta coincida con el
  usuario de la cookie (o ser admin).
- Los marcados **admin** exigen `role = 'admin'`.
- El contexto de logros y misiones se recalcula en servidor: no se confía en los contadores que
  envía el cliente.

### Probar el registro

```powershell
curl -i -X POST http://localhost:8000/auth/register `
  -H "Content-Type: application/json" `
  -d '{"email":"tu@email.com","password":"secreto123","name":"Tu Nombre","archetype":"developer"}'
```

Debe devolver `201`, el usuario en JSON y una cabecera `Set-Cookie: bs_session=...`.

## 3. Estructura

```
server/
├── deno.json                  tareas, imports y opciones de TS (Deno)
├── deno.lock
├── package.json               deps npm SOLO para el bundling de wrangler
├── wrangler.jsonc             config de Cloudflare Workers (assets SPA + API)
├── assets/fonts/              Press Start 2P (TTF, OFL) fuente de og-font-b64
├── assets/wasm/resvg.wasm.bin wasm precompilado para Workers (regla CompiledWasm)
├── main.ts                    entrypoint Deno (dev local: deno task dev/start)
├── worker.ts                  entrypoint Cloudflare Workers (API + SPA + upgrades WS)
├── migrations/
│   ├── 001_initial_schema.sql esquema completo del dominio
│   ├── 002_seed_feature_flags.sql
│   ├── 003_seed_content.sql   objetos, logros, misiones y charlas
│   ├── 004_oauth_password_nullable.sql permite usuarios OAuth sin contraseña
│   ├── 006_app_settings.sql   ajustes generales (pageSize)
│   ├── 011_app_settings_share_texts.sql   textos de las tarjetas compartibles
│   ├── 007…009                expertise por arquetipo, tiempos de combate, flags de evento
│   └── 010_sync_battles.sql   salas de combate síncrono + flag syncBattles + battles.sync_room_id
├── scripts/
│   ├── migrate.ts             runner de migraciones (transaccional)
│   ├── purge-test-users.ts    borra usuarios @example.com en cascada
│   └── sync-smoke.ts          smoke de dos WS (reto → 3 rondas → finalize)
└── src/
    ├── app.ts                 Hono + CORS + manejo de errores + rutas
    ├── db.ts                  cliente HTTP de Neon (lazy) + queryRows
    ├── durable/
    │   ├── battle-room.ts     Durable Object BattleRoom (sala síncrona, WS hibernable, alarms)
    │   ├── user-inbox.ts      Durable Object UserInbox (buzón WS stateless por usuario)
    │   └── cloudflare-workers-stub.ts  tipos para deno check (wrangler usa el real)
    ├── env.ts                 configuración por variables de entorno
    ├── errors.ts              AppError y helpers de status
    ├── types.ts               filas de base de datos
    ├── lib/
    │   ├── achievements.ts    definiciones, contexto y desbloqueo
    │   ├── authz.ts           requireSelfOrAdmin / requireAdmin / UUID
    │   ├── battle-room-machine.ts  máquina pura de sala (estados, rondas, final)
    │   ├── dashboard.ts       stats, rankings y evoluciones recientes
    │   ├── dto.ts             fila → DTO de usuario
    │   ├── http.ts            parseo y validación de payloads
    │   ├── internal-hmac.ts   firma interna DO → Worker (QR_SECRET, por roomId)
    │   ├── inventory.ts       objetos, inventario y CRUD
    │   ├── metrics.ts         tabla de recompensas y persistencia
    │   ├── missions.ts        progreso, recompensas y objetos
    │   ├── monster.ts         generación determinista de la criatura (OG)
    │   ├── oauth.ts           flujo OAuth (LinkedIn, state firmado)
    │   ├── og-image.ts        SVG 1200×630 + rasterización resvg-wasm
    │   ├── password.ts        PBKDF2 + comparación en tiempo constante
    │   ├── platform-env.ts    env portable: bindings de Workers o Deno.env
    │   ├── qr-sign.ts         canonical JSON + firma/verificación HMAC de QR
    │   ├── questions.ts       banco compartido (shared/questions.json) y selección P1
    │   ├── rankings.ts        candidatos y ranking por categoría
    │   ├── rate-limit.ts      ventana deslizante por IP para auth
    │   ├── session.ts         cookie, token y consulta de sesión
    │   ├── sync-battles.ts    decisiones de reto, salas, activateRoom, finalizeRoom idempotente
    │   ├── sync-battles-decision.ts  reglas puras de retos
    │   ├── sync-battles-runtime.ts   stubs de DO / entrega al buzón
    │   ├── sync-battles-ws.ts vistas WS por jugador (sin correctIndex)
    │   └── validation.ts      validación de registro y login
    └── routes/
        ├── achievement-definitions.ts
        ├── admin-qrs.ts
        ├── auth.ts
        ├── battles.ts
        ├── checkins.ts
        ├── contacts.ts
        ├── dashboard.ts
        ├── feature-flags.ts
        ├── flow.integration.test.ts
        ├── health.ts
        ├── metrics.ts
        ├── objects.ts
        ├── qr.ts
        ├── rankings.ts
        ├── share.ts
        ├── sync-battles.ts    retos, accept/decline/cancel, finalize e internos HMAC
        ├── sync-battles.integration.test.ts
        ├── talks.ts
        ├── user-achievements.ts
        ├── user-inventory.ts
        ├── user-missions.ts
        └── users.ts
```

## 4. Comandos

Todos desde `server/`:

```powershell
deno task dev               # servidor con --watch (puerto 8000)
deno task start             # servidor sin watch
deno task check             # type-check
deno task test              # tests unitarios (sin BD; los de integración se omiten)
deno task test:integration  # incluye tests contra DATABASE_URL (.env)
deno task db:migrate        # aplica migraciones pendientes
```

> Nota: Deno 2.9.x usa `--env-file=.env`; `--env-file-if-exists` aún no existe en esa versión.

## 5. Deploy en Cloudflare Workers (gratis)

> Historia: el plan original era Deno Deploy, pero Deno se unió a Cloudflare
> (oct 2026) y **Deno Deploy se apaga en abril de 2027**, justo antes del
> evento. Migramos a Cloudflare Workers: es la ruta oficial de migración de
> Deno, Hono nació ahí y el runtime Deno sigue siendo válido para desarrollo.

**Un solo Worker sirve la API y el frontend (assets estáticos)**, así que todo
vive en el mismo dominio `*.workers.dev` → la cookie de sesión es _same-site_
(`SameSite=Lax`) y funciona en iOS/Safari **sin comprar dominio**.

Arquitectura del Worker (`worker.ts` + `wrangler.jsonc`):

- Prefijos de la API (`/auth`, `/users`, `/qr`, `/share`, `/admin`, `/talks`,
  `/rankings`, `/dashboard`, `/feature-flags`, `/settings`, `/objects`, `/achievements`,
  `/battles`, `/internal`, `/health`) van a la app Hono; todo lo demás al binding `ASSETS`
  (SPA con fallback a `index.html`).
- **Combate síncrono:** el Worker autentica los upgrades WebSocket
  (`/battles/inbox/ws` y `/battles/rooms/:roomId/ws`) por la cookie `bs_session` y los
  reenvía a los Durable Objects `UserInbox` (buzón stateless) y `BattleRoom` (sala con un blob
  JSON, WS hibernable y un solo alarm) mediante los bindings `USER_INBOX` y `BATTLE_ROOMS`
  (migración DO `v1 new_sqlite_classes`). El DO lee `QR_SECRET` y `PUBLIC_APP_URL` de su
  constructor y llama a `/internal/battles/...` firmando con HMAC por `roomId`. Endpoints de
  retos/sala en `src/routes/sync-battles.ts` y máquina pura en `src/lib/battle-room-machine.ts`.
  El flag `syncBattles` (migración `010`) actúa como interruptor de emergencia: apagado,
  los endpoints y WS responden 404 y la App vuelve al combate simulado.
- `/rankings` es también una página del frontend: la navegación del navegador
  (`Accept: text/html`) recibe la SPA; el resto, el JSON de la API.
- El wasm de resvg (OG) va **precompilado en build-time**
  (`assets/wasm/resvg.wasm.bin` + regla `CompiledWasm`): Workers no permite
  compilar wasm en runtime.
- La fuente Press Start 2P va embebida en base64 (`src/lib/og-font-b64.ts`):
  no hay sistema de archivos en Workers.
- Las variables de entorno llegan como bindings del Worker y se registran en
  `src/lib/platform-env.ts`; en Deno se sigue usando `Deno.env`.

### Pasos

```powershell
cd server
npm install                  # deps solo para el bundling de wrangler
npx wrangler login           # una sola vez (cuenta gratuita, sin tarjeta)

# Variables del Worker (secreto aparte):
npx wrangler secret put DATABASE_URL
# y el resto como "Variables" del Worker en el dashboard o wrangler:
#   ALLOWED_ORIGINS=https://bilbostack-2027-inetum-monsters.<sub>.workers.dev
#   QR_SECRET=<secreto>
#   PUBLIC_APP_URL=https://bilbostack-2027-inetum-monsters.<sub>.workers.dev
#   MONSTER_ASSETS_URL=https://bilbostack-2027-inetum-monsters.<sub>.workers.dev
#   COOKIE_SECURE=true (default en Workers), COOKIE_SAME_SITE=lax (default)

# Deploy de un solo comando (lee PUBLIC_APP_URL de wrangler.jsonc):
deno task deploy
```

`deno task deploy` construye `App/` con `VITE_DATA_MODE=api` y
`VITE_API_BASE_URL=<PUBLIC_APP_URL>`, **aborta antes de desplegar** si el build no
apunta a esa URL (evita el incidente de desplegar un build en modo `local` con
OAuth simulado) y al terminar verifica `/health`, el bundle servido, el chunk
`DataProvider` y que `/auth/oauth/linkedin/start` redirige a `linkedin.com`.
Con `deno task deploy --check` solo ejecuta la verificación de prod sin tocar nada.

### Desarrollo local del Worker

```powershell
# .dev.vars (gitignored) con las mismas variables que .env
# PUBLIC_APP_URL=http://127.0.0.1:8787 para que el DO llame al mismo origen
npx wrangler dev --port 8787
# frontend apuntando a http://127.0.0.1:8787 (build) o vite dev + CORS
```

El smoke de dos WebSockets contra el Worker (local o prod) se lanza con:

```powershell
deno run --allow-net --allow-env --allow-read --env-file=.env scripts/sync-smoke.ts https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev
```

Lee el flag, lo enciende temporalmente, registra dos usuarios `smoke-*`, juega un combate
completo por WS (reto → aceptar → 3 rondas → finalize HMAC), comprueba sala `finished`, 2 filas
en `battles` y 2 contactos espejo, y en `finally` borra los usuarios y restaura el flag.

**Estado (26 de diciembre de 2026): desplegado y verificado en producción.**

- URL: `https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev`
  (renombrada el 23/12/2026; antes
  `https://bilbostack-2027.bilbostack-2027-server.workers.dev`).
- Worker: `bilbostack-2027-inetum-monsters`; subdominio de cuenta
  `powered-by-inetum` (cambiado desde el dashboard: la API REST no renombra
  subdominios existentes, error `10036`). El worker viejo `bilbostack-2027`
  está borrado.
- **26/12/2026:** migración `010_sync_battles.sql` aplicada, deploy con
  Durable Objects `BattleRoom`/`UserInbox` (versión
  `cef11765-d996-4627-8249-b7740e7fd5c5`), smoke real de dos WS contra prod OK
  (sala `finished`, 2 `battles`, 2 contactos espejo), integración API 14/14 y
  flag `syncBattles` activado tras validación (apagable en `/admin/flags`).
- Secrets: `DATABASE_URL`, `QR_SECRET`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`
  (`wrangler secret put`); vars en `wrangler.jsonc`. OAuth LinkedIn verificado en prod
  (login real, 23/12/2026); el state OAuth firma con `QR_SECRET`.
- Verificado: suite de integración **14/14** contra la URL (incluye
  `GET /dashboard/participants`), OG real (PNG ~88 KB), carga 200 VUs con
  0 errores, R-02 lecturas p95 ~150 ms y R-03 escrituras p95 ~483 ms.
  Informes en `App/loadtest/results/prod-workers-*.json`.
- Redeploy del 17/12/2026: SPA con el admin por páginas, la pantalla pública
  de evento, `GET /dashboard/participants` (parámetros del monstruo resueltos
  en servidor, sin exponer emails), flags `results*` (migración `005`) y la
  identidad textual del monstruo en el server (`MonsterParams` con nombre,
  especie y epíteto).
- **Suite de integración contra una BD con usuarios reales:** el registro
  automático de `integ-admin@example.com` ya no es el primer usuario, así que
  no recibe rol admin. Promociónalo una vez antes de ejecutar la suite:
  `deno task promote-admin integ-admin@example.com` (tras el primer registro)
  y vuelve a lanzarla. Tras terminar, `deno task purge-test-users --yes`
  devuelve la BD a su estado; las definiciones de objetos de la suite
  (`origin = 'integration'`) se borran aparte.
- **Tope PBKDF2 de Workers: 100 000 iteraciones** (WebCrypto en el edge); el
  server usa 100k y el formato embebe las iteraciones, así que un hash
  creado en Deno con más iteraciones solo es verificable en Deno.
- **Error 1042**: un Worker no puede hacer fetch a su propia URL pública en
  `*.workers.dev`; los assets del OG se sirven del binding `ASSETS`
  directamente (`platform-env.ts`), sin salto HTTP.
- **Siempre `wrangler` desde `server/`**: un `wrangler.jsonc` en la raíz
  despliega por error otro worker (ya ocurrió y se borró). Comprueba el
  nombre en la salida del deploy.
- Limpieza de usuarios de test de la BD: `deno task purge-test-users --yes`
  (borra los `@example.com`), útil antes del evento.

### Cookies y dominios

Al compartir dominio registrable (mismo `*.workers.dev`), `SameSite=Lax`
funciona en Safari sin dominio propio. Si más adelante se usa un dominio
registrable (`app.tudominio.com` + `api.tudominio.com`), sigue siendo
same-site. CORS: añade el origen exacto a `ALLOWED_ORIGINS` (sin barra final)
— no hace falta para el propio Worker, pero sí para desarrollo con `vite`.

## 6. Notas operativas

- **Neon free tier:** 0,5 GB de almacenamiento y auto-suspensión tras inactividad. La primera
  consulta tras un rato dormido puede tardar ~0,5 s. Durante el evento el tráfico la mantiene
  despierta; para el ensayo, haz una petición previa.
- **Rate limit de auth (R04):** registro y login limitados por IP con ventana deslizante en
  memoria (`REGISTER_RATE_MAX`/`REGISTER_RATE_WINDOW_SECONDS` y `LOGIN_RATE_MAX`/`LOGIN_RATE_WINDOW_SECONDS`).
  Responde `429` con `Retry-After` y código `RATE_LIMIT`. El umbral de registro es generoso porque
  el NAT del venue comparte IP entre asistentes legítimos: frena scripts, no personas. En Workers
  el estado es por isolate (límite efectivo por isolate); la IP llega en `x-forwarded-for`.
- **Sesiones expiradas:** sin cron; cada `SESSION_CLEANUP_MINUTES` (default 60) un login exitoso
  dispara `DELETE FROM sessions WHERE expires_at < now()` (índice `idx_sessions_expires`).
  Best-effort: un fallo de la limpieza no tumba el login.
- **Firma de QR (v2):** los QR de admin se firman con HMAC-SHA256 (`QR_SECRET`) al crearse en
  `POST /admin/qrs`; el DTO incluye `content` (la cadena exacta a renderizar) y `payload` (los
  campos visibles). `POST /qr/resolve` verifica la firma del contenido escaneado y, para QR de
  persona v1, comprueba que el usuario exista y devuelve sus datos frescos. Los QR de persona se
  siguen generando sin firma en el cliente: la validez la garantiza el server al resolver y al
  añadir el contacto. Sin `QR_SECRET` el server arranca, pero crear/resolver QR firmados falla.
- **OG dinámicos (`/share`):** el server compone el monstruo de cada usuario (misma generación
  determinista que el frontend, duplicada en `src/lib/monster.ts`), rasteriza con
  `@resvg/resvg-wasm` y sirve el PNG con `Cache-Control: max-age=300`. La fuente
  Press Start 2P va embebida en base64 (`src/lib/og-font-b64.ts`, funciona sin fs en Workers).
  Los assets del monstruo se leen del repo (`App/public`) en desarrollo con Deno; en producción
  (`MONSTER_ASSETS_URL`) se hacen fetch desde el propio Worker (mismo dominio). `PUBLIC_APP_URL`
  controla el redirect de humanos a `/user/:id`. El wasm de resvg va precompilado en
  `assets/wasm/resvg.wasm.bin` (regla `CompiledWasm` de wrangler): los Workers no permiten
  compilar wasm en runtime.
- **Migraciones:** el runner divide por `;`; no uses `;` dentro de literales.
- **Tests de integración:** usan `DATABASE_URL` y crean/borran usuarios de prueba con email
  aleatorio. No los apuntes a la base de datos del evento sin querer.
- **`npm install` en `server/`:** las deps de `package.json` (hono, neon, resvg-wasm) solo son
  para el bundling de wrangler; el desarrollo y los tests siguen en Deno (`deno task *`).

## 7. Siguiente fase (B3)

1. ~~Apuntar `App/src/data/api/` al servidor y validar los 14 repositorios contra la API real.~~
   (hecho: suite de integración `App/src/data/api/api-repositories.integration.test.ts`; con el server
   vivo, `INTEGRATION_API_URL=http://127.0.0.1:8000 npx vitest run
   src/data/api/api-repositories.integration.test.ts` desde `App/`. Sin la variable, la suite se omite.)
2. ~~Firmar/versionar el payload QR (HMAC v2 con lectura retrocompatible de v1).~~
   (hecho el 4 de diciembre de 2026: `lib/qr-sign.ts` + `POST /qr/resolve`; los QR de persona
   siguen siendo v1 y el server valida su existencia al resolver)
3. ~~OG dinámicos de tarjetas compartibles (`/share/:userId` + imagen).~~
   (hecho el 4 de diciembre de 2026: `GET /share/:userId` + `/share/:userId/image`; fuente en
   base64 y wasm precompilado, validados en local con `wrangler dev`)
4. ~~Rate limit de registro y limpieza periódica de sesiones.~~
   (hecho el 4 de diciembre de 2026: limiters por IP en registro/login con 429
   + `Retry-After`, y limpieza oportunista de sesiones desde el login)
5. Deploy en Cloudflare Workers (`wrangler deploy`) + repetir la prueba de carga con `--url`.
   (migración a Workers completada y validada en local el 4 de diciembre de 2026; ver §5)
