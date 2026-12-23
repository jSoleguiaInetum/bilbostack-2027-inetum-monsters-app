# Plan de implementación — P0 modelo de métricas por arquetipo (reunión 2026-12-23)

> Documento de trabajo para ejecutar el bloque **P0 de «Cambios acordados (reunión 2026-12-23)»** de `TODO.md`:
> 1. Modelo de métricas (breaking): sustituir el Expertise escalar por expertise **por arquetipo** (8 claves) + `Expertise total = suma de los 8`, manteniendo Aura Tech como valor propio.
> 2. Reset de datos de prueba tras la migración (todos los usuarios a 0, conservando cuentas y roles).
>
> Escrito para ser autosuficiente: se puede implementar sin contexto previo de la conversación.
> **No commitear sin autorización explícita del usuario.** Commits en conventional commits, sin atribución a IA.
> El P1 posterior (combates, rankings por arquetipo, Home, tarjeta, nivel) **no se implementa aquí**, pero el diseño de P0 deja sitio para él (ver §1.7).

---

## 0. Reglas de oro (leer antes de tocar código)

- Código en `App/` (React 19 + Vite + TS 7) y `server/` (Hono + PostgreSQL en Neon; en producción Cloudflare Workers).
- UI y comentarios en español; identificadores en inglés.
- `verbatimModuleSyntax` activo → `import type` para tipos. `noUnusedLocals`/`noUnusedParameters` activos.
- **`localStorage` solo dentro de `src/data/local/`.** **`fetch` solo dentro de `src/data/api/`.**
- No reordenar los imports de `App/src/index.css` (cascada de capas crítica).
- No añadir `<StrictMode>` en `main.tsx`; no añadir dependencias nuevas.
- Los **8 arquetipos son regla de juego fija** (`AGENTS.md` §7): `developer, ux, devops, qa, product, management, ia, multiclass`.
- Verificación (desde `App/`): `npm run lint` · `npx tsc -p tsconfig.app.json --noEmit` · `npm test`.
- Verificación (desde `server/`): `deno task check` · `deno task test` (unit) · `deno task test:integration` (contra la BD de `server/.env`, que es la de prod).
- Al completar cada tarea: marcarla `[x]` en `TODO.md` **en el mismo cambio**.

---

## 1. Decisiones de diseño (cerradas en este plan)

### 1.1 Shape del modelo de dominio

```ts
// App/src/lib/metrics.ts (y espejo en server/src/lib/metrics.ts)
export interface PlayerMetrics {
  /** Total derivado = suma de expertiseByArchetype. Se recalcula SIEMPRE
   *  en normalize/applyReward; nunca se incrementa a mano. */
  expertise: number
  auraTech: number
  expertiseByArchetype: Record<Archetype, number> // las 8 claves, siempre presentes
  history: MetricsEntry[]
}

export interface MetricsEntry {
  action: ActionType
  expertise: number      // delta acreditada en esta entrada
  archetype?: Archetype  // arquetipo destino del delta (ausente si expertise === 0)
  auraTech: number
  timestamp: string
}
```

- `expertise` (total) **se mantiene como campo** para no reescribir ~40 call sites (`MetricsDisplay`, `EvolutionProgress`, `share-card`, `dashboard`, `rankings`, `UserCardPage`, OG…). La invariante `expertise === sum(expertiseByArchetype)` la garantizan `normalizeMetrics()` (al leer) y `applyReward()` (al escribir).
- `MetricsEntry.archetype` es **opcional**: las acciones solo-Aura (contactos, charlas, logros, misiones sin expertise) no lo llevan.

### 1.2 BD (Neon/PostgreSQL): 8 columnas + total como columna generada

- `user_metrics` gana 8 columnas `expertise_<archetype> integer NOT NULL DEFAULT 0 CHECK (>= 0)`.
- La columna `expertise` se **elimina y se recrera como columna generada**:
  ```sql
  expertise integer GENERATED ALWAYS AS (expertise_developer + ... + expertise_multiclass) STORED
  ```
  Ventajas: (a) las consultas existentes (`rankings`, `dashboard`, `share`) siguen leyendo `m.expertise` sin cambios; (b) imposible divergencia total/desglose a nivel BD; (c) índice del ranking por expertise sigue siendo una columna real.
