# 2026-12-29 — Ajustes UI de pruebas: ficha de contacto, tarjetas compartibles, logros y cabeceras

## Contexto

Continuación de la sesión del 27/12/2026. Tras probar la app en producción, el usuario pide una tanda de ajustes visuales y de interacción sobre Home, Contactos, ficha de contacto, cabeceras de páginas, tarjeta compartible y tarjeta de logro. Se hicieron en dos tandas: la primera se desplegó por la mañana y la segunda (la de mayor calado en las tarjetas) se documenta aquí.

## Qué se hizo

### 1. Primera tanda (commits `31a3e8c`, `290a6df`, `9616d62`, `3024198`)

- **Home › Accesos:** el botón «Logros» pasa a «Contactos» (`/contacts`, icono 🤝).
- **Home › Monstruo/Evolución:** quitado «Evo n/3» (queda solo «Nv. N»); stepper EVO 0–3; la evolución **actual** se marca en rosa y las anteriores en amarillo; contador `(total/requisito)` bajo la barra.
- **Home › Expertise:** etiquetas «Expertise» y «Aura Tech» encima de sus números (sin «total»).
- **Contactos:** sin fecha de conexión en cada fila (se mantiene el icono de origen); ficha de contacto rediseñada con cabecera + paneles Monstruo/Expertise + acciones.
- **Ficha de contacto con tarjeta compartible:** botón «Ver tarjeta» y luego sección «Tarjeta» embebida con `ShareCardBody` (`isOwn={false}`).

### 2. Segunda tanda (commits `2d4dc7b` y `269bbbe`)

**Ficha de contacto al entrar desde Contactos (`state: { fromContacts: true }`)**

- Contenedor con estilo de tarjeta compartible (degradado navy → magenta y borde amarillo) y dos contenedores internos sin borde/padding:
  - Contacto: nombre del usuario, arquetipo y separador de línea con icono + frase de relación.
  - Monstruo: imagen con más espacio superior/inferior, nombre, tipo, badge `Nv. n` amarillo debajo del tipo, cajas de **Expertise** y **Aura Tech** (etiqueta arriba, valor debajo alineados; Aura Tech en dos líneas si hace falta; padding inferior duplicado), separador con icono de relación y frase:
    - Sin combate: `🤝 Contactasteis pacíficamente`
    - Victoria: `⚔️👑 Le venciste limpiamente en combate singular (o eso quieres que crean)`
    - Empate / derrota: `⚔️🤗` / `⚔️💀 Aprendiste otra forma de no ganar un combate`
- Cabecera de la ficha: etiqueta («Contacto» / «QR escaneado») y nombre como `<h1>` con el estilo del resto de páginas (`text-lg font-bold text-white`); el nombre dentro de la tarjeta pasa a `<p>`.
- Al escanear QR o abrir `/user/:id` por URL se mantiene la ficha completa (monstruo, Expertise, acciones y tarjeta).

**Página Contactos**

- Cabecera con clase `page-header` (degradado + borde inferior rosa, igual que Logros y Mi QR).
- Iconos de relación del listado a 1,3× (23px, centrados verticalmente).
- Contenedor del monstruo con tamaño fijo 48×48 px (`style`) en lugar de `w-12 h-12`.

**Cabeceras y Home**

- **Mi Código QR:** eliminado el enlace «Inicio» de la cabecera (se queda el nav inferior y el título).
- **Escanear QR:** eliminado el enlace «← Volver» de la cabecera.
- **Home:** el botón «Tu tarjeta» pasa a llamarse «Mi tarjeta». Tests unitarios y E2E actualizados.

**Tarjeta compartible (canvas, `share-card-canvas.ts` / `share-card.ts`)**

- Rediseño en 3 contenedores:
  1. Monstruo al 50% a la izquierda; información en columna a la derecha: nombre, tipo, badge `Nv. n` y cajas de Expertise y Aura Tech.
  2. Expertise por arquetipo en rejilla 2×4, cada fila en su propia cajita (mismo fondo y borde que las de Expertise/Aura Tech) y mayor separación entre columnas (56 px).
  3. Pie de branding actual (`BilboStack 2027 Monsters App` + `▸ powered by INETUM`).

### 3. Cierre 30/12/2026 — Compartir en LinkedIn híbrido (commit `918ad90`)

- Todos los botones «Compartir en LinkedIn» (tarjeta propia y tarjeta de logro) pasan a un flujo **híbrido**:
  - Si el dispositivo soporta Web Share con archivos (`navigator.share` + `canShare({ files })`): se adjunta el PNG directamente.
  - Si no: se muestra el aviso, se descarga el PNG y se abre `linkedin.com/sharing/share-offsite`.
