# Plan — Combate síncrono (BilboStack 2027)

Fecha: 2026-12-25 (revisión 2ª pasada el mismo día)
Estado: **diseño cerrado; lotes 1 y 2 implementados y verificados en local (sin deploy), lotes 3–4 pendientes**.
Referencias: `plan-p1-cambios-2026-12-23.md` §8 (diseño preliminar), `AGENTS.md` §7 (reglas del juego), `server/README.md`.

> **Cómo usar este plan:** las decisiones (§1–§4) son contrato; no reinventarlas. La §11 es la guía de ejecución con micro-pasos ordenados, archivos exactos y comprobación por paso. La §12 lista trampas conocidas del entorno; léela antes de escribir código.

## 0. Registro de revisión (2ª pasada)

Fallos detectados en la 1ª versión y cómo se resuelven aquí:

1. **Race al aceptar dos retos a la vez** (B acepta A y C casi simultáneo → B en dos salas activas): el `accept` valida dentro de transacción que B no tenga otra sala activa.
2. **Pendientes huérfanas:** si B acepta el reto de C, el reto pendiente de A sobre B quedaba colgado para siempre → al quedar B ocupado se expiran sus pendientes y se notifica a cada retador (`challenge_resolved` con `expired`).
3. **Finalización con carrera:** el DO y el cliente podían finalizar a la vez y duplicar recompensas → ahora **solo el DO finaliza** (CAS + transacción + deduplicación de promesa en el DO); el endpoint de participante solo «empuja» al DO para reintentar.
4. **Finalización a medias:** CAS de estado fuera de la transacción podía dejar sala `finished` sin recompensas → CAS + resto en dos pasos con detección de re-intento (si `battles` con `sync_room_id` no existe, se repite el lote atómico).
5. **DO sin variables de entorno:** los DO despiertan sin pasar por `worker.ts`, así que `platform-env` puede estar vacío → los DO toman config de **su propio `env` de constructor**, nunca de `platform-env`.
6. **`deno check` no entiende `cloudflare:workers`** → stub local de tipos solo para Deno (§12).
7. **Sala activa eterna si el DO muere antes de cerrar** → `last_activity_at` + expiración perezosa de salas activas estancadas (>10 min) en cada creación/aceptación de reto.
8. **Ronda 1 injusta si B tarda en conectar** → la ronda 1 arranca cuando **ambos están conectados** o a los 5 s de la activación (gracia), no al aceptar.
9. **Dev local sin cookies en WS:** los WebSockets no pueden llevar cookies cross-origin → en desarrollo, probar con build + `wrangler dev` (SPA y API en el mismo origen, como en prod).
10. **Regla del botón «Combatir»** mal definida (chocaba con el fix histórico de «ficha de contacto ya añadido») → regla única en §3.1.
11. **Ambigüedad de «ocupado»** (pendiente entrante vs propio, retador vs retado) → definición exacta por dirección en §4.3, con código `YOU_ARE_BUSY` para el retador bloqueado.
12. **La fusión de retos cruzados duplicaba la lógica del `accept`** → se extrae a `activateRoom(roomId, acceptedBy)` común.
13. **Gracia de 5 s con sala vacía** podía arrancar rondas sin nadie → re-armado cada 5 s hasta 60 s y luego cancelación por abandono mutuo.
14. **Varios retos entrantes a la vez** sin comportamiento definido → cola de modales, uno a uno.

## 1. Decisiones cerradas (25/12/2026)

- **Qué es:** ambos participantes disputan el combate a la vez, cruzando sus resultados reales; sin oponente simulado en el flujo síncrono.
- **Infraestructura (presupuesto 0):**
  - Un **Durable Object SQLite `BattleRoom`** por sala (autoritativo: rondas, tiempos, respuestas, resultado).
  - Un **Durable Object SQLite `UserInbox`** por usuario (buzón de avisos; **sin estado propio**, solo reenvía lo que el Worker le entrega).
  - **Neon** sigue siendo la fuente de verdad persistente (`battle_rooms`, `battles`, recompensas, contactos).
- **Avisos sin push del SO:** reto entregado por el WebSocket del buzón si el retado tiene la app abierta; si no, queda pendiente en Neon con TTL y se entrega al reconectar/abrir.
- **Disparador:** solo al **escanear el QR de una persona**. Ver UX en §3.1.
- **Retado ocupado** (sala `pending`/`active` en la que participa, o con pendientes entrantes): rechazo automático «No es posible retar a {nombre}».
- **Retos cruzados simultáneos** (A reta a B mientras B reta a A): **fusión** en una sola sala que pasa directamente a `active`.
- **Retador ocupado** (ya tiene una sala `pending`/`active` propia): su reto pendiente anterior se **cancela automáticamente** y se crea el nuevo (UX pensada para el evento; el retado anterior recibe `challenge_resolved` con `cancelled`).
- **TTL del reto pendiente:** **90 s** (`CHALLENGE_TTL_MS = 90_000`).
- **Modo local:** sin cambios (combate simulado). El síncrono es solo `api` y detrás del flag general **`syncBattles`** (apagado por defecto).
- **Preguntas (confirmado 25/12):** cada jugador responde **sus 3 preguntas P1** (2 de su arquetipo — `multiclass` usa el banco universal — y 1 de otro arquetipo aleatorio distinto), mismo reloj de 10 s por ronda, revelación cruzada de acierto/tiempo. Descartada: mismas 3 preguntas para ambos.
- **Inicio de ronda 1:** cuando **ambos jugadores están conectados por WS** a la sala, o a los **5 s** de la activación (gracia), lo que ocurra antes. `roundStartedAt` se fija entonces; nadie empieza con desventaja de tiempo. Si al disparar la gracia **no hay ningún jugador conectado**, re-armar la alarma cada 5 s hasta 60 s; si sigue sin nadie, cancelar la sala (abandono mutuo).

## 2. Reglas del combate síncrono

- 3 rondas, 10 000 ms por ronda. Estado y tiempos llevados por el DO (`deadlineAt` + `timeMs` medidos en servidor; el reloj del cliente no es fuente de verdad).
- Cada jugador recibe su propia pregunta al iniciar la ronda: `text` + `options`, **sin `correctIndex`**. La respuesta correcta y el arquetipo de la pregunta solo los conoce el servidor/DO.
- Primera respuesta válida cuenta; respuestas repetidas o fuera de ronda se ignoran. Sin respuesta al vencer el plazo = **fallo con `timeMs = 10_000`**.
- Resolución de ronda: misma semántica que `resolveRound` (App `src/lib/battle.ts`): ambos aciertan → gana el más rápido; uno acierta → gana ese; ambos fallan → empate.
- Resultado final: misma semántica que `resolveBattle`: mayoría de rondas ganadas; empate → **empate** (+3 Aura a ambos).
- **Recompensas (solo servidor, una sola vez, al finalizar):**
  - Por cada acierto: acción `question_correct` con `expertiseArchetype` = arquetipo de la pregunta (+1). El fallo no genera nada.
  - Aura Tech: victoria **+5**, empate **+3**, derrota **+1** (acción `battle_win` / `battle_draw` / `battle_loss`).
  - **Contactos:** A→B y B→A con `origin` `battle_win` / `battle_loss` / `battle_draw` según perspectiva (paridad con el combate simulado). **Sin** `contact_add` extra (ese premio es solo del botón «Añadir contacto»).
  - **Dos filas en `battles`** (una por dirección) con `rounds` por perspectiva, `outcome`, agregados de tiempo (`player_total_time_ms`, `player_round_count`) y `sync_room_id`. El límite de 1 combate por par y dirección queda consumido en ambos sentidos.