- Alternativas descartadas: `jsonb` (consultas/índices por arquetipo más frágiles en SQL; P1 necesita `ORDER BY` por arquetipo); mantener `expertise` como columna plana mantenida por la app (riesgo de divergencia).
- `metrics_history` gana `archetype text NULL` con `CHECK` de los 8 valores. El delta `expertise` de cada fila sigue siendo escalar + la columna dice a qué arquetipo fue.

### 1.3 Política de datos de la migración (lo acordado en la reunión)

- Desglose por arquetipo **inicializado a 0** para usuarios existentes; `aura_tech` **se conserva**; el total queda derivado (= 0). No se inventan datos.
- El historial existente **no se retro-desglosa** (las filas viejas quedan con `archetype NULL`).
- En la práctica el P0-2 (reset) vacía métricas/historial justo después, así que estos valores son transitorios; la migración debe ser correcta de todos modos por si el reset se aplaza.

### 1.4 ¿A qué arquetipo se acredita el expertise en P0?

- **Regla P0: siempre al arquetipo del propio usuario** (`users.archetype`). Aplica a `register`, `battle_*`, `question_*` (que siguen existiendo hasta P1) y a las recompensas de misión (`reward_expertise`).
- El **server resuelve el arquetipo desde `users`** (fuente autoritativa), no desde el body del cliente.
- **Preparado para P1**: `addReward` del server acepta un parámetro opcional `expertiseArchetype` (override); cuando llegue el P1 de combates, las preguntas pasarán el arquetipo **de la pregunta** y el body añadirá ese campo. En P0 nadie lo pasa.

### 1.5 Tabla de recompensas: sin cambios en P0

- `REWARDS` mantiene los valores actuales (`AGENTS.md` §7): victoria +5/+3, derrota +2/+1, empate +3/+2, respuesta correcta +3/+0, incorrecta +1/+0, contacto +0/+2 (+3 diverso), charla +0/+5, logro +0/+2, registro +1/+1.
- `question_correct`/`question_wrong` **siguen existiendo en P0** (se eliminan en el P1 de combates).
- Lo único que cambia es el **destino** del delta de expertise (arquetipo propio, §1.4).

### 1.6 Semántica de condiciones y rankings

- Logros/misiones con condición `expertise` → siguen comparando el **total derivado** (semántica actual). Seeds (`003`: logro `expert` 50, `mission-expert-20`) sin cambios.
- Ranking categoría `expertise` → ordena por el total (columna generada). Los rankings **por arquetipo** son P1 (las columnas y sus índices ya quedan listos).

### 1.7 Huella para el P1 (no implementar ahora)

- P1 combates: 2 preguntas propias + 1 de otro arquetipo; acierto +1 al expertise del **arquetipo de la pregunta** (vía `expertiseArchetype`); sin `question_correct/question_wrong`; final +5/+3/+1 Aura.
- P1 rankings: un panel por arquetipo (`ORDER BY expertise_<archetype>` — índices creados en la migración).
- P1 Home/tarjeta: desglose por arquetipo en UI (`expertiseByArchetype` ya llega al dominio).
- P1 desempate por rapidez: `metrics_history`/`battles` ganarán tiempos; el modelo no lo impide.

### 1.8 UI: sin cambios visuales en P0

- `MetricsDisplay`, `EvolutionProgress`, `UserCardPage`, tarjeta compartible y OG siguen mostrando el **total** (`metrics.expertise`). El desglose por arquetipo en pantallas es P1 (Home/tarjeta).
- Evolución sigue con `total = expertise + auraTech` y umbrales 0/20/60/120 (revisión de umbrales es P1).

---

## 2. Lote A — Dominio del frontend (`App/src/lib/`)

### A1. `App/src/lib/metrics.ts`

