# Plan de implementación — Feedback de pruebas del 2026-12-21

> Documento de trabajo para ejecutar las tareas del bloque «Feedback de pruebas (2026-12-21)» de `TODO.md`.
> Escrito para ser autosuficiente: se puede implementar sin contexto previo de la conversación.
> Las tareas están agrupadas en lotes independientes. Cada lote termina con verificación y (con autorización) su propio commit.
> **No commitear sin autorización explícita del usuario.** Commits en conventional commits, sin atribución a IA.

> **Estado de ejecución (2026-12-21):** lote A (Home) implementado y verificado. Decisiones finales del lote A: «Tarjeta» es una quinta cajita de una columna dentro de `section aria-label="Paneles de la criatura"` (sin `col-span`, mismo ancho que las demás, tras Contactos); «Mi QR» y «Escanear» van en dos botones con icono encima del texto (`flex-col`, `gap-3`); el historial sale solo de `metrics.history` (sin fila sintética); la barra de evolución usa `role="progressbar"` y no se pinta en evolución máxima. Lote B (Combate) implementado y verificado el 2026-12-22 (`--color-danger`, `.answer-correct`/`.answer-wrong`, marcas ✓/✗, `mx-auto` en `VersusHeader`, estado `addedContact`; `pw-battle` 6/6). Lote C (Ficha y registro) implementado y verificado el 2026-12-22: botones de ficha a 11 px/`gap-3`/`min-h-11`, ocultación de «Añadir/Añadido» y «Combatir» según contacto/combate, «Confirmar arquetipo» más pequeño, arquetipos con más aire, toasts con `pointer-events-none` y botones de puntuación de `/rehearsal` sin desbordar; `pw` 86/86 y journey 1/1. Lote D (a11y/OAuth) implementado el 2026-12-22: `.snes-input` a 16 px (sin `text-[9px]` encima), `scrollTo(0,0)` en Login/Register, auditoría de 19 rutas a 375 px y correcciones táctiles (`min-h-[44px]`, `.snes-button` global 44 px, `min-h-11` sustituido porque el root de SNES.CSS es 12 px) y de contraste (`text-gray-500` → `text-tech`); `pw` 86/86. D1 (OAuth en dispositivo físico) pendiente de validar. Lote E (contactos espejados) implementado el 2026-12-22: `POST /users/:id/contacts` espeja con `origin: 'mirror'` y recompensa en servidor solo si la fila espejo es nueva; cliente con `'mirror'` y icono 🤝; `deno task test:integration` 45/45. Lote F (sondeo/aviso) implementado el 2026-12-22: `seen-state.ts`, sondeo 30 s visible-only en `MetricsProvider` y `ContactNoticeToast` con CTA; vitest 206 y `pw` 86/86. Pendiente: deploy, validación en dos sesiones reales y D1 en físico.

---

## 0. Reglas de oro (leer antes de tocar código)

- Código en `App/` (frontend React 19 + Vite + TS) y `server/` (Hono + PostgreSQL en Neon; en producción Cloudflare Workers).
- UI y comentarios en español; identificadores en inglés.
- `verbatimModuleSyntax` activo → `import type` para tipos. `noUnusedLocals`/`noUnusedParameters` activos.
- **`localStorage` solo dentro de `src/data/local/`.** **`fetch` solo dentro de `src/data/api/`.** Sin excepciones.
- No reordenar los imports de `App/src/index.css` (la cascada `@layer theme, base, components, snes, utilities` es crítica).
- No añadir `!important` nuevo sin justificar; los overrides de `index.css` sin capa son intencionados.
- No añadir `<StrictMode>` en `main.tsx` (rompe `html5-qrcode`).
- No añadir dependencias nuevas.
- No hardcodear colores nuevos: usar los tokens del `@theme` de `index.css` (`primary`, `secondary`, `accent`, `tech`, `nature`, `surface`, `background`, …). Si hace falta un token nuevo (p. ej. rojo de error), añadirlo al `@theme` y usar la utilidad/clase derivada.
- Fuente global: Press Start 2P (píxel). A tamaños pequeños las palabras se pegotean: mantener `word-spacing` heredado y usar `text-[9px]`…`text-[11px]` como el resto de la app.
- Mobile-first: verificar cada cambio a 375 px.
- Comandos de verificación (desde `App/`):
  - `npm run lint`
  - `npx tsc -p tsconfig.app.json --noEmit`
  - `npm test`
  - Suite Playwright del feedback: `npx playwright test e2e/pw-public.spec.ts e2e/pw-battle.spec.ts e2e/pw-participant.spec.ts e2e/pw-admin.spec.ts --project=iphone-14`
