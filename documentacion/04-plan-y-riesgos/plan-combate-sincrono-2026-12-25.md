# Plan — Combate síncrono (BilboStack 2027)

Fecha: 2026-12-25 (revisión 2ª pasada el mismo día)
Estado: **completado, desplegado y verificado en producción el 2026-12-26** (Worker `cef11765-d996-4627-8249-b7740e7fd5c5`, migración `010`, flag `syncBattles` activado tras validación; detalle en §13).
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
- `final`: resultado (Victoria / Derrota / Empate), aciertos propios y del rival, desglose de recompensas (expertise por arquetipo + Aura) y botón Volver a Home. Al terminar se refrescan las métricas (`MetricsProvider`; añadir `refreshNow()` si no existe). Antes de `finalized: true`, mostrar «Guardando resultado…»; al recibir `finalized: true`, llamar una sola vez a `refreshMetrics()`.
- En `round_result` la opción elegida se marca en verde si `your.correct` o en rojo si es incorrecta; **nunca se muestra la opción correcta no elegida** porque el servidor no expone `correctIndex` (si hubo timeout, `optionIndex` es `null` y no se marca ninguna).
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
- `stateViewFor` del servidor incluye `opponent.id` (`{ id, name, archetype }`) además de `name` y `archetype`, y `finalized: boolean` (ajustes mínimos del lote 3, §14.0); el cliente necesita el id para resolver el monstruo del rival y `finalized` para saber si el resultado ya está guardado en un snapshot `state`.
- Nuevo puerto `App/src/data/ports/sync-battles-repository.ts` (contrato vigente; incluye `getChallenge` para el respaldo de la pantalla de espera y callbacks `onOpen`/`onClose` para la reconexión):

```ts
export interface ChallengeInfo { roomId: string; from: { id: string; name: string; archetype: Archetype }; expiresAt: string }
export type ChallengeResolvedReason = 'accepted' | 'declined' | 'cancelled' | 'expired'
export type ChallengeStatus = 'pending' | 'active' | 'finished' | 'declined' | 'expired' | 'cancelled'
export interface ChallengeResult { roomId: string; status: 'pending' | 'active'; expiresAt?: string }
export interface ChallengeState { roomId: string; status: ChallengeStatus; challengerId: string; opponentId: string; expiresAt: string }
export interface RoomQuestionView { id: string; text: string; options: string[]; difficulty: number; archetype: string }
export interface RoomAnswerView { correct: boolean; optionIndex: number | null; timeMs: number }
export interface RoomRoundResultView {
  round: number
  your: RoomAnswerView
  opponent: { correct: boolean; timeMs: number }
  winnerId: string | null
  yourRoundWins: number
  opponentRoundWins: number
  serverNow: number
}
export interface StateRoundView { round: number; winnerId: string | null; yourCorrect: boolean; yourTimeMs: number; opponentCorrect: boolean; opponentTimeMs: number }
export interface RoomFinalPlayerResultView {
  playerId: string; opponentId: string; opponentName: string; opponentArchetype: Archetype
  outcome: 'win' | 'loss' | 'draw'
  rounds: Array<{ playerCorrect: boolean; playerTimeMs: number; opponentCorrect: boolean; opponentTimeMs: number; winner: 'player' | 'opponent' | 'draw'; questionId: string; questionArchetype: string }>
  playerTotalTimeMs: number; playerRoundCount: number
  expertiseCredits: Array<{ archetype: Archetype; amount: number }>
  auraReward: number
  contactOrigin: 'battle_win' | 'battle_loss' | 'battle_draw'
}
export interface RoomFinalView { winnerId: string | null; outcomeByPlayer: Record<string, 'win' | 'loss' | 'draw'>; roundsForBattles: RoomFinalPlayerResultView[] }
export interface RoomStateView {
  status: 'waiting' | 'question' | 'revealing' | 'finished' | 'cancelled'
  roundIndex: number
  you: { id: string; name: string }
  opponent: { id: string; name: string; archetype: Archetype }
  rounds: StateRoundView[]
  question?: RoomQuestionView
  deadlineAt?: number
  final?: RoomFinalView
  finalized: boolean
  serverNow: number
}
export interface InboxHandlers {
  onPending(challenges: ChallengeInfo[]): void
  onActive(roomId: string): void
  onChallenge(info: ChallengeInfo): void
  onResolved(roomId: string, reason: ChallengeResolvedReason): void
  onRoomStarted(roomId: string): void
  onServerNow?(serverNow: number): void
  onOpen?(): void
  onClose?(): void
}
export interface RoomHandlers {
  onState(state: RoomStateView): void
  onRoundStart(round: number, question: RoomQuestionView, deadlineAt: number, serverNow: number): void
  onAnswerAck(round: number): void
  onRoundResult(result: RoomRoundResultView): void
  onFinal(final: RoomFinalView, finalized: boolean): void
  onError(code: string, message: string): void
  onServerNow?(serverNow: number): void
  onOpen?(): void
  onClose?(): void
}
export interface RoomConnection { sendAnswer(round: number, optionIndex: number): void; close(): void }
export interface SyncBattlesRepository {
  challenge(opponentId: string): Promise<ChallengeResult>
  getChallenge(roomId: string): Promise<ChallengeState>
  accept(roomId: string): Promise<{ roomId: string }>
  decline(roomId: string): Promise<void>
  cancel(roomId: string): Promise<void>   // 410/ROOM_EXPIRED → DataError('ROOM_EXPIRED')
  finalize(roomId: string): Promise<void> // empuje al DO; 204
  connectInbox(handlers: InboxHandlers): () => void
  connectRoom(roomId: string, handlers: RoomHandlers): RoomConnection
}
```

- Implementación `api`: `App/src/data/api/sync-battles-repository.ts`. HTTP con el cliente común; WS: `API_BASE_URL` con `http→ws` / `https→wss` (mismo origen en prod: la cookie viaja sola). Errores normalizados (`DataError`) con códigos `OPPONENT_BUSY`, `ALREADY_FOUGHT`, `YOU_ARE_BUSY`, `ROOM_EXPIRED`, `NOT_YOUR_CHALLENGE`, `NOT_SUPPORTED`; el cliente HTTP conserva además `serverCode` del JSON de error del servidor (`DataError.serverCode`) para que el adaptador traduzca `409`/`410` sin romper los `CONFLICT`/`NOT_FOUND` existentes.
- El adaptador **no reconecta** (lo hacen provider/página con `onOpen`/`onClose`), pero sí ignora mensajes no JSON (p. ej. el `pong` de la auto-respuesta del DO) y envía `ping` de keepalive cada 25 s mientras el socket está abierto.
- Implementación `local`: todos los métodos rechazan con `DataError('NOT_SUPPORTED')`; `connectInbox`/`connectRoom` lanzan `DataError('NOT_SUPPORTED')`; la UI nunca las invoca en local.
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

- [x] Escanear QR de persona no contacto muestra «Añadir contacto» y «Combatir» (flag activo); tras añadir contacto o combatir, «Combatir» no vuelve a aparecer en ninguna ficha.
- [x] «Combatir» crea reto pendiente (90 s) y lleva a la espera; el retado recibe el aviso al momento si tiene la app abierta y al abrirla si no.
- [x] Aceptar inicia la sala para ambos (la ronda 1 arranca con ambos conectados o tras 5 s); rechazar y expirar muestran el mensaje correspondiente.
- [x] Retado ocupado → «No es posible retar a {nombre}»; retador ocupado → su reto anterior se cancela automáticamente.
- [x] Retos cruzados simultáneos se fusionan en una sola sala activa.
- [x] 3 rondas de 10 s con preguntas P1 por jugador, respuestas y tiempos medidos en servidor, resultado cruzado por ronda y final.
- [x] Al finalizar se aplica una sola vez: aciertos (+1 expertise al arquetipo de la pregunta), Aura +5/+3/+1, 2 filas en `battles` con tiempos y contactos espejados; rankings y nivel reflejan los cambios.
- [x] Recarga/reconexión en mitad de ronda reanuda; abandono mutuo > 60 s cancela sin recompensas; salas estancadas > 10 min se expiran en Neon.
- [x] Modo local y flag apagado mantienen el combate simulado sin cambios.
- [x] Suite unit/integración/E2E en verde, migración `010` en Neon, deploy verificado y smoke real de dos usuarios completado; `TODO.md`, plan y `AGENTS.md` actualizados.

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

**Lote 3** (detalle operativo paso a paso, archivos, contratos y tests en **§14.0–§14.8**)
13. Ajuste mínimo servidor: `stateViewFor` expone `opponent.id` (§14.0). Puerto `App/src/data/ports/sync-battles-repository.ts` (contrato del §4.9) + campo en `Repositories`; `DataError.serverCode`; stub `local` con `NOT_SUPPORTED`; `ws-url.ts`; adaptador `api` con WS (reconexión en provider/página, no en el adaptador) + tests (§14.1). Comprobar: `npm test` + `npx tsc -p tsconfig.app.json --noEmit` + `deno task test`.
14. `SyncBattlesProvider` + `ChallengeModal` + banner de sala activa en `App.tsx` (solo `api` + flag) (§14.2, §14.6). Comprobar: `npm test` + lint.
15. `UserCardPage`: regla del §3.1 (botón y errores inline) + tests (§14.3). Comprobar: `npm test`.
16. `ChallengeWaitingPage` y `SyncBattlePage` + rutas lazy en `App.tsx` (§14.4–§14.6). Temporizador con `serverNow`. Refresco de métricas al `final finalized`. Comprobar: `npm run lint`, `npm test`, `npx tsc` (app + e2e).
17. Ajustar E2E (`pw-participant`, `journey`; `pw-battle`/`pw-public`/`visual` solo si fallan) a la regla del botón (§14.7). Comprobar: `npm run e2e -- --project=iphone-14` y `npm run e2e:journey`.