1. Añadir `emptyExpertiseByArchetype(): Record<Archetype, number>` (8 claves a 0). Fuente de las claves: `ARCHETYPES` de `lib/constants.ts` (o el tipo `Archetype` de `monster/types`).
2. `PlayerMetrics` y `MetricsEntry` al shape de §1.1.
3. `emptyMetrics()`: incluye `expertiseByArchetype: emptyExpertiseByArchetype()`.
4. `createInitialMetrics(rarityName, userArchetype)`: el +1 de registro acredita a `expertiseByArchetype[userArchetype]`; la entrada de historial lleva `archetype: userArchetype`. **Ojo**: hoy no recibe arquetipo → añadir parámetro (obligatorio; ajustar call sites del repo local y de `rehearsal-data`).
5. `applyReward(metrics, action, contactArchetype?, userArchetype?)`:
   - El delta de expertise se acredita a `expertiseByArchetype[userArchetype ?? 'multiclass']`.
   - Recalcular `expertise` como suma del desglose (helper `totalExpertise(byArchetype)`).
   - La entrada de historial incluye `archetype` si `reward.expertise > 0`.
6. Nueva `normalizeMetrics(raw: unknown): PlayerMetrics`:
   - Acepta el shape viejo (sin `expertiseByArchetype`): desglose a 0, conserva `auraTech` e `history` (entradas sin `archetype`), `expertise = 0` (¡el viejo escalar se descarta, no se asigna a ningún arquetipo — decisión §1.3!).
   - Acepta el nuevo: rellena claves que falten con 0, descarta claves desconocidas, clampa negativos a 0, **recalcula** el total desde el desglose (no confía en el campo `expertise` recibido).
   - La usan el repo local (al leer) y el adaptador api (en `toMetrics`).
7. `REWARDS` y `ActionType` sin cambios (§1.5).

### A2. `App/src/lib/evolution.ts`

- Sin cambios funcionales: `metrics.expertise + metrics.auraTech` sigue siendo el total (ahora derivado). Solo verificar tipos.

### A3. `App/src/lib/achievements.ts` y `App/src/lib/missions.ts`

- `progressValue` `case 'expertise'` → `context.metrics.expertise` (total derivado): sin cambio de código, solo de semántica (documentado). Tests de fixtures al nuevo shape.
- `MissionReward { expertise; auraTech; objectId? }` sin cambios (el expertise de misión va al arquetipo propio; el repo local lo acredita — ver B2).

### A4. `App/src/lib/rehearsal-data.ts`

- El seed de historial pasa al nuevo shape: cada entrada con expertise lleva `archetype` (el del usuario sembrado); el acumulado `metrics.expertise` se recalcula como suma del desglose (no `reduce` del escalar).

### A5. `App/src/lib/share-card.ts` / `share-card-canvas.ts` / `dashboard.ts` / `rankings.ts`

- Sin cambios: siguen usando `metrics.expertise` (total). Verificar tipos/tests.

### Verificación del lote A

- `npm test` con las suites de métricas/evolución/logros/misiones/share-card actualizadas (fixtures al nuevo shape).
- Nuevos tests de `normalizeMetrics`: shape viejo → desglose 0 + aura conservada; shape nuevo con claves que faltan → rellenas; total recalculado; claves desconocidas ignoradas.
- Nuevo test: `applyReward` con `battle_win` acredita 5 al arquetipo del usuario y el total pasa de 0 a 5.

---

## 3. Lote B — Data local (`App/src/data/local/`) y puertos

### B1. `metrics-repository.ts` (local)

- `get()`: `readJson` → `normalizeMetrics`.
- `initialize(userId, rarityName)`: necesita el arquetipo del usuario para `createInitialMetrics`. **Cambio de puerto**: `initialize(userId, rarityName, userArchetype)` (ver B3).
- `addCustomMetricsReward(userId, expertise, auraTech, userArchetype)`: el delta de expertise va a `expertiseByArchetype[userArchetype]` (recompensas de misión); recalcular total; entrada `mission_complete` con `archetype` si expertise > 0.

### B2. Otros repos locales

- `dashboard-repository.ts`: sin cambios (lee `metrics.expertise` total y `entry.expertise` de history). Verificar.
- `rankings-repository.ts`: sin cambios (categoría expertise = total).
- `missions-repository.ts`: el apply de recompensas pasa el arquetipo del usuario a `addCustomMetricsReward` (lo saca del usuario autenticado vía el contexto que ya tiene, o se le añade parámetro).
- `storage.ts`: la clave `bilbostack_metrics` no cambia; la migración de datos viejos la hace `normalizeMetrics` al leer (no hay migración masiva de `localStorage`).