- Motivo: LinkedIn no permite subir imagen por URL; con Web Share el post sale con la imagen adjunta (mejor alcance) y en móvil es un solo gesto; el fallback cubre escritorio y navegadores sin Web Share aprovechando el OG dinámico de `/share/:userId`.
- Tests de `ShareCardModal` actualizados (5/5): con Web Share no descarga ni abre LinkedIn; sin Web Share avisa, descarga y abre LinkedIn.
- Desplegado con `deno task deploy`: versión `c6fffd84-ee9c-4015-84af-d3a945470421`, bundle `index-g8cvcY0n.js`; la verificación post-deploy detectó caché de edge obsoleta y se confirmó manualmente al cabo de unos segundos (`/health` 200, bundle nuevo, OAuth LinkedIn 302, flags intactos: `syncBattles: true`, `inventory`/`missions`: false).

### 4. Cierre 30/12/2026 — Texto en publicaciones de LinkedIn, opción C

- **Problema:** con Web Share + archivos la imagen se adjunta, pero LinkedIn descarta el texto del share (su share extension solo lee la imagen y su política no permite pre-rellenar el texto del post).
- **Solución (A + B):**
  - **A — Mensaje incrustado en la imagen:** `drawBranding` (`share-card-canvas.ts`) pinta bajo el branding una línea centrada en amarillo con el mensaje y hashtags (`shareFooterMessage`): `¡Esta es mi criatura en BilboStack 2027! #BilboStack2027 #Inetum` en tarjeta de usuario y `¡Desbloqueé este logro en BilboStack 2027! #BilboStack2027 #Inetum` en tarjeta de logro. Se ajusta con `fitFontSize` (máx. 12 px, mín. 9 px). Verificado visualmente con captura real del canvas.
  - **B — Texto al portapapeles:** al pulsar «Compartir en LinkedIn», `handleShare` copia `model.shareText` (dentro del gesto del usuario, con `navigator.clipboard.writeText` y fallback `textarea` + `execCommand('copy')`) y muestra el aviso «Texto copiado al portapapeles. Pégalo en tu publicación: LinkedIn no añade el texto automáticamente.» (en el fallback sin Web Share se añade al aviso existente).
- Tests: `ShareCardModal` (Web Share copia el texto y muestra el aviso; el fallback sin portapapeles mantiene el aviso original) y `share-card.test.ts` (`shareFooterMessage`).
- Verificación: `lint` OK, `tsc` app+e2e OK, Vitest 289 passed · 14 skipped, Playwright `iphone-14` participante 31/31; captura real del canvas revisada.
- Desplegado con `deno task deploy` (commit `bece00c`): versión `cd340f67-fd65-4ff8-b547-105448499dba`, bundle `index-bGyywB8n.js`; `/health` 200, `DataProvider` en modo `api`, OAuth LinkedIn 302, flags `syncBattles: true`, `inventory`/`missions: false`.

### 5. Cierre 30/12/2026 — Textos de tarjetas configurables en admin

- **Imagen:** la frase («¡Esta es mi criatura en BilboStack 2027!», sin hashtags) pasa al **borde superior de la imagen**, antes de la tarjeta, en tarjeta de usuario y de logro. Se reajustan alturas (hero desde y=68, paneles ligeramente más bajos, pie en y=934) para dejar sitio; revisado visualmente con capturas reales de ambos canvas.
- **Portapapeles:** se mantiene el texto completo actual con estadísticas y hashtags para la tarjeta propia (plantilla con marcadores) y el texto propio de cada logro.
- **Admin:** nuevo apartado en `/admin/flags` → «🖼️ Textos de las tarjetas compartibles» con dos campos: «Texto en la imagen» (máx. 80) y «Texto para el portapapeles» (máx. 280, marcadores `{userName}`, `{monsterName}`, `{level}`, `{expertise}`, `{auraTech}`, `{achievementCount}`).
- **Datos:** `AppSettings` ampliado con `shareImageText` y `shareClipboardText` (App local/api y `GET/PATCH /settings` server, PATCH parcial); migración `011_app_settings_share_texts.sql` con los valores por defecto.
- Verificación: `lint` OK, `tsc` app+e2e OK, Vitest 294 passed · 14 skipped, Playwright `iphone-14` admin 20/20; server `check`, `fmt` y `lint` OK.
- Migración `011_app_settings_share_texts.sql` aplicada en Neon (`deno task db:migrate`).
- Desplegado con `deno task deploy` (commit `c60dff2`): versión `bf8cf750-b0aa-43cc-9dc1-db66f3c380e4`, bundle `index-DY6sgvfg.js`; `/health` 200, `DataProvider` en modo `api`, OAuth LinkedIn 302, `GET /settings` devuelve `pageSize: 20` + `shareImageText` / `shareClipboardText` por defecto, flags `syncBattles: true`, `inventory`/`missions: false`.
- Nuevo campo `featuredReward` en el modelo (`+2 Aura Tech` y, si el logro entrega objeto, su nombre vía `inventory.listDefinitions`).

