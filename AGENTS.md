# AGENTS.md — BilboStack 2027 Monsters App

Guía operativa para agentes de IA y desarrolladores. Leer antes de tocar código.

## 0. To-do viva (obligatorio)

- **Al inicio de cada sesión:** leer `TODO.md` en la raíz del repo para conocer el estado real y el próximo foco.
- **Al completar, agregar, bloquear o descartar una tarea:** actualizar `TODO.md` en el mismo cambio (marcar `[x]`, `[!]` o `[?]`).
- **Al cerrar una sesión:** dejar actualizado el bloque "Próximo foco" de `TODO.md`.
- `TODO.md` es la fuente operativa de verdad; no crear listas paralelas en el chat ni en otros archivos.

## 1. Qué es el proyecto

PWA gamificada de networking para BilboStack 2027 (evento tech de un día, ~1000 asistentes). Cada asistente recibe una criatura única generada proceduralmente desde su email y evoluciona según su participación: combates de preguntas, contactos por QR, check-in de charlas y logros.

- **Repo:** `bilbostack-2027-inetum-monsters-app`
- **Código:** `App/` (no existe `plan/App/...`, aunque la documentación vieja lo mencione)
- **Documentación:** `documentacion/`
- **Idioma:** UI y docs en español; identificadores de código en inglés.
- **Estado:** Fases 0, 1, 2 y 3 completadas; **combate síncrono (P1) completado, desplegado y verificado en prod el 26/12/2026** (Worker `cef11765-d996-4627-8249-b7740e7fd5c5`, flag `syncBattles` activado en prod; ver `documentacion/04-plan-y-riesgos/plan-combate-sincrono-2026-12-25.md` §13). El OG dinámico de la story 27 se movió a Fase 4 (requiere backend/prerender). CRUD de admin, incluido QRs por tipo, ya está implementado. Fase 4 (ensayo general, runbook, content freeze) pendiente. Ver `TODO.md`.
- **Cambios de producto 23/12/2026 (P0+P1) implementados y desplegados:** expertise por arquetipo (8 claves, total derivado), reglas de combate P1 (3 preguntas: 2 del arquetipo propio + 1 de otro; acierto +1 al arquetipo de la pregunta; Aura +5/+3/+1), Nivel derivado `1 + floor((expertise + 2·victorias + 3·logros)/10)`, rankings de 11 categorías con desempate multinivel por tiempos de respuesta, Home de 3 contenedores, nav de 4 pestañas, tarjeta con nivel + desglose por arquetipo, pantalla de evento con carrusel suave + QR de la URL de la app y 13 flags de panel.
- **Backend:** en `server/` (Deno en desarrollo, **Cloudflare Workers en producción** + PostgreSQL en Neon + Durable Objects SQLite): contrato REST completo (auth, usuarios, métricas, contactos, combates, logros, inventario, misiones, rankings, dashboards, feature flags, QRs de admin, **retos/combate síncrono y OG dinámicos de tarjetas**), rate limit por IP de registro/login (429 `RATE_LIMIT`) y limpieza oportunista de sesiones expiradas. **Desplegado y verificado el 9/12/2026**; URL de prod desde el 23/12/2026: `https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev` (antes `https://bilbostack-2027.bilbostack-2027-server.workers.dev`) (un solo Worker sirve API y SPA; cookie Lax same-site en iOS sin dominio propio; PBKDF2 a 100k por tope de Workers y assets del OG vía binding `ASSETS` por el error 1042). El frontend sigue usando `localStorage` por defecto (`VITE_DATA_MODE=local`); los adaptadores `api` están validados contra el backend real (suite de integración `App/src/data/api/api-repositories.integration.test.ts`, opcional vía `INTEGRATION_API_URL`). Los QR de admin se firman con HMAC (v2, `QR_SECRET`) y el escáner los verifica vía `POST /qr/resolve`; los QR de persona siguen siendo v1.

## 2. Stack

| Capa | Tecnología |
|---|---|
| Framework | React 19 |
| Build | Vite 8 |
| Lenguaje | TypeScript 7 |
| Routing | React Router 8 |
| Estilos | Tailwind CSS v4 + SNES.CSS |
| PWA | Manifest + service worker (`public/sw.js`, registrado solo en producción) + iconos generados por `scripts/generate-pwa-icons.mjs` |
| QR | `qrcode` (generar) + `html5-qrcode` (escanear) |
| Estado | React Context (Zustand instalado pero sin uso) |
| Fuente | Press Start 2P (Google Fonts, cargada en `index.html`) |

## 3. Comandos

Todos se ejecutan desde `App/`:

```bash
npm install       # instalar dependencias
npm run dev        # servidor de desarrollo Vite
npm run build      # tsc -b && vite build
npm run lint       # oxlint
npm test           # suite Vitest (run)
npm run test:watch # Vitest en modo watch
npm run preview    # preview del build
npm run e2e        # suite E2E de Playwright (matriz de dispositivos)
npm run e2e:journey # capturas del recorrido completo en iPhone 14 (55 pantallas)
npm run e2e:ui     # Playwright en modo interactivo
npm run e2e:report # abre el informe HTML de la última ejecución
npm run e2e:install # descarga los navegadores de Playwright (chromium + webkit)
npm run loadtest   # prueba de carga del frontend estático
```