**Lote 4** (solo con autorización explícita de deploy/commit; runbook exacto en **§14.9**)
18. Migración `010` en Neon (`deno task db:migrate`) + build `VITE_DATA_MODE=api` + `npx wrangler deploy` + smoke de 2 usuarios en prod + flag y validación manual en dos dispositivos + limpieza (`purge-test-users`; **no** `reset-all-users` salvo petición).
19. Actualizar `TODO.md`, §13 de este plan (estado), `AGENTS.md`, `server/README.md` y journal (§14.9.6).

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

**Lote 3 completado y verificado** — 26/12/2026:

- Commits: `c7a3548` `feat(server): expose opponent id and finalized flag in sync battle state view`; `df791b2` `feat(app): sync battle data layer`; `c5db8e4` `feat(app): challenge inbox modal and active room banner`; `495c150` `feat(app): apply combat button rule and inline challenge errors`; `3cc23f4` `feat(app): challenge waiting page`; `c573f57` `feat(app): sync battle room page and routes`; `bd3b536` `fix(app): use json import attribute so Playwright can load question bank`; `5780e5b` `test(e2e): align remaining combat button assertion`.
- Capa de datos: `DataError.serverCode` + códigos de combate síncrono, `buildWsUrl`, puerto `SyncBattlesRepository` (incluye `getChallenge`), stub local `NOT_SUPPORTED`, adaptador `api` HTTP+WS con ping de 25 s, sin reconexión en el adaptador; tests de `ws-url`, adaptador HTTP/WS con `FakeWebSocket` y composición.
- UI: `SyncBattlesProvider` (buzón WS con reconexión backoff + visibilidad, cola de retos, `clockOffset`, modal `ChallengeModal`, banner `ActiveRoomBanner`), `UserCardPage` con la regla única del botón «Combatir» y errores inline, `ChallengeWaitingPage` y `SyncBattlePage` (reloj con `serverNow`, snapshot/reconexión, resultado sin exponer opción correcta no elegida, finalize + refresco de métricas una sola vez), `SyncBattlesGuard` + rutas lazy protegidas en `App.tsx`.
- E2E: aserciones de «Combatir» actualizadas a `toHaveCount(0)` tras contacto/combate; `journey.spec.ts` escanea con payload y usa otro usuario para el combate.
- Verificación: App lint OK, `tsc` app+e2e OK, Vitest **276 passed** (14 skipped), Playwright `iphone-14` **88 passed**, `e2e:journey` **1 passed**, servidor `deno task check` OK, `deno task test` **72 passed** (6 ignored), `deno task test:integration` **78 passed**.

**Lote 4 completado y desplegado** — 26/12/2026:

- Pre-flight: BD con flag `syncBattles=false`, 0 usuarios `@example.com`, 0 salas; `deno task db:migrate` → «Base de datos al día» (migración `010` aplicada). Build de la App en modo `api` apuntando a prod (`VITE_DATA_MODE=api`, `VITE_API_BASE_URL=https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev`) y `npx wrangler deploy` desde `server/` → versión **`cef11765-d996-4627-8249-b7740e7fd5c5`**, bindings `BATTLE_ROOMS`/`USER_INBOX` y assets nuevos (`index-D6W9DRLz.js`); `/health` 200, `/feature-flags` con 16 flags y `syncBattles=false` restaurado tras el smoke, SPA sirviendo el bundle nuevo.
- Smoke real contra prod (`scripts/sync-smoke.ts`): **Smoke OK** — sala `finished`, 2 filas en `battles`, 2 contactos espejo, flag restaurado y usuarios `smoke-*` eliminados.
- Regresión API contra prod: suite `api-repositories.integration.test.ts` **14/14** tras registrar y promocionar `integ-admin@example.com`; limpieza posterior con `deno task purge-test-users --yes`.
- Validación funcional con dos contextos de navegador reales contra prod (dos sesiones simultáneas, flag activo): A escanea ficha de B (payload de persona) → «Combatir» → A en `/battle/waiting/:roomId`; B recibe el modal por WS → Aceptar → ambos en `/battle/sync/:roomId` → 3 rondas de 10 s por WS → resultado final coherente en ambos → «Combatir» desaparece en las dos fichas con «Ya es tu contacto»; flujo de rechazo verificado con un tercer usuario (A ve «{nombre} ha rechazado el combate»). Los únicos errores de consola fueron `401` preexistentes de `GET /users/:id/metrics` al abrir la ficha de otro usuario (restricción self/admin del backend, capturada por `UserCardPage`). Sin errores de página. Validación física en dos móviles reales (recarga/avión/abandono) queda para el ensayo general.
- Estado tras la validación: flag `syncBattles` **activado** en prod (puede apagarse al instante desde `/admin/flags` como interruptor de emergencia); BD limpia (0 usuarios `@example.com`, 0 salas, 0 combates síncronos, 0 contactos de prueba). No se ejecutó `reset-all-users`. Sin push.
- Documentación: este plan (§9, §13), `TODO.md`, `AGENTS.md`, `server/README.md`, `documentacion/CONTEXTO-PROYECTO.md` y journal `documentacion/06-journals/2026-12-26-combate-sincrono-lotes-3-y-4.md`.

**Siguiente:** pendientes globales de Fase 4 — ensayo general, runbook y content freeze; R-05 (k6 de combates simultáneos); validación física en dispositivos reales del flujo síncrono (recarga en ronda, modo avión, abandono) y del P1/OG; viewport Android post-LinkedIn; nota R-09; prueba de carga con la URL nueva.

## 14. Guía detallada lotes 3 y 4 (para implementación con modelo barato)

> **Léelo entero antes de tocar código.** El contrato está en §1–§4 y §4.9 (ya actualizado con los ajustes necesarios); las trampas del entorno y del repositorio, en §12. Ejecuta los pasos **en orden**; al final de cada uno lanza la comprobación indicada. Si algo no encaja con este plan, **no inventes**: anótalo en §13 y pregunta. No hagas commit ni deploy sin autorización. No reordenar imports de `src/index.css`; no añadir colores fuera del `@theme`; `import type` para tipos; TypeScript sin `strict`.

### 14.0 Ajuste mínimo de servidor antes de la App (commit pequeño e independiente)

Único cambio de backend necesario para el lote 3: `state.opponent` debe llevar `id` (para que la sala resuelva el monstruo del rival y localice la entrada propia en `final.roundsForBattles`) y `state` debe exponer `finalized` (para que un snapshot `finished` sepa si el resultado ya está guardado).

1. `server/src/lib/sync-battles-ws.ts`:
   - En `StateView`, cambiar `opponent: { name: string; archetype: string }` por `opponent: { id: string; name: string; archetype: string }` y añadir `finalized: boolean`.
   - En `stateViewFor`: `opponent: { id: opponent.id, name: opponent.name, archetype: opponent.archetype },` y `finalized: state.finalized,` (permite al cliente saber si el resultado ya está guardado tras un snapshot).
2. `server/src/lib/sync-battles-ws.test.ts`: actualizar la aserción de la línea 27 a `assertEquals(view.opponent, { id: 'player-b', name: 'Bea', archetype: 'ux' })` y añadir `assertEquals(view.finalized, false)`.
3. Comprobar: `cd server && deno task check && deno task test` (debe seguir en 72 passed / 6 ignored).
4. Commit sugerido: `feat(server): expose opponent id in sync battle state view`.

### 14.1 App — capa de datos (puerto, errores, URL WS, adaptador api, stub local, tests)

**Archivos a crear/editar**

| Archivo | Acción |
|---|---|
| `App/src/data/errors.ts` | Ampliar `DataErrorCode` y `DataError` |
| `App/src/data/api/http-client.ts` | Conservar `serverCode` del JSON de error |
| `App/src/data/ports/sync-battles-repository.ts` | **Nuevo**: contrato exacto de §4.9 |
| `App/src/data/ports/index.ts` | `syncBattles: SyncBattlesRepository` + exportar tipos del puerto |
| `App/src/data/local/sync-battles-repository.ts` | **Nuevo** stub `NOT_SUPPORTED` |
| `App/src/data/local/index.ts` | Añadir `syncBattles: localSyncBattlesRepository` |
| `App/src/data/api/ws-url.ts` | **Nuevo**: `buildWsUrl(path, baseUrl?, location?)` |
| `App/src/data/api/sync-battles-repository.ts` | **Nuevo**: HTTP + WS |
| `App/src/data/api/index.ts` | Añadir `syncBattles: createApiSyncBattlesRepository(client)` |
| `App/src/data/index.test.ts` | Añadir `expect(repositories.syncBattles).toBeDefined()` en ambos modos |