- **Sala activa abandonada:**
  - Solo un jugador desconectado: las rondas del ausente vencen por timeout; el combate termina con resultado normal.
  - Ambos desconectados sin terminar: a los **60 s** el DO cancela la sala → `cancelled`, sin recompensas, sin consumir el combate.
  - Red de seguridad en Neon: salas `active` con `last_activity_at` anterior a 10 min se marcan `cancelled` de forma perezosa (al crear/aceptar cualquier reto nuevo). `revealing` es solo un estado interno del DO, no un valor de `battle_rooms.status`.
- **Pendientes huérfanas:** cuando un usuario queda ocupado (acepta otro reto), sus pendientes entrantes se marcan `expired` y se notifica a cada retador.

## 3. UX paso a paso

### 3.1 Ficha de persona escaneada (`UserCardPage`)

Regla única del botón «Combatir» (se aplica en modo local, flag apagado y flag activo):

- Se muestra **solo si** se llega de escanear un QR de persona (`location.state` con payload), el usuario actual **no es contacto** del objetivo y **no han combatido** (`!connected && !alreadyFought`).
- Si ya es contacto o ya combatieron, «Combatir» **no aparece nunca más** (ni en esta ficha ni accediendo por URL). Esto también resuelve la inconsistencia del fix «ficha de contacto ya añadido: no mostrar Combatir».
- Comportamiento del botón:
  - Flag `syncBattles` activo **y** modo `api` → `POST /battles/challenges` y navegar según respuesta (§3.2).
  - En otro caso → combate simulado actual (`/battle/:id`).
- Errores inline en la ficha: `OPPONENT_BUSY` → «No es posible retar a {nombre}»; `ALREADY_FOUGHT` → «Ya has combatido con {nombre}»; `SELF`/`NOT_FOUND` → mensajes genéricos.

### 3.2 Espera del retador (`/battle/waiting/:roomId`)

- Monstruo/nombre del retado, spinner «Esperando a que {nombre} acepte…», cuenta atrás hasta `expiresAt` (90 s), botón **Cancelar reto**.
- Eventos del buzón global:
  - `room_started { roomId }` → navegar a `/battle/sync/:roomId`.
  - `challenge_resolved { roomId, reason: 'declined' }` → «{nombre} ha rechazado el combate» + Volver.
  - `challenge_resolved { roomId, reason: 'cancelled' | 'expired' }` → «Sin respuesta» + Volver.
- Cuenta atrás local a 0 → `POST /battles/challenges/:roomId/cancel` (el server lo marca `expired` si ya venció) → «Sin respuesta».
- Si la respuesta al crear el reto llega con `status: 'active'` (fusión de retos cruzados), navegar **directamente** a la sala sin pasar por la espera.
- Sin polling: la pantalla de espera no consulta al servidor.

### 3.3 Aviso global de reto (`SyncBattlesProvider` + `ChallengeModal`)

- Montado una sola vez en `App.tsx` (dentro de `AuthProvider`; activo solo con `DATA_MODE === 'api'` y flag `syncBattles`).
- Mantiene un único WS a `/battles/inbox/ws` por pestaña, con reconexión con backoff (1 s → 5 s) y reconexión inmediata en `visibilitychange` si está cerrado.
- Primer mensaje del servidor: `pending` (retos entrantes no caducados donde el usuario es retado) y `active` (sala activa pendiente de entrar, si la hay) → se recuperan retos y salas tras suspender/cerrar la app.
- Al recibir `challenge`: modal global **«⚔️ {nombre} te reta a un combate»** con cuenta atrás y **Aceptar / Rechazar** (los retos entrantes van en cola y se muestran uno a uno):
  - Aceptar → `POST /battles/challenges/:roomId/accept` → navegar a `/battle/sync/:roomId`.
  - Rechazar → `POST /battles/challenges/:roomId/decline`.
  - Cuenta atrás a 0 → el modal se cierra solo (reason `expired`).
- Varias pestañas: el servidor emite `challenge_resolved` al resto de conexiones del usuario para cerrar sus modales.
- No mostrar el modal si el usuario está ya dentro de una sala de combate (`/battle/sync/…`).
- Si hay `active { roomId }` al conectar y el usuario no está en esa sala: banner «¡Combate iniciado! Entrar» con botón que navega a `/battle/sync/:roomId`.

### 3.4 Sala de combate (`/battle/sync/:roomId`, protegida, sin Layout)

- Cabecera VS con ambos monstruos (mismo estilo `VersusHeader` del combate actual), marcador de rondas.
- Conexión WS a `/battles/rooms/:roomId/ws`. Fases: `waiting` («Esperando a {nombre}…», solo si el otro aún no conectó) → `question` (ronda N/3, texto, 4 opciones, temporizador desde `deadlineAt - serverNow`) → `round_result` (acierto/fallo y ms de ambos; opción elegida marcada en rojo/verde como el combate actual) → `final`.
- Al responder se bloquea la UI y se espera `round_result` del servidor; a 0 s no se envía nada.
- `final`: resultado (Victoria / Derrota / Empate), aciertos propios y del rival, desglose de recompensas (expertise por arquetipo + Aura) y botón Volver a Home. Al terminar se refrescan las métricas (`MetricsProvider`; añadir `refreshNow()` si no existe).
- Reconexión: al conectar (o reconectar) el DO envía `state` (snapshot); si la ronda sigue viva, reaparece con el tiempo restante.
- Acceso directo por URL de un no participante → error de servidor → pantalla de error genérica.

## 4. Arquitectura técnica

### 4.1 Durable Objects (`server/src/durable/`)

**`BattleRoom`** (SQLite-backed, binding `BATTLE_ROOMS`, id = `idFromName(roomId)`):

- Estado en storage del DO como **un único blob JSON** bajo la clave `state` (1 escritura por transición; el contador de filas escritas del plan gratuito cuenta por fila, no por byte). Cada handler restaura el estado con `get('state')`, aplica la transición (lógica pura de `battle-room-machine.ts`) y vuelve a guardar.
- WebSocket con **Hibernation API**: `ctx.acceptWebSocket(server)` y `server.serializeAttachment(userId)` para identificar al jugador tras hibernar (`deserializeAttachment` en `webSocketMessage`). **Nunca** `server.accept()` (incurriría en duración ociosa).
- `state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))` en el constructor: el keepalive del cliente no despierta el DO ni cobra.
- Un solo `alarm()` activo: cierre de ronda por timeout, paso `revealing` → ronda siguiente (1,5 s), arranque por gracia (5 s), limpieza por abandono (60 s) y reintento de finalización (backoff: 1 s, 4 s, 16 s, máx. 5 intentos; después marca la sala `cancelled` e informa por WS).
- Finalización (§4.6): al guardar `final`, el DO llama al endpoint interno del Worker con HMAC. Deduplicar con `this.finalizePromise ??= this.runFinalize()` para que alarm + triggers concurrentes no duplican el intento.

**`UserInbox`** (SQLite-backed, binding `USER_INBOX`, id = `idFromName(userId)`):

