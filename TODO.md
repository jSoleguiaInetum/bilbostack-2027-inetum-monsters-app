# TODO — BilboStack 2027 Monsters App

Lista viva de trabajo del proyecto. **Leer al inicio de cada sesión y actualizar al cerrar cada tarea, story o commit.**

- `[ ]` pendiente · `[x]` hecho · `[!]` bloqueado · `[?]` a decidir
- Última verificación: **rediseño visual al prototipo anterior (14/12/2026)**: 14 capturas de `documentacion/prototipo-anterior/` analizadas y adaptadas (paleta navy `#1B223B`, cabeceras con degradado magenta, marcos `MonsterFrame`, badges rectangulares, nav de 4 tabs, home unificado con paneles, nombre/especie/epíteto deterministas del monstruo, tarjeta compartible cuadrada 1080×1080, escáner con láser, combate con overlay de victoria, logros en grid 2×2 y rankings con miniaturas). Verificación completa: `lint`/`tsc`/`npm test` verdes (190 tests), **E2E visual 96/96 en la matriz de 6 perfiles** y **recorrido completo verde** con 56 capturas regeneradas en `documentacion/app-full-journey/`. Falta solo el commit. Antes: **recorrido completo 11/12/2026** (`npm run e2e:journey` verde, `tsc` y `oxlint` limpios, 55 capturas). Antes: **redeploy 10/12/2026** (commit `27de47a`): tarjeta compartible vertical + OG del server actualizado (top-3, "powered by INETUM"), 16 assets nuevos en el Worker, OG real PNG ~91 KB y suite de integración 13/13 contra la URL pública. Antes: **deploy 9/12/2026** (`https://bilbostack-2027.bilbostack-2027-server.workers.dev`, API + SPA en un Worker), carga 200 VUs 0 errores, R-02 p95 ~150 ms ✓ y R-03 p95 483 ms ✓.

- Detalle de dominio: `documentacion/CONTEXTO-PROYECTO.md`. Estado y reglas: `AGENTS.md`.

## Próximo foco (orden sugerido)

1. **Ensayo general multiusuario contra la URL pública** (contactos y rankings entre dispositivos reales): purga de BD → registro del organizador (admin) → imprimir QRs desde `/admin` → ensayo con 10–20 personas siguiendo el **runbook** (`documentacion/04-plan-y-riesgos/runbook-dia-del-evento.md`)
2. Content freeze y decisión OAuth (runbook §6)
3. Opcional: test específico de R-05 (100 combates simultáneos contra `POST /users/:id/battles`)

## Estado de la última sesión

- **Cerrada:** 2026-12-11
- **Hecho:**
  - Recorrido completo de la app capturado como material de presentación: `App/playwright.journey.config.ts` + `App/e2e/journey.spec.ts` (`npm run e2e:journey`) generan 55 pantallas en `documentacion/app-full-journey/` (público y onboarding, participante y admin) con `manifest.json`, `README.md` y `galeria.html`. iPhone 14 a 1170 × 2532 px, versiones `-full` a 1×; la carpeta queda ignorada por git por ser regenerable.
  - Bug real corregido: en `/admin` → QRs el `<select>` de *Referencia* desbordaba el layout móvil (documento a 890 px) y bloqueaba los clics; los campos pasan a `min-w-0`/`w-full` (`AdminQrs.tsx`).
  - Rediseño de la tarjeta compartible terminado y desplegado (commits `27de47a`, `1196b4a`, `834ae86`): PNG cliente vertical 1080×1350 sin "Total"/"Logros", sin "Base", iconos ⚡/✨, "powered by INETUM" y top-3 de rankings (el modal consulta `RankingsRepository` por categoría con `currentUserId`); OG del server sin "Base"/"N LOGROS", con iconos vectoriales, "powered by INETUM" y top-3 (`buildRanking` server-side).
  - Redeploy en Cloudflare Workers (versión `bdc8261e`, 16 assets nuevos) y verificación completa: `/health` OK, OG real PNG ~91 KB servido en producción, suite de integración 13/13 contra la URL pública, `lint`/`tsc` OK, frontend 191/191 y server 39/39 (incluida la integración del OG contra Neon).