No ejecutar `npm run build` como verificación automática después de cada cambio si no se pidió; usar `npm run lint`, `npm test` y `npx tsc -p tsconfig.app.json --noEmit`.

## 4. Estructura

```
server/                        API REST (Deno + Hono + PostgreSQL en Neon) + Durable Objects (Cloudflare Workers). Ver server/README.md
├── src/durable/               BattleRoom (sala síncrona) y UserInbox (buzón WS) + stub de tipos cloudflare:workers
App/
├── public/monster-assets/     152 SVGs (cuerpos con evoluciones, ojos, bocas, accesorios, patrones, auras, badges)
├── src/
│   ├── App.tsx                Router + lazy loading + providers (incluye SyncBattlesProvider)
│   ├── main.tsx               Entry point (SIN StrictMode a propósito)
│   ├── index.css              Cascada SNES/Tailwind + tema + overrides QR
│   ├── auth/                  AuthProvider, ProtectedRoute, AdminRoute, roles, types
│   ├── data/                  ports/ (incl. sync-battles-repository), local/, api/ (incl. ws-url + sync-battles), talks.json, DataProvider, types, errors, config
│   ├── monster/               generator.ts, MonsterCard, RarityBadge, types
│   ├── qr/                    QRDisplay, QRScanner, qr-codec, types (persona, charla, NPC, misión, objeto, evento)
│   ├── lib/                   metrics, battle, achievements, evolution, questions, rankings, seed-talks, constants, crypto, MetricsProvider, FeatureFlagsProvider, SyncBattlesProvider
│   ├── components/            Layout, MetricsDisplay, EvolutionProgress, Spinner, MonsterSkeleton, AchievementToast, ArchetypeSelector, ErrorBoundary, FeatureFlagRoute, SyncBattlesGuard, admin/ (AdminLayout + CRUD de logros, objetos y QRs)
│   └── pages/                 Home, Login, Register, MyMonster, MyQr, UserCard, Scan, QrInfo, Contacts, Battle, ChallengeWaiting, SyncBattle, Achievements, TalkCheckIn, Rankings, PublicDashboard, PublicResults, Admin (+ AdminUsers, AdminFlags), Inventory, Missions, DevSeed
```

Rutas: `/` (Home), `/login`, `/register`, `/dashboard` y `/dashboard-public-results` (públicas, sin sesión), `/my-monster`, `/qr`, `/scan`, `/qr-info` (QRs de NPC/misión/objeto/evento), `/user/:id`, `/contacts`, `/battle/:id` (simulado), `/battle/waiting/:roomId` y `/battle/sync/:roomId` (síncrono, solo modo `api` + flag `syncBattles`), `/achievements`, `/rankings`, `/inventory` (flag), `/missions` (flag), `/talk-checkin`, `/admin` + `/admin/users`, `/admin/flags`, `/admin/achievements`, `/admin/objects`, `/admin/qrs` (admin, páginas con menú superior), `/dev-seed`, `/rehearsal` (dev).

## 5. Estado actual

### Implementado