- **Stateless:** no guarda nada. Recibe eventos del Worker por `stub.fetch('https://inbox/deliver', { method: 'POST', body: JSON.stringify(event) })` (binding interno, sin token) y los difunde a todos los sockets conectados de ese usuario.
- WebSocket hibernable; los sockets llegan autenticados (el Worker valida sesión antes del upgrade).
- `setWebSocketAutoResponse('ping','pong')` igual que la sala.

### 4.2 Modelo de datos (migración `010_sync_battles.sql`)

```sql
-- Flag nueva (apagada por defecto)
INSERT INTO feature_flags (key, enabled) VALUES ('syncBattles', false) ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS battle_rooms (
  id uuid PRIMARY KEY,
  challenger_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending','active','finished','declined','expired','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  winner_id uuid REFERENCES users(id),
  CONSTRAINT battle_rooms_no_self CHECK (challenger_id <> opponent_id)
);

-- Una sola sala viva (pending/active) por pareja no ordenada (fusión de cruzados)
CREATE UNIQUE INDEX IF NOT EXISTS battle_rooms_live_pair
  ON battle_rooms (LEAST(challenger_id, opponent_id), GREATEST(challenger_id, opponent_id))
  WHERE status IN ('pending','active');

CREATE INDEX IF NOT EXISTS idx_battle_rooms_opponent_pending
  ON battle_rooms (opponent_id, expires_at) WHERE status = 'pending';

-- Idempotencia de la finalización
ALTER TABLE battles ADD COLUMN IF NOT EXISTS sync_room_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS battles_sync_room_user
  ON battles (sync_room_id, user_id) WHERE sync_room_id IS NOT NULL;
```

Notas:
- `battles_unique_pair (user_id, opponent_id)` ya existe; no tocar.
- El runner de migraciones divide por `;` y no admite `BEGIN/COMMIT` ni `;` dentro de literales (mismo formato que `008`/`009`).
- `reset-user.ts` y `reset-all-users.ts` deben borrar también `battle_rooms` (`WHERE challenger_id = … OR opponent_id = …`).

### 4.3 Endpoints HTTP (`server/src/routes/sync-battles.ts`)

Montar en `app.route('/battles', syncBattlesRoutes)` y añadir `'/battles'` a `API_PREFIXES` en `worker.ts`. Todos requieren sesión salvo `/internal/*` (HMAC).

| Método | Ruta | Descripción |
|---|---|---|
| `POST` | `/battles/challenges` | Body `{ opponentId }`. Pasos (ver §4.7): (0) expiración perezosa de pendientes vencidas y salas activas estancadas; (1) si existe sala viva entre ambos: misma dirección → devolverla `200 { roomId, status }`; dirección cruzada → **fusión** (`pending → active`, arrancar DO, notificar a ambos) `200 { roomId, status: 'active' }`; (2) retador con sala viva propia donde es **retador** → cancelarla (notificar al retado) y continuar; retador con sala viva donde solo es **retado** → `409 { code: 'YOU_ARE_BUSY' }` («Resuelve tu reto o combate pendiente»); (3) retado ocupado (cualquier sala viva `pending`/`active` en la que participe) → `409 { code: 'OPPONENT_BUSY' }` («No es posible retar a {nombre}»); (4) si `(user, opponent)` ya está en `battles` → `409 { code: 'ALREADY_FOUGHT' }`; (5) crear `pending` con `expires_at = now() + 90 s` → `201 { roomId, status: 'pending', expiresAt }` + `challenge` al `UserInbox` del retado. La fusión (1) **reutiliza exactamente el flujo de activación del `accept`** (transacción, selección de preguntas, `init` del DO, notificaciones): extraerlo a una función común `activateRoom(roomId, acceptedBy)` en `lib/sync-battles.ts`. |
| `GET` | `/battles/challenges/:roomId` | Estado del reto (respaldo de la UI de espera; participante o admin). |
| `POST` | `/battles/challenges/:roomId/accept` | Solo el retado. Transacción: sala `pending` no expirada (`CAS pending → active`) **y** el aceptador no tiene otra sala `active` (si la tiene, `409 OPPONENT_BUSY` y expirar sus pendientes entrantes). Al activar: seleccionar preguntas por jugador, `init` del DO, notificar `room_started` al retador y `challenge_resolved(accepted)` al resto de sockets del retado → `200 { roomId }`. |
| `POST` | `/battles/challenges/:roomId/decline` | Solo el retado sobre `pending` (`CAS → declined`); `challenge_resolved(declined)` al retador. |
| `POST` | `/battles/challenges/:roomId/cancel` | Solo el retador sobre `pending`; si `expires_at < now()` marca `expired` y devuelve `410 { code: 'ROOM_EXPIRED' }` tras actualizar. `challenge_resolved` al retado. |
| `POST` | `/battles/rooms/:roomId/finalize` | **Participante**: solo «empuja» — hace `stub.fetch('https://room/retry-finalize')` al DO y devuelve 204. La escritura real la hace el DO (§4.6). |
| `WS` | `/battles/inbox/ws` | Upgrade al `UserInbox` (autenticado). El Worker consulta pendientes/sala activa en Neon y los entrega como primer mensaje. |
| `WS` | `/battles/rooms/:roomId/ws` | Upgrade al `BattleRoom` (solo participantes; el DO valida identidad). |
| `POST` | `/internal/battles/rooms/:roomId/finalize` | Sin sesión; valida cabecera HMAC (§4.6); ejecuta la escritura en Neon. |
| `POST` | `/internal/battles/rooms/:roomId/cancel` | Sin sesión; valida HMAC; marca la sala `cancelled` en Neon (abandono de ambos). |

Detalles de infraestructura:

- El **upgrade de WebSocket se resuelve en `worker.ts`** (Deno no ejecuta DO): extraer de `lib/session.ts` una función pura `getUserFromToken(token: string)` reutilizable por Hono y por el handler del Worker (parsear cookie `bs_session` manualmente con `getCookie` de Hono o `Cookie` header).
- Acceso a los bindings DO desde Hono: extender `lib/platform-env.ts` con `setPlatformBindings(env)` / `getPlatformBinding(name)` (guardar el objeto `env` completo, no solo strings; no romper el API actual).
- HMAC interno: `x-bs-internal: hex(hmac_sha256(QR_SECRET, 'battle-room:' + roomId))`. El Worker lo verifica; el DO lo calcula con `env.QR_SECRET` de **su constructor** (§12, trampa 1).

### 4.4 Contratos TypeScript (fuente de la verdad para tipos)