- **En curso:** nada a medias; la suite de capturas, el fix de QRs y la documentación asociada quedan en el commit de la sesión.
- **Bloqueos y decisiones:** la fuente embebida del OG no tiene los glifos ⚡/✨ → en el server se dibujan como formas vectoriales; el OG se queda en 1200×630 por protocolo (el formato vertical solo aplica al PNG cliente). Siguen pendientes OAuth (501) y R-05.
- **Primer paso al retomar:** ensayo general multiusuario contra la URL pública siguiendo el runbook (§2): purga de BD → registro del organizador (admin) → imprimir QRs desde `/admin` → ensayo con 10–20 personas.
- **Siguientes pasos:** content freeze y decisión OAuth (runbook §6); opcionalmente, test específico de R-05.

---

## Fase 0–2 — Base y MVP social

- [x] Fases 0, 1 y 2 completadas (stories 01–19)
- [x] Auth mock, criatura determinista, 7 capas SVG, 4 estadios de evolución
- [x] Métricas, combates, contactos, check-in de charlas, 12 logros
- [x] Capa `src/data/` con puertos + adaptadores `local`/`api` y `VITE_DATA_MODE`
- [x] Runner Vitest + jsdom con tests de dominio, adaptadores y 3 páginas

## Fase 3 — Rankings, dashboards y social

**Completada.** El único remanente (OG dinámicos de la story 27) pasó a Fase 4.

### Hecho

- [x] Story 20 — `RankingsRepository` (4 categorías, `local`/`api`, tests)
- [x] Story 21 — Página `/rankings` (4 tabs, top 20, posición propia, refresco 30 s)
- [x] Story 22 — Dashboard público `/dashboard`
- [x] Story 23 — Roles `participant`/`admin` + `AdminRoute` en `/admin`
- [x] Story 24 — Dashboard privado `/admin` (stats, usuarios, filtros, cambio de rol)
- [x] **Story 25 — Inventario de objetos**
  - [x] Puerto `InventoryRepository` (`listDefinitions`, `listOwned`, `has`, `add` idempotente)
  - [x] Adaptadores `local` y `api` + tests con la misma suite
  - [x] Assets de objetos copiados a `App/public/monster-assets/objects/` (17 SVG)
  - [x] Página `/inventory` con estados loading/vacío/error y acceso desde Mi Criatura
  - [x] Seed de demo en `/dev-seed`
- [x] **Feature flags globales**
  - [x] Dominio `src/lib/feature-flags.ts` con registry, defaults y `resolveFeatureFlags`
  - [x] Puerto `FeatureFlagsRepository` + adaptadores `local`/`api` + tests
  - [x] `FeatureFlagsProvider`/`useFeatureFlags` y guard `FeatureFlagRoute`
  - [x] Sección de feature flags en `/admin` con toggle persistente
  - [x] Flags `inventory` y `missions` apagados por defecto (MVP inicial): ocultan el acceso y bloquean sus rutas
- [x] **Story 26 — Misiones base**
  - [x] Dominio `src/lib/missions.ts` con 7 misiones seed, objetivos, recompensas y evaluación de progreso
  - [x] Puerto `MissionsRepository` (`list`, `checkAndComplete`) + adaptadores `local`/`api` + tests
  - [x] Evaluación automática tras cada recompensa (`MetricsProvider`) con recompensas y entrega de objetos
  - [x] Página `/missions` con progreso, recompensas y acceso desde Mi Criatura (flag `missions`)
  - [x] Toast de misión completada y registro `mission_complete` en el historial de métricas