- Auth mock (localStorage) detrás de `AuthRepository`.
- Capa `src/data/` con puertos, `DataProvider`, errores normalizados y adaptadores `local` asíncronos.
- UI y providers consumen repositorios; `localStorage` solo vive en `src/data/local/`.
- Generación determinista: `SHA-256(email)` → `bodyShape`, `eyesType`, `mouthType`, `accessory`, `pattern`, `auraEffect`, `rarity`.
- 7 capas SVG: aura → body (con evolución) → pattern → eyes → mouth → accessory → badge.
- 4 estadios de evolución (umbrales 0/20/60/120) con animación.
- Métricas Expertise (⚡) y Aura Tech (✨), tabla de recompensas e historial.
- Combates mejor de 3, timer 10s, preguntas por arquetipo, oponente simulado, 1 combate por par (modo `local` y flag `syncBattles` apagado).
- **Combate síncrono (modo `api` + flag `syncBattles`):** `SyncBattlesRepository` (HTTP + WebSocket, stub local `NOT_SUPPORTED`), `SyncBattlesProvider` (buzón WS con reconexión/visibilidad, `clockOffset`, modal de reto entrante y banner de sala activa), `ChallengeWaitingPage` (`/battle/waiting/:roomId`, TTL 90 s, cancelar/rechazo/expiración) y `SyncBattlePage` (`/battle/sync/:roomId`, 3 rondas de 10 s con reloj de servidor, reconexión/snapshot, resultado y finalize). En `UserCardPage` «Combatir» solo aparece al escanear a un no contacto y no combatido; desaparece tras añadir contacto o combatir. Backend: Durable Objects SQLite `BattleRoom`/`UserInbox` (WS hibernable), endpoints `/battles/challenges*` y `/internal/battles/*` (HMAC), `finalizeRoom` idempotente; recompensas y contactos espejados solo en servidor. Flag `syncBattles` activado en prod el 26/12/2026 (interruptor de emergencia en `/admin/flags`).
- Contactos con iconos de origen (🤝 / ⚔️👑 / ⚔️💀 / ⚔️🤗).
- 12 logros con evaluación automática, recompensa de +2 Aura Tech y toast. El modelo admite `objectId` opcional y entrega el objeto vía `InventoryRepository` (`source: 'achievement'`). Las condiciones son declarativas (`conditionType` + `conditionTarget`) y el mapping logro → objeto se edita desde `/admin`.
- QR personal, escáner, check-in de charlas (+5 Aura Tech), 10 charlas reales de BilboStack 2027 en `/dev-seed` (datos en `src/data/talks.json`). El escáner acepta QR de persona, charla, NPC, misión, objeto y evento; los de objeto entregan el objeto al inventario.
- `RankingsRepository` con 4 categorías, adaptadores `local`/`api` y tests.
- Página `/rankings` con 4 tabs, top 20, posición propia y refresco cada 30 s.
- Dashboard público `/dashboard`: 4 rankings, estadísticas globales y evoluciones recientes, sin autenticación.
- Pantalla pública de evento `/dashboard-public-results`: vista para proyector/pantalla grande sin autenticación. Carrusel de monstruos de los participantes (rota cada 6 s, datos de `GET /dashboard/participants` con los params del monstruo resueltos en servidor, sin exponer emails), rankings top 5 y hueco reservado para un QR publicable. Cada sección se activa/desactiva desde `/admin/flags` (`resultsMonsters`, `resultsRankings`, `resultsQr`); un flag apagado oculta la sección y evita la petición. Refresco cada 30 s (solo con pestaña visible).
- Roles de usuario (`participant`, `admin`) con guard `/admin` (`AdminRoute`) y enlace condicional en Mi Criatura. En modo `local`, el primer usuario registrado es admin.
- Dashboard privado `/admin`: páginas con menú superior (`AdminLayout` + `NavLink`): inicio (`/admin`, estadísticas + reparto por arquetipo/rol), usuarios (`/admin/users`, búsqueda, filtros por rol/arquetipo y cambio de rol participante ↔ admin), feature flags (`/admin/flags`) y CRUD de logros, objetos y QRs (`/admin/achievements`, `/admin/objects`, `/admin/qrs`). Refresco cada 30 s.
- CRUD de logros: crear/editar/activar/desactivar/eliminar definiciones, condición declarativa y objeto de recompensa. CRUD de objetos: nombre, descripción, rareza, beneficio, icono, origen y estado. CRUD de QRs: generar, descargar PNG, imprimir y eliminar QRs de charla, NPC, misión, objeto y evento.
- Inventario: 16 objetos seed (`src/lib/objects.ts`), `InventoryRepository` con adaptadores `local`/`api`, página `/inventory` y seed de demo en `/dev-seed`. Detrás del flag `inventory`, apagado por defecto.
- Feature flags globales: `src/lib/feature-flags.ts`, `FeatureFlagsRepository`, `FeatureFlagsProvider`/`useFeatureFlags`, guard `FeatureFlagRoute` y gestión en `/admin/flags`. Persisten en `bilbostack_feature_flags` (local) o `/feature-flags` (api). `inventory` y `missions` arrancan apagados. Un flag apagado oculta la funcionalidad en menús/Home **y** bloquea el acceso directo por URL (redirect a `/`).
- Ajustes generales: `src/lib/settings.ts`, `SettingsRepository` (`get`/`update`) y `GET/PATCH /settings` (admin para PATCH parcial; tabla `app_settings`, migraciones `006` y `011`). `pageSize` (1–100, por defecto 20) pagina Historial (panel de Home) y Contactos (`/contacts`) y se edita en `/admin/flags` → «Ajustes generales». Los textos de las tarjetas compartibles (`shareImageText` —frase arriba de la imagen— y `shareClipboardText` —plantilla del portapapeles con marcadores—) se editan en `/admin/flags` → «🖼️ Textos de las tarjetas compartibles»; persisten en `bilbostack_app_settings` (local).
- Misiones base: 7 misiones seed (`src/lib/missions.ts`), `MissionsRepository` con `list`/`checkAndComplete`, adaptadores `local`/`api`, evaluación automática en `MetricsProvider`, recompensas de métricas y objetos, toast y página `/missions`. Detrás del flag `missions`.
- Tarjetas compartibles: PNG generado en cliente con canvas (monstruo, métricas, evolución, logros y branding), descarga, LinkedIn, X y copia de texto desde Mi Criatura y cada logro desbloqueado. OG estáticos en `index.html` + `og-image.png`; OG dinámicos por usuario servidos por el backend en `GET /share/:userId` (+ PNG 1200×630 en `/image`), compartidos en modo `api` como `${API}/share/:userId`.
- Home real `/`: monstruo, arquetipo, métricas, próxima evolución, 3 logros recientes y accesos de 1 tap. Incluye botones en línea «Mi QR» (`/qr`, icono `QrIcon`) y «Escanear» (`/scan`) con icono encima del texto, cajitas desplegables de Evolución (con barra de progreso), Inventario, Historial (hora izquierda/icono derecha, sin nacimiento duplicado) y Contactos (nombres enlazados a `/user/:id`, «Ver todos →» destacado), con scroll suave al abrir el panel, más «Tarjeta» como quinta cajita de la cuadrícula de paneles. Accesos a Mi Criatura, Logros, Rankings, Inventario y Misiones (estos dos según flag).
- Code splitting con `React.lazy`.