- Server (desde `server/`): `deno task check` y `deno task test` (los tests de integración requieren `DATABASE_URL`; ver `server/README.md`).
- Al completar cada tarea: marcarla `[x]` en `TODO.md` **en el mismo cambio**.

---

## Lote A — Home (`App/src/pages/HomePage.tsx` + CSS + icono)

### A1. Scroll suave al desplegar paneles (feedback: Evolución/Historial/Contactos)

**Problema:** al pulsar una cajita inferior, el panel se renderiza por debajo del fold y no se ve.

**Cambio:**
1. Añadir `useRef` para el panel activo, p. ej. `const panelRef = useRef<HTMLElement | null>(null)`.
2. En cada `<section id="panel-...">` usar `ref={el => { panelRef.current = el }}` (o un callback ref común).
3. En `togglePanel`, cuando se abre (cambia de `null` a un valor), programar:
   ```ts
   window.setTimeout(() => {
     panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
   }, 60)
   ```
   El `setTimeout` deja que React pinte la sección antes de desplazar.

**Aceptación:** a 375 px, al abrir Evolución/Historial/Contactos el contenido queda visible sin scroll manual; al cerrar no hay saltos raros.

### A2. Icono QR propio (sustituye el cuadrito `🔲`)

**Cambio:**
1. Crear `App/src/components/icons/QrIcon.tsx` (export nombrado `QrIcon`): SVG 24×24 estilo pixel con `fill="currentColor"`, `aria-hidden="true"`, tres esquinas tipo "finder" (cuadrado con marco) y 4–6 módulos sueltos en el centro/derecha. Ejemplo de estructura:
   ```tsx
   export function QrIcon({ size = 16 }: { size?: number }) {
     return (
       <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="shrink-0">
         {/* finders */}
         <path d="M2 2h7v7H2zM4 4v3h3V4z" />
         <path d="M15 2h7v7h-7zM17 4v3h3V4z" />
         <path d="M2 15h7v7H2zM4 17v3h3v-3z" />
         {/* módulos */}
         <path d="M11 2h2v2h-2zM11 7h2v2h-2zM2 11h2v2H2zM7 11h2v2H7zM11 11h2v2h-2zM15 11h2v2h-2zM20 11h2v2h-2zM11 15h2v2h-2zM11 20h2v2h-2zM15 15h2v2h-2zM18 18h2v2h-2zM20 15h2v2h-2zM15 20h4v2h-4z" />
       </svg>
     )
   }
   ```
2. Usarlo donde hoy aparece `🔲`: botón «Mi QR» de Home (ver A3) y cabecera de `App/src/pages/MyQrPage.tsx` (`🔲 Mi Código QR` → `<QrIcon /> Mi Código QR`, manteniendo el texto como hijo accesible).

**Aceptación:** el icono se ve como un QR reconocible, hereda el color del texto y no descuadra la alineación (usar `flex items-center gap-2` en los botones que lo contengan).

### A3. Dos botones en línea: «Mi QR» y «Escanear»

**Cambio en `HomePage.tsx`:** sustituir el bloque actual del botón único «Mi QR» por:
```tsx
<div className="grid grid-cols-2 gap-3 w-full max-w-sm">
  <button
    onClick={() => navigate('/qr')}
    className="snes-button has-ocean-color pixel-button-ocean flex items-center justify-center gap-2 text-[11px]"
  >
    <QrIcon /> Mi QR
  </button>
  <button
    onClick={() => navigate('/scan')}
    className="snes-button has-turquoise-color pixel-button-turquoise flex items-center justify-center gap-2 text-[11px]"
  >
    📷 Escanear
  </button>
</div>
```
En `App/src/index.css`, junto a `.pixel-button-ocean`/`.pixel-button-phantom` (sin capa), añadir:
```css
.pixel-button-turquoise {
  background-color: #40E0D0;
  color: #1B223B;
  padding: 8px 12px;
}
```
(El fondo se declara sin capa porque el preflight de Tailwind anula el color de `.snes-button`; misma razón que `pixel-button-ocean`.)