**Paso 1 — errores (`errors.ts` + `http-client.ts`)**

- Añadir a `DataErrorCode`: `'OPPONENT_BUSY' | 'ALREADY_FOUGHT' | 'YOU_ARE_BUSY' | 'ROOM_EXPIRED' | 'NOT_YOUR_CHALLENGE' | 'NOT_SUPPORTED'`.
- En `DataError`: añadir `serverCode?: string` y constructor `constructor(code: DataErrorCode, message: string, serverCode?: string)` que asigne `this.serverCode = serverCode`.
- En `toHttpError` de `http-client.ts`: leer también `code` del JSON y pasarlo como tercer argumento: `new DataError(STATUS_CODES[response.status] ?? 'UNKNOWN', message, serverCode)`. **No cambiar** el mapeo por status (`409` sigue siendo `CONFLICT`, etc.) para no romper adaptadores/tests existentes.

**Paso 2 — URL del WebSocket (`ws-url.ts`)**

```ts
import { API_BASE_URL } from '../config'

export function buildWsUrl(path: string, baseUrl: string = API_BASE_URL, location: Location = window.location): string {
  if (baseUrl) return `${baseUrl.replace(/^http/, 'ws').replace(/\/+$/, '')}${path}`
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${location.host}${path}`
}
```

- `buildWsUrl('/battles/inbox/ws', 'https://x.test')` → `wss://x.test/battles/inbox/ws`; con `'http://127.0.0.1:8787'` → `ws://127.0.0.1:8787/...`; con `''` y `location = { protocol: 'https:', host: 'app.test' }` → `wss://app.test/...`.
- En prod `VITE_API_BASE_URL` es la URL del Worker (mismo origen que la SPA) → cookie `bs_session` viaja en el upgrade. En dev **no** funciona con Vite en otro puerto (trampa §12.7).

**Paso 3 — puerto**

- Copiar literalmente el bloque de interfaces de §4.9 en `App/src/data/ports/sync-battles-repository.ts` importando `Archetype` desde `../../monster/types`.
- `App/src/data/ports/index.ts`: añadir `import type { SyncBattlesRepository } ...`, campo `syncBattles` en `Repositories`, y reexportar los tipos públicos (`ChallengeInfo`, `ChallengeResolvedReason`, `ChallengeStatus`, `ChallengeResult`, `ChallengeState`, `RoomQuestionView`, `RoomAnswerView`, `RoomRoundResultView`, `StateRoundView`, `RoomFinalPlayerResultView`, `RoomFinalView`, `RoomStateView`, `InboxHandlers`, `RoomHandlers`, `RoomConnection`, `SyncBattlesRepository`).

**Paso 4 — stub local**

```ts
// App/src/data/local/sync-battles-repository.ts
import { DataError } from '../errors'
import type { SyncBattlesRepository } from '../ports'

function notSupportedError(): DataError {
  return new DataError('NOT_SUPPORTED', 'El combate síncrono solo está disponible en modo api')
}

function reject(): Promise<never> {
  return Promise.reject(notSupportedError())
}

export const localSyncBattlesRepository: SyncBattlesRepository = {
  challenge: () => reject(),
  getChallenge: () => reject(),
  accept: () => reject(),
  decline: () => reject(),
  cancel: () => reject(),
  finalize: () => reject(),
  connectInbox: () => { throw notSupportedError() },
  connectRoom: () => { throw notSupportedError() },
}
```

**Paso 5 — adaptador api (`sync-battles-repository.ts`)**

- HTTP con el `HttpClient` recibido: `challenge` → `POST /battles/challenges` body `{ opponentId }`; `getChallenge` → `GET /battles/challenges/${roomId}`; `accept` → `POST /battles/challenges/${roomId}/accept` (sin body); `decline` → `POST .../decline`; `cancel` → `POST .../cancel`; `finalize` → `POST /battles/rooms/${roomId}/finalize`. Codifica `roomId` con `encodeURIComponent`.
- Traducción de errores: envuelve cada llamada HTTP en `try/catch`; si `error instanceof DataError` y `error.serverCode` está en `['OPPONENT_BUSY','ALREADY_FOUGHT','YOU_ARE_BUSY','ROOM_EXPIRED','NOT_YOUR_CHALLENGE']`, lanza `new DataError(error.serverCode as DataErrorCode, error.message)`; si no, relanza el `DataError` original (`CONFLICT`, `NOT_FOUND`, `VALIDATION`, `NETWORK`, `UNKNOWN`...). Ayudante `toSyncError(error)` para no repetirlo.
- **WS — reglas comunes** (buzón y sala):
  - Crear `new WebSocket(buildWsUrl(path))` (la URL y las cookies son del navegador; no hay cabeceras custom).
  - `onopen`: `handlers.onOpen?.()`; arrancar `setInterval` de 25 s que haga `ws.send('ping')` mientras `readyState === WebSocket.OPEN`.
  - `onmessage`: intentar `JSON.parse(String(event.data))`; si falla (p. ej. `pong` de la auto-respuesta del DO), ignorar. Si `typeof data.serverNow === 'number'`, llamar `handlers.onServerNow?.(data.serverNow)` **antes** de despachar el evento. Despachar por `data.type`; ignorar tipos desconocidos.
  - `onclose`: parar el ping; si el cierre no lo pidió el cliente (`closedByClient === false`), llamar `handlers.onClose?.()`. `onerror`: no hacer nada (el navegador dispara `onclose` después).
  - `close()`: marcar `closedByClient = true`, parar el ping y `ws.close()` (así no se notifica `onClose` por un cierre propio). `connectInbox` devuelve `close`; `connectRoom` devuelve `{ sendAnswer, close }`.
  - **No reconectar** dentro del adaptador.
- **Eventos del buzón** (`/battles/inbox/ws`): `pending` → `onPending(data.challenges)`; `active` → `onActive(data.roomId)`; `challenge` → `onChallenge({ roomId: data.roomId, from: data.from, expiresAt: data.expiresAt })`; `challenge_resolved` → `onResolved(data.roomId, data.reason)`; `room_started` → `onRoomStarted(data.roomId)`.
- **Eventos de sala** (`/battles/rooms/:roomId/ws`):
  - `state` → construir `RoomStateView` con los campos de §4.9 (incluidos `finalized` y `serverNow`) y llamar `onState`.
  - `round_start` → `onRoundStart(data.round, data.question, data.deadlineAt, data.serverNow)`.
  - `answer_ack` → `onAnswerAck(data.round)`.
  - `round_result` → `onRoundResult({ round, your: data.your, opponent: data.opponent, winnerId, yourRoundWins, opponentRoundWins, serverNow })`.
  - `battle_final` → `onFinal(data.final, Boolean(data.finalized))`.
  - `error` → `onError(String(data.code ?? 'UNKNOWN'), String(data.message ?? 'Error'))`.
  - `sendAnswer(round, optionIndex)`: si `ws.readyState === WebSocket.OPEN`, `ws.send(JSON.stringify({ type: 'answer', round, optionIndex }))`; si no, no hacer nada (la página se encarga de la reconexión).
  - Mapear cada DTO a la vista del puerto en una función pequeña por mensaje (nada de `any` en componentes).

**Paso 6 — tests del lote 3.1**

- `App/src/data/api/ws-url.test.ts`: los tres casos del paso 2.
- `App/src/data/api/sync-battles-repository.test.ts`:
  - Mocks: `vi.stubGlobal('fetch', fetchMock)` para HTTP (como en `api-repositories.test.ts`, `jsonResponse` con `text()` y `json()`) y `vi.stubGlobal('WebSocket', FakeWebSocket)` para WS. `FakeWebSocket` guarda instancia, `readyState`, métodos `send`/`close` y permite disparar `onopen/onmessage/onclose` con un helper.
  - HTTP: `challenge` hace POST con body `{opponentId}` y `credentials: 'include'`; devuelve `{roomId, status:'pending', expiresAt}`; error 409 `{code:'OPPONENT_BUSY', message}` → `DataError` con `code === 'OPPONENT_BUSY'`; `YOU_ARE_BUSY`, `ALREADY_FOUGHT`; `cancel` con 410 `{code:'ROOM_EXPIRED'}` → `code === 'ROOM_EXPIRED'`; `accept/decline/finalize` usan las rutas y métodos indicados; `getChallenge` mapea el DTO.
  - WS buzón: al abrir llama `onOpen`; cada mensaje del servidor llama su handler y `onServerNow`; `pong`/texto plano/JSON desconocido no rompen; `close()` del cliente no llama `onClose`; cierre del servidor sí llama `onClose` una sola vez.
  - WS sala: mapea `state`, `round_start`, `answer_ack`, `round_result`, `battle_final` (`finalized` booleano), `error`; `sendAnswer` envía `{"type":"answer","round":1,"optionIndex":2}` solo con el socket abierto; `pong` ignorado.
- Actualizar `App/src/data/index.test.ts`.
- Comprobar: `cd App && npm test && npx tsc -p tsconfig.app.json --noEmit` (y `npm run lint`).

### 14.2 App — `SyncBattlesProvider`, `ChallengeModal` y banner de sala activa

**Archivos**