### Pendiente

- **Fase 4:** ensayo general, runbook y content freeze pendientes. Ya hechos: PWA (manifest + SW + iconos), detección de navegadores in-app, E2E visual (132 tests, 6 perfiles), prueba de carga local (200 VUs PASS), firma de QR, OG dinámicos, migración a Cloudflare Workers, **combate síncrono desplegado el 26/12/2026** (Worker `cef11765-d996-4627-8249-b7740e7fd5c5`, migración `010`, smoke real de dos WS OK, integración API 14/14 contra prod) y **cambio de URL el 23/12/2026** (URL de prod: `https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev`; antes `2c154c49`/`1c63d10b`). OAuth LinkedIn implementado y verificado en prod el 23/12/2026. Pendiente: R-05 (test de combates simultáneos), validación física en móviles reales del flujo síncrono (recarga/avión/abandono) y del P1/OG, ensayo general + runbook.
- Backend real: `server/` cubre el contrato completo (incluidos `POST /qr/resolve` y los OG dinámicos de `/share/:userId`); adaptadores `api` validados contra el backend real.
- Documentación: `documentacion/05-stories/fase-2/` solo tiene `README.md`; faltan las stories 11-19 detalladas.

## 6. Regla central: frontend backend-agnóstico

El backend **no será Supabase**. El frontend debe poder funcionar en dos modos sin cambiar la UI:

- `local` (actual): persistencia en `localStorage`.
- `api` (futuro): llamadas HTTP a un backend genérico.

### Contrato de diseño

Configurar por variables de entorno de Vite:

```
VITE_DATA_MODE=local | api
VITE_API_BASE_URL=https://api.example.com
```

### Puertos por dominio

Crear interfaces (puertos) y dos implementaciones por dominio. La UI/providers solo conocen la interfaz, nunca `localStorage` ni `fetch` directo.

| Puerto | Operaciones mínimas |
|---|---|
| `AuthRepository` | register, login, oauth, logout, getSession, getUserById |
| `UserRepository` | getUserById, list, updateRole |
| `MetricsRepository` | get, init, addReward |
| `ContactsRepository` | list, add, isContact |
| `BattlesRepository` | list, save, hasFought, getFoughtOpponents |
| `AchievementsRepository` | listDefinitions, listAllDefinitions, createDefinition, updateDefinition, deleteDefinition, listUnlocked, checkAndUnlock |
| `CheckInsRepository` | list, hasCheckedIn, add |
| `TalksRepository` | listTalks |
| `RankingsRepository` | getByCategory |
| `DashboardRepository` | getOverview (stats + rankings + evoluciones recientes), getAdminOverview (stats + medias), getEventParticipants (monstruos de la pantalla de evento, sin emails) |
| `MissionsRepository` | list, checkAndComplete (progreso, recompensas y objetos) |
| `FeatureFlagsRepository` | list, set (flags globales; `inventory` y `missions` apagados por defecto; `resultsMonsters`, `resultsRankings` y `resultsQr` de la pantalla de evento encendidos) |
| `InventoryRepository` | listDefinitions, listAllDefinitions, createDefinition, updateDefinition, deleteDefinition, listOwned, has, add |
| `QrRepository` | list, create, delete (QRs de admin por tipo) |
| `SyncBattlesRepository` | challenge, getChallenge, accept, decline, cancel, finalize, connectInbox (WS), connectRoom (WS); stub `local` con `NOT_SUPPORTED` |
| `RehearsalRepository` | seed, reset, saveFeedback, listFeedback (utilidad de ensayo, solo en modo `local`) |

### Reglas obligatorias