**Aceptación:** a 375 px los dos botones caben en una fila, mismos tamaños, navegan a `/qr` y `/scan`.

### A4. «Tarjeta» como botón inferior (quitar el enlace de junto al monstruo)

**Problema:** el botón «📤 Tarjeta» (abre `ShareCardModal`) está junto a la rareza, debajo del monstruo; el usuario lo quiere abajo, después de «Contactos» (en la rejilla de cajitas).

**Cambio en `HomePage.tsx`:**
1. Eliminar el `<button onClick={() => setShareOpen(true)}>📤 Tarjeta</button>` de la fila de badges (dejar `RarityBadge` + etiqueta `Evo`).
2. Tras la rejilla de `cards` (la de 2 columnas Evolución/Inventario/Historial/Contactos), añadir un botón ancho que abre el mismo modal:
   ```tsx
   <button
     type="button"
     onClick={() => setShareOpen(true)}
     className="pixel-panel w-full max-w-sm flex items-center justify-center gap-2 px-3 py-4 min-h-16 cursor-pointer transition-all text-center mt-1"
   >
     <span className="text-2xl leading-none">📤</span>
     <span className="text-[10px] font-bold text-white">Tarjeta</span>
   </button>
   ```
   (Alternativa aceptada: convertirlo en quinta cajita de la rejilla con `col-span-2`. **Decisión final implementada:** quinta cajita de una columna dentro de la sección, sin `col-span`, mismo ancho y estilo que las demás.)

**Aceptación:** ya no hay botón «Tarjeta» junto al monstruo; el nuevo botón abre el mismo `ShareCardModal` desde la zona inferior, después de Contactos.

### A5. Historial: hora a la izquierda, icono a la derecha

**Cambio en `HomePage.tsx`** (filas del panel Historial): reordenar los hijos del `<li>`:
```tsx
<li key={index} className="flex items-center gap-2">
  <span className="text-[8px] text-tech shrink-0">{row.time}</span>
  <span className="flex-1 text-[9px] text-white truncate">{row.label}</span>
  <span className="text-base leading-none shrink-0">{row.icon}</span>
</li>
```

**Aceptación:** cada fila muestra `HH:MM` a la izquierda y el icono pegado a la derecha.

### A6. Historial: nacimiento duplicado

**Causa (ya diagnosticada):** `buildHistory()` en `HomePage.tsx` añade **una fila sintética** de nacimiento a partir de `user.createdAt`, y además el historial de métricas ya trae su entrada `register` (que `ACTION_META` pinta como «Nacimiento»). Resultado: dos «Nacimiento».

**Cambio:** eliminar la fila sintética de `buildHistory`:
```ts
function buildHistory(history: MetricsEntry[]): HistoryRow[] {
  const rows: HistoryRow[] = []
  for (const entry of history) {
    const meta = ACTION_META[entry.action] ?? { icon: '📌', label: entry.action }
    rows.push({ icon: meta.icon, label: meta.label, time: formatTime(entry.timestamp) })
  }
  return rows.slice(-12).reverse()
}
```
Y en el cuerpo de la página: `const historyRows = buildHistory(metrics.history)` (sin `user.createdAt`).

**Notas:**
- No hace falta tocar la BD: el duplicado era solo visual (frontend). La entrada `register` de `metrics_history` es la única fuente.
- Cuidado: si un usuario no tiene métricas inicializadas, `MetricsProvider` las inicializa al montar (ya cubierto).

**Aceptación:** en Historial aparece exactamente **un** «Nacimiento» (ver con `soleguia@gmail.com` en prod). No aparecen filas vacías.

### A7. Panel Contactos: «Ver todos» identificable y nombres navegables

**Cambios en `HomePage.tsx`:**
1. «Ver todos» → estilo claro de enlace/botón (sustituir el `Link` gris):
   ```tsx
   <Link to="/contacts" className="text-[#4DC9FF] underline font-bold text-[9px]">
     Ver todos →
   </Link>
   ```
