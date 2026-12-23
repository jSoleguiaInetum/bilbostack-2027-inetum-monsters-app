# Plan de implementación — P1 cambios acordados (reunión 2026-12-23)

> Documento de trabajo autocontenido para ejecutar el bloque **P1 de «Cambios acordados (reunión 2026-12-23)»** de `TODO.md`, después del P0 (modelo de métricas por arquetipo + reset), ya desplegado.
> Decisiones cerradas con el usuario el 23/12/2026 (ver §1). El combate síncrono queda **planificado para después** (§8).
> **No commitear sin autorización explícita.** Commits en conventional commits, sin atribución a IA.

---

## 0. Reglas de oro

- Código en `App/` (React 19 + Vite + TS 7) y `server/` (Hono + PostgreSQL en Neon; producción en Cloudflare Workers).
- UI y comentarios en español; identificadores en inglés.
- `verbatimModuleSyntax` → `import type`; `noUnusedLocals`/`noUnusedParameters` activos.
- `localStorage` solo en `src/data/local/`; `fetch` solo en `src/data/api/`.
- No añadir dependencias (`qrcode` ya está en `App/package.json`).
- Verificación App: `npm run lint` · `npx tsc -p tsconfig.app.json --noEmit` · `npm test`.
- Verificación server: `deno task check` · `deno task test` · `deno task test:integration` (contra BD de `server/.env` = prod).
- BD en mantenimiento al aplicar migraciones + deploy (ver §9).
- `TODO.md` se actualiza en el mismo cambio.

---

## 1. Decisiones cerradas (23/12/2026)

| Tema | Decisión |
|---|---|
| **Nivel** | `nivel = 1 + floor((expertise total + 2·combates ganados + 3·logros conseguidos) / 10)`. Derivado, no se persiste. Inputs: `expertise` (total derivado), victorias (`battles.outcome = 'win'`), nº de logros desbloqueados (`user_achievements`). |
| **Umbrales de evolución** | Se mantienen `0 / 20 / 60 / 120` sobre `expertise total + aura Tech`. Tarea de revisión dada por cerrada sin cambios. |
| **Combate síncrono** | Se pospone. Este P1 implementa las reglas nuevas; el diseño técnico del tiempo real queda documentado en §8 como tarea siguiente. |
| **Tipo de monstruo (Home)** | Se muestra `fullSpecies` completo (especie + epíteto, p. ej. «Wyrm de Algoritmos con mal genio») con etiqueta «Tipo». |
| **QR del evento** | El hueco de `/dashboard-public-results` muestra un QR que codifica la URL de la aplicación (`window.location.origin`) para que los participantes accedan inicialmente. |
| **Rankings** | 11 categorías: `expertise` (total), `expertise_<arquetipo>` ×8, `wins`, `aura`. Se elimina `contacts` de rankings (sigue en estadísticas del dashboard). |
| **Flags pantalla de evento** | 13 flags: `resultsMonsters`, 11 flags de panel (`resultsRankingsExpertise`, `resultsRankingsExpertiseDeveloper`, `...Ux`, `...Devops`, `...Qa`, `...Product`, `...Management`, `...Ia`, `...Multiclass`, `resultsRankingsWins`, `resultsRankingsAura`) y `resultsQr`. Sustituyen a `resultsRankings` (migración `009`). |

---

## 2. Lote 1 — Reglas de combate, recompensas y tiempos de respuesta

### 2.1 Tabla de recompensas (App y server, espejo)

`App/src/lib/metrics.ts` y `server/src/lib/metrics.ts`:

```ts
register:         { expertise: 1, auraTech: 1 }   // sin cambios
contact_add:      { expertise: 0, auraTech: 2 }   // sin cambios
contact_diverse:  { expertise: 0, auraTech: 3 }   // sin cambios (bonus)
battle_win:       { expertise: 0, auraTech: 5 }   // antes 5/3
battle_loss:      { expertise: 0, auraTech: 1 }   // antes 2/1
battle_draw:      { expertise: 0, auraTech: 3 }   // antes 3/2
talk_checkin:     { expertise: 0, auraTech: 5 }   // sin cambios
achievement:      { expertise: 0, auraTech: 2 }   // sin cambios
question_correct: { expertise: 1, auraTech: 0 }   // antes 3/0; va al arquetipo de la pregunta
question_wrong:   se elimina de ActionType/REWARDS (no genera entrada de historial)
mission_complete: { expertise: 0, auraTech: 0 }   // sin cambios
```

- `applyReward(metrics, action, contactArchetype?, userArchetype?, expertiseArchetype?)`:
  - arquetipo destino = `expertiseArchetype ?? userArchetype ?? 'multiclass'`.
  - `question_wrong` ya no existe; las filas históricas antiguas con `question_wrong` se siguen leyendo como texto en `history` (no se valida en `normalizeMetrics`).
- `MetricsProvider.addMetricsReward(action, contactArchetype?, expertiseArchetype?)` pasa el 5.º argumento a `MetricsRepository.addReward(userId, action, contactArchetype?, userArchetype?, expertiseArchetype?)`.
- Adaptador local (`local/metrics-repository.ts`): pasa `expertiseArchetype` a `applyReward`.
- Adaptador API (`api/metrics-repository.ts`): incluye `expertiseArchetype` en el body si viene.
- Server `routes/metrics.ts`: ya acepta `expertiseArchetype` desde el P0; `lib/metrics.ts` `addReward` ya lo usa. Solo cambian `ACTION_TYPES`/`REWARDS`.
- `App/src/lib/rehearsal-data.ts`: actualizar seeds a las nuevas recompensas (expertise por `question_correct` = 1 y al arquetipo del usuario; `battle_win` aura 5, expertise 0). Mantener los totales que esperan los tests/seeds ajustando entradas si hace falta.

### 2.2 Selección de preguntas (`App/src/lib/questions.ts`)

- `selectBattleQuestions(playerArchetype, opponentArchetype?, answeredIds = [])`:
  - **2 preguntas del arquetipo propio** (pool `getQuestionsForArchetype(playerArchetype)`; si el jugador es `multiclass` o el pool se agota, se usa `getUniversalQuestions()` como fallback; los IDs ya respondidos se excluyen).
  - **1 pregunta de otro arquetipo aleatorio distinto al propio**: elegir aleatoriamente entre los arquetipos con banco de preguntas (`developer, ux, devops, qa, product, management, ia`) excluyendo el propio; para `multiclass`, cualquiera de esos 7. No se usa `universal`/`crossover` para esta tercera.
  - Ya **no** se usa el banco universal por coincidencia de arquetipos con el rival: el rival no influye en las preguntas del jugador.
  - `opponentQuestions`: mismo criterio con el arquetipo del rival (se mantiene en el return para no romper tipos; el flujo local simulado solo usa `playerQuestions`).
  - El parámetro `opponentArchetype` queda opcional y documentado.

### 2.3 `BattlePage.tsx`

- En `submitAnswer`:
  - Acierto → `addMetricsReward('question_correct', undefined, creditArchetype)` donde `creditArchetype = question.archetype` si es uno de los 8 arquetipos, si no `user.archetype` (caso multiclass/universal).
  - Fallo → sin recompensa (eliminar llamada a `question_wrong`).
  - `RoundResult` guarda además `questionId` y `questionArchetype` (campos opcionales en `lib/battle.ts`).
- Intro: «3 preguntas — 2 de tu arquetipo + 1 de otro arquetipo · 10s por pregunta».
- Resultado de ronda: mostrar arquetipo de la pregunta; si acierto indicar `+1 Expertise <arquetipo>`.
- Pantalla final: recompensa de Aura Tech (`+5/+3/+1`) y suma de aciertos como `+N Expertise` (1 por acierto, repartido entre arquetipos). Ya no hay expertise en `REWARDS[outcome]`.

### 2.4 Tiempos de respuesta y desempate (persistencia + ranking)