### B3. Puertos (`App/src/data/ports/metrics-repository.ts`)

```ts
export interface MetricsRepository {
  get(userId: string): Promise<PlayerMetrics>
  initialize(userId: string, rarityName: string, userArchetype: Archetype): Promise<PlayerMetrics>
  addReward(userId: string, action: ActionType, contactArchetype?: Archetype, userArchetype?: Archetype): Promise<PlayerMetrics>
}
```
- `addReward` no cambia firma (el arquetipo acreditado en P0 es el del usuario y ya viaja).
- `MetricsProvider.tsx`: el `initialize` existente (primer login OAuth / primer get) pasa `user.archetype` (ya disponible en el provider).

### Verificación del lote B

- `App/src/data/local/local-repositories.test.ts`: fixtures al nuevo shape + tests nuevos de normalización al leer datos viejos de `localStorage`.
- `rehearsal-repository.test.ts` actualizado.

---

## 4. Lote C — Adaptador API y DTO (`App/src/data/api/`)

### C1. `dto.ts`

```ts
interface MetricsDto {
  expertise: number                      // total (el server lo deriva; el dominio lo recalcula)
  auraTech: number
  expertiseByArchetype: Record<string, number>
  history: Array<{
    action: string
    expertise: number
    archetype?: string | null
    auraTech: number
    timestamp: string
  }>
}
```
- `toMetrics()`: mapear DTO → dominio con `normalizeMetrics` (defensivo: claves que faltan → 0, `archetype` desconocido → tratar la entrada como sin arquetipo).
- `MetricsEntryDto` con `archetype?`.
- Misiones (`reward.expertise`) y dashboard (`averageExpertise`, `totalPoints`): sin cambios de DTO (el total sigue existiendo).

### C2. `metrics-repository.ts` (api)

- `POST /users/:id/metrics` (initialize): body añade `userArchetype` (el server también puede resolverlo; se envía para mantener el contrato explícito).
- `POST /users/:id/metrics/rewards`: body sin cambios en P0 (`{ action, contactArchetype?, userArchetype? }`). El campo `expertiseArchetype` llegará en P1.

### Verificación del lote C

- `api-repositories.test.ts`: mocks de DTO al nuevo shape (con y sin `expertiseByArchetype`, con `archetype` en history).
- `api-repositories.integration.test.ts`: tras el deploy (lote E), aserciones del nuevo shape contra el backend real.

---

## 5. Lote D — Server (`server/`)

### D1. Migración `server/migrations/007_expertise_by_archetype.sql` (nueva)

```sql
-- 007: expertise por arquetipo (reunión 2026-12-23).
-- Política de datos: desglose a 0 para usuarios existentes, aura_tech se conserva.
-- `expertise` pasa a ser TOTAL derivado (columna generada): las consultas
-- existentes (rankings, dashboard, share) siguen funcionando sin cambios.

BEGIN;

ALTER TABLE user_metrics DROP COLUMN expertise;

ALTER TABLE user_metrics
  ADD COLUMN expertise_developer  integer NOT NULL DEFAULT 0 CHECK (expertise_developer  >= 0),
  ADD COLUMN expertise_ux         integer NOT NULL DEFAULT 0 CHECK (expertise_ux         >= 0),
  ADD COLUMN expertise_devops     integer NOT NULL DEFAULT 0 CHECK (expertise_devops     >= 0),
  ADD COLUMN expertise_qa         integer NOT NULL DEFAULT 0 CHECK (expertise_qa         >= 0),
  ADD COLUMN expertise_product    integer NOT NULL DEFAULT 0 CHECK (expertise_product    >= 0),
  ADD COLUMN expertise_management integer NOT NULL DEFAULT 0 CHECK (expertise_management >= 0),
  ADD COLUMN expertise_ia         integer NOT NULL DEFAULT 0 CHECK (expertise_ia         >= 0),
  ADD COLUMN expertise_multiclass integer NOT NULL DEFAULT 0 CHECK (expertise_multiclass >= 0);

ALTER TABLE user_metrics
  ADD COLUMN expertise integer GENERATED ALWAYS AS (
    expertise_developer + expertise_ux + expertise_devops + expertise_qa +
    expertise_product + expertise_management + expertise_ia + expertise_multiclass
  ) STORED;

-- DROP COLUMN ya elimina el índice original; se recrea sobre la columna generada.
CREATE INDEX IF NOT EXISTS idx_user_metrics_expertise ON user_metrics(expertise DESC);

-- Índices por arquetipo para los rankings del P1 (un panel por arquetipo).
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_developer  ON user_metrics(expertise_developer DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_ux         ON user_metrics(expertise_ux DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_devops     ON user_metrics(expertise_devops DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_qa         ON user_metrics(expertise_qa DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_product    ON user_metrics(expertise_product DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_management ON user_metrics(expertise_management DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_ia         ON user_metrics(expertise_ia DESC);
CREATE INDEX IF NOT EXISTS idx_user_metrics_exp_multiclass ON user_metrics(expertise_multiclass DESC);

-- Historial: arquetipo destino del delta de expertise de cada entrada.
ALTER TABLE metrics_history ADD COLUMN archetype text;
ALTER TABLE metrics_history
  ADD CONSTRAINT metrics_history_archetype_check
  CHECK (archetype IS NULL OR archetype IN
    ('developer','ux','devops','qa','product','management','ia','multiclass'));

COMMIT;
```