```ts
// Compartido lógica: server/src/lib/battle-room-machine.ts (App no lo usa)
export interface RoomPlayer {
  id: string; name: string; archetype: Archetype
}
export interface RoomQuestion {
  id: string
  archetype: Archetype | 'universal' | 'crossover'
  difficulty: number
  text: string
  options: string[]
  correctIndex: number      // SOLO vive en el DO/Neon; nunca sale por WS
}
export interface RoomAnswer { optionIndex: number | null; correct: boolean; timeMs: number }
export interface RoomState {
  roomId: string
  status: 'waiting' | 'question' | 'revealing' | 'finished' | 'cancelled'
  players: [RoomPlayer, RoomPlayer]            // [challenger, opponent]
  questions: [RoomQuestion[], RoomQuestion[]]  // 3 preguntas por jugador; índice = jugador
  roundIndex: number
  roundStartedAt: number | null
  deadlineAt: number | null
  answers: [RoomAnswer | null, RoomAnswer | null]
  connected: [boolean, boolean]
  rounds: Array<{ winnerId: string | null; byPlayer: [RoomAnswer, RoomAnswer] }>
  final: RoomFinal | null
  finalized: boolean
}
export interface RoomFinal {
  winnerId: string | null
  outcomeByPlayer: { [playerId]: 'win' | 'loss' | 'draw' }   // 2 claves
  roundsForBattles: {                                        // 2 entradas, una por dirección
    playerId: string
    opponentId: string
    opponentName: string
    opponentArchetype: Archetype
    outcome: 'win' | 'loss' | 'draw'
    rounds: Array<{ playerCorrect: boolean; playerTimeMs: number; opponentCorrect: boolean; opponentTimeMs: number; winner: 'player' | 'opponent' | 'draw'; questionId: string; questionArchetype: string }>
    playerTotalTimeMs: number
    playerRoundCount: number
    expertiseCredits: Array<{ archetype: Archetype; amount: number }>
    auraReward: number
    contactOrigin: 'battle_win' | 'battle_loss' | 'battle_draw'
  }[]
}
```

Protocolo WS (JSON; **todo mensaje del servidor lleva `serverNow: number`** para sincronizar el reloj de la UI):

- Buzón (servidor → cliente): `pending { challenges: ChallengeInfo[] }`, `active { roomId }`, `challenge { roomId, from: { id, name, archetype }, expiresAt }`, `challenge_resolved { roomId, reason: 'accepted'|'declined'|'cancelled'|'expired' }`, `room_started { roomId }`. Cliente → servidor: solo `{ type: 'ping' }`.
- Sala (cliente → servidor): `answer { round, optionIndex }`. Servidor → cliente: `state { status, roundIndex, you: { id }, opponent: { name, archetype }, rounds, question?: { id, text, options, difficulty, archetype }, deadlineAt?, final? }`, `round_start { round, question, deadlineAt }`, `answer_ack { round }`, `round_result { round, your: { correct, optionIndex, timeMs }, opponent: { correct, timeMs }, winnerId, yourRoundWins, opponentRoundWins }`, `battle_final { final, finalized }`, `error { code, message }`.

### 4.5 Máquina de estados de sala (lógica pura, testeable en Deno)

`server/src/lib/battle-room-machine.ts`: funciones puras sobre `RoomState`, sin APIs de Cloudflare:

Firmas implementadas en `server/src/lib/battle-room-machine.ts` (fuente de verdad):

- `initRoom(roomId, players, questions): RoomState` (status `waiting`, `connected: [false, false]`).
- `connectPlayer(state, playerId, now)` / `disconnectPlayer(state, playerId)` / `bothDisconnected(state)`: gestionan `connected`; si ambos conectados en `waiting` → `startRound(state, 0, now)`.
- `startByGraceIfReady(state, now)`: si hay al menos un conectado en `waiting`, arranca la ronda 0 tras la gracia de 5 s.
- `startRound(state, roundIndex, now)`: `status='question'`, `roundStartedAt=now`, `deadlineAt=now+ROUND_MS (10_000)`, limpia `answers`.
- `applyAnswer(state, playerId, round, optionIndex, now)`: valida ronda/índice/no respondido; registra `RoomAnswer` con `timeMs = clamp(now - roundStartedAt, 0, 10_000)`; si ambos han respondido → `closeRound`.
- `closeRound(state)`: para cada jugador aplica timeout (`optionIndex: null, correct: false, timeMs: 10_000`) a quien falte; calcula `winnerId` con la semántica de `resolveRound`; añade a `rounds`; `status='revealing'`.
- `advance(state, now)`: si quedan rondas → `startRound(roundIndex+1, now)`; si no → `finishRoom`.
- `finishRoom(state)`: calcula `RoomFinal` con la semántica de `resolveBattle` y `questionCreditArchetype` (aciertos de `universal`/`crossover` acreditan al arquetipo propio); `status='finished'`.
- `cancelRoom(state)`: `status='cancelled'` (solo si no `finished`).
- Constantes: `ROUND_MS=10_000`, `REVEAL_MS=1_500`, `START_GRACE_MS=5_000`, `ABANDON_MS=60_000`, `STALE_ROOM_MS=600_000`.

El DO solo traduce eventos (WS, alarm, connect) a llamadas de la máquina y persiste el blob.

### 4.6 Finalización (solo el DO escribe)

Flujo exacto:

1. El DO guarda `final` en su blob y `finalized = false`; emite `battle_final { final, finalized: false }`.
2. El DO (deduplicando con `finalizePromise`) llama `POST {PUBLIC_APP_URL}/internal/battles/rooms/:roomId/finalize` con la cabecera HMAC y body `{ final }` (el Worker **no** vuelve a pedir el estado al DO: el body firmado basta y evita un fetch extra).
3. El Worker valida HMAC y ejecuta **dos pasos**:
   - **Paso A (CAS):** `UPDATE battle_rooms SET status='finished', finished_at=now(), winner_id=$winner, last_activity_at=now() WHERE id=$roomId AND status = 'active' RETURNING id`. Si devuelve 0 filas y la sala ya está `finished` **sin** filas en `battles` con `sync_room_id = $roomId` → es un reintento legítimo: continuar. Si ya está `finished` con `battles` → salida inmediata (ya hecho).
   - **Paso B (lote atómico):** `sql.transaction([...])` (mismo patrón que `addReward`) con, en este orden:
     1. Dos `INSERT INTO battles … (sync_room_id) … ON CONFLICT DO NOTHING` (cubre `battles_unique_pair` y `battles_sync_room_user`).
     2. Dos `INSERT INTO contacts … ON CONFLICT DO NOTHING` (A→B y B→A con `origin` `battle_*`).
     3. Dos upserts de `user_metrics` con el **delta agregado** por jugador (expertise por arquetipo de los aciertos + aura del resultado), replicando el SQL de `addReward` de `server/src/lib/metrics.ts` (mismas columnas y formato).
     4. Historial: una fila por acción en `metrics_history` — `question_correct` por cada acierto con `archetype` = arquetipo de la pregunta (si la pregunta es `universal`/`crossover`, el arquetipo propio del jugador, igual que `questionCreditArchetype`), y `battle_win`/`battle_loss`/`battle_draw` con `archetype = null` (paridad con `addReward`, que solo escribe arquetipo cuando `expertise > 0`). Copiar el formato exacto del INSERT de historial de `addReward`.
4. Si el Paso B falla, la sala queda `finished` sin `battles` → el reintento (alarm del DO o empuje del participante) repite el Paso B, que es idempotente por los `ON CONFLICT DO NOTHING`. El lote es atómico: o se aplican battles+contactos+métricas+historial juntos o nada (por eso CAS y lote van por separado).
5. Confirmación: el Worker devuelve 200; el DO marca `finalized = true` y reemite `battle_final { final, finalized: true }` a los sockets conectados (y `state` a quien reconecte). Tras 5 intentos fallidos, el DO notifica `error { code: 'FINALIZE_FAILED' }` y deja la sala `finished` para revisión manual (el smoke de prod debe verificar este caso con un fallo simulado… opcional).

### 4.7 Validaciones de reto (lógica pura + SQL)