**Persistencia (server):**
- Migración `008_battle_times.sql`:
  ```sql
  ALTER TABLE battles
    ADD COLUMN player_total_time_ms integer NOT NULL DEFAULT 0,
    ADD COLUMN player_round_count  integer NOT NULL DEFAULT 0;
  ```
  (`rounds` jsonb ya guarda `playerTimeMs`/`opponentTimeMs` por ronda; los nuevos campos son agregados del jugador para el desempate.)
- `server/src/routes/battles.ts` al insertar: calcular desde `rounds` (cada elemento objeto con `playerTimeMs` numérico finito ≥ 0): `player_total_time_ms` = suma, `player_round_count` = nº de rondas con tiempo. Guardar en el `INSERT`.
- El cliente ya envía `rounds` con `playerTimeMs` en cada ronda (incluye timeout 10000 ms). No hay cambio de contrato.

**Desempate multinivel (App y server, misma semántica):**
- Para cada usuario se acumulan **todos los tiempos de respuesta** del jugador: lista ordenada cronológicamente (batalla por `timestamp`/`fought_at` asc, `id` asc; dentro de cada batalla, orden de rondas). `totalTimeMs = suma`, `responseCount = nº`, `meanTimeMs = total / count` (si count > 0).
- Orden de cualquier ranking:
  1. `score` descendente.
  2. Si ambos tienen tiempos: `totalTimeMs` ascendente. Si solo uno tiene → el que tiene tiempos primero (los que no han combatido van al final del empate).
  3. `meanTimeMs` ascendente.
  4. Lista concreta de tiempos en orden cronológico: comparación lexicográfica ascendente (menor tiempo en la primera diferencia; si una es prefijo de la otra, la más corta primero).
  5. `name` (locale `es`), `userId`.
- En BD: query de candidatos con las 8 columnas `expertise_<a>`, `expertise` total, `aura_tech`, `contact_count`, `battle_count`, `win_count` y `achievement_count`; query aparte expandiendo `jsonb_array_elements(b.rounds) WITH ORDINALITY` ordenada por `user_id, fought_at, id, ordinality` para `responseTimes`. Implementación en `server/src/lib/rankings.ts`.

---

## 3. Lote 2 — Nivel y rankings (11 categorías)

### 3.1 Nivel

- Nuevo `App/src/lib/level.ts` (espejo `server/src/lib/level.ts`):
  ```ts
  export const LEVEL_WEIGHTS = { expertise: 1, wins: 2, achievements: 3 } as const
  export function computeLevel(input: { expertise: number; wins: number; achievements: number }): number {
    const expertise = Math.max(0, Math.trunc(input.expertise))
    const wins = Math.max(0, Math.trunc(input.wins))
    const achievements = Math.max(0, Math.trunc(input.achievements))
    return 1 + Math.floor((expertise + 2 * wins + 3 * achievements) / 10)
  }
  ```
- `RankingEntry` gana `level: number` (App y server + DTO + adaptadores local/api).
- `GET /users/:id` (server `routes/users.ts`) incluye `level` calculado (expertise, victorias, logros). `UserDto`/`User` ganan `level?: number`; `toUser` lo mapea si llega. En local, `localUserRepository.getUserById`/`list` pueden calcularlo o dejar `level` opcional: la ficha usará `level` si viene y si no lo calculará con repositorios.
- Dónde se muestra:
  - Home: junto al monstruo/header y en el contenedor de Expertise.
  - Tarjeta compartible: columna `NIVEL` y texto de compartir.
  - Ficha de participante (`UserCardPage`): «Nivel N» junto al nombre/arquetipo.
  - Rankings (`/rankings` y paneles de dashboard): «Nv. N» junto al nombre.

### 3.2 Categorías de ranking (App y server)