Notas:
- Verificar que Neon soporta columnas generadas (PG ≥ 12; Neon va en versiones recientes: OK).
- `migrate.ts` aplica migrations pendientes en orden; `007` es idempotente-unsafe (ALTER sin IF NOT EXISTS) igual que el resto del esquema — se asume una sola ejecución (el runner registra las aplicadas).

### D2. `server/src/lib/metrics.ts`

1. `PlayerMetrics`/`MetricsEntry`/`MetricsRow` al nuevo shape (espejo de §1.1). `MetricsRow` lee las 8 columnas + `aura_tech`; `expertise` (total) se calcula en TS como suma (no seleccionar la columna generada: es derivable y evita depender de ella en lecturas parciales — aunque también puede seleccionarse; **decisión: calcularla en TS desde el desglose**, la columna generada es para SQL/rankings).
2. `getMetrics`: `SELECT expertise_developer, ..., expertise_multiclass, aura_tech FROM user_metrics` + history con `archetype`. Mapear a dominio; total = suma.
3. `upsertDelta(userId, expertiseByArchetype, auraTech)`: `INSERT ... ON CONFLICT DO UPDATE SET expertise_<a> = user_metrics.expertise_<a> + EXCLUDED.expertise_<a>, ...` (solo las columnas con delta ≠ 0 pueden simplificarse: sumar todas es válido y más simple; los CHECK >= 0 protegen). **Nunca escribir en `expertise`** (generada: rechaza escrituras explícitas).
4. `insertHistory(userId, action, expertise, archetype, auraTech)`.
5. `initializeMetrics(userId, rarityName)`: el +1 de registro va a `expertise_<users.archetype>` → hacer `SELECT archetype FROM users` (o recibirlo por parámetro desde la ruta, que ya carga el usuario para authz — **decisión: resolver dentro con SELECT**, menos acoplamiento).
6. `addReward(userId, action, contactArchetype?, userArchetype?, expertiseArchetype?)`:
   - Arquetipo acreditado = `expertiseArchetype ?? (SELECT archetype FROM users)`.
   - `computeReward` sin cambios (valores §1.5).
   - `userArchetype` del body se mantiene para el bonus diverso; el arquetipo propio se resuelve desde BD.
7. `addCustomReward(userId, expertise, auraTech)`: resuelve `users.archetype` y acredita allí (recompensas de misión).

### D3. Resto del server

- `routes/metrics.ts`: POST `/:id/metrics` y `/:id/metrics/rewards` aceptan (opcional) `userArchetype`/`expertiseArchetype` en el body y pasan a la lib. Respuestas con el nuevo shape.
- `lib/rankings.ts`: `loadRankingCandidates` sin cambios (`m.expertise` sigue existiendo como columna generada). `RankingCandidate` puede ganar `expertiseByArchetype` para P1 — **opcional, no necesario en P0**; no tocar.
- `lib/dashboard.ts`: sin cambios (`m.expertise`, history escalar + running totals siguen válidos).
- `lib/achievements.ts` / `lib/missions.ts`: `context.metrics.expertise` sigue siendo el total. Sin cambios.
- `lib/og-image.ts` y `routes/share.ts`: `metrics.expertise` total. Sin cambios.
- `scripts/reset-user.ts`: `UPDATE user_metrics SET expertise = 0, aura_tech = 0` **rompe** (columna generada) → cambiar a poner a 0 las 8 columnas (+ `aura_tech = 0`).