1. **Todo asíncrono**, incluso el adaptador local (devuelve `Promise`; la latencia simulada es opcional). Así el cambio a API no altera call sites.
2. **Nada de `localStorage` fuera de `src/data/local/`**. Nada de `fetch`/`axios` fuera de `src/data/api/`.
3. **Nada de tipos/DTOs del backend en componentes**. Mapear DTO → modelo de dominio en el adaptador.
4. **Errores normalizados**: un tipo común (ej. `DataError` con `code` y `message`) para que la UI no dependa del formato del backend.
5. **Selección por composición**, no por `if` dispersos: un `DataProvider`/composition root elige la implementación según `VITE_DATA_MODE`.
6. **Sin conceptos de Supabase** en el dominio (nada de `auth.uid`, RLS, Realtime channels, Edge Functions). Si se necesita tiempo real, definir un puerto `RealtimePort` y una implementación concreta.
7. **QR estable**: el payload es base64 de JSON UTF-8 con `type: 'person' | 'talk' | 'npc' | 'mission' | 'object' | 'event'`. La codificación es compatible con el base64 ASCII anterior. Los QR de admin usan la versión v2 con sobre firmado (`{v: 2, iat, payload, sig}`, HMAC-SHA256 con `QR_SECRET`, verificación server-side en `POST /qr/resolve`); los QR de persona siguen siendo v1 sin firmar. Cualquier cambio futuro de formato debe versionarse y mantener retrocompatibilidad de lectura.

### Estado de la migración

Hecho:

1. `src/data/` creado con `ports/`, `local/`, `api/`, `types.ts`, `errors.ts`, `config.ts` y `DataProvider`.
2. Persistencia movida desde `lib/*` a `data/local/*` detrás de puertos.
3. `AuthProvider`/`MetricsProvider` y páginas consumen repositorios vía `useRepositories()`.
4. `RegisterPage` ya no lee `localStorage`; usa el usuario devuelto por `signUpWithEmail`.
5. Firmas convertidas a `Promise` en todos los dominios.
6. Adaptadores `api` con cliente HTTP común, DTOs mapeados y errores normalizados.
7. Runner Vitest + jsdom con tests de lógica pura y adaptadores `local`/`api`.
8. Roles en `User` (`UserRole`) con normalización defensiva a `participant` en los adaptadores.
9. Inventario: definiciones y objetos obtenidos detrás de `InventoryRepository` (`listDefinitions`, `listOwned`, `has`, `add` idempotente) con adaptadores `local`/`api` y tests.
10. Feature flags globales detrás de `FeatureFlagsRepository` (`list`, `set`) con adaptadores `local`/`api`, provider y guard de ruta; `inventory` y `missions` apagados por defecto y gestionables desde `/admin`.
11. Misiones base detrás de `MissionsRepository` (`list`, `checkAndComplete`) con adaptadores `local`/`api`, evaluación automática en `MetricsProvider`, recompensas de métricas/objetos y página `/missions` con flag `missions`.
12. CRUD administrativo detrás de `AchievementsRepository` e `InventoryRepository` (definiciones), y `QrRepository` para QRs; adaptadores `local`/`api`, persistencia local en `bilbostack_achievement_definitions`, `bilbostack_object_definitions` y `bilbostack_admin_qrs`.

Pendiente:

1. ~~Implementar el backend real que cumpla el contrato REST.~~ (hecho: `server/`)
2. ~~Validar los adaptadores `api` y el contrato de CRUD (logros, objetos, QRs) contra ese backend.~~ (hecho: suite de integración `App/src/data/api/api-repositories.integration.test.ts` contra el server real)
3. ~~Firmar/versionar el payload QR y decidir si hace falta `POST /qr/resolve`.~~ (hecho: HMAC v2 con `QR_SECRET`, `POST /qr/resolve`; QRs de persona v1 validados contra la BD al resolver)
4. La sesión API usa cookie (`credentials: 'include'`), ya implementada en el server; sin decisión pendiente de token.

### Contrato REST sugerido (orientativo)

```
POST   /auth/register
POST   /auth/login
POST   /auth/oauth/:provider
POST   /auth/logout
GET    /auth/session
GET    /users/:id
GET    /users
PATCH  /users/:id/role
GET    /users/:id/metrics
POST   /users/:id/metrics
POST   /users/:id/metrics/rewards
GET    /users/:id/contacts
POST   /users/:id/contacts
GET    /users/:id/battles
POST   /users/:id/battles
GET    /achievements/definitions
GET    /achievements/definitions?includeInactive=true
POST   /achievements/definitions
PATCH  /achievements/definitions/:id
DELETE /achievements/definitions/:id
GET    /users/:id/achievements
PUT    /users/:id/achievements
POST   /users/:id/achievements/check
GET    /users/:id/checkins
POST   /users/:id/checkins
GET    /talks
GET    /objects
GET    /objects?includeInactive=true
POST   /objects
PATCH  /objects/:id
DELETE /objects/:id
GET    /users/:id/inventory
POST   /users/:id/inventory
GET    /users/:id/missions
POST   /users/:id/missions/check
GET    /rankings?category=expertise|aura|contacts|wins
GET    /dashboard/public?rankingsLimit=5&evolutionsLimit=10
GET    /dashboard/participants?limit=60
GET    /dashboard/admin
GET    /feature-flags
PATCH  /feature-flags/:key
GET    /settings
PATCH  /settings
GET    /admin/qrs
POST   /admin/qrs
DELETE /admin/qrs/:id
POST   /qr/resolve
GET    /share/:userId
GET    /share/:userId/image
POST   /battles/challenges
GET    /battles/challenges/:roomId
POST   /battles/challenges/:roomId/accept
POST   /battles/challenges/:roomId/decline
POST   /battles/challenges/:roomId/cancel
POST   /battles/rooms/:roomId/finalize
WS     /battles/inbox/ws
WS     /battles/rooms/:roomId/ws
POST   /internal/battles/rooms/:roomId/finalize   (HMAC interno del DO)
POST   /internal/battles/rooms/:roomId/cancel     (HMAC interno del DO)
```