- [x] **Story 28 — Home real y navegación a 1 tap**
  - [x] Página `/` con resumen del jugador: monstruo, arquetipo, Expertise, Aura Tech y próxima evolución
  - [x] Logros recientes ordenados por fecha con enlace a `/achievements`
  - [x] Acciones directas a Mi Criatura, Mi QR (`/qr`), Escanear QR, Contactos, Logros, Rankings y, con flag activo, Inventario y Misiones
  - [x] Login, registro y guards redirigen a `/`; nav inferior con Inicio, QR, Contactos, Logros y Rankings
  - [x] Resuelta la contradicción de story 18: el Home real ya existe

### Cierre

- [!] `use`/consumo/equipamiento de objetos: diferido hasta que el modelo soporte `consumedAt`/`equipped`
- [x] Entrega automática de objetos por logros (las misiones ya entregan objetos)
  - [x] Mecanismo: `objectId?` en definiciones y desbloqueos, entrega idempotente vía `InventoryRepository` (`source: 'achievement'`)
  - [x] Asignar el objeto de recompensa desde el CRUD de logros en `/admin`
- [x] **Story 27 — Tarjetas compartibles y OG**
  - [x] Generación de tarjeta PNG en cliente (monstruo o logro) con métricas, evolución, logros y branding
  - [x] Descarga PNG y compartir por LinkedIn, X/Twitter y copia de texto desde Mi Criatura y logros desbloqueados
  - [x] Metadatos Open Graph estáticos de la app (`index.html` + `og-image.png`)
  - [x] OG dinámicos por usuario: `GET /share/:userId` (HTML con OG + redirect a `/user/:id`) y `GET /share/:userId/image` (PNG 1200×630 con el monstruo compuesto por el server, métricas y rareza). En modo `api`, LinkedIn/X comparten `${API}/share/:userId`; en modo `local` se comparte el dashboard
  - [x] Fuente embebida en base64 (`og-font-b64.ts`) y wasm precompilado (`assets/wasm/resvg.wasm.bin`): los OG funcionan igual en Deno y en Workers
- [x] **CRUD en `/admin`**: logros, objetos y QRs
  - [x] Logros: crear, editar, activar/desactivar, eliminar, condición declarativa y objeto de recompensa
  - [x] Objetos: crear, editar, activar/desactivar, eliminar y asignar icono/beneficio/rareza
  - [x] QRs: generar/descargar/imprimir/eliminar por tipo (charla, NPC, misión, objeto, evento)
  - [x] Escaneo de QRs de NPC, misión, objeto y evento con página informativa; los QR de objeto entregan el objeto
  - [x] Adaptadores `local`/`api` y tests para todo el CRUD

## Fase 4 — Hardening y evento