- `App/src/lib/rankings.ts`:
  ```ts
  export const RANKING_CATEGORIES = [
    'expertise',
    'expertise_developer', 'expertise_ux', 'expertise_devops', 'expertise_qa',
    'expertise_product', 'expertise_management', 'expertise_ia', 'expertise_multiclass',
    'wins', 'aura',
  ] as const
  export type RankingCategory = typeof RANKING_CATEGORIES[number]
  ```
  Helpers: `architectCategory(archetype)` / `categoryArchetype(category)` y `RANKING_META` (label, icon e `id` de flag de panel) para UI. Orden de paneles: Expertise total, arquetipos en orden de `ARCHETYPES`, Victorias, Aura Tech.
- Server `lib/rankings.ts`: `RANKING_CATEGORIES` igual; `scoreFor` para `expertise_<a>` devuelve `candidate.expertiseByArchetype[a]`. `loadRankingCandidates` devuelve también `expertiseByArchetype`, `achievementCount`, `responseTimes`, `level`.
- `lib/dashboard.ts` (server) y `local/dashboard-repository.ts`: `rankings` con las 11 categorías. Quitar `contacts` de rankings; `stats.totalContacts` se mantiene.
- DTO `toDashboard` usa `RANKING_CATEGORIES` (11).
- `RankingsPage`: pestañas desplazables horizontalmente (11) con etiquetas cortas: `Total`, `Developer`, `UX`, `DevOps`, `QA`, `Product`, `Management`, `IA`, `Multiclass`, `Victorias`, `Aura`. Primera pestaña por defecto `expertise` (o `aura` como antes; decidido: `expertise` total primero). Mostrar `Nv. N` junto al nombre. Quitar «Contactos».
- `PublicDashboardPage`: paneles con las 11 categorías (grid `md:grid-cols-2 xl:grid-cols-4`) y nivel junto al nombre.
- `PublicResultsPage`: paneles con las 11 categorías y un flag por panel (§4).
- `ShareCardModal` `loadRankingPositions`: actualizar lista de categorías a las 11 (mantener top 3 posiciones); `RANKING_LABELS` sin `contacts`.
- `App/src/data/local/rankings-repository.ts`: candidatos con `expertiseByArchetype`, `achievements`, `battles` (victorias y tiempos), `level`, y el comparador de desempate multinivel.

---

## 4. Lote 3 — Flags de pantalla de evento (13) y `/admin/flags`

- `App/src/lib/feature-flags.ts`: `FeatureFlagKey` con los 13; `FeatureFlagDefinition` gana `group: 'general' | 'event'`.
  - General: `inventory`, `missions`.
  - Evento (`group: 'event'`): `resultsMonsters` («carrusel»), `resultsRankingsExpertise` («Expertise total»), `resultsRankingsExpertiseDeveloper` … `resultsRankingsExpertiseMulticlass`, `resultsRankingsWins`, `resultsRankingsAura`, `resultsQr` (todos por defecto `true`).
- Server `routes/feature-flags.ts`: `FEATURE_FLAG_KEYS` con los 13, `DEFAULTS` con los 13, `resultsRankings` eliminado.
- Migración `009_event_screen_flags_v2.sql`:
  ```sql
  INSERT INTO feature_flags (key, enabled)
  SELECT v.key, COALESCE((SELECT enabled FROM feature_flags WHERE key = 'resultsRankings'), true)
  FROM (VALUES ('resultsRankingsExpertise'), … ) AS v(key)
  ON CONFLICT (key) DO NOTHING;
  DELETE FROM feature_flags WHERE key = 'resultsRankings';
  ```
  (Sin `;` dentro de literales; compatible con `scripts/migrate.ts`.)
- `AdminFlagsPage`: separar visualmente «Feature flags» generales y bloque «Pantalla del evento» con las 13 filas (título y descripción del bloque).
- `PublicResultsPage`: cada panel se renderiza solo si su flag está activo; la sección Rankings se muestra si hay al menos un panel activo; solo pide `getOverview` si hay algún panel activo.
- `FeatureFlagsProvider`, `resolveFeatureFlags` y adaptadores no cambian (ya filtran por definiciones).

---

## 5. Lote 4 — Pantalla de evento y QR