### D4. Nuevo script `server/scripts/reset-all-users.ts` (P0-2, permanente)

Reutilizable para el runbook del evento (igual que la operación puntual del 23/12):

```ts
/**
 * Resetea TODOS los usuarios a estado "nuevo": conserva cuentas y roles,
 * pone a 0 métricas (8 arquetipos + aura), historial, contactos, combates,
 * logros, inventario, misiones, check-ins y sesiones. Idempotente.
 * Uso: deno task reset-all-users --yes
 */
```
- Lógica: la del script puntual del 23/12, adaptada al nuevo esquema:
  `DELETE` de `metrics_history, contacts, battles, user_achievements, user_inventory, user_missions, checkins, sessions` + `UPDATE user_metrics SET expertise_developer=0, ..., expertise_multiclass=0, aura_tech=0, updated_at=now()` + `INSERT ... ON CONFLICT DO UPDATE` para garantizar fila por usuario.
- Añadir task en `server/deno.json`: `"reset-all-users": "deno run --allow-net --allow-env --allow-read --env-file=.env scripts/reset-all-users.ts"` y añadir el script a `deno task check`.

### Verificación del lote D

- `deno task check` (incluye el script nuevo).
- `deno task test`: `lib/metrics.test.ts` (nuevos asserts: `computeReward` igual; `addReward`/`initializeMetrics` con BD de test o mocks según el patrón existente), `achievements.test.ts` fixtures.
- `deno task test:integration` (flow.integration.test.ts) **tras aplicar la migración a la BD** (lote E) — las aserciones de expertise pasan a incluir `expertiseByArchetype` y `archetype` en history.
- Nota: la suite de integración crea datos (`origin = 'integration'`); seguir el ritual de siempre: `promote-admin` → suite → limpieza.

---

## 6. Lote E — Migración BD, deploy, reset y verificación end-to-end

**Orden crítico** (la columna generada rompe las escrituras del código actual: `INSERT INTO user_metrics (..., expertise, ...)` → error 500 mientras conviva código viejo + BD migrada):

1. (Con autorización) commits + push.
2. **Ventana de mantenimiento** (avisar al equipo; con los datos reseteados después, hacerlo a hora baja):
   a. `cd server && deno task db:migrate` (aplica `007` en la BD de prod, la de `server/.env`).
   b. **Inmediatamente** build+deploy del worker (un solo Worker sirve API+SPA, no hay skew front/back):
      ```powershell
      cd App
      $env:VITE_DATA_MODE='api'
      $env:VITE_API_BASE_URL='https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev'
      npm run build
      cd ..\server
      npx wrangler deploy
      ```
   c. Riesgo de la ventana (minutos): escrituras de métricas → 500; lecturas OK (`SELECT expertise` sigue válido). Plan B si molesta: mantener `expertise` plana + trigger que la recalcule (descartado por complejidad; ver §1.2).
3. Verificar prod:
   - `GET /health` → 200.
   - Login (email y LinkedIn) y `GET /users/:id/metrics` → nuevo shape con `expertiseByArchetype` (8 claves).
   - `GET /rankings?category=expertise` → 200.
   - Un `POST /users/:id/metrics/rewards` de prueba (p. ej. `battle_win`) → el delta cae en `expertiseByArchetype[<arquetipo propio>]` y el total sube.
4. **P0-2 reset**: `cd server && deno task reset-all-users --yes` → verificar conteos a 0 (usuarios intactos).
5. Suite de integración contra prod: ritual `promote-admin` → `INTEGRATION_API_URL=... deno task test:integration` (y `App` side: `INTEGRATION_API_URL=... npm test` para `api-repositories.integration.test.ts`) → cleanup (`purge-test-users` / definiciones `origin='integration'`).
6. Validación en dispositivo: login, Home (métricas a 0, monstruo igual), un contacto + combate de prueba → expertise al arquetipo propio, evolución igual.
7. Marcar `[x]` los dos P0 en `TODO.md` y actualizar el bloque de estado.