- `App/src/lib/SyncBattlesProvider.tsx` (contexto + conexión del buzón + render de `ChallengeModal` y `ActiveRoomBanner`).
- `App/src/components/ChallengeModal.tsx` (modal de reto entrante; puede vivir en el mismo archivo si se prefiere, pero exporta el componente).
- `App/src/components/ActiveRoomBanner.tsx` (banner «¡Combate iniciado! Entrar»).
- `App/src/lib/SyncBattlesProvider.test.tsx`.

**Contexto (API para el resto de la App)**

```ts
export type InboxEvent =
  | { type: 'pending'; challenges: ChallengeInfo[] }
  | { type: 'active'; roomId: string }
  | { type: 'challenge'; info: ChallengeInfo }
  | { type: 'challenge_resolved'; roomId: string; reason: ChallengeResolvedReason }
  | { type: 'room_started'; roomId: string }

export interface SyncBattlesContextValue {
  connected: boolean
  challenges: ChallengeInfo[]          // cola de retos entrantes, en orden de llegada
  activeRoomId: string | null          // sala activa pendiente de entrar (banner)
  clockOffset: number                  // serverNow - Date.now()
  acceptChallenge(roomId: string): Promise<void>
  declineChallenge(roomId: string): Promise<void>
  dismissChallenge(roomId: string): void
  dismissActiveRoom(): void
  subscribe(listener: (event: InboxEvent) => void): () => void
}
export function useSyncBattles(): SyncBattlesContextValue // lanza error si falta provider
```

**Cuándo se conecta**: `DATA_MODE === 'api' && !flagsLoading && isEnabled('syncBattles') && user !== null`. Si no se cumple, el efecto está inactivo: `connected=false`, `challenges=[]`, `activeRoomId=null`, y se cierra el socket previo. Dependencias del efecto: `[active, syncBattles, user?.id]` (usar `useRef` para `navigate` y listeners para no reconectar en cada render). Al desmontar o cambiar de usuario, cerrar el socket y limpiar timers.

**Conexión con reconexión** (boceto de referencia):

```ts
let disposed = false
let attempt = 0
let timer: number | undefined
let closeSocket: (() => void) | undefined
let isOpen = false

const connect = () => {
  if (disposed) return
  closeSocket = syncBattles.connectInbox({
    onOpen: () => { isOpen = true; setConnected(true) },
    onClose: () => {
      isOpen = false
      setConnected(false)
      if (disposed) return
      const delay = Math.min(5_000, 1_000 * 2 ** Math.min(attempt, 3)) // 1s, 2s, 4s, 5s…
      attempt += 1
      timer = window.setTimeout(connect, delay)
    },
    onServerNow: (serverNow) => setClockOffset(serverNow - Date.now()),
    onPending: (list) => {
      attempt = 0
      setChallenges(list.filter(c => !isExpired(c, clockOffsetRef.current)))
      notify({ type: 'pending', challenges: list })
    },
    onActive: (roomId) => { attempt = 0; setActiveRoomId(roomId); notify({ type: 'active', roomId }) },
    onChallenge: (info) => {
      attempt = 0
      setChallenges(prev => prev.some(c => c.roomId === info.roomId) ? prev : [...prev, info])
      notify({ type: 'challenge', info })
    },
    onResolved: (roomId, reason) => {
      setChallenges(prev => prev.filter(c => c.roomId !== roomId))
      if (reason !== 'accepted') setActiveRoomId(prev => (prev === roomId ? null : prev))
      notify({ type: 'challenge_resolved', roomId, reason })
    },
    onRoomStarted: (roomId) => { setActiveRoomId(roomId); notify({ type: 'room_started', roomId }) },
  })
}

const onVisibility = () => {
  if (document.visibilityState === 'visible' && !isOpen) {
    window.clearTimeout(timer)
    attempt = 0
    closeSocket?.()
    connect()
  }
}
connect()
document.addEventListener('visibilitychange', onVisibility)
return () => {
  disposed = true
  window.clearTimeout(timer)
  document.removeEventListener('visibilitychange', onVisibility)
  closeSocket?.()
}
```

- `clockOffsetRef` se actualiza a la vez que `setClockOffset`; `isExpired(info, offset)` = `new Date(info.expiresAt).getTime() <= Date.now() + offset`.
- `notify(event)`: recorre los listeners de `subscribe` (guardados en un `Set` con `useRef`) y los llama; además, el provider mantiene su propio estado (cola/banner).
- **`acceptChallenge(roomId)`**: `await syncBattles.accept(roomId)`; quita el reto de la cola; `navigate(`/battle/sync/${roomId}`, { replace: true })`. Si falla, **relanza** el `DataError` para que el modal muestre el mensaje. Si el error es `ROOM_EXPIRED`/`NOT_FOUND`, quita el reto de la cola antes de relanzar.
- **`declineChallenge(roomId)`**: quita el reto de la cola de inmediato (optimista) y llama `syncBattles.decline(roomId).catch(() => {})`; no lanza.
- **`dismissChallenge(roomId)`**: solo quita de la cola (para caducidad local a los 90 s; **no** llama al servidor: el reto se marca `expired` cuando el retador pulsa cancelar o en la expiración perezosa).
- **`dismissActiveRoom()`**: `setActiveRoomId(null)`.
- Al recibir `pending` se **reemplaza** la cola (el servidor es la fuente de verdad al conectar); al recibir `challenge` se añade al final si no está ya.

**Render del provider** (dentro del provider, después de `{children}`):

- `<ChallengeModal />` y `<ActiveRoomBanner />` (usan el contexto y `useLocation`/`useNavigate`, por eso el provider debe estar dentro de `BrowserRouter`).
- `ChallengeModal`: si `challenges.length === 0` o `location.pathname.startsWith('/battle/sync/')` → `null`. Si no, muestra `challenges[0]`:
  - Texto: `⚔️ {from.name} te reta a un combate`; cuenta atrás `00:SS` calculada con `expiresAt - (Date.now() + clockOffset)` (re-render cada 250 ms con `setInterval`; limpiar al desmontar). Si vence: `dismissChallenge(roomId)`.
  - Botones: `Aceptar` (`snes-button has-rose-color`) y `Rechazar` (`snes-button has-ocean-color`), ambos `min-h-[44px]`, deshabilitados mientras `submitting`. `Aceptar` → `await acceptChallenge(roomId)`; `catch` muestra inline: `ROOM_EXPIRED`/`NOT_FOUND` → «El reto ha caducado», `OPPONENT_BUSY` → «Ya tienes un combate o reto activo», resto → «No se pudo aceptar el reto». `Rechazar` → `void declineChallenge(roomId)`.
  - Cuando cambia `challenges[0]?.roomId`, resetear `submitting`/`error` (así se muestran los retos en cola uno a uno).
  - Accesibilidad: `role="dialog" aria-modal="true" aria-label="Reto de combate"`; overlay `fixed inset-0 z-[110] bg-black/80 flex items-center justify-center p-4`; panel `w-full max-w-sm` con clases existentes (`pixel-panel` o `snes-blockquote is-selected`). Sin colores nuevos.
- `ActiveRoomBanner`: si `!activeRoomId` o `location.pathname === `/battle/sync/${activeRoomId}`` o `location.pathname.startsWith('/battle/sync/')` → `null`. Si no: panel fijo (p. ej. `fixed top-4 left-1/2 -translate-x-1/2 z-[90] w-[calc(100%-2rem)] max-w-sm`) con «¡Combate iniciado!» y botón `Entrar` → `dismissActiveRoom(); navigate(`/battle/sync/${activeRoomId}`)`, más botón `✕` (`aria-label="Cerrar aviso"`) para descartar. Estilo basado en `ContactNoticeToast.tsx` (mismas clases y `min-h-[44px]`).

**Tests (`SyncBattlesProvider.test.tsx`)**

- Mockear `../data/config` con `{ DATA_MODE: 'api', API_BASE_URL: '' }` (si no, en Vitest `DATA_MODE` es `local` y el provider no conecta). Mockear `../auth/AuthProvider` (`useAuth` → user fijo), `./FeatureFlagsProvider` (`useFeatureFlags` → `{ loading: false, isEnabled: () => true }`), `../data/DataProvider` (`useRepositories` → `{ syncBattles: fakeRepo }`). Envolver en `MemoryRouter` con un componente que muestre `location.pathname` y un botón para leer/aplicar el contexto.
- `fakeRepo.connectInbox` guarda los `handlers` recibidos y devuelve un `close` mock.
- Casos: conecta y muestra modal al recibir `onChallenge`; `onPending` con 2 retos muestra el primero y al rechazar pasa al siguiente; `onResolved` quita el modal; `acceptChallenge` llama a `accept(roomId)` y navega a `/battle/sync/room-1`; error de accept se propaga y el modal muestra el mensaje; `onActive`/`onRoomStarted` muestran banner y `Entrar` navega; `onClose` dispara reconexión con `vi.useFakeTimers()` (llamar `vi.advanceTimersByTime(1000)` y comprobar que `connectInbox` se llama otra vez); al desmontar se llama `close`; con flag apagado o `user=null` no llama a `connectInbox`.

### 14.3 App — `UserCardPage`: regla del botón «Combatir» y errores inline

**Regla única (§3.1), en este orden**