En modo `api`, `POST /users/:id/achievements/check` solo desbloquea logros y devuelve `objectId` si el logro tiene objeto; el cliente aplica la recompensa con `POST /users/:id/metrics/rewards` (`action: 'achievement'`) y entrega el objeto con `POST /users/:id/inventory` (`source: 'achievement'`).

### Deuda restante

- Implementar el backend real y validar `src/data/api/` contra él.
- Mantener la suite `local`/`api` con la misma semántica de comportamiento.
- Los adaptadores `local` resuelven sin latencia simulada (salvo auth); si se quiere paridad con API, añadir delay configurable.
- La sesión API asume cookie (`credentials: 'include'`); si el backend usa Bearer token, añadir un `TokenStoragePort` y ajustar el cliente HTTP.

## 7. Reglas del juego que NO se cambian sin motivo

- **8 arquetipos:** developer, ux, devops, qa, product, management, ia, multiclass.
- **Umbrales de evolución:** 0 / 20 / 60 / 120 (suma Expertise + Aura Tech).
- **Generación determinista:** mismo email = misma criatura, siempre.
- **7 capas SVG** con 16 variantes por capa (152 assets totales).
- **Un combate por par y por dirección:** cada jugador puede combatir una vez contra cada monstruo (la tabla `battles` tiene unique `(user_id, opponent_id)`, así que A puede combatir contra B y B contra A).
- **Combate (P1, 23/12/2026):** 3 preguntas por combate — 2 del arquetipo propio (`multiclass` usa el banco universal) y 1 de otro arquetipo aleatorio distinto al propio. Cada acierto suma **+1 al expertise del arquetipo de la pregunta** (`expertiseArchetype`); el fallo no suma. Recompensa final solo Aura Tech: victoria +5, empate +3, derrota +1. Sin recompensa por respuesta (`question_wrong` eliminado).
- **Combate síncrono (P1, 26/12/2026):** en modo `api` con flag `syncBattles`; reto pendiente con TTL 90 s, una sala viva por pareja (retos cruzados se fusionan), aviso por buzón WS, 3 rondas de 10 s con tiempos medidos en servidor, abandono mutuo >60 s cancela sin recompensas y salas estancadas >10 min se expiran. Solo el Durable Object escribe el resultado (idempotente) y **nunca** exponer `correctIndex` ni respuestas del rival antes del reveal. En modo `local` o con el flag apagado el combate sigue siendo simulado.
- Tabla de recompensas actual (`src/lib/metrics.ts`): victoria +0/+5, derrota +0/+1, empate +0/+3, respuesta correcta +1/+0 (al arquetipo de la pregunta), respuesta incorrecta sin recompensa, contacto +0/+2 (+3 extra si arquetipo distinto), charla +0/+5, logro +0/+2, registro +1/+1.
- **Nivel (P1):** `1 + floor((expertise + 2·victorias + 3·logros) / 10)` (derivado, no se persiste; `lib/level.ts` en App y server).
- **Rankings (P1):** 11 categorías — `expertise` (total), `expertise_<arquetipo>` ×8, `wins`, `aura` (sin contactos). Desempate multinivel: tiempo total → tiempo medio → tiempos concretos → nombre; quien no tiene tiempos queda al final del empate.
- **Rarezas:** Inusual 60%, Singular 22%, Único 11%, Épico 5%, Legendario 2%.

## 8. Reglas de UI/CSS

La cascada es crítica. No reordenar imports de `src/index.css`:

```
@layer(snes)      ← menor prioridad (SNES.CSS)
@layer utilities  ← Tailwind con !important (vence a SNES)
unlayered         ← overrides globales
```

- No añadir `!important` nuevos sin justificar; ya hay overrides necesarios para SNES.CSS.
- `* { font-family: "Press Start 2P" !important }` es intencional.
- No re-añadir `<StrictMode>` en `main.tsx`: el escáner QR hace doble montaje y rompe `html5-qrcode`. Si se quiere reactivar, primero corregir el ciclo de vida del scanner.
- Mobile-first, verificar a 375px. El nav inferior tiene 4 tabs (Monstruo, Escanear, QR, Logros); Contactos y Rankings están fuera del nav pero siguen accesibles por URL. No agregar tabs sin revisar el fit.
- No hardcodear colores nuevos: usar el `@theme` de `index.css` (`primary`, `secondary`, `accent`, `tech`, `surface`, `background`, etc.).

