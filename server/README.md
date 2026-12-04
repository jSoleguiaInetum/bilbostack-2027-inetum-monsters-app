# Backend — BilboStack 2027 API

Servidor REST de la app de BilboStack 2027. Implementa el contrato de `AGENTS.md` §6 para que el
frontend funcione con `VITE_DATA_MODE=api`.

- **Runtime:** [Deno](https://deno.com/) 2 (TypeScript nativo, sin build).
- **Framework:** [Hono](https://hono.dev/) 4 (router y middlewares).
- **Base de datos:** PostgreSQL en [Neon](https://neon.com/) free tier (región Frankfurt por GDPR).
- **Sesión:** cookie `HttpOnly` opaca; en la tabla `sessions` solo se guarda el `SHA-256` del token.
- **Contraseñas:** PBKDF2-SHA256 (210 000 iteraciones, sal por usuario) con Web Crypto.
- **Coste:** 0 €/mes (Deno Deploy Free + Neon Free).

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
`/achievements/definitions` y `/feature-flags`.

| Método            | Ruta                                 | Auth         | Descripción                                    |
| ----------------- | ------------------------------------ | ------------ | ---------------------------------------------- |
| POST              | `/auth/register`                     | —            | Registro; el primer usuario es `admin`         |
| POST              | `/auth/login`                        | —            | Login con email + contraseña                   |
| POST              | `/auth/logout`                       | cookie       | Cierra sesión (204)                            |
| GET               | `/auth/session`                      | cookie       | Usuario de la cookie o 401                     |
| POST              | `/auth/oauth/:provider`              | —            | 501 (Google/LinkedIn pendiente)                |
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
| PATCH             | `/feature-flags/:key`                | admin        | Activar/desactivar `inventory` o `missions`    |
| GET/POST          | `/admin/qrs`                         | admin        | Listar o crear QR de admin (v2 firmado)        |
| DELETE            | `/admin/qrs/:id`                     | admin        | Eliminar QR                                    |
| POST              | `/qr/resolve`                        | cookie       | Verifica firma v2 y valida personas v1         |
| GET               | `/share/:userId`                     | —            | HTML con OG dinámico + redirect al perfil     |
| GET               | `/share/:userId/image`               | —            | PNG 1200×630 de la tarjeta (og:image)         |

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
├── deno.json                  tareas, imports y opciones de TS
├── assets/fonts/              Press Start 2P (TTF, OFL) para los OG
├── main.ts                    entrypoint (Deno.serve)
├── migrations/
│   ├── 001_initial_schema.sql esquema completo del dominio
│   ├── 002_seed_feature_flags.sql
│   └── 003_seed_content.sql   objetos, logros, misiones y charlas
├── scripts/migrate.ts         runner de migraciones (transaccional)
└── src/
    ├── app.ts                 Hono + CORS + manejo de errores + rutas
    ├── db.ts                  cliente HTTP de Neon (lazy) + queryRows
    ├── env.ts                 configuración por variables de entorno
    ├── errors.ts              AppError y helpers de status
    ├── types.ts               filas de base de datos
    ├── lib/
    │   ├── achievements.ts    definiciones, contexto y desbloqueo
    │   ├── authz.ts           requireSelfOrAdmin / requireAdmin / UUID
    │   ├── dashboard.ts       stats, rankings y evoluciones recientes
    │   ├── dto.ts             fila → DTO de usuario
    │   ├── http.ts            parseo y validación de payloads
    │   ├── inventory.ts       objetos, inventario y CRUD
     │   ├── metrics.ts         tabla de recompensas y persistencia
     │   ├── missions.ts        progreso, recompensas y objetos
     │   ├── monster.ts         generación determinista de la criatura (OG)
     │   ├── og-image.ts        SVG 1200×630 + rasterización resvg-wasm
     │   ├── password.ts        PBKDF2 + comparación en tiempo constante
     │   ├── qr-sign.ts         canonical JSON + firma/verificación HMAC de QR
     │   ├── rankings.ts        candidatos y ranking por categoría
     │   ├── rate-limit.ts      ventana deslizante por IP para auth
     │   ├── session.ts         cookie, token y consulta de sesión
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

## 5. Deploy en Deno Deploy (gratis)

Opción A (recomendada, con GitHub):

1. Sube la rama al remoto.
2. En <https://dash.deno.com/> crea un proyecto y enlaza el repo.
3. Configura **root directory** `server`, **entrypoint** `server/main.ts`.
4. Añade las variables de entorno del `.env` (`DATABASE_URL`, `ALLOWED_ORIGINS`,
   `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=lax`, `QR_SECRET`).
5. Deploy. Te dará una URL `https://<proyecto>.deno.dev`.

Opción B (CLI):

```powershell
deno install -gArf jsr:@deno/deployctl
deployctl deploy --project=bilbostack-2027 --entrypoint=main.ts --env-file=.env
```

### Cookies y dominios (importante para iOS/Safari)

En producción lo ideal es que frontend y API compartan **dominio registrable**:

- Frontend: `https://bilbostack.tudominio.com` (Cloudflare Pages, Vercel…).
- API: `https://api.tudominio.com` (dominio personalizado de Deno Deploy).

Así la cookie es _same-site_ (aunque sea cross-origin) y funciona con `SameSite=Lax` en Safari, que
bloquea cookies de terceros. Si frontend y API acaban en dominios distintos (`*.pages.dev` +
`*.deno.dev`), habría que usar `COOKIE_SAME_SITE=none` y asumir el riesgo de bloqueo en iOS.

CORS: añade el origen exacto del frontend a `ALLOWED_ORIGINS` (sin barra final).

## 6. Notas operativas

- **Neon free tier:** 0,5 GB de almacenamiento y auto-suspensión tras inactividad. La primera
  consulta tras un rato dormido puede tardar ~0,5 s. Durante el evento el tráfico la mantiene
  despierta; para el ensayo, haz una petición previa.
- **Rate limit de auth (R04):** registro y login limitados por IP con ventana deslizante en
  memoria (`REGISTER_RATE_MAX`/`REGISTER_RATE_WINDOW_SECONDS` y `LOGIN_RATE_MAX`/`LOGIN_RATE_WINDOW_SECONDS`).
  Responde `429` con `Retry-After` y código `RATE_LIMIT`. El umbral de registro es generoso porque
  el NAT del venue comparte IP entre asistentes legítimos: frena scripts, no personas. En Deno
  Deploy el estado es por isolate (límite efectivo por isolate); la IP llega en `x-forwarded-for`.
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
  Press Start 2P se incluye en `server/assets/fonts/`. Los assets del monstruo se leen del repo
  (`App/public`) en desarrollo; en producción hay que definir `MONSTER_ASSETS_URL` con la URL del
  frontend desplegado. `PUBLIC_APP_URL` controla el redirect de humanos a `/user/:id`. En Deno
  Deploy, verificar que la lectura de la fuente desde disco funciona (si no, embeber en base64).
- **Migraciones:** el runner divide por `;`; no uses `;` dentro de literales.
- **Tests de integración:** usan `DATABASE_URL` y crean/borran usuarios de prueba con email
  aleatorio. No los apuntes a la base de datos del evento sin querer.

## 7. Siguiente fase (B3)

1. ~~Apuntar `App/src/data/api/` al servidor y validar los 14 repositorios contra la API real.~~
   (hecho: suite de integración `App/src/data/api/api-repositories.integration.test.ts`; con el server
   vivo, `INTEGRATION_API_URL=http://127.0.0.1:8000 npx vitest run
   src/data/api/api-repositories.integration.test.ts` desde `App/`. Sin la variable, la suite se omite.)
2. ~~Firmar/versionar el payload QR (HMAC v2 con lectura retrocompatible de v1).~~
   (hecho el 4 de diciembre de 2026: `lib/qr-sign.ts` + `POST /qr/resolve`; los QR de persona
   siguen siendo v1 y el server valida su existencia al resolver)
3. ~~OG dinámicos de tarjetas compartibles (`/share/:userId` + imagen).~~
   (hecho el 4 de diciembre de 2026: `GET /share/:userId` + `/share/:userId/image`; falta
   verificar la lectura de fuente/assets en Deno Deploy cuando se despliegue)
4. ~~Rate limit de registro y limpieza periódica de sesiones.~~
   (hecho el 4 de diciembre de 2026: limiters por IP en registro/login con 429
   + `Retry-After`, y limpieza oportunista de sesiones desde el login)
5. Deploy en Deno Deploy + dominio, y repetir la prueba de carga con `--url`.