2. Cada nombre de la lista del panel → enlace a la ficha, pasando state para evitar petición extra:
   ```tsx
   <li key={contact.userId} className="flex items-center gap-2">
     <span className="text-base leading-none">🤝</span>
     <Link
       to={`/user/${contact.userId}`}
       state={{ name: contact.name, email: contact.email, archetype: contact.archetype }}
       className="flex-1 text-left text-[9px] text-white truncate hover:underline"
     >
       {contact.name}
     </Link>
   </li>
   ```
   (`/user/:id` = `UserCardPage`; con `state`, la ficha renderiza sin depender de `getUserById`.)

**Aceptación:** «Ver todos» se percibe como acción; tocar un nombre abre la ficha del contacto con su monstruo y nombre correctos.

### A8. «Progreso de evolución» con barra de progreso

**Cambio en `App/src/components/EvolutionProgress.tsx`:** añadir bajo el stepper (y sobre el texto «Siguiente: …») una barra:
```tsx
{next && (
  <div className="w-full h-3 mt-3 border border-[#4A5A8A] bg-[#1B223B]" role="progressbar"
    aria-valuemin={0} aria-valuemax={next.threshold.totalRequired} aria-valuenow={total}
    aria-label={`Progreso hacia ${next.threshold.label}`}>
    <div
      className="h-full transition-all"
      style={{
        width: `${Math.min(100, Math.round((total / next.threshold.totalRequired) * 100))}%`,
        backgroundColor: '#F5F340',
      }}
    />
  </div>
)}
```
Mantener la línea numérica existente `({total}/{next.threshold.totalRequired})`. Cuando no hay `next` (evolución máxima), no pintar barra (o pintarla al 100 % si se prefiere; decidirlo una vez y reflejarlo en el test).

**Aceptación:** la barra crece al ganar puntos y es visible a 375 px; el texto numérico se mantiene.

---

## Lote B — Combate (`App/src/pages/BattlePage.tsx` + CSS)

### B1. Respuestas: errónea en rojo, correcta en verde

**Problema:** hoy la correcta se marca con `is-selected` (borde magenta) y la errónea con `border-secondary`; no se distinguen.

**Cambios:**
1. `App/src/index.css`: añadir token de error al `@theme` y clases sin capa:
   ```css
   @theme {
     /* …tokens existentes… */
     --color-danger: #FF5A5F;
   }
   .answer-correct {
     background-color: #2E7D32 !important;
     border-color: #4DBF61 !important; /* = --color-nature */
   }
   .answer-wrong {
     background-color: #8B1E2D !important;
     border-color: #FF5A5F !important; /* = --color-danger */
   }
   ```
   (Fondos oscuros con borde brillante: legibles sobre `#1B223B` y distinguibles por daltónicos gracias al borde + marca textual del punto 2.)
2. `BattlePage.tsx`, en el `map` de opciones, sustituir la lógica actual:
   ```ts
   let btnClass = 'snes-blockquote p-3 cursor-pointer transition-all text-left'
   let mark = ''
   if (selectedAnswer !== null) {
     if (i === question.correctIndex) { btnClass += ' answer-correct'; mark = ' ✓' }
     else if (i === selectedAnswer) { btnClass += ' answer-wrong'; mark = ' ✗' }
   }
   ```
   y renderizar `<span className="text-xs text-white leading-relaxed">{opt}{mark}</span>`.

**Aceptación:** al fallar, la opción pulsada queda roja y la correcta verde a la vez; al acertar solo la correcta en verde; si salta el temporizador (sin respuesta), solo la correcta en verde; las marcas ✓/✗ aparecen siempre (refuerzo accesible).

### B2. Cabecera de participantes centrada en fase de preguntas

**Causa:** `VersusHeader` tiene `w-full max-w-sm justify-center` pero **sin `mx-auto`**: en la fase `question` el contenedor padre no centra, así que el bloque queda pegado a la izquierda (en `intro` el padre sí centra y no se nota).

**Cambio:** añadir `mx-auto` a la raíz del componente `VersusHeader` (dentro de `BattlePage.tsx`):
```tsx
<div className="flex items-center gap-3 w-full max-w-sm justify-center mx-auto">
```

**Aceptación:** en la fase de preguntas (y en final) la fila de los dos monstruos queda centrada bajo la cabecera.