`server/src/lib/sync-battles.ts` con funciones puras testeables (entrada: filas existentes; salida: decisión) y las queries correspondientes:

- `decideChallenge({ existingRoomBetweenPair, opponentLiveRooms, pairAlreadyFought })` → `'create' | 'return-existing' | 'merge' | 'busy' | 'already-fought'`. La fusión solo aplica si la sala existente es `pending` con `challenger = oponente` y `opponent = yo`.
- Expiración perezosa (ejecutar al principio de `POST /battles/challenges` y de `accept`):
  ```sql
  UPDATE battle_rooms SET status='expired' WHERE status='pending' AND expires_at < now();
  UPDATE battle_rooms SET status='cancelled' WHERE status = 'active' AND last_activity_at < now() - interval '10 minutes';
  ```
- Al quedar un usuario ocupado (acepta otro reto o entra en sala): expirar sus pendientes entrantes y notificar a cada retador:
  ```sql
  UPDATE battle_rooms SET status='expired', last_activity_at=now()
  WHERE opponent_id = $me AND status='pending' AND id <> $roomId
  RETURNING id, challenger_id;
  ```

### 4.8 Banco de preguntas compartido

- Hoy las preguntas solo existen en `App/src/lib/questions.ts`. El servidor necesita `id`, `archetype`, `difficulty`, `text`, `options`, `correctIndex`.
- Mover el contenido a **`shared/questions.json`** (raíz del repo): `App/src/lib/questions.ts` lo importa y conserva `selectBattleQuestions`, `questionCreditArchetype` y `QUESTIONS`; `server/src/lib/questions.ts` lo importa y replica la selección (2 propias + 1 de otro arquetipo; `multiclass` usa universales) para generar el `questions` del DO.
- Verificar que Vite resuelve el import fuera de `App/` (ajustar `server.fs.allow` en dev si hace falta) y que `deno check`/`wrangler` lo bundlean (import JSON con `with { type: 'json' }` en Deno). Si Vite se resiste, alternativa: archivo generado por script en ambos lados + test de paridad del contenido.
- Test de paridad: las dos selecciones producen preguntas con la distribución P1 (2 del arquetipo propio —universales si `multiclass`— y 1 de otro arquetipo distinto).
- `round_start` envía `text` + `options` sin `correctIndex`; el cliente del combate síncrono no necesita el banco.

### 4.9 Feature flag y capa de datos en la App

- `App/src/lib/feature-flags.ts`: flag general `syncBattles` (default `false`, grupo `general`). Server: `FEATURE_FLAG_KEYS` + `DEFAULTS` + migración `010`.
- Nuevo puerto `App/src/data/ports/sync-battles-repository.ts`:

```ts
export interface ChallengeInfo { roomId: string; from: { id: string; name: string; archetype: Archetype }; expiresAt: string }
export type ChallengeResolvedReason = 'accepted' | 'declined' | 'cancelled' | 'expired'
export interface ChallengeResult { roomId: string; status: 'pending' | 'active'; expiresAt?: string }
export interface InboxHandlers {
  onPending(challenges: ChallengeInfo[]): void
  onActive(roomId: string): void
  onChallenge(info: ChallengeInfo): void
  onResolved(roomId: string, reason: ChallengeResolvedReason): void
  onRoomStarted(roomId: string): void
}
export interface RoomQuestionView { id: string; text: string; options: string[]; difficulty: number; archetype: string }
export interface RoomHandlers {
  onState(state: RoomStateView): void
  onRoundStart(round: number, question: RoomQuestionView, deadlineAt: number, serverNow: number): void
  onAnswerAck(round: number): void
  onRoundResult(result: RoomRoundResultView): void
  onFinal(final: RoomFinalView, finalized: boolean): void
  onError(code: string, message: string): void
}
export interface SyncBattlesRepository {
  challenge(opponentId: string): Promise<ChallengeResult>
  accept(roomId: string): Promise<{ roomId: string }>
  decline(roomId: string): Promise<void>
  cancel(roomId: string): Promise<void>            // incluye expirar si ya venció (410 → DataError ROOM_EXPIRED)
  finalize(roomId: string): Promise<void>          // empuje al DO; 204
  connectInbox(handlers: InboxHandlers): () => void
  connectRoom(roomId: string, handlers: RoomHandlers): { sendAnswer(round: number, optionIndex: number): void; close(): void }
}
```

- Implementación `api`: `App/src/data/api/sync-battles-repository.ts`. HTTP con el cliente común; WS: `API_BASE_URL` con `http→ws` / `https→wss` (mismo origen en prod: la cookie viaja sola). Errores normalizados (`DataError`) con códigos `OPPONENT_BUSY`, `ALREADY_FOUGHT`, `YOU_ARE_BUSY`, `ROOM_EXPIRED`, `NOT_FOUND`, `FINALIZE_FAILED`, `NOT_SUPPORTED`, `NETWORK`.
- Implementación `local`: todos los métodos rechazan con `DataError('NOT_SUPPORTED')`; la UI nunca la invoca en local.
- `Repositories` (puerto índice) gana el campo `syncBattles`; actualizar `App/src/data/index.ts` (local) y `App/src/data/api/index.ts`.
- Provider `App/src/lib/SyncBattlesProvider.tsx`: única conexión de buzón, modal de reto, banner de sala activa, reconexión/visibilidad. Orden de providers en `App.tsx`: `DataProvider → FeatureFlagsProvider → AuthProvider → MetricsProvider → SyncBattlesProvider`.
- Páginas nuevas lazy en `App.tsx`: `ChallengeWaitingPage` (`/battle/waiting/:roomId`) y `SyncBattlePage` (`/battle/sync/:roomId`), protegidas y sin `Layout`. El combate simulado y `/battle/:id` se quedan como están.

### 4.10 Wrangler y desarrollo local

- `server/wrangler.jsonc`: `durable_objects.bindings` (`BATTLE_ROOMS` → `BattleRoom`, `USER_INBOX` → `UserInbox`) y `migrations: [{ tag: 'v1', new_sqlite_classes: ['BattleRoom', 'UserInbox'] }]` (obligatorio SQLite en plan gratuito).
- `worker.ts` exporta las clases. Tipos: `npx wrangler types` para generar el `d.ts` de bindings (añadir a `deno task check` solo si no rompe; si rompe, types locales con `any` acotado).
- **Deno no ejecuta DO:** endpoints HTTP funcionan con `deno task dev`; los WS y DO solo con `npx wrangler dev` (Miniflare emula DO + SQLite). Para probar con dos usuarios: `npm run build` en `App/` y `npx wrangler dev --port 8787` (SPA + API mismo origen: los WS necesitan la cookie same-origin; ver §12, trampa 7).
- Smoke de dos WebSockets contra `wrangler dev` como script utilitario (`server/scripts/sync-smoke.ts`, Deno) con dos usuarios de prueba; limpiar después con `purge-test-users`.

## 5. Lotes de implementación

**Lote 1 — Base servidor y banco de preguntas**
1. `shared/questions.json` + importadores App/server + test de paridad.
2. `lib/battle-room-machine.ts` (máquina pura) + tests unitarios (ambos responden, timeouts, ambos aciertan con tiempos distintos, empate total, abandono, reconstrucción desde blob).
3. `lib/sync-battles.ts`: `decideChallenge` + expiración perezosa + `finalize` (Paso A/B) + tests de integración Neon (crear/fusionar/ocupado/finalizar/repetir).
4. Migración `010` + flag `syncBattles` en server y App.