## 9. Convenciones de código

- Componentes funcionales + hooks. Export nombrado (excepto `App` default).
- TypeScript: `verbatimModuleSyntax` activo → usar `import type` para tipos.
- `tsconfig` NO tiene `strict: true`. No asumir strict mode; si se activa, hacerlo en un cambio dedicado y corregir los errores.
- `noUnusedLocals` y `noUnusedParameters` activos.
- No añadir librerías sin comprobar que ya están en `package.json`.
- No crear archivos de documentación nuevos sin pedirlo.
- No commitear sin autorización explícita del usuario.
- Commits en formato conventional commits, sin atribución a IA.

## 10. Testing

- Runner: Vitest + jsdom (`npm test`, `npm run test:watch`).
- Tests actuales: generación determinista, evolución, resolución de combates, recompensas, logros, adaptadores `local` y `api` con `fetch` mockeado.
- Si se añade UI con comportamiento propio, usar `@testing-library/react` (ya instalado, `^16.3.3`).
- Zona prioritaria de tests: `generator.ts`, `evolution.ts`, `battle.ts`, `achievements.ts` y los adaptadores de datos (misma suite para `local` y `api`).

### E2E y matriz de dispositivos

- Runner: Playwright (`npm run e2e`). Config en `App/playwright.config.ts`, specs en `App/e2e/`.
- Cubre 6 perfiles: iPhone SE, iPhone 14, Galaxy A e iPad en Chromium, más iPhone SE e iPhone 14 con WebKit (Safari real de iOS, que es lo que usa la mayoría de asistentes).
- Levanta su propio servidor (`npm run build && npm run preview`) en el puerto 4173.
- Siembra el adaptador `local` vía `localStorage` (`App/e2e/seed.ts`) para no depender del backend.
- Aserciones: heading visible, cero desbordamiento horizontal, nav inferior contenida, SVG del monstruo sin 404 y sin errores de consola ni de página.
- Las capturas se guardan en `App/e2e/screenshots/<perfil>/<pagina>.png` para revisión visual. **No hay baseline de regresión visual**: la fuente `Press Start 2P` se sirve desde Google Fonts y haría los píxeles frágiles entre entornos.
- Lo que la emulación **no** cubre y sigue necesitando dispositivos físicos: cámara real, PWA install, service worker en Safari, navegadores in-app y permisos. Eso va en el ensayo general.
- Playwright es el único proyecto fuera de `src/`; se type-checkea con `App/tsconfig.e2e.json` (referenciado desde `tsconfig.json`).

### Recorrido completo con capturas

- `npm run e2e:journey` (`App/playwright.journey.config.ts` + `App/e2e/journey.spec.ts`) recorre la app entera en un único perfil iPhone 14, con `workers: 1` para mantener el orden narrativo: público → onboarding → participante → admin.
- Genera 59 pantallas en tres carpetas (`01-publico`, `02-participante`, `03-admin`) dentro de `documentacion/app-full-journey/`, más `manifest.json`, `README.md` y `galeria.html`. Cada pantalla lleva su versión `-full` (página completa a `scale: 'css'`, 390 px de ancho) salvo las de overlay (QR a pantalla completa, modales de compartir), que solo tienen viewport.
- Las capturas de viewport salen a 1170 × 2532 px (390 × 844 CSS a DPR 3).
- Usa el seed `local` (`App/e2e/seed.ts`) y la cámara simulada de Chromium; los QR se resuelven inyectando `location.state` con `spaNavigate`, así que las capturas no dependen de leer un QR real.
- La carpeta de salida está **ignorada por git**: es un artefacto regenerable. Si se necesita versionar material concreto, copiarlo fuera o quitar la regla de `.gitignore` a propósito.
- Esta suite destapó el desbordamiento del formulario de QRs en móvil (el `<select>` de *Referencia* ensanchaba el documento a 890 px); corregido con `min-w-0` y `w-full` en `AdminQrs`.

## 11. Gotchas conocidos