---

## 7. E2E y seeds

- `App/e2e/seed.ts`: `METRICS_BY_USER` cambia a desglose. Helper: dado el arquetipo del usuario E2E y el total viejo, meter todo el expertise en `expertiseByArchetype[arquetipo]` (los stages de evolución y rankings de las specs se preservan).
- Correr `npx playwright test e2e/pw-public.spec.ts e2e/pw-battle.spec.ts e2e/pw-participant.spec.ts e2e/pw-admin.spec.ts --project=iphone-14` (usar modo `local`, que es el de las specs) — deben pasar sin cambios de aserciones (los totales se preservan).
- `/dev-seed` y `/rehearsal` (lote A4) sembrarán con el nuevo shape.

---

## 8. Resumen de archivos por lote

| Lote | Archivos |
|---|---|
| A (dominio app) | `lib/metrics.ts`, `lib/rehearsal-data.ts` (+ tests: metrics, evolution, achievements, missions, share-card, rehearsal-data, MetricsProvider) |
| B (data local/ports) | `data/local/metrics-repository.ts`, `data/local/missions-repository.ts`, `data/ports/metrics-repository.ts`, `lib/MetricsProvider.tsx` (pasa archetype a initialize) (+ `local-repositories.test.ts`) |
| C (api/DTO) | `data/api/dto.ts`, `data/api/metrics-repository.ts` (+ `api-repositories.test.ts`) |
| D (server) | `migrations/007_expertise_by_archetype.sql` (nuevo), `src/lib/metrics.ts`, `src/routes/metrics.ts`, `scripts/reset-user.ts`, `scripts/reset-all-users.ts` (nuevo), `deno.json` (+ `lib/metrics.test.ts`, `flow.integration.test.ts`) |
| E (ops) | `TODO.md`, este documento (estado de ejecución) |

**Sin cambios esperados** (verificar tipos solamente): `lib/evolution.ts`, `lib/achievements.ts`, `lib/missions.ts`, `lib/rankings.ts`, `lib/dashboard.ts`, `lib/share-card*.ts`, `data/local/dashboard|rankings-repository.ts`, `components/MetricsDisplay|EvolutionProgress|ShareCardModal`, `pages/*`, `server/src/lib/rankings|dashboard|achievements|missions|og-image.ts`, `server/src/routes/share|rankings|dashboard.ts`.

---

## 9. Commits propuestos (con autorización)

1. `feat(app): per-archetype expertise model` — lotes A+B+C.
2. `feat(server): per-archetype expertise model with generated total` — lote D (incluye migración 007 + reset-all-users).
3. `docs: add p0 metrics plan and update todo` — este documento + `TODO.md`.

(Opcionalmente 1 y 2 se pueden dividir más; no mezclar app/server en un mismo commit si se quiere revertir por lado.)

---

## 10. Criterios de aceptación (Definition of Done del P0)

- [x] `PlayerMetrics` lleva `expertiseByArchetype` (8 claves siempre presentes) y `expertise` derivado; `MetricsEntry.archetype` opcional.
- [x] `user_metrics`: 8 columnas por arquetipo + `expertise` generada (STORED) + índices; `metrics_history.archetype` con CHECK.
- [x] Usuarios existentes: desglose a 0, `aura_tech` conservado (migración); tras el reset, todo a 0 con cuentas/roles intactos.
- [x] Recompensas P0: expertise siempre al arquetipo propio (server lo resuelve desde `users`); valores de `REWARDS` sin cambios; `question_*` siguen existiendo.
- [x] Rankings/dashboard/share/OG/logros/misiones funcionan igual (total derivado); `/rankings` y pantallas públicas sin regresiones.
- [x] `npm run lint`, `npx tsc -p tsconfig.app.json --noEmit`, `npm test`, Playwright iphone-14, `deno task check`, `deno task test`, suites de integración app+server: todo verde.
- [x] Deploy + reset + verificación end-to-end en prod completados y documentados en `TODO.md`.
- [x] `TODO.md`: los dos P0 marcados `[x]` con referencia a este plan.