**Lote 2 — Durable Objects y endpoints**
1. `durable/battle-room.ts` + `durable/user-inbox.ts` (blob, hibernación, alarms, finalize/cancel internos).
2. `routes/sync-battles.ts` (challenges, accept/decline/cancel, finalize empuje, estado) + `/internal/*` con HMAC.
3. `worker.ts`: exportar DO, upgrade WS con `getUserFromToken`, prefijos `/battles` y `/internal`; `platform-env` con bindings crudos.
4. `wrangler.jsonc` bindings + migración; `deno.json` check con stub de `cloudflare:workers`.
5. Smoke script de dos WebSockets contra `wrangler dev`.

**Lote 3 — App**
1. Puerto `sync-battles-repository` + adaptador `api` + stub `local` + `Repositories`/`DataProvider`.
2. `SyncBattlesProvider` + `ChallengeModal` + banner de sala activa + reconexión.
3. `UserCardPage`: regla del botón «Combatir» y llamada a `challenge` con errores inline.
4. `ChallengeWaitingPage` y `SyncBattlePage` (WS, temporizador con `serverNow`, marcador, resultado, refresco de métricas).
5. Tests Vitest de la máquina de UI y del adaptador (fetch/WS mockeados).

**Lote 4 — Verificación, deploy y docs**
1. Actualizar E2E (`pw-participant`, `pw-public`, `pw-battle`, `journey`, `visual`) por la regla de botones (flag apagado = flujo actual).
2. Smoke manual de dos sesiones contra `wrangler dev` y luego prod (2 usuarios de prueba: escaneo → reto → aviso → aceptar → 3 rondas → final → verificar `battles`/métricas/contactos/rankings; limpiar con `purge-test-users` + `reset-all-users`).
3. Migración `010` en Neon + build `api` + deploy Worker; activar `syncBattles` en `/admin/flags` solo tras validar.
4. Actualizar `TODO.md`, este plan (estado de ejecución) y `AGENTS.md` (reglas del combate síncrono).

## 6. Verificación

- **Unit (Deno):** máquina de sala (todas las transiciones, tiempos límite, empate, abandono, reconstrucción desde blob), `decideChallenge` (crear/devolver/fusionar/ocupado/ya combatido), selección de preguntas por arquetipo.
- **Integración (Deno + Neon):** reto → aceptar → finalizar → repetir finalización (no duplica `battles` ni recompensas), fusión cruzada, ocupado, expiración perezosa, pendientes expiradas al quedar ocupado, contactos espejados, rankings de tiempos.
- **Vitest App:** regla del botón en `UserCardPage`, adaptador WS/HTTP mockeado, fases y temporizador de `SyncBattlePage`, provider de reconexión.
- **Playwright:** con flag apagado, flujo actual sin cambios; con flag activo, UI con WS mockeado o contra `wrangler dev` si la suite lo permite.
- **Manual prod:** 2 móviles reales: escaneo → Combatir → aviso en el retado → aceptar → 3 rondas → resultado → recompensas/contacto en ambos → «Combatir» ya no aparece. Reconexión forzada (avión 5 s) en mitad de ronda.
- **Coste:** revisar métricas de DO en el dashboard de Cloudflare tras el smoke.

## 7. Coste orientativo (plan gratuito de Cloudflare)

Límites: 100 000 peticiones/día a DO, 13 000 GB-s/día de duración, 5 M filas leídas/día, 100 000 filas escritas/día (SQLite). Con hibernación la duración ociosa no se cobra y las respuestas salientes por WS son gratis; los mensajes entrantes cuentan con ratio 20:1; los pings con auto-response no despiertan el DO.

Por combate: ~4 conexiones + ~6 respuestas (ratio 20:1 ≈ 1) + ~7 alarms + ~3 entregas de buzón ≈ **15–20 peticiones** y ~10–15 filas escritas (blob de estado: 1 fila). 2 000 combates/día ≈ 30–40 k peticiones y ~25 k filas escritas: dentro del cupo de 100 k compartido con la API normal. Neon: 1 fila de reto + 1 transacción de finalización por combate.

Interruptor de emergencia: apagar `syncBattles` en `/admin/flags` devuelve a todos al combate simulado sin deploy.

## 8. Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| Cupo diario de peticiones compartido | Sin polling global; WS hibernable; flag como interruptor |
| Doble aceptación (B en dos salas) | Transacción en `accept` que verifica que el aceptador no tiene sala activa |
| Pendientes huérfanas | Expiración de pendientes entrantes al quedar ocupado + perezosa por TTL |
| Finalización duplicada o a medias | Solo el DO finaliza; CAS + lote atómico idempotente + deduplicación de promesa + reintento por alarm |
| Sala activa eterna si el DO muere | `last_activity_at` + expiración perezosa (>10 min) en cada alta/aceptación |
| Carrera en retos cruzados | Índice único parcial + `decideChallenge` + CAS de estados |
| Desconexión de un jugador | Timeout de ronda a fallo; abandono mutuo > 60 s → `cancelled` |
| Reloj del cliente desajustado | `serverNow` + `deadlineAt`; `timeMs` lo mide el servidor |
| iOS suspende pestañas | Reconexión al volver a primer plano + `pending`/`active` al conectar |
| DO solo existe en Workers | Máquina pura testeada en Deno; WS/DO validados con `wrangler dev` |
| Preguntas duplicadas App/server | `shared/questions.json` + test de paridad |
| Trampas de tiempo | Servidor descarta respuestas fuera de ronda/plazo y calcula `timeMs` |
| Incoherencia con el flujo simulado | Misma semántica que `resolveRound`/`resolveBattle` y mismas acciones de recompensa; tests de integración |

## 9. Criterios de aceptación

- [ ] Escanear QR de persona no contacto muestra «Añadir contacto» y «Combatir» (flag activo); tras añadir contacto o combatir, «Combatir» no vuelve a aparecer en ninguna ficha.
- [ ] «Combatir» crea reto pendiente (90 s) y lleva a la espera; el retado recibe el aviso al momento si tiene la app abierta y al abrirla si no.
- [ ] Aceptar inicia la sala para ambos (la ronda 1 arranca con ambos conectados o tras 5 s); rechazar y expirar muestran el mensaje correspondiente.
- [ ] Retado ocupado → «No es posible retar a {nombre}»; retador ocupado → su reto anterior se cancela automáticamente.
- [ ] Retos cruzados simultáneos se fusionan en una sola sala activa.
- [ ] 3 rondas de 10 s con preguntas P1 por jugador, respuestas y tiempos medidos en servidor, resultado cruzado por ronda y final.
- [ ] Al finalizar se aplica una sola vez: aciertos (+1 expertise al arquetipo de la pregunta), Aura +5/+3/+1, 2 filas en `battles` con tiempos y contactos espejados; rankings y nivel reflejan los cambios.
- [ ] Recarga/reconexión en mitad de ronda reanuda; abandono mutuo > 60 s cancela sin recompensas; salas estancadas > 10 min se expiran en Neon.
- [ ] Modo local y flag apagado mantienen el combate simulado sin cambios.
- [ ] Suite unit/integración/E2E en verde, migración `010` en Neon, deploy verificado y smoke real de dos usuarios completado; `TODO.md`, plan y `AGENTS.md` actualizados.

