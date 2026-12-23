# 2026-12-23 — Cambios acordados con el equipo

## Contexto

Reunión con el equipo para revisar el estado del juego antes del ensayo general. Se acordaron cambios de modelo de datos, combates, Home, tarjeta compartible, rankings y pantalla pública de resultados. La lista operativa vive en `TODO.md` → «Cambios acordados (reunión 2026-12-23)»; este journal recoge el detalle y las decisiones de aclaración.

## Decisiones cerradas

### 1. Menú inferior

Solo 4 pestañas: **Monstruo** (`/`), **Escanear** (`/scan`), **QR** (`/qr`) y **Logros** (`/achievements`). Contactos y Rankings desaparecen del nav inferior pero siguen accesibles desde otras vías (no se eliminan las páginas).

### 2. Modelo de métricas (breaking)

Sustituye al par actual `Expertise / Aura Tech`:

- `Aura Tech` se mantiene como valor propio del participante.
- `expertiseByArchetype`: 8 valores (`developer`, `ux`, `devops`, `qa`, `product`, `management`, `ia`, `multiclass`).
- `Expertise total = suma de los 8 valores de expertise por arquetipo` (derivado).

Migración acordada (opción 1, sin inventar datos): inicializar `expertiseByArchetype` a 0 para los usuarios ya registrados y conservar `auraTech`; el total pasa a derivarse. Afecta a tipos de dominio, `localStorage`, puertos/adaptadores `local` y `api`, DTOs y tablas de PostgreSQL en Neon (nueva migración SQL), además de tests.

**Tarea adicional:** como efecto inmediato, resetear todos los valores y datos de los usuarios registrados hasta ahora (local y BD de prod), para volver a un punto de inicio limpio de pruebas. Se ejecuta **después** de la migración de métricas.

### 3. Evolución

Sigue calculándose en función de `Expertise total (suma de los 8 arquetipos) + Aura Tech`. Se añade una tarea explícita para revisar la fórmula y los umbrales actuales (`0 / 20 / 60 / 120`) y ajustarlos al nuevo modelo.

### 4. Home

Tres contenedores, sin los bloques actuales (Contactos, Historial, Inventario, Misiones, etc. salen de la Home; si se reubican, será como botones hacia la página concreta en el tercer contenedor y previa indicación):

1. **Monstruo:** imagen del monstruo, nombre del monstruo, tipo de monstruo y evolución.
   - «Tipo de monstruo» = nombre de especie/tipo (p. ej. «Wyrm de Algoritmos con mal genio»), no el arquetipo. En el modelo actual corresponde a `fullSpecies` / composición de especie; queda por cerrar el copy exacto.
2. **Expertise:** valor total de Expertise y valor de expertise en cada arquetipo.
3. **Accesos:** botón a Logros con el **número de logros conseguidos** (no la suma de recompensas) + botón a la tarjeta compartible.

### 5. Tarjeta compartible

Añadir los valores de expertise por cada arquetipo (además del total y del nivel cuando esté implementado).

### 6. Combates

- **Preguntas:** 3 por combate — 2 del arquetipo del participante y 1 de otro arquetipo aleatorio distinto al suyo. Aplica también cuando ambos participantes tienen el mismo arquetipo (deja de usarse el banco universal por coincidencia).
- **Puntuación por pregunta:** cada acierto suma **+1 al expertise del arquetipo de la pregunta** (si aciertas la pregunta de UX, suma a UX aunque tu arquetipo sea developer); cada fallo suma 0 (ni suma ni resta). Por eso la tercera pregunta es de otro arquetipo: todos pueden sumar puntos fuera del propio.
- **Recompensas finales (Aura Tech):** +5 victoria, +3 empate, +1 derrota. Se eliminan las recompensas por respuesta (`question_correct` = +3 expertise, `question_wrong` = +1 expertise).
- **Otras fuentes de Aura Tech:** contactos, charlas y logros se mantienen como hasta ahora.
- **Límite:** se mantiene 1 combate por par y por dirección.
- **Cambio de arquitectura:** pasar el combate a un **sistema síncrono** (ambos participantes en tiempo real). Tarea separada; requiere definir el alcance técnico (estado compartido/tiempo real) antes de implementar.

### 7. Nivel

Nuevo valor del participante calculado a partir de tres inputs:

- Combates ganados
- Logros conseguidos
- Suma de todos los puntos de expertise de todos los arquetipos (= Expertise total)

La **fórmula y los pesos están pendientes**; por ahora se registran los inputs y se prepara el cálculo. Se muestra en: Home, tarjeta compartible, ficha de participante y junto al nombre en los rankings.

### 8. Rapidez y desempate

- Persistir **todos los tiempos de respuesta** (por respuesta/combate).
- Desempate **multinivel aplicado a todos los rankings**: tiempo total → tiempo medio → tiempos concretos.

### 9. Rankings y pantalla `/dashboard-public-results`

- Carrusel superior de monstruos: **deslizamiento suave hacia la izquierda**, sustituyendo el parpadeo actual.
- Se **oculta** el ranking de Contactos y se **añade un ranking por arquetipo** (un panel por cada arquetipo, ordenado por el expertise de ese arquetipo, con desempate por rapidez).
- Paneles de ranking resultantes (11): `Expertise total`, `Expertise [arquetipo]` ×8, `Victorias`, `Aura Tech`. La página `/rankings` del participante adopta el mismo criterio.
- **Feature flags:** agrupar visualmente en `/admin/flags` los flags de «Pantalla del evento» y poner **un flag por cada panel**: carrusel de monstruos, cada panel de ranking y QR del evento (13 flags en total; sustituyen a los actuales `resultsMonsters`, `resultsRankings` y `resultsQr`, con migración/renombrado).

## Orden de implementación y dependencias

1. Modelo de métricas (tipos, local, api, BD Neon, migración de datos) + reset de usuarios de prueba.
2. Revisión de evolución (fórmula/umbrales) y persistencia de tiempos de respuesta.
3. Reglas de combate (3 preguntas, puntuación por arquetipo, recompensas Aura Tech) y posterior paso a combate síncrono.
4. Nivel (inputs + fórmula pendiente) y su presencia en Home/tarjeta/ficha/rankings.
5. Rediseño de Home, nav inferior, tarjeta compartible.
6. Rankings (11 categorías + desempate multinivel), pantalla de evento (slide + flags) y `/admin/flags`.

## Abierto / por concretar

- Fórmula y pesos del Nivel.
- Copy exacto del «tipo de monstruo» (`fullSpecies` o nueva composición).
- Alcance técnico del combate síncrono.
- Fórmula y umbrales definitivos de evolución con el nuevo modelo.
- Contenido del QR reservado de `/dashboard-public-results` (decisión ya pendiente antes de la reunión).
