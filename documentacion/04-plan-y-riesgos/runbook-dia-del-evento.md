# Runbook — Día del evento (BilboStack 2027)

Operativa de campo para el día del evento. Propietario: equipo organizador.
Última actualización: 27 de diciembre de 2026 (tras el deploy del combate síncrono).

> Antes del evento: ejecutar la [guía completa del ensayo general](guia-ensayo-general.md) y usar el
> [checklist de pruebas con usuarios](pruebas-con-usuarios.html) para registrar incidencias.

## 1. Infraestructura viva

| Pieza | Detalle |
|---|---|
| URL pública (API + SPA) | https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev |
| Hosting | Cloudflare Workers (free tier: 100 000 req/día, PBKDF2 100k, wasm precompilado) |
| Base de datos | Neon PostgreSQL free tier (Frankfurt, auto-suspensión por inactividad) |
| Dominio | `*.workers.dev` (cookie `Secure`+`Lax` same-site: funciona en iOS/Safari) |
| Cuenta Cloudflare | la del organizador (`wrangler login` hecho) |

## 2. T-x (antes del evento)

### T-7 — Verificación y congelación

```powershell
# Smoke completo contra producción:
curl https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev/health
$env:INTEGRATION_API_URL='https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev'
npx vitest run src/data/api/api-repositories.integration.test.ts   # 14/14
deno run --allow-net --allow-env --allow-read --env-file=.env scripts/sync-smoke.ts https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev
node loadtest/loadtest.mjs --url https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev --users 200 --duration 120

# Backup de la BD (Neon console o pg_dump con la DATABASE_URL de server/.env):
pg_dump "$env:DATABASE_URL" -F c -f backup-T7.dump

# Congelar: no más deploys ni cambios de contenido salvo P0.
```

- Revisar status pages: <https://www.cloudflarestatus.com/> y <https://neonstatus.com/>.
- Decidir content freeze: charlas, QRs, logros, misiones y objetos ya sembrados (migración 003).

### T-1 — Preparación de campo

1. **Purga + admin propio**: `deno task purge-test-users --yes` (desde `server/`, borra
   usuarios `@example.com`). El siguiente registro queda como **admin**: que sea el
   organizador. Promocionar a un segundo organizador desde `/admin` → Usuarios.
2. **Imprimir QRs**: `/admin` → QRs → generar y descargar los de las 10 charlas
   (+ NPC/misión/objeto). Son QRs v2 firmados HMAC; los de persona siguen siendo v1.
   Imprimir y colocar en salas/pasillos. El check-in de charla es
   el flujo con más riesgo: verificar que el QR de cada sala escanea desde 30–50 cm.
3. Smoke en 2–3 móviles reales (iOS y Android): registro, Mi QR, escáner, PWA install y
   un combate síncrono entre dos móviles (ver [guía del ensayo general](guia-ensayo-general.md)).
4. Verificar en `/admin/flags` que `syncBattles` está **activado** (interruptor de emergencia).
5. Abrir el pre-registro (difundir la URL) para distribuir el pico de R04.

### Día D — Mañana del evento (T-60 min)

- [ ] Despertar Neon: 2–3 peticiones a `/health` y `/dashboard` (la primera puede
      tardar ~0,5 s hasta que la BD caliente).
- [ ] `curl /health` → `{"status":"ok"}`; `/` carga la SPA; `/dashboard` renderiza.
- [ ] Pantalla con `/dashboard` (proyector) y una pestaña con `/admin` (refresco 30 s).
- [ ] QRs colocados y verificados con un escaneo real por sala.
- [ ] WiFi del venue probado + plan B: 4G/hotspot confirmado.

## 3. Durante el evento

### Qué vigilar

| Señal | Dónde | Acción |
|---|---|---|
| Tráfico y errores | `/admin` (stats y listado, 30 s) | error rate >5% → ver §4 |
| Presupuesto free tier | dashboard de Cloudflare (Requests hoy) | cerca de 100k → activar plan 5 €/mes desde el dashboard (efecto inmediato) |
| Registro atascado | pruebas con un móvil real | 429 = rate limit: es esperado, reintentar en 1 min |
| Escáner no abre cámara | móvil del asistente | banner "Abrir en navegador" (navegador in-app) → reintentar |
| Rankings congelados | `/dashboard` | refresco 30 s solo con pestaña visible; click/refresh fuerza carga |
| Combate síncrono atascado | retos / salas WS | comprobar `wrangler tail`; si se repiten incidencias, **apagar `syncBattles` en `/admin/flags`** → todos vuelven al combate simulado sin deploy |

### Regla de oro

**NO SE DESPLIEGA DURANTE EL EVENTO** salvo incidencia P0 (caída total). Para P0:
`wrangler rollback` desde `server/` restaura la versión anterior en segundos.

### Incidencias conocidas y respuesta

| Incidencia | Causa probable | Respuesta |
|---|---|---|
| Muchos 429 en registro | script o NAT compartido saturando el rate limit | si es el pico de apertura: es normal (60/min/IP); si no cede, subir `REGISTER_RATE_MAX` y redeploy (P1) |
| `/share` no genera imagen | solo cosmético (OG de redes) | no bloqueante; anotar y seguir |
| `401 GET /users/:id/metrics` al ver ficha ajena | preexistente: métricas solo self/admin | esperado y capturado por `UserCardPage`; no bloqueante |
| "No me llega la cookie" en iOS | abrir desde in-app de LinkedIn/X | banner "Abrir en navegador"; probar en Safari |
| BD dormida tras pausa larga | Neon free tier | una petición cualquiera la despierta (~0,5 s) |
| Worker caído (500 masivo) | ver `wrangler tail` | `wrangler rollback`; si persiste, Cloudflare status |

## 4. Post-evento

1. `pg_dump` de cierre (backup-T0.dump).
2. Recoger el feedback del ensayo/día D de la hoja compartida: **`/rehearsal` solo funciona en
   modo `local`**, en producción devuelve `NOT_IMPLEMENTED`.
3. Cerrar presupuesto: si se activó el plan de 5 €, evaluar bajarlo tras el evento.
4. Retrospectiva: mover fallos bloqueantes a `TODO.md`.

## 5. Comandos de bolsillo (desde `server/` salvo indicación)

```powershell
npx wrangler tail                          # log en vivo de producción
npx wrangler rollback                      # volver a la versión anterior
deno task deploy                           # único deploy seguro (build api + verificaciones); solo pre/post evento
deno task purge-test-users --yes           # limpiar usuarios @example.com

# Desde App/:
$env:INTEGRATION_API_URL='https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev'; npx vitest run src/data/api/api-repositories.integration.test.ts
node loadtest/loadtest.mjs --url https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev --users 200 --duration 120
```

## 6. Pendiente de decidir antes del evento

- [x] OAuth: **solo LinkedIn**, configurado y verificado en prod el 23/12/2026 (pendiente repetir
      en móvil real y resolver el viewport Android post-LinkedIn en el ensayo general).
- [ ] Activar o no `inventory` y `missions` el día del evento (flags ya existen, apagados por defecto).
- [ ] Dominio propio (opcional): `app.tudominio.com` + `api.tudominio.com` sigue siendo same-site;
      solo si se quiere branding en la URL difundida.
- [ ] Test R-05: k6 de combates **síncronos** simultáneos (`/battles/challenges` + WS, mín. 10 pares;
      objetivo 100) y repetir prueba de carga de la SPA con la URL actual.