---

## 11. Estado de ejecución (23/12/2026)

Ejecutado el plan completo (lotes A–E). Los dos P0 de `TODO.md` están marcados `[x]`.

- **Lote A (dominio app):** `App/src/lib/metrics.ts` reescrito (`emptyExpertiseByArchetype`, `totalExpertise`, `normalizeExpertiseByArchetype`, `normalizeMetrics`, `createInitialMetrics(rarityName, userArchetype)`, `applyReward`); `rehearsal-data.ts`, `e2e/seed.ts` y fixtures de tests actualizados; nuevo helper `App/src/lib/metrics-test-helpers.ts`.
- **Lote B (data local/ports):** `MetricsRepository.initialize` exige `userArchetype`; `local/metrics-repository.ts` normaliza al leer y acredita por arquetipo; `RegisterPage` y `MetricsProvider` pasan `archetype`/`user.archetype`.
- **Lote C (api/DTO):** `dto.ts` mapea vía `normalizeMetrics` (acepta `expertiseByArchetype` y `history[].archetype`); `api/metrics-repository.ts` envía `userArchetype` en `initialize`.
- **Lote D (server):** migración `007_expertise_by_archetype.sql`, `server/src/lib/metrics.ts` (8 columnas, `resolveUserArchetype`, `upsertDelta`, `insertHistory`, `addReward` con `expertiseArchetype?`), `routes/metrics.ts`, `scripts/reset-user.ts` corregido, nuevo `scripts/reset-all-users.ts` + task en `deno.json` y `deno task check`, tests `lib/metrics.test.ts`, `lib/achievements.test.ts` y `flow.integration.test.ts`.
- **Lote E (ops):**
  1. `deno task db:migrate` aplicó `007` (14 sentencias) en la BD de `server/.env` (= prod), seguido de build `VITE_DATA_MODE=api` + `npx wrangler deploy` en la misma ventana.
  2. Verificación prod: `/health` 200, `/rankings?category=expertise` 200, `/dashboard/public` 200, registro + `POST /users/:id/metrics` + `POST /users/:id/metrics/rewards` con `archetype: 'qa'`: `init` → `expertise: 1`, `expertiseByArchetype.qa: 1`, `history[0].archetype: 'qa'`; `battle_win` → `expertise: 6`, `expertiseByArchetype.qa: 6`, `history[1].archetype: 'qa'`. Usuario de prueba borrado afterwards.
  3. `deno task reset-all-users --yes`: 14 → 13 usuarios (eliminado el usuario de verificación), `history/contacts/battles/achievements/inventory/missions/checkins/sessions` a 0 y `sum(expertise)`/`sum(aura_tech)` a 0; cuentas y roles intactos (`soleguia@gmail.com` y `alberto.diez@inetum.com` admin).
  4. Suites verdes: App `npm run lint`, `npx tsc -p tsconfig.app.json --noEmit`, `npm test` (235 passed, con `INTEGRATION_API_URL` contra prod); server `deno task check`, `deno task test`, `deno task test:integration` (46 passed); Playwright `iphone-14` sobre `pw-public`, `pw-battle`, `pw-participant`, `pw-admin` (66 passed). BD limpia tras las suites (13 usuarios, 12 definiciones de logro seed, 0 QRs, 0 sesiones).

### Desviaciones respecto al plan

- **D1:** la migración `007` no incluye `BEGIN;`/`COMMIT;` porque `scripts/migrate.ts` envuelve cada migración en `sql.transaction` (los `;` dentro de la transacción romperían el runner). Sin cambio de comportamiento.
- **B2:** `localMetricsRepository.addCustomMetricsReward` resuelve el arquetipo del usuario vía `localUserRepository.getUserById` en lugar de pasar el parámetro desde `localMissionsRepository`; el puerto `initialize` sí exige `userArchetype` según lo previsto.
- **C2 / D3:** `routes/metrics.ts` expone `expertiseArchetype` opcional en `POST /users/:id/metrics/rewards` (preparado para P1), validado con `isArchetype`.
- **E:** los commits del P0 siguen locales (sin push) a la espera de autorización explícita; el deploy se hizo desde el árbol de trabajo verificado.