### B3. «Se ha añadido el contacto» solo si el combate añadió el contacto

**Problema:** el mensaje final se muestra siempre que exista `opponentData.email`, aunque el contacto ya existiera.

**Cambio:**
1. Nuevo estado: `const [addedContact, setAddedContact] = useState(false)`.
2. En `finishBattle`, dentro de la rama `if (!alreadyContact && opponentData.email) { … }`, tras el `contacts.add` con éxito: `setAddedContact(true)`.
3. En la pantalla final, condicionar el mensaje:
   ```tsx
   {addedContact && (
     <p className="text-tech text-[10px] text-center">
       💛 <span className="text-white">{opponentName}</span> se ha añadido como contacto.
     </p>
   )}
   ```

**Aceptación:** combatir contra un contacto existente → no aparece el mensaje; combatir contra alguien nuevo → aparece.

---

## Lote C — Ficha de usuario y registro

### C1. «Añadir contacto»: botones más pequeños y con más aire

**Cambio en `App/src/pages/UserCardPage.tsx`** (botones «Combatir» / «Añadir contacto»):
- Añadir `text-[11px]` a ambos `className`.
- Mantener la columna icono+texto pero con `gap-3` (hoy `gap-2`), y `py-3` se puede bajar a `py-2.5` si sobresale a 375 px.
- Asegurar `min-h-11` (≈44 px de área táctil, ver E1).

**Aceptación:** los dos botones caben y se leen bien en móvil; el icono no toca el texto.

### C2. Ficha de un contacto ya añadido: sin «Añadido» y sin «Combatir» si ya se combatió

**Nota de diseño (importante):** «no mostrar Combatir ni Añadido en un contacto ya añadido» se reconcilia con el flujo de avisos así: **Combatir** se oculta solo cuando ya se ha combatido (`battles.hasFought`), porque un contacto recién espejado debe poder combatir; **Añadir/Añadido** se oculta siempre que ya es contacto.

**Cambios en `UserCardPage.tsx`:**
1. Obtener `battles` de `useRepositories()`.
2. Nuevo estado `const [alreadyFought, setAlreadyFought] = useState(false)`; en el efecto que ya consulta `contacts.isContact`, añadir `battles.hasFought(user.id, targetId).then(setAlreadyFought)` (con `active` y catch como el existente).
3. Render de los botones:
   - `connected && alreadyFought` → no mostrar ninguno de los dos; en su lugar un texto pequeño: `✅ Ya es tu contacto · ⚔️ Ya combatiste`.
   - `connected && !alreadyFought` → mostrar solo «Combatir» (ocupando el ancho: `grid-cols-1` o mantener 2 columnas con el botón en `col-span-2`).
   - `!connected` → comportamiento actual (ambos botones).

**Aceptación:** reabririendo la ficha de un contacto ya añadido no aparece «Añadido»; si además ya se combatió, tampoco «Combatir»; el flujo combate-desde-aviso sigue funcionando.

### C3. Registro: «Confirmar arquetipo» más pequeño y más espacio icono-texto

**Cambios:**
1. `App/src/pages/RegisterPage.tsx`: al botón «Confirmar arquetipo» añadir `text-[11px]` (mantener `has-nature-color`).
2. `App/src/components/ArchetypeSelector.tsx`: subir el `gap-2` a `gap-3` entre icono y nombre (`flex flex-col items-center justify-center gap-3 p-4 min-h-28`).

**Aceptación:** el botón no domina la pantalla; las tarjetas de arquetipo respiran; todo cabe a 375 px sin scroll horizontal.

---

## Lote D — OAuth y accesibilidad (revisar en dispositivo)

### D1. LinkedIn OAuth: página «muy pequeña» tras la redirección (investigación con fix probable)

**Hipótesis principal:** iOS/Android hace *auto-zoom* al enfocar inputs con fuente < 16 px (nuestros `.snes-input` heredan tamaños pequeños). El usuario enfoca el email en `/login`, el navegador acerca; tras el redirect de LinkedIn la vista queda en un zoom inconsistente hasta recargar.