- `PublicResultsPage`:
  - Carrusel con deslizamiento suave hacia la izquierda: pista `flex` con `transform: translateX(-index * 100%)` y `transition: transform 700ms ease`; bucle infinito con slide clon de la primera página (al terminar la transición se recoloca a 0 sin animación) para que no haya salto ni parpadeo. `key={pageIndex}` actual eliminado (era lo que provocaba el parpadeo). Respeta `prefers-reduced-motion` (sin transición).
  - 11 paneles de ranking con grid `md:grid-cols-2 xl:grid-cols-3`.
  - QR del evento: `qrcode` genera `toDataURL(window.location.origin)` en un `useEffect`; imagen `alt="QR del evento"`, 160–200 px, con pie «Escanea para acceder a la app». Sustituye el placeholder.
- `PublicResultsPage.test.tsx` y `pw-admin`/`pw-participant`/visual actualizados a los nuevos flags y paneles.

---

## 6. Lote 5 — Home, nav inferior y tarjeta compartible

### 6.1 Home (`HomePage.tsx`)

Tres contenedores (sin los paneles antiguos de Evolución/Inventario/Historial/Contactos/Tarjeta):

1. **Monstruo** (`section aria-label="Monstruo"`): `MonsterCard` en `MonsterFrame`, nombre del monstruo, `Tipo: {fullSpecies}`, rareza, evolución (`Evo X/3`) y nivel (`Nv. N`).
2. **Expertise** (`section aria-label="Expertise"`): total de Expertise + Aura Tech + desglose de los 8 arquetipos (icono y valor; destacar el arquetipo propio). Usar `metrics.expertiseByArchetype`. Incluir `EvolutionProgress` dentro de este contenedor o entre monstruo/evolución (la evolución mostrada en el contenedor 1 y barra de progreso en contenedor 1/2; se mantiene `EvolutionProgress` visible en el contenedor de monstruo para no perder el detalle de evolución).
3. **Accesos** (`section aria-label="Accesos"`): botón/enlace a Logros con el número de logros conseguidos (`listUnlocked(user.id).length`, no suma de recompensas) y botón que abre `ShareCardModal`.
- Header se mantiene (nombre, arquetipo, Admin si aplica, Salir). Cargar `battles.list(user.id)` y `achievements.listUnlocked(user.id)` para el nivel y el contador de logros (con catch a vacíos).
- Se eliminan: botones Mi QR/Escanear de Home (ya están en el nav), caja de evolución/inventario/historial/contactos/misiones y sus paneles. Recordatorio: `Contactos`, `Historial`, etc. siguen accesibles por URL (`/contacts`, `/rankings`, etc.).
- `ShareCardModal` recibe `wins` (o lo carga dentro del modal: decisión: lo carga el modal con `battles.list(user.id)` para que funcione también desde Logros).

### 6.2 Nav inferior (`Layout.tsx`)

4 pestañas en este orden: **Monstruo** (`/`, activo en `/`, `/my-monster`), **Escanear** (`/scan`, activo en `/scan`, `/user/:id`, `/talk-checkin`, `/qr-info`), **QR** (`/qr`), **Logros** (`/achievements`). Se elimina Rankings del nav.

### 6.3 Tarjeta compartible

- `ShareCardInput` gana `wins: number` (lo carga `ShareCardModal` con `battles.list(user.id)`).
- `ShareCardModel` gana `level: number` y `expertiseByArchetype: Record<Archetype, number>`; `RANKING_LABELS` sin `contacts`.
- `ShareCardModal` carga también las posiciones de las 11 categorías (top 3 se mantiene) y las victorias.
- `share-card-canvas.ts`: 3 columnas de métricas (`NIVEL`, `EXPERTISE`, `AURA TECH`) + rejilla de 8 arquetipos con sus valores entre las métricas y el branding; ajustar alturas para que quepa en 1080×1080.
- `buildShareText`: incluir `Nv. {level}` y mantener el formato.
- Tests `share-card.test.ts`, `ShareCardModal.test.tsx` actualizados.

---

## 7. Lote 6 — Servidor: detalle de cambios