- [x] **Rediseño visual al prototipo anterior** (14/12/2026; a partir de `documentacion/prototipo-anterior/`)
  - [x] Paleta y tema en `index.css`: fondo `#1B223B`, superficie `#232D4B`, inputs `.snes-input` en blanco, cabeceras `.page-header` con degradado magenta, badge rectangular `.pixel-badge`, `word-spacing` en `.snes-button`, foco visible y `prefers-reduced-motion`
  - [x] Nombre/especie/epíteto deterministas de la criatura (`MONSTER_PREFIXES`/`SUFFIXES`/`SPECIES`/`EPITHETS` en `constants.ts` + `extractParams`); el epíteto usa 32 bits con `% length` para poder ampliar/recortar la lista sin sesgo
  - [x] Componente `MonsterFrame` (marco cuadrado con borde coloreado y costura interior)
  - [x] Nav inferior de 4 tabs (`Monstruo`/`Escanear`/`Logros`/`Rankings`) con `aria-current`
  - [x] Home unificado (`HomePage`) con paneles desplegables Evolución/Inventario/Historial/Contactos y `MyMonsterPage` → redirige a `/`
  - [x] Métricas con barras (`MetricsDisplay`), stepper de evolución (`EvolutionProgress`), selector de arquetipo en grid 2×2
  - [x] Login/Registro, Mi QR, Escanear (láser + esquinas), Participante encontrado (botones en línea), Combate (overlay de victoria + "Volver a Inicio"), Logros (grid 2×2) y Rankings (pestañas en fila + miniaturas de criatura)
  - [x] Tarjeta compartible rediseñada como en `5-tarjeta-compartible.png` (cuadrada 1080×1080, marco amarillo, degradado diagonal, nombre/especie + métricas)
  - [x] `RankingEntry` con `email` (dominio, adaptadores `local`/`api` y server `rankings.ts`) para renderizar la miniatura real de cada criatura
  - [x] Tests: 190 unitarios verdes + specs E2E actualizados (`visual.spec.ts`, `journey.spec.ts`); `lint`/`tsc` limpios
  - [x] Ejecutar el E2E visual (`npm run e2e`): **96/96 en verde** en la matriz de 6 perfiles. Bugs de la iteración: tab "Victorias" desbordaba 2px en iPhone SE 320px (fixed con `max-[359px]:text-[8px]`) y el título del login cambió de nombre accesible (fixed en specs)
  - [x] Regenerar el recorrido (`npm run e2e:journey`): verde, **56 capturas** del nuevo diseño en `documentacion/app-full-journey/`
  - [x] `journey.spec.ts` excluido del `npm run e2e` (`testIgnore` en `playwright.config.ts`): corriendo en los 6 perfiles en paralelo provocaban carreras `rmSync ENOTEMPTY` sobre la carpeta de salida; el journey es exclusivo de su config dedicada (1 perfil, 1 worker)
  - [x] Commiteado en dos partes: script `promote-admin` del server + rediseño completo (backend-agnóstico, con el cambio de contrato `RankingEntry.email` incluido)
- [x] **PWA**
  - [x] `public/manifest.webmanifest` (instalable, español, iconos any + maskable, shortcuts a `/qr`, `/scan` y `/rankings`)
  - [x] `public/sw.js` (network-first para navegaciones con fallback `offline.html`, cache-first para assets, stale-while-revalidate para Google Fonts); registro solo en producción desde `main.tsx`
  - [x] Iconos PNG generados por `scripts/generate-pwa-icons.mjs` (192, 512, maskable 512, apple-touch 180) con la paleta del tema
  - [x] `index.html`: manifest, `theme-color`, apple-touch-icon y metas iOS
- [x] Detectar navegadores in-app y ofrecer "Abrir en navegador"
  - [x] Detector puro por user agent (`src/lib/inapp.ts`): Instagram, Facebook, LinkedIn, X/Twitter, TikTok, Snapchat, WhatsApp, Slack, Telegram
  - [x] Banner en `Layout` con intent de Chrome en Android y copia de enlace en iOS; descartable
  - [x] Tests del detector
- [x] Story 27 (remanente) — ~~OG dinámicos por tarjeta/URL pública~~ (hecho: `GET /share/:userId` + `/share/:userId/image` en el server, validados también en Workers local)
- [x] **Rediseño de la imagen de la tarjeta compartida** (aplica al PNG generado en cliente y, donde procede, al OG dinámico del server)
  - [x] Rediseñar a formato vertical (PNG cliente 1080×1350; el OG se queda en 1200×630 por protocolo)
  - [x] Eliminar "Total" y "Logros" (también la línea `N LOGROS` del OG del server)
  - [x] Si el monstruo no es ninguna evolución, no mostrar nada (no aparece "Base"; en el OG el label de evolución es condicional)
  - [x] Expertise y Aura Tech con su icono (⚡ / ✨) — en el server son formas vectoriales porque la fuente embebida no tiene esos glifos
  - [x] En el pie, "powered by INETUM" (añadido también al OG del server)
  - [x] Añadir las 3 mejores posiciones en rankings (el modal consulta `RankingsRepository` por categoría; el OG las calcula con `buildRanking` server-side)