- `payloadFromState`: ya existe (`location.state.payload.type === 'person'`).
- `showCombat = Boolean(payloadFromState) && !connected && !alreadyFought && targetId !== user?.id`.
- Añadir estado `relationshipLoaded` (empieza `false`; pasa a `true` cuando terminen `contacts.isContact` y `battles.hasFought`, en `finally`/ambos `.then`/`.catch`). Mientras `!relationshipLoaded`, no renderizar los botones de acción (evita el flash de «Combatir» en contactos escaneados).
- **Nunca** mostrar «Combatir» si `connected || alreadyFought` (ni accediendo por URL, ni tras añadir contacto, ni tras combatir). «Añadir contacto» solo si `!connected`.
- Bloque de acciones:
  - Si `connected && alreadyFought` → texto actual «✅ Ya es tu contacto · ⚔️ Ya combatiste».
  - Si `connected && !alreadyFought` → texto «✅ Ya es tu contacto» (sin botones; en este estado no hay «Combatir»).
  - Si `!connected` → botones: «Combatir» solo si `showCombat`; «Añadir contacto» siempre. Rejilla: `grid-cols-1 min-[360px]:grid-cols-2` si `showCombat`, si no `grid-cols-1`.
- **`handleCombat`**:

```ts
const syncEnabled = DATA_MODE === 'api' && isEnabled('syncBattles') // useFeatureFlags()

async function handleCombat() {
  if (!user || !targetId) return
  if (!syncEnabled) {
    navigate(`/battle/${targetId}`, { state: { name: targetName, email: targetEmail, archetype: targetArchetype } })
    return
  }
  setChallenging(true)
  setChallengeError(null)
  try {
    const result = await syncBattles.challenge(targetId)
    if (result.status === 'active') {
      navigate(`/battle/sync/${result.roomId}`, { replace: true })
    } else {
      navigate(`/battle/waiting/${result.roomId}`, {
        state: {
          opponentId: targetId,
          opponentName: targetName,
          opponentEmail: targetEmail,
          opponentArchetype: targetArchetype,
          expiresAt: result.expiresAt,
        },
      })
    }
  } catch (error) {
    const code = error instanceof DataError ? error.code : 'UNKNOWN'
    if (code === 'OPPONENT_BUSY') setChallengeError(`No es posible retar a ${targetName}`)
    else if (code === 'ALREADY_FOUGHT') setChallengeError(`Ya has combatido con ${targetName}`)
    else if (code === 'YOU_ARE_BUSY') setChallengeError('Resuelve tu reto o combate pendiente')
    else if (code === 'NOT_FOUND') setChallengeError('No se pudo encontrar a este participante')
    else if (code === 'VALIDATION') setChallengeError('No puedes retarte a ti mismo')
    else setChallengeError('No se pudo iniciar el reto. Inténtalo de nuevo.')
  } finally {
    setChallenging(false)
  }
}
```

- El botón «Combatir» se deshabilita con `challenging` y muestra «Retando…» mientras tanto. El error inline (`challengeError`) se pinta debajo de los botones con `text-secondary text-[11px] text-center` y `role="alert"`.
- `handleConnect` existente se mantiene; al completar, `setConnected(true)` oculta «Añadir contacto» y «Combatir» (por `showCombat`).
- Imports nuevos: `DATA_MODE` de `../data/config`, `DataError` de `../data/errors`, `useFeatureFlags` de `../lib/FeatureFlagsProvider`; `const { syncBattles } = useRepositories()`.

**Tests (`App/src/pages/UserCardPage.test.tsx`)**

- Mockear `../data/config` con `{ DATA_MODE: 'api', API_BASE_URL: '' }` para los casos síncronos; para el caso local usar otro archivo o `vi.doMock`/`vi.resetModules`, o extraer la condición a una función pura exportada (`shouldUseSyncBattles(mode, enabled)`) y testearla aparte. Recomendado: función pura `appShouldUseSyncBattles` en el propio archivo exportada para test, y en el test de página mockear config según haga falta.
- Mockear `useAuth` (user + `getUserById`), `useMetrics` (`addMetricsReward`), `useFeatureFlags` (`isEnabled` configurable), `useRepositories` (`contacts.isContact`, `battles.hasFought`, `battles.list`, `achievements.listUnlocked`, `metrics.get`, `syncBattles.challenge`). Mockear `../monster/generator` (`generateMonster: async () => ({ params: {...} })`) si `crypto.subtle` da problemas en jsdom.
- Render con `MemoryRouter initialEntries={[{ pathname: '/user/u2', state: { payload: personPayload } }]}` y `<Routes>` con `/user/:id`, `/battle/:id`, `/battle/waiting/:roomId`, `/battle/sync/:roomId` mostrando un texto identificable.
- Casos: (1) escaneado no contacto, flag apagado → «Combatir» visible, click navega a `/battle/u2` y no llama a `challenge`; (2) flag activo + api → `challenge('u2')` con `status:'pending'` navega a `/battle/waiting/room-1` con state; (3) `status:'active'` navega directo a `/battle/sync/room-1`; (4) `OPPONENT_BUSY` muestra «No es posible retar a Nombre» y no navega; (5) `ALREADY_FOUGHT` muestra su mensaje; (6) contacto escaneado → sin «Combatir» (y sin «Añadir contacto»); (7) por URL sin payload → sin «Combatir», con «Añadir contacto»; (8) tras pulsar «Añadir contacto» → desaparece «Combatir»; (9) ya combatido escaneado → sin «Combatir».
- Comprobar: `cd App && npm test`.

### 14.4 App — `ChallengeWaitingPage` (`/battle/waiting/:roomId`)

**Archivo**: `App/src/pages/ChallengeWaitingPage.tsx` (+ `ChallengeWaitingPage.test.tsx`).

- Usa `useParams<{ roomId: string }>()`, `useLocation()` (`state` opcional con `opponentName`, `opponentEmail`, `opponentArchetype`, `expiresAt`), `useNavigate()`, `useSyncBattles()` (`subscribe`, `clockOffset`), `useRepositories().syncBattles`.
- **Al montar**:
  - Suscribirse a `subscribe` en un `useEffect` (limpiar al desmontar). Guardar en refs los últimos eventos por si llegan antes de montar el estado.
  - Si `location.state.expiresAt` existe, usarlo como `expiresAt` inicial. Si no, llamar **una sola vez** a `syncBattles.getChallenge(roomId)` (no es polling): `pending` → fijar `expiresAt`; `active` → `navigate(`/battle/sync/${roomId}`, { replace: true })`; cualquier otro estado (`finished/declined/expired/cancelled`) → fase `expired` («Sin respuesta»); `NOT_FOUND`/`ROOM_EXPIRED` → fase `expired`; error de red → seguir mostrando «Esperando respuesta…» sin cuenta atrás (los eventos del buzón pueden resolverlo).
- **Fases UI**: `waiting` | `declined` | `expired`.
  - `waiting`: monstruo del retado si hay `opponentEmail` (mismo patrón que `UserCardPage`: `MonsterFrame` + `MonsterCard` + `generateMonster(opponentEmail)`, fallback `MonsterSkeleton`), nombre, `Spinner`, texto «Esperando a que {opponentName} acepte…», cuenta atrás `00:SS` hasta `expiresAt` (con `clockOffset`: `remaining = expiresAt - (Date.now() + clockOffset)`; re-render cada 250 ms), botón **Cancelar reto** (`snes-button has-ocean-color min-h-[44px]`).
  - `declined`: «{opponentName} ha rechazado el combate» + botón «Volver» → `navigate('/', { replace: true })`.
  - `expired`: «Sin respuesta» + botón «Volver».
- **Eventos del buzón** (en la suscripción): `pending` con el `roomId` → actualizar `expiresAt` si viene; `active` con el `roomId` o `room_started` con el `roomId` o `challenge_resolved` con `reason === 'accepted'` → `navigate(`/battle/sync/${roomId}`, { replace: true })`; `challenge_resolved` con `declined` → fase `declined`; con `cancelled` o `expired` → fase `expired`. Ignorar eventos de otras salas.
- **Cuenta atrás a 0** estando en `waiting`: pasar a `expired` y llamar `syncBattles.cancel(roomId).catch(() => {})` **una sola vez** (guardar ref `cancelRequested`; el servidor devolverá 410 si ya venció, se ignora). No llamar a `decline` (no debe contarse como rechazo).
- **Botón Cancelar reto**: `setCancelling(true)`; `await syncBattles.cancel(roomId).catch(() => {})`; `navigate('/', { replace: true })`.
- **Sin Layout**, pantalla completa (`min-h-screen bg-background ...`), estilos existentes (`page-header`, `snes-button has-*`), responsive 375 px.
- **Tests (`ChallengeWaitingPage.test.tsx`)**: mockear `useSyncBattles` (controlar `subscribe` y `clockOffset: 0`), `useRepositories` (`syncBattles.cancel`, `getChallenge`), `useAuth`/monster generator si hace falta; `MemoryRouter initialEntries=[{ pathname: '/battle/waiting/room-1', state: { opponentName: 'Bea', expiresAt: <futuro> } }]`. Casos: muestra nombre y cuenta atrás; `room_started`/`active` aceptado navega a `/battle/sync/room-1`; `challenge_resolved declined` muestra rechazo; `cancelled`/`expired` muestra «Sin respuesta»; con `vi.useFakeTimers()` avanzar hasta el vencimiento llama `cancel('room-1')` una vez y muestra «Sin respuesta»; botón Cancelar llama `cancel` y navega a `/`; sin `expiresAt` llama `getChallenge` una vez (pending fija expiresAt; active navega).
- Comprobar: `npm test`.