## 10. Decisiones confirmadas (25/12/2026, sin pendientes de producto)

- [x] **Preguntas:** cada jugador responde sus 3 preguntas P1 (no «mismas 3 para ambos»).
- [x] Cancelación automática del reto pendiente del retador cuando crea uno nuevo.
- [x] Cancelación (sin consumir combate) de salas abandonadas por ambos > 60 s.

No queda ninguna decisión de producto pendiente: puede implementarse directamente siguiendo §11 y §12.

## 11. Guía de ejecución (micro-pasos, para implementador)

Seguir en orden; cada paso termina con su comprobación. Convenciones del repo (obligatorias): TypeScript sin `strict`; `import type` para tipos (`verbatimModuleSyntax`); sin `localStorage` fuera de `src/data/local/`; sin `fetch` fuera de `src/data/api/`; no ejecutar `npm run build` como verificación; no commitear sin autorización; no reordenar imports de `src/index.css`; móvil a 375 px.

**Lote 1**
1. Crear `shared/questions.json` (contenido exacto del banco actual de `App/src/lib/questions.ts`) y hacer que `App/src/lib/questions.ts` lo importe. Comprobar: `npm test` (los tests de preguntas siguen en verde).
2. Crear `server/src/lib/questions.ts` que lea el mismo JSON y replique la selección P1. Test de paridad en `server/src/lib/questions.test.ts`. Comprobar: `deno test src/`.
3. Crear `server/src/lib/battle-room-machine.ts` con los tipos del §4.4 y las funciones del §4.5. Tests en `server/src/lib/battle-room-machine.test.ts` cubriendo: ambos responden, timeout de uno, timeout de ambos, ambos aciertan con tiempos distintos, empate total, `applyAnswer` inválido (ronda equivocada, doble respuesta), `finishRoom` (win/loss/draw), reconstrucción (`initRoom` → blob JSON → restaurar → continuar). Comprobar: `deno test src/`.
4. Crear `server/migrations/010_sync_battles.sql` con el SQL del §4.2 (sin `BEGIN/COMMIT`). Actualizar `reset-user.ts` y `reset-all-users.ts` para borrar `battle_rooms`. Comprobar: `deno run --allow-net --allow-env --allow-read --env-file=.env scripts/migrate.ts` contra la BD local de pruebas.
5. Crear `server/src/lib/sync-battles.ts`: `decideChallenge` (pura, separada en `sync-battles-decision.ts` para testear sin cargar Neon/env y reexportada desde `sync-battles.ts`) + `expireStaleRooms` + `finalizeRoom(roomId, final)` (Paso A + Paso B del §4.6). Los INSERT/UPDATE copian el formato SQL de `battles.ts`, `contacts.ts` y `metrics.ts`. Tests unitarios de decisión en `server/src/lib/sync-battles-decision.test.ts`; tests de integración Neon (flujo completo y repetición de finalización) pendientes de añadir en `server/src/sync-battles.integration.test.ts` junto al lote 2. Comprobar: `deno task test:integration`.
6. Añadir `syncBattles` a `FEATURE_FLAG_KEYS`/`DEFAULTS` de `server/src/routes/feature-flags.ts` y a `App/src/lib/feature-flags.ts` (grupo `general`). Comprobar: `deno check main.ts worker.ts …` y `npx tsc -p tsconfig.app.json --noEmit`.

**Lote 2**
7. Crear `server/src/durable/battle-room.ts` y `server/src/durable/user-inbox.ts` según §4.1 (blob, `acceptWebSocket` + `serializeAttachment`, alarms, `setWebSocketAutoResponse`, deduplicación de `finalizePromise`). Los DO leen `env.QR_SECRET` y `env.PUBLIC_APP_URL` de su constructor.
8. Stub de tipos `server/src/durable/cloudflare-workers-stub.ts` y mapeo `"cloudflare:workers": "./src/durable/cloudflare-workers-stub.ts"` en `deno.json > imports`: **ya creados en el lote 1** (solo para `deno check`; wrangler resuelve el módulo real). Comprobar al añadir los DO: `deno check main.ts worker.ts scripts/*.ts`.
9. Extraer `getUserFromToken(token)` en `server/src/lib/session.ts` (reutilizado por Hono y por el upgrade WS). Extender `platform-env.ts` con bindings crudos. Comprobar: `deno check` y `deno test src/`.
10. Crear `server/src/routes/sync-battles.ts` con los endpoints del §4.3 (validaciones de `sync-battles.ts`; `accept` con transacción que verifica sala activa propia y expira pendientes entrantes; HMAC interno). Montar en `app.ts` y añadir `/battles` (+ `/internal`) a `API_PREFIXES` de `worker.ts`. Tests de integración de los endpoints. Comprobar: `deno task test:integration`.
11. `worker.ts`: exportar `BattleRoom`/`UserInbox`, resolver upgrades de `/battles/inbox/ws` y `/battles/rooms/:roomId/ws` (validar sesión → forward al DO con cabecera `x-bs-user`) y entregar el primer mensaje de `pending`/`active` del buzón consultando Neon. `wrangler.jsonc`: bindings + migración `new_sqlite_classes`. Comprobar: `npx wrangler deploy --dry-run` (o `wrangler dev` arranca).
12. Crear `server/scripts/sync-smoke.ts`: dos clientes WS contra `wrangler dev` que juegan un combate completo e imprimen los estados. Comprobar: `npm run build` en `App/` + `npx wrangler dev` + script en verde.

**Lote 3**
13. Puerto `App/src/data/ports/sync-battles-repository.ts` (contrato del §4.9) + campo en `Repositories`; stub `local` con `NOT_SUPPORTED`; adaptador `api` con WS (URL derivada de `API_BASE_URL`, reconexión gestionada por los providers, no por el adaptador). Comprobar: `npm test` + `npx tsc -p tsconfig.app.json --noEmit`.
14. `SyncBattlesProvider` + `ChallengeModal` + banner de sala activa en `App.tsx` (solo `api` + flag). Comprobar: `npm test` + lint.
15. `UserCardPage`: regla del §3.1 (botón y errores inline). Actualizar `HomePage.test.tsx`/specs afectados. Comprobar: `npm test`.
16. `ChallengeWaitingPage` y `SyncBattlePage` + rutas lazy en `App.tsx`. Temporizador con `serverNow`. Refresco de métricas al `final`. Comprobar: `npm run lint`, `npm test`, `npx tsc` (app + e2e).
17. Ajustar E2E (`pw-*.spec.ts`, `journey`, `visual`) a la regla del botón. Comprobar: `npm run e2e` (perfiles iphone-14).

**Lote 4** (solo con autorización de deploy/commit)
18. Migración `010` en Neon (`deno task db:migrate`) + build `VITE_DATA_MODE=api` + `npx wrangler deploy` + smoke de 2 usuarios en prod + limpieza (`purge-test-users`, `reset-all-users`).
19. Actualizar `TODO.md`, §12 de este plan (estado) y `AGENTS.md`.

## 12. Trampas conocidas (leer antes de codificar)