- [x] **Prueba de carga del frontend estático (~200 concurrentes)**
  - [x] Arnés sin dependencias `App/loadtest/loadtest.mjs` (sesiones de navegador concurrentes contra el build) + scripts `loadtest:stress` / `loadtest:realistic`
  - [x] Escenario realista (200 VUs, think time 3 s): 29.204 peticiones, 0 errores, p95 199,49 ms, 885 req/s, 10,6 MB/s — **PASS**
  - [x] Escenario de estrés (200 VUs, sin think time): 53.106 peticiones, 0 errores, p95 268 ms, 1.765 req/s, 21,1 MB/s (servidor y generador comparten CPU; cota inferior)
  - [x] Informes en `App/loadtest/results/local-200vu-realistic.json` y `local-200vu-stress.json`
  - [x] Criterios medidos contra producción (9/12/2026): **R-02 ✓** lecturas API p95 ~150 ms (<200 ms) y **R-03 ✓** escrituras p95 483 ms (<500 ms)
  - [ ] R-05 (100 combates simultáneos), R-07 (dashboard con 200 conexiones, test dirigido), R-08 (volumen de datos) y O-04 (informe con todos los umbrales): pendientes de tests específicos
  - [x] Repetir contra producción tras el deploy: 50 VUs PASS (p95 209 ms) y 200 VUs 0 errores (p95 545 ms, assets sobre ancho de banda local); informes en `App/loadtest/results/prod-workers-*.json`
- [ ] R-01 (FCP <2 s en 4G) verificable con Lighthouse/WebPageTest. Bundle inicial actual: 320 kB JS (101 kB gzip) + 98 kB CSS (15 kB gzip); `ScanPage` 372 kB se carga lazy
- [x] **E2E visual en matriz de dispositivos (iPhone SE, iPhone 14+, Galaxy A, iPad)**
  - [x] Runner Playwright (`App/playwright.config.ts`, specs en `App/e2e/`) con 6 perfiles: 4 emulados en Chromium (iPhone SE, iPhone 14, Galaxy A, iPad) + 2 con WebKit usando los perfiles iOS reales (iPhone SE, iPhone 14)
  - [x] Siembra del adaptador `local` vía `localStorage` (`App/e2e/seed.ts`): 8 usuarios, métricas, contactos, combates, logros, objetos y flags activos
  - [x] Aserciones: heading visible, cero desbordamiento horizontal, nav inferior contenida, SVG del monstruo sin 404, sin errores de consola ni de página
  - [x] 90 tests verdes en los 6 perfiles (28 s); capturas en `App/e2e/screenshots/<perfil>/<pagina>.png`
  - [x] Detector de desbordamiento validado contra un caso sintético (elemento de 2000 px en 375 px) para descartar falsos verdes
  - [!] Sin baseline de regresión visual: la fuente `Press Start 2P` viene de Google Fonts y hace los píxeles frágiles entre entornos. Las capturas son para revisión humana
  - [!] La emulación no cubre cámara real, PWA install, service worker en Safari, navegadores in-app ni permisos: va al ensayo general
- [x] **Recorrido completo de la app en capturas (material de presentación)**
  - [x] `npm run e2e:journey` (`App/playwright.journey.config.ts` + `App/e2e/journey.spec.ts`): 55 pantallas secuenciales en iPhone 14 (1170 × 2532 px) con versiones `-full` a 1×, más `manifest.json`, `README.md` y `galeria.html` en `documentacion/app-full-journey/`
  - [x] Cobertura: público y onboarding (12) + participante (33: home, criatura, QR, tarjetas, inventario, misiones, rankings, logros, contactos, combate completo, escáner, check-in y QRs de NPC/misión/objeto/evento) + admin (10: usuarios, logros, objetos y QRs)
  - [x] Carpeta ignorada por git: artefacto regenerable con el comando anterior
  - [x] Bug encontrado y corregido en la misma sesión: el formulario de QRs desbordaba el layout móvil (`min-w-0`/`w-full` en `AdminQrs.tsx`)