### 14.5 App — `SyncBattlePage` (`/battle/sync/:roomId`)

**Archivo**: `App/src/pages/SyncBattlePage.tsx` (+ `SyncBattlePage.test.tsx`). No usa `Layout`; ocupa toda la pantalla. Reutilizar estilos de `BattlePage.tsx` (copiar el bloque `VersusHeader` adaptado con props: params propios, nombre/arquetipo del rival; **no** tocar `BattlePage.tsx**).

**Estado y hooks**

- `useParams<{ roomId: string }>()`, `useNavigate()`, `useAuth()` (`user`, `getUserById`), `useRepositories()` (`syncBattles`), `useMetrics()` (`refreshMetrics`), `useState`/`useRef`/`useEffect`.
- Estados: `connection: 'connecting' | 'open' | 'error'`; `view: RoomStateView | null`; `phase: 'waiting' | 'question' | 'result' | 'final' | 'cancelled'`; `question: RoomQuestionView | null`; `deadlineAt: number | null`; `round: number`; `timeLeft: number`; `selectedOption: number | null`; `locked: boolean`; `result: RoomRoundResultView | null`; `lastQuestion: RoomQuestionView | null`; `resultFromState: boolean` (cuando el resultado se reconstruye desde `state` sin `optionIndex`); `final: RoomFinalView | null`; `finalized: boolean`; `finalizeFailed: boolean`; `playerParams`/`opponentParams: MonsterParams | null`; `opponentFetchId`.
- Refs: `offsetRef` (serverNow - Date.now()), `disposedRef`, `finalRef`, `refreshedRef`, `roundRef`, `deadlineRef`, `phaseRef` (para callbacks estables), `connectionRef`.

**Reloj**

```ts
const onServerNow = (serverNow: number) => { offsetRef.current = serverNow - Date.now() }
const remainingNow = () => (deadlineRef.current === null ? 0 : Math.max(0, deadlineRef.current - (Date.now() + offsetRef.current)))
```

- Timer `setInterval(..., 100)` mientras `phase === 'question' && deadlineAt !== null`: `setTimeLeft(remainingNow())`; si llega a 0 **no enviar nada**; mantener botones deshabilitados (`timeLeft <= 0`). Limpiar intervalo al salir de `question`/desmontar.
- `secondsLabel = String(Math.max(0, Math.ceil(timeLeft / 1000))).padStart(2, '0')`.

**Conexión WS con reconexión** (boceto):

```ts
useEffect(() => {
  if (!user) return
  let disposed = false
  let attempt = 0
  let retryTimer: number | undefined
  let conn: RoomConnection | undefined
  let gotMessage = false

  const onClose = () => {
    if (disposed || finalRef.current || phaseRef.current === 'cancelled') return
    setConnection('connecting')
    attempt += 1
    if (attempt > 3) { setConnection('error'); return }
    retryTimer = window.setTimeout(connect, 1_000 * attempt)
  }

  const connect = () => {
    if (disposed) return
    conn = syncBattles.connectRoom(roomId, {
      onOpen: () => setConnection('open'),
      onClose,
      onServerNow,
      onState: (state) => { gotMessage = true; if (gotMessage) attempt = 0; handleState(state) },
      onRoundStart: (round, question, deadlineAt, serverNow) => {
        gotMessage = true; attempt = 0
        offsetRef.current = serverNow - Date.now()
        setRound(round); setQuestion(question); setLastQuestion(question)
        setDeadlineAt(deadlineAt); deadlineRef.current = deadlineAt
        setSelectedOption(null); setLocked(false); setResult(null); setResultFromState(false)
        setPhase('question')
      },
      onAnswerAck: () => {},
      onRoundResult: (r) => {
        offsetRef.current = r.serverNow - Date.now()
        setResult(r); setSelectedOption(r.your.optionIndex); setPhase('result')
      },
      onFinal: (final, isFinalized) => {
        finalRef.current = true
        setFinal(final); setFinalized(isFinalized); setPhase('final')
        if (!isFinalized) void syncBattles.finalize(roomId).catch(() => {})
        if (isFinalized && !refreshedRef.current) { refreshedRef.current = true; void refreshMetrics() }
      },
      onError: (code, message) => {
        if (code === 'FINALIZE_FAILED') setFinalizeFailed(true)
        else if (code === 'INVALID_ANSWER') setLocked(true)
        else setConnection('error')
      },
    })
  }
  connect()
  return () => { disposed = true; window.clearTimeout(retryTimer); conn?.close() }
}, [roomId, syncBattles, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps
```

- `handleState(state)` (importante para reconexión/snapshot):
  - `offsetRef.current = state.serverNow - Date.now()`; `setView(state)`; `if (state.final) setFinal(state.final)`.
  - `waiting` → `setPhase('waiting')`.
  - `question` con `state.question` y `state.deadlineAt !== undefined` → fijar `round`, `question`, `lastQuestion`, `deadlineAt`, `timeLeft` inicial; `setSelectedOption(null); setLocked(false); setResult(null); setPhase('question')`.
  - `revealing` → si `state.rounds[state.roundIndex]` existe, construir un `RoomRoundResultView` aproximado (`your: { correct: r.yourCorrect, optionIndex: null, timeMs: r.yourTimeMs }`, `opponent: { correct: r.opponentCorrect, timeMs: r.opponentTimeMs }`, `winnerId: r.winnerId`, marcador acumulado calculado de `state.rounds`) y `setResult(...)`, `setResultFromState(true)`, `setSelectedOption(null)`, `setPhase('result')`; si no, `waiting`.
  - `finished` → `setFinal(state.final ?? null)`, `setFinalized(state.finalized)`, `setPhase('final')`; si `state.final` y `!state.finalized` y no se ha empujado aún (`nudgeSent` ref) → `nudgeSent.current = true; void syncBattles.finalize(roomId).catch(() => {})`; si `state.finalized && !refreshedRef.current` → `refreshedRef.current = true; void refreshMetrics()`.
  - `cancelled` → `phaseRef.current = 'cancelled'; setPhase('cancelled')`.
- **Respuesta**: `handleAnswer(i)`: solo si `phase === 'question' && !locked && selectedOption === null && timeLeft > 0 && question && !result`; `setSelectedOption(i); setLocked(true); connRef.current?.sendAnswer(roundRef.current, i)`. Guardar `conn` en `connRef` para que `handleAnswer` use la conexión vigente tras reconectar.
- **Marcador de rondas**: usar `result?.yourRoundWins/opponentRoundWins` si existe; si no, calcular desde `view.rounds` (`r.winnerId === user.id` → tú; `r.winnerId !== null` → rival). Pintar 3 puntos como en `BattlePage` (colores `#F5F340`/`#E20074`/`#3B486E` existentes).
- **Monstruos**: `useEffect` con `user.email` → `generateMonster` → `playerParams`. Cuando `view?.opponent.id` cambie (guardar en ref para no repetir), `getUserById(view.opponent.id)` → si tiene `email`, `generateMonster(email)` → `opponentParams`; si falla, dejar `null` y mostrar `MonsterSkeleton`/nombre. `VersusHeader` local con nombres y `MonsterCard`/`MonsterSkeleton`.

**Render por fase**

- `connection === 'error'` (antes que el resto): pantalla de error genérica «No se pudo conectar con el combate» + botón `Volver` → `navigate('/')`. También si `getUser` no existe (no hay sesión, aunque `ProtectedRoute` lo cubre).
- `phase === 'waiting'` o `connection === 'connecting'` sin `view`: cabecera `⚔️ COMBATE ⚔️`, `VersusHeader` compacto, `Spinner` y «Esperando a que {nombre del rival} se conecte…» (nombre de `view?.opponent.name` o «el rival»).
- `phase === 'question'`: cabecera, `VersusHeader compact`, marcador, `secondsLabel`, «Ronda {round+1}/3 · Tu pregunta», panel con `question.text`, botones de opciones (`snes-blockquote p-3 ...`, `disabled={locked || selectedOption !== null || timeLeft <= 0}`; al pulsar `handleAnswer(i)`). Sin feedback de colores hasta `round_result` (el servidor aún no lo ha revelado).
- `phase === 'result'`: si `result` existe: icono `🏆/💀/🤝` según `winnerId === user.id`, `=== null` o rival; título «¡Ronda ganada!»/«Ronda perdida»/«Empate»; `lastQuestion` con opciones: si `!resultFromState && selectedOption !== null`, marcar `answer-correct` en la opción elegida si `result.your.correct`, o `answer-wrong` si no (marcas `✓`/`✗`); si `resultFromState` o `optionIndex === null` no marcar opciones (no se conoce la elegida/correcta); resumen «Tú: ✓/✗ (Xs) · Rival: ✓/✗ (Xs)»; si `result.your.correct` y `lastQuestion` → «+1 Expertise {nombre arquetipo}»; texto «Siguiente ronda…» (no hay botón: el servidor envía `round_start` o `state` tras 1,5 s).
- `phase === 'final'`: overlay/pantalla tipo `BattlePage` final (icono, `¡VICTORIA!`/`DERROTA`/`EMPATE`, aciertos propios y del rival, desglose de `expertiseCredits` agrupado por arquetipo (`+N {nombre}` o icono+abreviatura) y `+{auraReward} Aura Tech`). `own = final.roundsForBattles.find(r => r.playerId === user.id)`; si no aparece, primer elemento. `outcome = own?.outcome ?? 'draw'`. Si `!finalized` mostrar «Guardando resultado…» con `Spinner` pequeño; si `finalizeFailed` mostrar aviso «No se pudo guardar el resultado; se reintentará» (no bloquear el botón). Botón «Volver a Inicio» → `navigate('/')`. Para `final` recibido por `state` sin `finalized`, mismo comportamiento: si `state.final` y no finalized, llamar `finalize(roomId)` una vez (guardar ref `nudgeSent`).
- `phase === 'cancelled'`: «El combate se ha cancelado» + botón Volver.
- Colores: reutilizar `text-accent`, `text-secondary`, `text-tech`, `text-white`, `bg-background`, `bg-surface`, `#F5F340`/`#E20074`/`#3B486E` ya presentes en `BattlePage.tsx`. Nada de clases nuevas en `index.css`.

**Tests (`SyncBattlePage.test.tsx`)**

- Mockear `useAuth` (user con id `me`), `useMetrics` (`refreshMetrics`), `useRepositories` (`syncBattles.connectRoom` que captura handlers y devuelve `{ sendAnswer, close }`, `finalize` mock), `getUserById` mock; `generateMonster` mock si hace falta. Envolver en `MemoryRouter initialEntries=['/battle/sync/room-1']` con ruta `/battle/sync/:roomId`.
- Casos: (1) `onRoundStart` muestra pregunta, opciones y «Ronda 1/3»; click en opción llama `sendAnswer(0, 2)` una vez y deshabilita el resto; (2) `onRoundResult` muestra resultado, marca la opción elegida en verde si `your.correct` y en rojo si no, y no marca ninguna si `optionIndex: null`; (3) segundo `onRoundStart` avanza a ronda 2; (4) `onFinal(final, false)` muestra resultado, llama `finalize('room-1')` una vez y «Guardando resultado…»; después `onFinal(final, true)` oculta el aviso y llama `refreshMetrics` **una sola vez** (aunque llegue dos veces); (5) `onState` con `status:'question'` restaura la pregunta y el tiempo restante usando `deadlineAt - (Date.now() + (serverNow - Date.now()))` (usar `vi.useFakeTimers()` y `vi.setSystemTime`); (6) `onState` con `status:'finished'` y `final` muestra la final; (7) `onState` `cancelled` muestra cancelado; (8) `onError('FINALIZE_FAILED', ...)` muestra aviso; (9) `onClose` del servidor programa reconexión (fake timers → `connectRoom` llamado 2 veces); más de 3 cierres seguidos muestra error; (10) desmontar llama `close`.
- Comprobar: `npm test`.

### 14.6 App — wiring en `App.tsx` y rutas

1. En `App.tsx`:
   - Importar `SyncBattlesProvider` (`./lib/SyncBattlesProvider`).
   - Lazy imports: `ChallengeWaitingPage` y `SyncBattlePage`.
   - Envolver el contenido dentro de `MetricsProvider` con `<SyncBattlesProvider>` (orden final: `DataProvider → FeatureFlagsProvider → AuthProvider → MetricsProvider → SyncBattlesProvider → Suspense/Routes`). El provider usa `useNavigate`/`useLocation` → ya está dentro de `BrowserRouter`.
   - Añadir rutas **protegidas, sin Layout**:
     ```tsx
     <Route path="/battle/waiting/:roomId" element={
       <ProtectedRoute>
         <SyncBattlesGuard><ChallengeWaitingPage /></SyncBattlesGuard>
       </ProtectedRoute>
     } />
     <Route path="/battle/sync/:roomId" element={
       <ProtectedRoute>
         <SyncBattlesGuard><SyncBattlePage /></SyncBattlesGuard>
       </ProtectedRoute>
     } />
     ```
     Donde `SyncBattlesGuard` (componente pequeño en `App.tsx` o `components/FeatureFlagRoute.tsx` ampliado): si `DATA_MODE !== 'api'` → `<Navigate to="/" replace />`; si `DATA_MODE === 'api'` → `<FeatureFlagRoute flag="syncBattles">{children}</FeatureFlagRoute>`. (No mostrar estas rutas en modo local aunque el flag local esté activado.) Alternativa: crear `components/SyncBattlesRoute.tsx` para testearlo; cualquiera vale, pero que quede explícito.
   - La ruta `/battle/:id` (simulada) no cambia.
2. Comprobar: `cd App && npm run lint && npx tsc -p tsconfig.app.json --noEmit && npx tsc -p tsconfig.e2e.json --noEmit && npm test`.

### 14.7 E2E — ajustes por la regla del botón

Con `syncBattles` apagado y modo `local`, el resto del flujo no cambia. Los únicos fallos esperables son aserciones que contaban con «Combatir» después de añadir contacto o entrando por URL sin payload:

1. `App/e2e/pw-participant.spec.ts`:
   - Línea ~454 (test U2 #2 + #6, tras `Añadir contacto` con payload escaneado): cambiar `expect(.../Combatir/).toBeVisible()` por `toHaveCount(0)` (la regla nueva oculta «Combatir» al ser contacto).
   - Líneas ~626 y ~645 (test 12 #8, tras `Añadir contacto`): igualmente `toHaveCount(0)`.
   - El combate siguiente del test U2 #2 navega directo a `/battle/grace` (no depende del botón) y sigue funcionando.
2. `App/e2e/journey.spec.ts` (recorrido de capturas):
   - Línea ~651: `spaNavigate(page, '/user/e2e-user-004')` debe pasar payload de persona para simular escaneo: `spaNavigate(page, '/user/e2e-user-004', { payload: { type: 'person', userId: 'e2e-user-004', name: 'Edsger PM', email: 'edsger@bilbostack.test', archetype: 'product' } })`. Así la captura `15-jugador-sin-conectar` muestra «Añadir contacto» y «Combatir».
   - Tras pulsar «Añadir contacto», «Combatir» ya no está: quitar la aserción `toBeVisible()` (línea ~665) y la pulsación de «Combatir» (línea ~675) en esa ficha. La captura `16-contacto-conectado` sigue siendo válida (se verá el texto de confirmación «✅ Ya es tu contacto»). Para continuar el recorrido de combate, navegar a otro usuario no contacto con payload (p. ej. `SEED_PEOPLE.alanKay`: `spaNavigate(page, '/user/e2e-user-007', { payload: { type: 'person', userId: 'e2e-user-007', name: 'Alan Kay', email: 'alan-k@bilbostack.test', archetype: 'multiclass' } })`, esperar heading y pulsa «Combatir») antes de la captura `17-combate-intro`; el resto del combate (18+) no cambia. Ajustar si hace falta la descripción de `14-jugador-encontrado` para no prometer «acción de combate» en un contacto (es un contacto ya conectado, sin botón).
3. `pw-battle.spec.ts`, `pw-public.spec.ts`, specs visuales/`visual`: no deberían cambiar (ya navegan con payload o no buscan Combatir); ejecutarlos para confirmar.
4. Comprobar: `cd App && npm run e2e -- --project=iphone-14` (suite funcional en iPhone 14; los 6 perfiles completos si el tiempo lo permite) y `npm run e2e:journey` (las capturas de `documentacion/app-full-journey/` son artefactos gitignored; no commitearlas).
5. Recordatorio: las pruebas E2E usan el adaptador `local` y no levantan `wrangler dev`; el flujo síncrono real se valida con Tests Vitest + smoke de servidor (§14.9) + dos dispositivos.

### 14.8 Cierre del lote 3

- [x] `npm run lint` sin errores nuevos.
- [x] `npx tsc -p tsconfig.app.json --noEmit` y `npx tsc -p tsconfig.e2e.json --noEmit` OK.
- [x] `npm test` en verde (nuevos tests de `ws-url`, adaptador, provider, `UserCardPage`, `ChallengeWaitingPage`, `SyncBattlePage`).
- [x] `npm run e2e -- --project=iphone-14` y `npm run e2e:journey` en verde.
- [x] `cd server && deno task check && deno task test` en verde.
- [x] No existe `localStorage` fuera de `src/data/local/` ni `fetch`/`WebSocket` fuera de `src/data/api/` (comprobar con búsqueda rápida).
- [x] Con flag apagado y en modo local todo el flujo antiguo sigue igual.
- [ ] Commits sugeridos (sin push): `feat(server): expose opponent id in sync battle state view`, `feat(app): sync battle data layer`, `feat(app): challenge inbox modal and banner`, `feat(app): sync battle waiting and room pages`, `test(e2e): align combat button rule`.

### 14.9 Lote 4 — runbook de verificación, deploy y cierre (solo con autorización explícita)

> **Requisitos previos:** lote 3 commiteado y verde; árbol limpio; rama `backend-w-deno-deploy-neon`; `server/.env` con `DATABASE_URL` de Neon prod y `wrangler` logueado. **No** ejecutar `reset-all-users` sin petición expresa (borra datos de todos). Anotar el SHA del último commit y la versión anterior del Worker (`1c63d10b`) por si hay que volver atrás.

**14.9.1 Pre-flight local**

1. `cd App`: `npm run lint`, `npx tsc -p tsconfig.app.json --noEmit`, `npx tsc -p tsconfig.e2e.json --noEmit`, `npm test`.
2. `cd server`: `deno task check`, `deno task test`, `deno task test:integration` (78+ passed; si la BD ya tiene la migración `010`, es no-op).
3. Confirmar en BD que `syncBattles` está en `false` y que no hay usuarios de prueba residuales (`smoke-a-*@example.com`); si los hay: `cd server && deno task purge-test-users --yes`.

**14.9.2 Migración Neon y deploy del Worker**

1. `cd server && deno task db:migrate` (aplica `010_sync_battles.sql` si no estaba; es idempotente y aditiva: flag, tabla `battle_rooms`, columna `battles.sync_room_id` e índices).
2. Build del frontend apuntando a prod (PowerShell):
   ```powershell
   cd App
   $env:VITE_DATA_MODE='api'
   $env:VITE_API_BASE_URL='https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev'
   npm run build
   ```
3. `cd server && npx wrangler deploy` — **desde `server/`** (nunca desde la raíz: hay otro `wrangler.jsonc` que desplegaría el Worker equivocado). En la salida comprobar: nombre `bilbostack-2027-inetum-monsters`, migración de Durable Objects `v1` (`BattleRoom`, `UserInbox`) aplicada y `App/dist` subido.
4. Verificación HTTP básica:
   - `GET https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev/health` → 200.
   - `GET .../feature-flags` → incluye `syncBattles: false` (16 flags) y los `results*`/`inventory`/`missions` como estaban.
   - La SPA sirve el bundle nuevo (el hash de `App/dist/index.html` coincide con el `GET /`).
   - `/battles/inbox/ws` sin sesión → 401 (y con flag apagado → 404 si se prueba autenticado).

**14.9.3 Smoke real de dos WebSockets contra prod**

```powershell
cd server
deno run --allow-net --allow-env --allow-read --env-file=.env scripts/sync-smoke.ts https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev
```

- **Qué hace:** lee el flag actual, lo pone a `true` temporalmente, registra dos usuarios `smoke-a-*`/`smoke-b-*`, abre dos buzones WS, crea reto, comprueba aviso por WS, acepta, juega 3 rondas por WS, espera `battle_final` finalizado y verifica en Neon sala `finished`, 2 filas en `battles` y 2 contactos espejo. En `finally` borra los usuarios `smoke-*` y **restaura el flag original**.
- **Esperado:** última línea `Smoke OK: sala finished, 2 battles, 2 contactos` y exit code 0. Si falla, revisar logs del script con `$env:SMOKE_DEBUG='1'` y logs del Worker en el dashboard; si el proceso muere antes del `finally`, comprobar que `syncBattles` quedó en `false` (en `/admin/flags`) y ejecutar `deno task purge-test-users --yes`.
- Opcional (coste): en el dashboard de Cloudflare → Workers & Pages → Durable Objects → `BattleRoom`/`UserInbox`, revisar peticiones/duración tras el smoke y comparar con §7.

**14.9.4 Regresión API contra prod (opcional pero recomendada)**

- Ritual documentado en `server/README.md`: `cd App; $env:INTEGRATION_API_URL='https://bilbostack-2027-inetum-monsters.powered-by-inetum.workers.dev'; npx vitest run src/data/api/api-repositories.integration.test.ts`; si falla por rol admin, registrar `integ-admin@example.com` y `cd server && deno task promote-admin integ-admin@example.com` y repetir; al terminar `cd server && deno task purge-test-users --yes`. No debe quedar ningún `integ-*`/`@example.com` en BD.

**14.9.5 Validación manual con dos dispositivos y activación del flag**

1. En `/admin/flags` activar «Combates síncronos» (`syncBattles`).
2. Con dos móviles/navegadores (uno puede ser incógnito) y dos cuentas `@example.com` (para poder purgarlas después):
   - A escanea el QR de persona de B (pantalla `/qr` de B) → ficha con «Añadir contacto» y «Combatir».
   - A pulsa «Combatir» → `/battle/waiting/:roomId` con cuenta atrás; B (app abierta) ve el modal «⚔️ A te reta a un combate»; Aceptar → ambos entran a `/battle/sync/:roomId`; ronda 1 arranca (con ambos conectados o a los 5 s); 3 rondas de 10 s con preguntas propias; resultado final con recompensas; comprobar en ambos: Aura/expertise actualizados, contacto espejado, `battles` con 2 direcciones, rankings/nivel reflejan los cambios; en las dos fichas «Combatir» ya no aparece.
   - Probar también: Rechazar (mensaje «{nombre} ha rechazado el combate»), Cancelar reto desde la espera, cuenta atrás agotada («Sin respuesta»), retado ocupado («No es posible retar a {nombre}»), retos cruzados fusionados, recarga de la página en mitad de ronda (debe reanudar con el tiempo restante), modo avión 5 s y volver (reconexión), abandono mutuo > 60 s (sala cancelada sin recompensas), y flag apagado en caliente (vuelve el combate simulado; comprobar que se cierra el modal/banner).
3. Si algo falla: desactivar `syncBattles` en `/admin/flags` (interruptor de emergencia, sin deploy) y corregir; el flag apagado devuelve a todos al combate simulado.
4. Decidir con el responsable si el flag queda encendido o apagado hasta el evento; dejarlo anotado en `TODO.md`.
5. Limpieza: `cd server && deno task purge-test-users --yes` (borra cuentas `@example.com`); verificar que no quedan salas `battle_rooms` de prueba ni `smoke-*`. **No** lanzar `reset-all-users` salvo petición.

**14.9.6 Documentación de cierre (mismo cambio o commit siguiente)**

- `TODO.md`: marcar `[x]` la tarea «Combates síncronos» con hash de commits y versión desplegada; actualizar «Ahora (próximo foco)» y el bloque de sesión; añadir lo que quede pendiente (R-05 k6, ensayo general, etc.).
- `documentacion/04-plan-y-riesgos/plan-combate-sincrono-2026-12-25.md`: línea 4 «Estado» → completado/desplegado; §13 añadir lote 3, lote 4 (migración `010`, versión del Worker, smoke OK, validación manual); marcar los criterios `[x]` de §9 que apliquen.
- `AGENTS.md`: §1 estado (combate síncrono tras flag `syncBattles` en modo api), §4 estructura (páginas `/battle/waiting/:roomId`, `/battle/sync/:roomId`, `SyncBattlesProvider`, `durable/`, Durable Objects), §5 implementado/pendiente, §7 reglas del juego (nota: combate síncrono P1, recompensas solo servidor, una sala viva por pareja, TTL 90 s), §11 gotchas (WS same-origin, `wrangler dev` + `App/dist`, flag como interruptor de emergencia), §12 roadmap.
- `server/README.md`: Durable Objects `BattleRoom`/`UserInbox`, endpoints WS, migración `010`, despliegue y `scripts/sync-smoke.ts` (ya documentado en el script; añadir comando en README).
- `documentacion/06-journals/2026-12-26-combate-sincrono-lotes-3-y-4.md` (o fecha real de la sesión): qué se hizo, decisiones, verificación (suites, smoke, validación manual), versión desplegada, pendientes.
- `documentacion/CONTEXTO-PROYECTO.md`: actualizar el estado del combate síncrono si menciona el estado general.
- No crear otros documentos ni listas paralelas.

**14.9.7 Rollback**

1. Emergencia funcional: apagar `syncBattles` en `/admin/flags` (efecto inmediato, sin deploy; los clientes cierran el buzón al refrescar/recibir flag y vuelven al combate simulado).
2. Si hiciera falta revertir código: `cd server && npx wrangler rollback <versión anterior>` (o redeploy del commit anterior con `App/dist` antiguo). Las migraciones de DO (`v1`) y la migración SQL `010` son aditivas: se pueden dejar sin romper la versión anterior. No borrar `battle_rooms` salvo decisión explícita.

### 14.10 Mapa criterios → pruebas (para no olvidar nada)

| Criterio §9 | Dónde se valida |
|---|---|
| Botón «Combatir» solo escaneado no contacto; desaparece tras contacto/combate | Vitest `UserCardPage.test.tsx` + E2E `pw-participant`/`journey` |
| Reto pendiente 90 s + aviso por buzón | Provider tests + smoke + manual |
| Aceptar/rechazar/expirar y arranque de ronda 1 | Waiting page tests + smoke + manual |
| Retado ocupado / retador ocupado / fusión | Server integración (lote 2) + manual |
| 3 rondas P1, tiempos y resultado cruzado | Server tests (lote 1/2) + `SyncBattlePage.test.tsx` + smoke |
| Recompensas una sola vez, rankings/nivel | Server integración + smoke + manual |
| Recarga/reconexión, abandono >60 s, salas >10 min | `SyncBattlePage.test.tsx` (reconexión/snapshot) + server tests + manual |
| Local y flag apagado sin cambios | Vitest + E2E (flag apagado) + `App.tsx` guard |
| Suites verdes, deploy, smoke, docs | §14.8 + §14.9 |