- `server/src/lib/metrics.ts`: `ACTION_TYPES` sin `question_wrong`; `REWARDS` con los valores de §2.1.
- `server/src/lib/rankings.ts`:
  - `RANKING_CATEGORIES` 11; `RankingCandidate` con `expertiseByArchetype`, `achievementCount`, `responseTimes`, `totalTimeMs`, `meanTimeMs`, `level`; `RankingEntry` con `level`.
  - `loadRankingCandidates()` con las queries de §2.4; `scoreFor` y comparador con desempate multinivel.
  - `buildRanking` incluye `level` en cada entrada.
- `server/src/lib/level.ts`: `computeLevel` espejo.
- `server/src/lib/dashboard.ts`: rankings con las 11 categorías (itera `RANKING_CATEGORIES`); `getEventParticipants` sin cambio; `getAdminDashboard` sin cambio.
- `server/src/routes/battles.ts`: calcula `player_total_time_ms`/`player_round_count` y los guarda; `GET` sin cambios.
- `server/src/routes/feature-flags.ts`: 13 claves y defaults.
- `server/src/routes/users.ts`: `GET /users/:id` devuelve `level` (subqueries de expertise/victorias/logros); `GET /users` puede incluirlo también (opcional; el DTO `toUserDto` acepta `level?`).
- Migraciones: `008_battle_times.sql`, `009_event_screen_flags_v2.sql`.
- Tests server: `lib/metrics.test.ts` (nuevos valores), nuevo `lib/level.test.ts`, nuevo `lib/rankings.test.ts` (comparador/desempate y score por arquetipo con candidatos en memoria), `routes/flow.integration.test.ts` (recompensas nuevas: init 1/1, `question_correct` con `expertiseArchetype: 'ux'` acredita a UX, `battle_win` solo +5 aura; flags 13; rankings 11 categorías; batallas con tiempos y desempate). `app.test.ts` si aplica.

---

## 8. Combate síncrono — planificación (no se implementa en este P1)

Alcance técnico propuesto para la siguiente tarea:

- **Objetivo:** ambos participantes disputan el mismo combate en tiempo real: mismas 3 preguntas, ambos responden cada ronda antes del timeout, se compara corrección y tiempo por ronda.
- **Infraestructura candidata:** Cloudflare Durable Objects (un objeto por sala/combate) con WebSocket hibernable; el Worker ya está en Cloudflare. Alternativa sin coste nuevo: tabla `battle_sessions` en Neon + polling HTTP corto (1–2 s) desde ambos clientes.
- **Flujo:** reto desde la ficha (`POST /battles/challenge` → crea sesión `pending` con TTL) → el retado ve aviso/acepta (o entra por enlace) → sala `active`: el servidor emite ronda y deadline, guarda respuesta {correcta, ms}, cuando ambos responden (o vence el plazo) emite resultado de ronda → 3 rondas → resultado final autoritativo y aplicación de recompensas en servidor (una sola vez).
- **Reglas que se mantienen:** 3 preguntas (2 propias + 1 de otro arquetipo aleatorio), +1 expertise al arquetipo de la pregunta por acierto, Aura +5/+3/+1, 1 combate por par y por dirección.
- **Riesgos:** desconexiones (timeout = fallo con tiempo máximo), reconexión, trampas de tiempo (servidor marca el `startedAt` de cada ronda), sesiones huérfanas (TTL), coste de Durable Objects.
- **Decisión pendiente:** Durable Objects vs polling; presupuesto/plan de Cloudflare; UX de reto/espera.

Se deja anotado en `TODO.md` como tarea P1 separada.

---

## 9. Lote 7 — Migración, deploy y verificación

1. Verificación local: `npm run lint`, `tsc`, `npm test`, `deno task check`, `deno task test`.
2. Migraciones en BD prod: `cd server && deno task db:migrate` (aplica `008` y `009`), seguido de build+deploy del Worker en la misma ventana:
   ```powershell
   cd App
   $env:VITE_DATA_MODE='api'
   $env:VITE_API_BASE_URL='https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev'
   npm run build
   cd ..\server
   npx wrangler deploy
   ```
   Nota: `008` es aditiva (compatible hacia atrás); `009` sustituye `resultsRankings` por los 11 flags de panel (el frontend desplegado a la vez ya conoce los nuevos).