- `.git/config` tenía `core.worktree` apuntando a `C:\Users\Aussar\...` (inexistente). Ya se eliminó esa clave; el repo vive en `C:\Program Files\Ampps\www\...`.
- `App/node_modules` puede no existir: ejecutar `npm install` antes de nada.
- La documentación referencia `plan/App/bilbostack-app/` y `plan/Claude-plan/...`; esos paths ya no existen. El código real está en `App/`.
- El README de `documentacion/` dice 154 SVGs; hay 152.
- `documentacion/README.md` menciona 19 stories; faltan las detalladas de fase 2 (11–19) y varias de fase 3 (24–28).
- El combate es simulado en modo `local` y cuando el flag `syncBattles` está apagado. El combate síncrono real vive en modo `api` (Worker + Durable Objects SQLite + WS hibernable, mismo origen). Los WS viajan con la cookie `bs_session` y **no** funcionan con Vite en otro puerto: usar build `VITE_DATA_MODE=api` + `wrangler dev` (que necesita `App/dist`) o prod. El flag `syncBattles` es el interruptor de emergencia (apagarlo desde `/admin/flags` devuelve a todos al combate simulado sin deploy). El config del DO se lee del `env` del constructor (`QR_SECRET`, `PUBLIC_APP_URL`), nunca de `platform-env`.
- Los QR de admin están firmados (v2 HMAC con `QR_SECRET`, verificados en `POST /qr/resolve` en modo `api`); los QR de persona siguen sin firma (v1) y en modo `local` no se verifica nada: no asumir seguridad anti-falsificación fuera del modo `api`.
- El service worker solo se registra en producción (`import.meta.env.PROD`): en dev cachearía assets de HMR. Al cambiar la estrategia del SW, subir `VERSION` en `public/sw.js` para forzar la actualización.
- El inventario y las misiones están apagados por defecto (MVP inicial). Se habilitan desde `/admin/flags` → Feature flags; en modo `local` persisten en `bilbostack_feature_flags`.
- **Cascada de capas (crítico):** `snes.css` se importa en `@layer(snes)`, que queda **por debajo** del preflight de Tailwind (`@layer(base)`). Por eso el `background-color` de `.snes-button` (`.has-*-color`) nunca se ve (botones sin color) y los pseudo-elementos `::before/::after` del marco pixelado se solapan al encadenar botones. Solución usada: clases propias **sin capa** en `App/src/index.css` (`pixel-panel`, `pixel-button-ocean`, `pixel-button-phantom`). Si se quiere recuperar la paleta de SNES.CSS en toda la app, hay que replicar esos colores en reglas sin capa.
- Las misiones se evalúan solo si el flag `missions` está activo; si se activa después de que haya actividad, el primer `refreshMetrics` completa las que ya cumplan objetivos.

## 12. Roadmap inmediato

1. `npm install` y verificación base (`npm run lint`).
2. ~~Introducir `src/data/` con puertos + adaptadores `local`~~ (hecho).
3. ~~Rankings UI (story 21), dashboard público (story 22), roles/admin (story 23), dashboard privado (story 24), inventario (story 25), feature flags y misiones base (story 26), tarjetas compartibles PNG (story 27), Home real y navegación 1 tap (story 28), CRUD de admin (logros, objetos y QRs)~~ (hecho; el OG dinámico de la story 27 se movió a Fase 4).
4. ~~Añadir adaptadores `api` y selector `VITE_DATA_MODE`~~ (hecho).
5. ~~Añadir tests y runner~~ (hecho).
6. ~~PWA, endurecimiento~~ (PWA hecha), prueba de carga y deploy.
7. ~~Ajustes solicitados del 2026-12-16 (ver `TODO.md`): flags que ocultan la funcionalidad, contraste de inputs, Home según el prototipo anterior, reset de datos de usuario en BD, admin por páginas con menú superior y pantalla pública de evento `/dashboard-public-results`~~ (hechos). Queda por definir el contenido del QR publicable de la pantalla de evento.
8. ~~Combate síncrono P1 (lotes 1–4): Durable Objects + WS, adaptador/puerto App, provider/modal/banner, páginas de espera y sala, deploy y validación en prod~~ (hecho el 26/12/2026; ver `documentacion/04-plan-y-riesgos/plan-combate-sincrono-2026-12-25.md` §13).
9. Fase 4: R-05 (k6 combates simultáneos), ensayo general + runbook + content freeze, validación física en dispositivos reales (síncrono, P1, OG), viewport Android post-LinkedIn.

## 13. Definition of Done para cambios

- `npm run lint` sin errores nuevos.
- Build de TypeScript sin errores (`tsc -b`).
- Ningún componente/página importa `localStorage` ni `fetch` directo; solo la capa `src/data/`.
- UI responsive a 375px.
- Sin secretos ni claves en el repo.
- Documentación actualizada solo si cambia el contrato o el estado del proyecto.
- `TODO.md` actualizado con las tareas completadas y el próximo foco.

## 14. Documentación de referencia

- `TODO.md` — to-do viva y próximo foco (leer primero).
- `documentacion/CONTEXTO-PROYECTO.md` — resumen compacto.
- `documentacion/02-arquitectura-y-diseno/arquitectura-tecnica.md` — arquitectura original (basada en Supabase; usar solo como referencia de dominio, NO como decisión de backend).
- `documentacion/03-backlog-y-criterios/backlog-estructurado.md` — 14 épicas / 73 historias.
- `documentacion/03-backlog-y-criterios/criterios-aceptacion-mvp.md` — criterios verificables.
- `documentacion/04-plan-y-riesgos/` — cronograma, riesgos, calidad y operaciones.
- `documentacion/06-journals/` — decisiones y problemas resueltos de fases 1 y 2.
- `MODEL_SELECTION.md` — configuración de auto-selección de modelos según tarea.