- [ ] Ensayo general con 10–20 usuarios reales
  - [x] Kit de ensayo: página `/rehearsal` con siembra de datos, checklist de 12 flujos y captura de feedback
    - [x] Puerto `RehearsalRepository` + adaptadores `local` y `api` (en `api` la siembra no existe: no se pueden inventar usuarios en un servidor real)
    - [x] Builder puro y determinista (`src/lib/rehearsal-data.ts`): 24 usuarios ficticios, 8 arquetipos, contactos, combates, logros, objetos y misiones
    - [x] `reset()` borra solo los datos de ensayo (prefijo `rehearsal-`) y deja intactos los del usuario real
    - [x] Feedback: puntuación 1–5, flujo, dispositivo, comentario y marca de fallo bloqueante; exportable al portapapeles
    - [x] Tests: 20 unitarios (builder + adaptador local) y 2 E2E que siembran y comprueban que los datos llegan a los rankings
  - [ ] Imprimir los QRs de charla, NPC, misión y objeto desde `/admin` (check-in de charla es el flujo con mas riesgo)
  - [ ] Ejecutar el ensayo con 10–20 personas en el venue, con WiFi institucional y 4G de backup
  - [ ] Recoger el feedback de cada asistente y triagear los fallos bloqueantes
  - Nota: el ensayo con `VITE_DATA_MODE=local` solo valida UX, flujos y hardware; el multiusuario real ya se puede ensayar contra la URL desplegada (`VITE_DATA_MODE=api`, runbook §2)
- [x] ~~Deploy a producción + runbook del día del evento~~
  - [x] Deploy a producción: hecho y verificado el 9/12/2026 (commit `eb194dd`; ver journal §16)
  - [x] Runbook del día del evento: `documentacion/04-plan-y-riesgos/runbook-dia-del-evento.md` (T-7/T-1/Día D, señales a vigilar, incidencias conocidas y rollback)
- [ ] Content freeze y seed final (charlas, QRs, logros, misiones, objetos)

## Backend real — Cloudflare Workers + Neon (rama `backend-w-deno-deploy-neon`)