3. Verificar prod: `/health`, `/feature-flags` (13 claves), `/rankings?category=expertise_qa` (200, entradas con `level`), `/dashboard/public` (11 rankings), `GET /users/:id` (incluye `level`), y smoke con usuario de prueba (registro → init → reward `question_correct` con `expertiseArchetype: 'ux'` → UX +1; `battle_win` → +5 aura; `POST /battles` con rondas → columnas de tiempo). Limpiar usuarios de prueba (`purge-test-users --yes` / reset).
4. Suite de integración app + server contra prod; limpieza posterior (como en P0).
5. Playwright: actualizar specs afectadas y ejecutar `iphone-14` (`pw-public`, `pw-battle`, `pw-participant`, `pw-admin`, `visual`) y, si el tiempo lo permite, `journey`.
6. Actualizar `TODO.md` (marcar P1 hechos, notas de verificación, próximo foco) y este documento (§10 estado).

---

## 10. Criterios de aceptación

- [x] Combates: 3 preguntas (2 propias + 1 de otro arquetipo, también con arquetipo rival igual), `question_correct` +1 al arquetipo de la pregunta, sin `question_wrong`, Aura final +5/+3/+1, límite 1 por par/dirección intacto.
- [x] Tiempos: `battles` persiste agregados; rankings desempatan por total → media → tiempos concretos.
- [x] Nivel: `1 + floor((expertise + 2·wins + 3·logros)/10)` visible en Home, tarjeta, ficha y rankings.
- [x] Evolución: umbrales 0/20/60/120 sin cambios; documentado.
- [x] Rankings: 11 categorías (sin contactos) en `/rankings`, `/dashboard`, `/dashboard-public-results`; nivel junto al nombre.
- [x] Flags: 13 del bloque evento en `/admin/flags` agrupados; cada panel y el carrusel/QR se apagan por separado; migración `009` aplicada.
- [x] Home: 3 contenedores (Monstruo con `Tipo: fullSpecies`, Expertise con total + 8 valores, Accesos con logros + tarjeta); sin bloques antiguos.
- [x] Nav inferior: 4 pestañas (Monstruo, Escanear, QR, Logros).
- [x] Tarjeta compartible: nivel, total y 8 valores por arquetipo.
- [x] Pantalla de evento: carrusel con deslizamiento suave izquierdo sin parpadeo; QR real que codifica la URL de la app.
- [x] `npm run lint`, `tsc`, `npm test`, Playwright iphone-14, `deno task check`, `deno task test`, suites de integración app+server en verde.
- [x] Deploy + migraciones + verificación prod documentados; `TODO.md` actualizado.

---

## 11. Estado de ejecución (23/12/2026)

Ejecutado el plan completo (lotes 1–6) y desplegado en prod. Queda fuera de esta tanda el **combate síncrono** (§8), con diseño preliminar anotado.