**Tarjeta de logro (`AchievementsPage`, `ShareCardModal`)**

- Al pulsar un logro desbloqueado se abre una tarjeta con la misma estructura de 3 contenedores:
  1. Monstruo (50%) + nombre, tipo y `Nv. n`.
  2. Detalle del logro en 3 bloques en columna **sin estilos de caja**: «consiguió el logro:», icono + nombre y «y su recompensa: +2 Aura Tech».
  3. Pie de branding igual que la tarjeta de usuario.
- Cabecera del modal con icono/nombre/descripción del logro.
- Botones en línea (2 columnas): «Descargar logro» y «Compartir en LinkedIn».

**Botones de descarga y compartir**

- «Tu tarjeta»: eliminado «Copiar link»; «Compartir» pasa a «Compartir en LinkedIn».
- Ambos modos generan la imagen PNG al vuelo desde el canvas (`canvasToBlob`).
- «Tu tarjeta» comparte **expresamente en LinkedIn**: descarga el PNG y abre LinkedIn (sin selector genérico del sistema).
- Logros: intenta Web Share con archivos (`navigator.share` + `files`); si el dispositivo no lo soporta muestra el aviso «Tu dispositivo no permite compartir la imagen directamente, vamos a generarla para que puedas descargarla y compartirla.» y aplica el fallback (descargar PNG + abrir LinkedIn).
- Mientras generan, los botones quedan deshabilitados con «Generando…» / «Generando imagen…» y un indicador animado que ocupa todo el fondo (`share-progress`, `App/src/index.css`): rayas diagonales anchas semitransparentes que se desplazan de forma continua y suave.

## Verificación

| Comprobación | Resultado |
|---|---|
| App `npm run lint` | OK |
| App `tsc` app + e2e | OK |
| App Vitest (`npm test`) | 288 passed · 14 skipped |
| Vitest foco (`ShareCardModal`, `HomePage`, `UserCardPage`) | 26/26 |
| Playwright `--project=iphone-14` (participante) | 31/31 |
| Revisión visual del canvas | Tarjeta de usuario y tarjeta de logro capturadas y revisadas |
| `deno task deploy` | OK |

## Deploy final

`deno task deploy` desde `server/`:
- Build en modo `api`: bundle `index-DB8IcP5-.js` + `DataProvider-CV_UW39q.js`.
- **Version ID:** `261204b5-088f-452d-b091-7e9979cd5f02`.
- Verificación post-deploy OK: `/health` 200, bundle nuevo, `DataProvider` en modo `api` apuntando a la URL de prod y OAuth LinkedIn → 302 a `linkedin.com`.
- `GET /feature-flags`: `syncBattles: true`, `inventory: false`, `missions: false`, resto de flags de rankings/evento en `true`.

## Estado final

- **Prod:** Worker `bf8cf750-b0aa-43cc-9dc1-db66f3c380e4` (`index-DY6sgvfg.js`, textos de tarjetas configurables y frase arriba); antes `cd340f67-fd65-4ff8-b547-105448499dba` (`index-bGyywB8n.js`), `c6fffd84-ee9c-4015-84af-d3a945470421` (`index-g8cvcY0n.js`) y `261204b5-088f-452d-b091-7e9979cd5f02` (`index-DB8IcP5-.js`); flags `syncBattles: true`, `inventory`/`missions: false`.
- **Git:** rama `backend-w-deno-deploy-neon`, commits de la sesión `31a3e8c`, `290a6df`, `9616d62`, `3024198`, `2d4dc7b`, `269bbbe`, `58f6e11`, `918ad90`, `bece00c`, `c60dff2` (más los commits documentales). Sin push (lo hace el usuario).
- **Tarea nueva anotada en `TODO.md`:** preparar un listado de frases alternativas para la ficha de contacto (sin combate / victoria / derrota o empate).
- **Pendientes Fase 4:** ensayo general con 3 dispositivos reales (bloques A–F), R-05 (k6 combates simultáneos), prueba de carga con URL nueva, validación física P1/OG, viewport Android post-LinkedIn, nota R-09, contenido del QR publicable, decisión `inventory`/`missions` y content freeze.