- [x] Decisión de stack: Hono + Deno (dev) + **Cloudflare Workers (producción)** + PostgreSQL en Neon free tier (coste 0 €). **Deno Deploy descartado el 4/12/2026**: Deno se unió a Cloudflare (oct 2026) y Deno Deploy se apaga en abril de 2027, antes del evento; Workers es la ruta oficial de migración
- [x] Migración a Workers completada y validada en local (`wrangler dev`): `worker.ts` sirve la API + la SPA (mismo dominio → cookie Lax en iOS sin dominio propio), `platform-env.ts` abstrae los bindings, fuente del OG embebida en base64, wasm de resvg precompilado (`assets/wasm/resvg.wasm.bin` + regla `CompiledWasm`), `/rankings` resuelve el conflicto API/página por `Accept`
- [x] Mitigación del free tier (100k req/día): rankings y dashboard público pasan a refresco de 60 s solo con pestaña visible; Admin se queda a 30 s
- [x] Sesión por cookie `HttpOnly` (`bs_session`) con token opaco y solo el SHA-256 en la tabla `sessions` (TTL 7 días)
- [x] Esqueleto `server/`: app Hono, CORS con credenciales, errores normalizados y `/health`
- [x] Esquema SQL completo del dominio (A.3) + runner de migraciones `deno task db:migrate`
- [x] Auth: `POST /auth/register` (primer usuario admin), `POST /auth/login`, `GET /auth/session`, `POST /auth/logout`
- [x] `GET /users/:id`
- [x] Migraciones aplicadas en Neon (001–003) y smoke test real (registro, cookie, login, logout y duplicados)
- [x] Endpoints del contrato (§6): usuarios y roles, métricas y recompensas, contactos, combates, check-ins, charlas, logros (definiciones + desbloqueo), inventario y objetos, misiones, rankings, dashboards, feature flags y CRUD de QRs de admin
- [x] 22 tests Deno (unitarios + integración contra Neon) del flujo completo
- [x] `POST /qr/resolve` (lo consume el escáner en modo `api` para verificar la firma v2; los QR de persona v1 se validan contra la BD y devuelven datos frescos)
- [x] Script `deno task promote-admin <email>` (`server/scripts/promote-admin.ts`): promociona a admin un usuario ya registrado en la BD de producción, idempotente y con mensaje claro si el email no existe. Verificado el 14/12/2026: `soleguia@gmail.com` (Josu) ya era administrador; no hubo que cambiar nada
- [ ] OAuth (`POST /auth/oauth/:provider`) — hoy devuelve 501
- [x] **Validar `App/src/data/api/` contra el backend real**
  - [x] Suite de integración `App/src/data/api/api-repositories.integration.test.ts`: 13 tests que ejercen los 14 repositorios (registro/login/cookie, endpoints públicos, métricas con bonus diverso, contactos, combates, check-ins, logros, misiones, rankings, dashboards, inventario, feature flags, CRUD de admin y normalización de errores 400/401/404/409/501)
  - [x] Se activa con `INTEGRATION_API_URL` (sin la variable se omite y `npm test` sigue siendo hermético con `fetch` mockeado); ejecutar con el server vivo: `deno task start` + `INTEGRATION_API_URL=http://127.0.0.1:8000 npx vitest run src/data/api/api-repositories.integration.test.ts`
  - [x] Re-ejecutable: emails fijos (`integ-admin@example.com` / `integ-user@example.com`) con login de respaldo si ya existen; los usuarios de prueba quedan en la BD de Neon (se reutilizan, no ensucian)
  - [x] Paridad de semántica `local`/`api` verificada: sin desviaciones de contrato; el bonus `contact_diverse` se fusiona en una única entrada `contact_add` (+5 Aura) exactamente igual que `applyReward` local
- [x] Firmar/versionar el payload QR (HMAC v2 con lectura retrocompatible de v1)
  - [x] `server/src/lib/qr-sign.ts`: JSON canónico + HMAC-SHA256 con `QR_SECRET`; sobre v2 `{v, iat, payload, sig}`
  - [x] `POST /admin/qrs` firma al crear y el DTO expone `content` (cadena exacta a renderizar) + `payload`; filas v1 previas siguen servibles
  - [x] `POST /qr/resolve` (con sesión): verifica firma v2 y, para persona v1, comprueba que el usuario exista y devuelve sus datos frescos
  - [x] Frontend: `decodeQrContent` (v1/v2) en `qr-codec`, puerto `QrRepository.resolve` con adaptadores `local` (confía) y `api` (verifica en server), `ScanPage` resuelve vía repositorio y rearma la cámara si falla, `AdminQrs` renderiza `content`
  - [x] Decisión: los QR de persona siguen siendo v1 sin firmar (se generan en cliente); la validez la garantiza el server al resolver y al añadir el contacto
  - [x] Tests: 5 unit del qr-sign, flujo de integración del server (resolve ok/falsificado/garbage/persona conocida/desconocida/sin sesión), codec frontend (v1/v2/UTF-8), adaptadores local y api con fetch mockeado, y suite de integración del frontend contra el server real (13/13)