1. **DO sin platform-env:** los DO despiertan sin `worker.ts` → `platform-env` puede estar vacío en un isolate nuevo. Los DO tomen su config del `env` del **constructor** (`constructor(ctx, env)`), nunca de `getPlatformEnv()`.
2. **`cloudflare:workers` y Deno:** `deno check` no resuelve ese módulo → stub local mapeado en `deno.json > imports` (solo tipos). Wrangler resuelve el real al bundlear.
3. **Hibernación:** usar `ctx.acceptWebSocket(server)` + `serializeAttachment(userId)`; **nunca** `server.accept()` (cobra duración ociosa). Restaurar el estado del blob al comienzo de cada handler; escribir el blob al final de cada transición.
4. **Alarms:** una sola por DO (`setAlarm` sobrescribe). Programar siempre la siguiente antes de acabar el handler. Cada alarm cuenta como 1 petición.
5. **Migraciones:** el runner divide por `;` → sin `BEGIN/COMMIT` ni `;` dentro de literales SQL.
6. **Neon batch:** `sql.transaction([...])` es atómico pero no admite lógica intermedia; por eso CAS (Paso A) y lote (Paso B) van por separado y el lote es idempotente. **No llamar a `addReward` dentro de un lote** (hace su propia transacción): copiar su SQL.
7. **WS y cookies:** los WebSockets no llevan cookies cross-origin → en prod todo es same-origin (un Worker sirve SPA+API). En dev, probar WS con build + `wrangler dev` en el mismo origen; `npm run dev` de Vite no podrá abrir WS contra otro puerto.
8. **Cookie de sesión:** `bs_session`, `httpOnly`; la identidad en el upgrade WS sale del token de la cookie validado en el Worker; el DO confía en la cabecera `x-bs-user` que él mismo recibe (nunca en datos del cliente).
9. **Recompensas:** reutilizar exactamente los formatos de `battles.ts` (`rounds` jsonb con `playerCorrect/playerTimeMs/opponentCorrect/opponentTimeMs/winner/questionId/questionArchetype`), `contacts.ts` (orígenes `battle_*`, espejo) y `metrics.ts` (upsert + historial). La columna `expertise` de `user_metrics` es generada: no escribirla nunca.
10. **UI/CSS:** reutilizar clases existentes (`pixel-*`, `snes-button has-*`), nada de colores nuevos fuera del `@theme`; el combate síncrono no toca `index.css` salvo que haga falta una clase nueva sin capa.
11. **Tests:** las suites existentes no deben romperse: con flag apagado todo sigue como hoy. Los tests de la máquina de sala van en Deno (`server/src/**.test.ts`); los de App en Vitest.
12. **No inventar infraestructura:** nada de Redis, Pusher, Supabase, ni colas externas. Solo Workers + DO + Neon.

## 13. Estado de ejecución

**Lote 1 completado (sin deploy, sin push)** — 26/12/2026:

- `340b787` docs: plan + TODO enlazado.
- `8de8e1b` feat: `shared/questions.json` + importadores App/server + `server/src/lib/questions.test.ts`; flag `syncBattles` (App/server, default off) + ajuste de `AdminFlagsPage.test.tsx`; migración `010_sync_battles.sql` + limpieza `battle_rooms` en `reset-user.ts`/`reset-all-users.ts`; `server/src/lib/battle-room-machine.ts`; stub `server/src/durable/cloudflare-workers-stub.ts` + mapeo `cloudflare:workers` en `server/deno.json`.
- `5af86bb` feat(server): `battle-room-machine.test.ts` (13 tests), `sync-battles-decision.ts` + `.test.ts` (6 tests), `sync-battles.ts` (`expireStaleRooms`, consultas de sala viva, `markRoomActive`, `cancelRoomInDb`, `finalizeRoom` idempotente con CAS `active → finished` + lote atómico).
- `b923c4e` docs: progreso del lote 1 y cierre de sesión en `TODO.md`.

Desviaciones/ajustes respecto al diseño original (ya reflejados en §4.4–§4.7 y §11):

- `decideChallenge` y tipos de fila se separaron en `sync-battles-decision.ts` para poder ejecutar sus tests sin cargar `db.ts`/Neon (`deno test --allow-read` sin `--allow-env`); `sync-battles.ts` los reexporta.
- `battle_rooms.status` no incluye `revealing`: ese estado existe solo en `RoomState` del DO; la CAS y la expiración perezosa operan sobre `status = 'active'`.
- En `metrics_history`, las filas `battle_win`/`battle_loss`/`battle_draw` llevan `archetype = null` (paridad con `addReward`); `question_correct` lleva el arquetipo de la pregunta (o el propio si es `universal`/`crossover`).
- Los tests de integración Neon de `finalizeRoom` y el wiring HTTP/DO/WS se añadieron con el lote 2; la App aún no cambia (lote 3).

Comprobación del lote 1: `npm run lint` OK, `npx tsc -p tsconfig.app.json --noEmit` OK, `deno check` (módulos server tocados) OK, `deno test --allow-read` (machine + decision + questions) = 22 passed, vitest dirigido (`questions` / `AdminFlagsPage`) = 4 passed.

**Lote 2 completado y verificado en local (sin deploy, sin push)** — 26/12/2026:

- Durable Objects: `server/src/durable/battle-room.ts` (blob único `state`, WS hibernable, alarm único, `/init`, `/ws`, `/retry-finalize`, `/cancel`, `finalizePromise` contra reentradas) y `server/src/durable/user-inbox.ts` (buzón stateless `/deliver`, `/ws`, auto-respuesta `ping`→`pong`). Declarados en `server/wrangler.jsonc` (`BATTLE_ROOMS`, `USER_INBOX`, migración `v1 new_sqlite_classes`) y exportados en `server/worker.ts`.
- Endpoints: `server/src/routes/sync-battles.ts` (`/battles/challenges`, `/accept`, `/decline`, `/cancel`, `/rooms/:roomId/finalize`, `/internal/battles/...` protegidos con HMAC) y `server/src/app.ts`; upgrades WS autenticados por cookie `bs_session` en `worker.ts` vía `getUserFromToken`/`getSessionTokenFromCookieHeader` (`session.ts`).
- Seguridad y portabilidad: HMAC interno `x-bs-internal: hex(hmac_sha256(QR_SECRET, 'battle-room:' + roomId))` leído desde `env` del constructor del DO (`internal-hmac.ts`); `activateRoom` común para aceptación y fusión de retos cruzados (`sync-battles.ts`); vistas WS (`sync-battles-ws.ts`) sin exponer nunca `correctIndex`; `platform-env.ts` para acceder a bindings desde el adapter Hono.
- Tests y verificación: `sync-battles-ws.test.ts` (5/5 unit), `sync-battles.integration.test.ts` (1/1 Neon: retos, ocupado, fusión, HMAC y `finalizeRoom` idempotente), `flow.integration.test.ts` actualizado con el flag `syncBattles: false`; `deno task test` = 72 passed, `deno task test:integration` = 78 passed, `deno task check` OK, `npx wrangler deploy --dry-run` OK.
- Smoke real de extremo a extremo (`server/scripts/sync-smoke.ts` contra `wrangler dev` + Neon): registro de A y B → reto entregado por WS al buzón de B → aceptar → 3 rondas por WS (reloj y tiempos en servidor) → finalización HMAC → sala `finished`, 2 filas en `battles` y 2 contactos espejo. **Smoke OK.**

**Siguiente:** lote 3 (§11 pasos 13–16) → puerto/adaptador `api` y UI App con buzón WS y sala de combate. Después lote 4 (deploy + validación en dos dispositivos + docs).