- **Lote 1 (combates/recompensas/tiempos):** `REWARDS` nuevas en App y server (sin `question_wrong`); `applyReward`/`addReward`/`MetricsProvider` con `expertiseArchetype`; `selectBattleQuestions` reescrito (multiclass usa universal como pool propio; el rival no influye); `BattlePage` actualizado (acreditación por pregunta, resultado final con `+N aciertos` / Aura, `questionId`/`questionArchetype` en `RoundResult`); migración `008_battle_times.sql` + agregados calculados en `POST /battles`.
- **Lote 2 (nivel/rankings):** `lib/level.ts` (App y server); `RankingEntry.level`; `GET /users/:id` devuelve `level` (`User.level?` opcional); `RANKING_CATEGORIES` = 11 en App y server con `RANKING_META` (labels cortas, iconos y flag de panel); desempate multinivel compartido (`compareRankingCandidates`); `loadRankingCandidates` con las 8 columnas, logros y tiempos (`jsonb_array_elements WITH ORDINALITY`); adaptadores local/api y DTOs actualizados.
- **Lote 3 (flags):** 15 claves (2 generales + 13 de evento) en `feature-flags.ts` y `routes/feature-flags.ts`; migración `009` (los 11 flags heredan el valor de `resultsRankings`); `AdminFlagsPage` con bloque «Pantalla del evento».
- **Lote 4 (pantalla de evento):** carrusel con pista `translateX` + slide clon (bucle sin parpadeo, `data-active`, `prefers-reduced-motion`, y respaldo por `setTimeout` del `transitionend` para relojes simulados); 11 paneles con flag individual; `EventQrPanel` genera con `qrcode` un QR de `window.location.origin`.
- **Lote 5 (Home/nav/tarjeta):** `HomePage` reescrita a 3 contenedores; `Layout` con 4 pestañas; tarjeta con 3 columnas (NIVEL/EXPERTISE/AURA) + rejilla 2×4 de arquetipos y `Nv. X` en el texto y en la variante de logro; `ShareCardModal` carga victorias y 11 posiciones.
- **Lote 7 (migración/deploy/verificación):** `008`+`009` aplicadas en Neon, build `api` + `npx wrangler deploy` → versión **`1c63d10b`**. Verificado en prod: `/health` 200, `/feature-flags` (15 claves), `/rankings?category=expertise_qa` (200, entradas con `level`; `contacts` → 400), `/dashboard/public` (11 rankings), smoke registro→init→`question_correct` (ux +1)→`battle_win` (+5 aura)→`GET /users/:id` (`level`), `POST /battles` con tiempos (204, ranking wins actualizado). Suites: server unit 45+5 ignored → 50 con integración (0 fallos), App Vitest 222 passed, Playwright funcional iphone-14 **88 passed**, matriz visual **132/132** (6 perfiles), integración App contra prod **14/14** (ritual: registro `integ-admin` + `promote-admin` → suite → `purge-test-users` + borrado del usuario de smoke). BD limpia tras las suites: 13 usuarios, todo a 0, 12 logros seed, 0 QRs, flags por defecto.

### Desviaciones y decisiones sobre la marcha

- **QR del evento:** el usuario cerró el contenido pendiente: es un **enlace a la URL de la app** (`window.location.origin`), no un logro/objeto. Se elimina la tarea «contenido del QR por definir».
- **Nivel en la ficha (`UserCardPage`):** se resuelve vía `GET /users/:id` con `level` (público) en vez de pedir métricas/combates/logros del otro usuario (rutas self-or-admin); en local se calcula con repositorios como fallback.
- **`selectBattleQuestions`:** mantiene el parámetro `_opponentArchetype` opcional por compatibilidad de call sites, pero ya no interviene en las preguntas del jugador.
- **Pantalla final del combate:** muestra `+{aciertos}` como Expertise (cada acierto es +1) y `+{aura}` de la recompensa, porque `REWARDS[battle_*].expertise` es 0.
- **Carrusel:** el reset silencioso del clon usa `setTimeout` además de `transitionend` (los relojes simulados de Playwright no disparan el evento CSS).
- **E2E:** `pw-helpers` construye el mapa de respuestas correctas desde `QUESTIONS` (exportado de `lib/questions.ts`) para cubrir la tercera pregunta de cualquier arquetipo; specs de public/battle/participant/admin/visual/journey actualizadas al nuevo contrato (nav 4, rankings 11, flags 15, Home 3 contenedores, QR real). `journey.spec.ts` pierde la captura del panel «Historial» de la Home (el bloque ya no existe).
- **Commits:** pendientes de autorización (propuestos: `feat(app): P1 battle rules, level, 11 rankings, home and share card`, `feat(server): P1 battle times, archetype rankings, level and event flags`, `docs: add p1 plan and update todo` + ajustes de `AGENTS.md`).