**Cambios:**
1. En `App/src/index.css`, bloque `.snes-input` (sin capa, ya existente): añadir `font-size: 16px;` (y lo heredan los inputs de login/registro/admin). Comprobar el look a 375 px: Press Start 2P a 16 px es grande pero es el estándar anti-autozoom.
2. En `LoginPage`/`RegisterPage`, al montar, hacer `window.scrollTo(0, 0)` (barato, evita restauraciones de scroll raras tras el callback).

**Verificación (requiere teléfono físico, no reproducible en emulador):** login → botón LinkedIn → volver del callback: el layout debe encajar sin recargar. Si persiste, documentar en `TODO.md` qué se ve (zoom, viewport) y NO inventar más fixes sin datos (p. ej. capturar `window.visualViewport`).

### D2. Auditoría de UI/accesibilidad (transversal)

Recorrido sugerido con checklist (documentar resultado en `TODO.md` al completarla):
1. **Inputs ≥ 16 px** (cubierto por D1) — evita auto-zoom iOS.
2. **Áreas táctiles ≥ 44×44 px** en todos los botones/tabs: revisar `Layout.tsx` (nav), botones de Home, opciones de combate, botones de ficha. Añadir `min-h-11` donde falte (sin cambiar el diseño).
3. **Contraste:** revisar `text-tech` (#94A3B8) sobre `#1B223B`/`#232D4B` en textos informativos pequeños (ratio ≈ 4.5:1 aceptable; subir a `#A9B7D6` si algún texto cae por debajo, vía token nuevo, no hardcode).
4. **Marcas no solo de color:** cubierto en B1 (✓/✗); revisar que `RankingsPage`/`ContactsPage` no codifiquen estado solo con color.
5. **Foco visible:** ya existe `:focus-visible` global; verificar que el `outline` no quede tapado por la nav fija.
6. **Nombres accesibles:** botones solo-icono deben tener `aria-label` (p. ej. el nuevo botón «Tarjeta» si se queda solo con icono).

**Aceptación:** checklist completada y aplicada; sin regresiones visuales a 375 px; hallazgos anotados en `TODO.md`.

---

## Lote E — Contactos espejados en servidor + tipo de cliente

### E1. Espejo del contacto con recompensa para el receptor

**Regla de juego confirmada:** A añade a B → B también tiene a A como contacto y **B** cobra la recompensa de contacto (+2 Aura, +3 si arquetipos distintos), aplicada **en servidor** (el cliente de B no la solicita). Origen del contacto espejado: `'mirror'`.

**Cambios en `server/src/routes/contacts.ts`:**
1. `CONTACT_ORIGINS`: añadir `'mirror'`:
   ```ts
   export const CONTACT_ORIGINS = ['contact', 'battle_win', 'battle_loss', 'battle_draw', 'mirror'] as const
   ```
2. Tras el INSERT actual de A→B (el que devuelve `inserted`), obtener ambos arquetipos (hoy solo se hace `SELECT 1 FROM users`; cambiar a traer `archetype` de ambos) y espejar:
   ```ts
   const mirrored = await sql`
     INSERT INTO contacts (user_id, contact_user_id, origin)
     VALUES (${targetUserId}, ${userId}, 'mirror')
     ON CONFLICT (user_id, contact_user_id) DO NOTHING
     RETURNING id
   ` as { id: string }[]

   if (mirrored.length > 0) {
     // Recompensa para B (quien ha sido añadido), calculada y aplicada en servidor.
     await addReward(
       targetUserId,        // B
       'contact_add',
       adderArchetype,      // arquetipo de A (el contacto nuevo de B)
       targetArchetype,     // arquetipo de B
     )
   }
   ```
   Importar `addReward` de `../lib/metrics.ts`. El `ON CONFLICT DO NOTHING` garantiza idempotencia: si B ya tenía a A, no se duplica ni se paga dos veces.
3. Respuesta: mantener `204` (sin cambios de contrato).

**Cambios de tipos/iconos en cliente:**
1. `App/src/lib/contacts.ts`: `export type ContactOrigin = 'contact' | 'battle_win' | 'battle_loss' | 'battle_draw' | 'mirror'` (el `ContactDto` de `App/src/data/api/dto.ts` usa `Contact['origin']`, se propaga solo).
2. `App/src/pages/ContactsPage.tsx` → `originIcon`: `case 'mirror': return '🤝'` (contacto recíproco; mismo icono que contacto directo).
3. `App/src/lib/rehearsal-data.ts`: añadir `'mirror'` a `CONTACT_ORIGINS` si lo exige el tipado.

**Notas:**
- La recompensa de A sigue aplicándola su cliente (`UserCardPage`/`BattlePage` con `addMetricsReward`): no tocar.
- El modo `local` no espeja (no hay segundo dispositivo); documentado y aceptado.

**Tests:**
- Server: ampliar `server/src/routes/flow.integration.test.ts` (o crear un bloque nuevo en ese archivo, siguiendo su patrón): (1) A añade a B → `GET /users/:B/contacts` contiene a A con `origin: 'mirror'`; (2) métricas de B suben +2 Aura (o +5 con arquetipos distintos: 2+3); (3) si B ya tenía a A, `POST` de A no añade fila ni recompensa extra; (4) `origin: 'mirror'` rechazado como valor entrante si se decide (opcional: aceptarlo es inofensivo).
- App: `npm test` debe seguir verde (los adaptadores no cambian de firma).

**Aceptación:** con dos sesiones (modo `api`), al añadir desde A, la lista de B contiene a A, el historial de B registra `contact_add` (+2/+3 Aura) sin que el cliente de B haga nada, y no hay duplicados al repetir.

### E2. Combates: regla «por dirección» (sin cambio de código)

Ya está soportada: la tabla `battles` tiene unique `(user_id, opponent_id)`, es decir, A tiene su combate contra B y B puede tener el suyo contra A. `BattlePage` bloquea con `hasFought` por dirección.

**Único cambio:** documentacional. Al cerrar el lote, actualizar la redacción de la regla «Un solo combate por par de usuarios» en `AGENTS.md` §7 (→ «un combate por par y por dirección: cada jugador puede combatir una vez contra cada monstruo») y en `TODO.md`.

---

## Lote F — Aviso al receptor y sondeo periódico (`MetricsProvider`)

### F1. Estado «visto» por usuario (localStorage encapsulado)

1. `App/src/data/local/storage.ts`: añadir al `STORAGE_KEYS`: `seenState: 'bilbostack_seen_state'`.
2. Crear `App/src/data/local/seen-state.ts`:
   ```ts
   import { readJson, writeJson, STORAGE_KEYS, userKey } from './storage'

   export function getSeenAt(userId: string): string | null {
     return readJson<string | null>(userKey(STORAGE_KEYS.seenState, userId), null)
   }

   export function setSeenAt(userId: string, iso: string): void {
     writeJson(userKey(STORAGE_KEYS.seenState, userId), iso)
   }
   ```
   (Así el `localStorage` queda dentro de `src/data/local/`, como exige la regla.)

### F2. Sondeo cada 30 s solo con pestaña visible

**Cambios en `App/src/lib/MetricsProvider.tsx`:**
1. Importar `DATA_MODE` de `../data/config` y `getSeenAt`/`setSeenAt` de `../data/local/seen-state`.
2. Efecto nuevo (independiente del efecto de carga inicial):
   ```ts
   const CONTACT_POLL_MS = 30_000

   useEffect(() => {
     if (!user || DATA_MODE !== 'api') return

     let cancelled = false

     const check = async () => {
       if (document.visibilityState !== 'visible') return
       try {
         const list = await contactsRepository.list(user.id)
         if (cancelled) return

         const seen = getSeenAt(user.id)
         if (seen === null) {
           // Primera vez en este dispositivo: fijar base sin anunciar nada antiguo.
           setSeenAt(user.id, new Date().toISOString())
           return
         }
         const unseen = list
           .filter(c => c.origin === 'mirror' && c.connectedAt > seen)
           .sort((a, b) => a.connectedAt.localeCompare(b.connectedAt))
         if (unseen.length === 0) return

         setSeenAt(user.id, unseen[unseen.length - 1].connectedAt)
         setNoticeQueue(q => [...q, ...unseen.map(c => ({ userId: c.userId, name: c.name }))])
         void refreshMetrics() // sincroniza también la recompensa aplicada en servidor
       } catch {
         /* red/BD no disponibles: reintentar en el siguiente tick */
       }
     }

     void check()
     const interval = window.setInterval(() => { void check() }, CONTACT_POLL_MS)
     const onVisibility = () => { if (document.visibilityState === 'visible') void check() }
     document.addEventListener('visibilitychange', onVisibility)
     return () => {
       cancelled = true
       window.clearInterval(interval)
       document.removeEventListener('visibilitychange', onVisibility)
     }
   }, [user, contactsRepository, refreshMetrics])
   ```
   (Patrón ya usado en `RankingsPage`: tick que se ignora si la pestaña no es visible + refresco al volver.)
3. Cola de avisos: `const [noticeQueue, setNoticeQueue] = useState<{ userId: string; name: string }[]>([])` y `const [currentNotice, setCurrentNotice] = useState<… | null>(null)`, con el mismo mecanismo de «pop» que `toastQueue`/`currentToast`.

### F3. Toast del aviso con CTA a combate

1. Crear `App/src/components/ContactNoticeToast.tsx` (modelo visual de `AchievementToast`/`MissionToast`, mismo z-index y animación):
   - Props: `{ notice: { userId: string; name: string } | null; onCombat: (userId: string) => void; onDismiss: () => void }`.
   - Contenido: `🤝 {name} te ha añadido como contacto` + botón `⚔️ Combatir` + botón de cerrar (`✕`, con `aria-label="Cerrar aviso"`).
   - `onCombat` navega a `/user/:userId` (la ficha ya tiene el botón Combatir) y cierra el toast.
2. Montarlo en `MetricsProvider` junto a `<AchievementToast>`/`<MissionToast>`; el `onCombat` usa `useNavigate` — como `MetricsProvider` está dentro de `BrowserRouter` (`App.tsx`), se puede llamar `useNavigate()` ahí directamente.

**Aceptación (modo `api`, dos navegadores):**
1. A añade a B (escaneo o combate) → en ≤30 s (o al reabrir la app) B ve el toast «X te ha añadido como contacto» con botón «Combatir».
2. El toast no reaparece para ese contacto (estado «visto» persistido).
3. Las métricas de B (historial incluido) ya reflejan el +2/+3 Aura sin interacción.
4. Con la pestaña en segundo plano no se hacen peticiones; al volver, se comprueba al instante.
5. En modo `local` no hay sondeo (`DATA_MODE !== 'api'`).

**Tests:**
- Unitario para `seen-state.ts` (lectura/escritura por usuario, siguiendo el patrón de `local-repositories.test.ts`).
- No hace falta test de integración del polling: cubierto por la verificación manual de dos sesiones.

---

## Orden recomendado y commits

| Paso | Lote | Commit sugerido |
|---|---|---|
| 1 | A (Home) | `fix(app): home con qr y escanear en linea, panels navegables y progreso visual` |
| 2 | B (Combate) | `fix(app): feedback claro de respuestas y cabecera centrada en combate` |
| 3 | C (Ficha + registro) | `fix(app): ficha de contacto y registro con botones legibles` |
| 4 | D (a11y/OAuth) | `fix(app): inputs 16px y auditoria de accesibilidad` (D1 requiere validar en físico antes de cerrar) |
| 5 | E (server) | `feat(server): espeja contactos con recompensa para el receptor` |
| 6 | F (sondeo) | `feat(app): avisa de nuevos contactos con sondeo cada 30s` |

Después de cada lote: `npm run lint` + `npx tsc -p tsconfig.app.json --noEmit` + `npm test`; tras el paso 5 añadir `deno task check` + `deno task test` (server). Al final, correr la suite Playwright del feedback y **ajustar los specs afectados** (botones de Home renombrados/reordenados, historial sin fila sintética, panels con scroll, ficha sin «Añadido»): los tests viven en `App/e2e/pw-*.spec.ts` y se ejecutan con el comando del §0.

Actualizar `TODO.md` (marcar `[x]` por tarea) en cada commit y, al terminar, mover el bloque «Feedback de pruebas» a hecho y anotar hallazgos en `documentacion/06-journals/`.

## Fuera de alcance (no hacer en estos lotes)

- Combate realtime/WebSocket y Web Push (descartados por decisión del 2026-12-21).
- Espejo de contactos en modo `local` (no hay segundo dispositivo).
- Cambios de contrato REST más allá del `origin: 'mirror'` interno.
- Contenido del QR reservado de `/dashboard-public-results` (decisión pendiente aparte).