- [x] OG dinámicos de tarjetas (`GET /share/:userId` + `/share/:userId/image`; fuente embebida y wasm precompilado, validados en Workers local)
- [x] Rate limit de registro (R04) y limpieza periódica de sesiones expiradas
  - [x] `lib/rate-limit.ts`: ventana deslizante por IP en memoria; registro (60/min por defecto, umbral generoso porque el NAT del venue comparte IP) y login (20/min)
  - [x] 429 con `Retry-After` y código `RATE_LIMIT`, mapeado a `DataError` en el frontend
  - [x] Limpieza oportunista: cada `SESSION_CLEANUP_MINUTES` (60) un login exitoso dispara `DELETE FROM sessions WHERE expires_at < now()` (best-effort, índice ya existente)
  - [x] Tests: 4 unit del limiter + integración (429 registro/login con IP aislada por `x-forwarded-for`, cleanup borra la expirada y respeta la vigente)
- [x] **Deploy en Cloudflare Workers** (hecho el 9 de diciembre de 2026; cuenta gratuita)
  - [x] `npx wrangler login` + `wrangler deploy` desde `server/` → `https://bilbostack-2027.bilbostack-2027-server.workers.dev`
  - [x] Worker configurado: `DATABASE_URL` y `QR_SECRET` (secrets), `ALLOWED_ORIGINS`, `PUBLIC_APP_URL` y `MONSTER_ASSETS_URL` (vars en `wrangler.jsonc`)
  - [x] Build del frontend con `VITE_DATA_MODE=api` = URL del Worker; los assets van dentro del mismo Worker
  - [x] Verificado en HTTPS: `/health`, registro/login con cookie, sesión mantenida, OG real y suite de integración 13/13 contra la URL pública
  - [x] Carga con `--url`: 50 VUs PASS (p95 209 ms) y 200 VUs 0 errores (p95 545 ms, assets saturando el ancho de banda local); **R-02 lecturas p95 ~150 ms ✓, R-03 escrituras p95 483 ms ✓** medidos directamente contra la API
  - [x] Gotchas resueltos en el deploy (journal §16): PBKDF2 al tope de 100k de Workers, error 1042 al self-fetch (assets del OG vía binding `ASSETS`), y un `wrangler.jsonc` accidental en la raíz que creó un worker duplicado
  - [ ] R-05 (100 combates simultáneos) sigue sin test específico contra `POST /users/:id/battles`
- [ ] Ensayo multiusuario contra la API desplegada (`https://bilbostack-2027.bilbostack-2027-server.workers.dev`; contactos y rankings entre dispositivos reales)

## Deuda técnica y documentación

- [ ] Activar `strict: true` en TypeScript en un cambio dedicado y corregir errores
- [x] Corregir `AGENTS.md` §10: `@testing-library/react` **sí** está instalado (`^16.3.3`) — ya estaba correcto, ítem obsoleto
- [ ] Actualizar conteo de SVGs en docs: son 152, no 154
- [ ] Completar stories detalladas faltantes: fase 2 (11–19) solo tiene README; falta story 24 y las 25–28
- [ ] Corregir `CONTEXTO-PROYECTO.md`: los paths `plan/App/...` ya no existen (es `App/`)
- [ ] `CONTEXTO-PROYECTO.md` dice "dashboard privado pendiente"; ya está implementado
- [ ] Paridad de latencia simulada entre adaptadores `local` y `api` (opcional)
- [ ] Revisar si `zustand` se usa o se elimina de dependencias

---

## Reglas de mantenimiento de esta lista

1. **Al empezar una tarea**, marcarla como en curso mentalmente y leer sus sub-ítems.
2. **Al terminarla**, cambiar `[ ]` → `[x]` en el mismo commit o inmediatamente después.
3. **Al descubrir trabajo nuevo**, agregarlo acá antes de improvisar (no dejarlo solo en el chat).
4. **Al bloquear algo**, marcar `[!]` con una línea de motivo y qué lo desbloquea.
5. **Al cerrar una sesión**, dejar el "Próximo foco" actualizado.
6. **No duplicar el backlog completo**: esta lista es operativa; el detalle de épicas vive en `documentacion/03-backlog-y-criterios/backlog-estructurado.md`.
