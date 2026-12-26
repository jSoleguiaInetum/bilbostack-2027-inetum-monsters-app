import { expect, test, type Browser, type Page } from '@playwright/test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { buildSeed, TEST_USER } from './seed'

/**
 * Recorrido completo de la app para material de presentacion.
 *
 * Simula a un asistente real (modo `local` sembrado, sin backend) y captura
 * cada pantalla del flujo: paginas publicas, onboarding, experiencia del
 * participante y panel de administracion.
 *
 * Salida: `documentacion/app-full-journey/` con tres carpetas numeradas, un
 * `manifest.json`, un `README.md` con el indice y una `galeria.html` para
 * revisar todas las capturas en el navegador.
 *
 * Regenerar desde `App/`: `npm run e2e:journey`
 */

const BASE_URL = 'http://127.0.0.1:4173'
const OUT_DIR = path.resolve(process.cwd(), '..', 'documentacion', 'app-full-journey')

const IPHONE_14 = {
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
}

interface ShotEntry {
  folder: string
  file: string
  title: string
  description: string
  full: string | null
}

const shots: ShotEntry[] = []
const problems: string[] = []

function writeManifest(): void {
  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(
    path.join(OUT_DIR, 'manifest.json'),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        device: 'iPhone 14 - 390x844 (DPR 3)',
        dataMode: 'local (seed determinista de App/e2e/seed.ts)',
        shots,
      },
      null,
      2,
    ),
  )
}

function htmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

async function settle(page: Page, ms = 350): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
  }).catch(() => undefined)
  await page.waitForTimeout(ms)
}

/**
 * Espera a que los toasts de logro/misión se oculten solos (3 s + 300 ms) para
 * que no tapen la cabecera en las capturas. Primero deja un margen para que
 * un toast recién disparado llegue a montarse.
 */
async function settleWithoutToasts(page: Page): Promise<void> {
  await page.waitForTimeout(1_200)
  const toast = page.locator('text=MISIÓN COMPLETADA').or(page.locator('text=LOGRO DESBLOQUEADO'))
  await toast.first().waitFor({ state: 'detached', timeout: 10_000 }).catch(() => undefined)
  await settle(page, 400)
}

async function capture(
  page: Page,
  folder: string,
  name: string,
  title: string,
  description: string,
  options: { full?: boolean } = {},
): Promise<void> {
  const dir = path.join(OUT_DIR, folder)
  mkdirSync(dir, { recursive: true })

  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => undefined)
  await settle(page)

  await page.screenshot({
    path: path.join(dir, `${name}.png`),
    animations: 'disabled',
    caret: 'hide',
  })

  let fullFile: string | null = null
  if (options.full !== false) {
    fullFile = `${name}-full.png`
    await page.screenshot({
      path: path.join(dir, fullFile),
      fullPage: true,
      // Las versiones completas se guardan a 1x para no inflar el repositorio.
      scale: 'css',
      animations: 'disabled',
      caret: 'hide',
    })
  }

  shots.push({ folder, file: `${name}.png`, title, description, full: fullFile })
  writeManifest()
}

/**
 * Navegacion por el router de React sin recargar el documento.
 *
 * Necesaria para simular resultados de escaneo (charla, NPC, mision, objeto,
 * evento) y otras rutas que en la app real solo se alcanzan con `state` del
 * router, sin poder usar la camara.
 */
async function spaNavigate(page: Page, to: string, state?: unknown): Promise<void> {
  await page.evaluate(({ to, state }) => {
    const current = window.history.state as { idx?: number } | null
    window.history.pushState(
      {
        usr: state ?? null,
        key: `journey-${Date.now()}`,
        idx: (current?.idx ?? 0) + 1,
      },
      '',
      to,
    )
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, { to, state })
  await settle(page, 450)
}

function buildJourneySeed(withSession: boolean): Record<string, string> {
  // El seed base ya incluye logros, inventario, contactos y combates coherentes.
  return buildSeed({ withSession })
}

async function createSeededPage(
  browser: Browser,
  options: { withSession: boolean; camera?: boolean },
): Promise<Page> {
  const context = await browser.newContext({
    ...IPHONE_14,
    baseURL: BASE_URL,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    permissions: options.camera ? ['camera'] : [],
  })

  const seed = buildJourneySeed(options.withSession)
  await context.addInitScript((entries: Record<string, string>) => {
    for (const [key, value] of Object.entries(entries)) {
      window.localStorage.setItem(key, value)
    }
  }, seed)

  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`)
  })
  return page
}

const TALK_PAYLOAD = {
  type: 'talk' as const,
  talkId: 'reconstruyendo-equipo-plataforma-ted-lasso',
  title: 'Reconstruyendo un equipo de Plataforma con el playbook de Ted Lasso',
  speaker: 'Anastasia Kondratieva',
}

const NPC_PAYLOAD = {
  type: 'npc' as const,
  npcId: 'npc-01',
  name: 'Guardián del stand',
  description: 'Un NPC del evento que custodia los objetos legendarios.',
}

const MISSION_PAYLOAD = {
  type: 'mission' as const,
  missionId: 'mission-network-3',
  name: 'Red de tres',
  description: 'Consigue 3 contactos para completar la misión.',
}

const OBJECT_PAYLOAD = {
  type: 'object' as const,
  objectId: 'object-03',
  name: 'Café de Madrugada',
  description: 'El combustible de todo developer. Despierta tu Expertise.',
}

const EVENT_PAYLOAD = {
  type: 'event' as const,
  eventId: 'event-karaoke',
  name: 'Karaoke de cierre',
  description: 'Encuentro informal al terminar las charlas del día.',
}

function buildReadme(): string {
  const sections = new Map<string, ShotEntry[]>()
  for (const shot of shots) {
    const list = sections.get(shot.folder) ?? []
    list.push(shot)
    sections.set(shot.folder, list)
  }

  const heading: Record<string, string> = {
    '01-publico': 'Público y onboarding',
    '02-participante': 'Experiencia del participante',
    '03-admin': 'Panel de administración',
  }

  const lines: string[] = [
    '# Recorrido completo de la app — capturas',
    '',
    'Capturas secuenciales de la PWA simulando el uso real desde un móvil.',
    '',
    `- **Dispositivo:** iPhone 14 (viewport 390 × 844, DPR 3; las capturas de pantalla salen a 1170 × 2532 px)`,
    '- **Modo de datos:** `local` con el seed determinista de `App/e2e/seed.ts` (8 usuarios, contactos, combates, logros, objetos y misiones)',
    '- **Versiones `-full`:** página completa a 1× (390 px de ancho), útil para revisar contenido bajo el pliegue',
    '- **Generado:** ' + new Date().toISOString(),
    '',
    'Para volver a generarlas: `cd App && npm run e2e:journey`. Abre `galeria.html` para verlas todas juntas.',
    '',
  ]

  for (const [folder, entries] of sections) {
    lines.push(`## ${folder} — ${heading[folder] ?? folder}`, '')
    lines.push('| # | Archivo | Pantalla | Qué muestra |')
    lines.push('|---|---|---|---|')
    entries.forEach((entry, index) => {
      lines.push(
        `| ${index + 1} | \`${folder}/${entry.file}\` | ${entry.title} | ${entry.description.replaceAll('|', '\\|')} |`,
      )
    })
    lines.push('')
  }

  return lines.join('\n')
}

function buildGallery(): string {
  const sections = new Map<string, ShotEntry[]>()
  for (const shot of shots) {
    const list = sections.get(shot.folder) ?? []
    list.push(shot)
    sections.set(shot.folder, list)
  }

  const heading: Record<string, string> = {
    '01-publico': 'Público y onboarding',
    '02-participante': 'Experiencia del participante',
    '03-admin': 'Panel de administración',
  }

  const body = [...sections.entries()].map(([folder, entries]) => {
    const cards = entries.map((entry) => `
      <figure>
        <img src="${htmlEscape(folder)}/${htmlEscape(entry.file)}" alt="${htmlEscape(entry.title)}" loading="lazy" />
        <figcaption>
          <strong>${htmlEscape(entry.title)}</strong>
          <span>${htmlEscape(entry.description)}</span>
          ${entry.full ? `<a href="${htmlEscape(folder)}/${htmlEscape(entry.full)}">página completa</a>` : ''}
        </figcaption>
      </figure>`).join('')

    return `<section><h2>${htmlEscape(folder)} — ${htmlEscape(heading[folder] ?? folder)}</h2><div class="grid">${cards}</div></section>`
  }).join('')

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Recorrido completo — BilboStack 2027 Monsters App</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; padding: 32px; background: #0b1020; color: #f2f4ff; font-family: system-ui, sans-serif; }
  h1 { margin: 0 0 8px; font-size: 26px; }
  p.lead { margin: 0 0 32px; color: #9aa4c7; }
  h2 { margin: 40px 0 16px; font-size: 18px; color: #f5f340; }
  .grid { display: flex; flex-wrap: wrap; gap: 24px; align-items: flex-start; }
  figure { margin: 0; width: 260px; background: #131a33; border: 1px solid #273059; border-radius: 10px; overflow: hidden; }
  img { display: block; width: 100%; height: auto; background: #000; }
  figcaption { padding: 12px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
  figcaption span { color: #9aa4c7; line-height: 1.4; }
  figcaption a { color: #8bb9fe; font-size: 12px; }
</style>
</head>
<body>
  <h1>Recorrido completo — BilboStack 2027 Monsters App</h1>
  <p class="lead">iPhone 14 · 390 × 844 · modo local sembrado · ${shots.length} pantallas</p>
  ${body}
</body>
</html>`
}

test('recorrido completo: público, participante y admin', async ({ browser }) => {
  test.setTimeout(240_000)

  rmSync(OUT_DIR, { recursive: true, force: true })
  mkdirSync(OUT_DIR, { recursive: true })
  shots.length = 0
  writeManifest()

  // ---------------------------------------------------------------------------
  // 1. Páginas públicas y onboarding (sin sesión)
  // ---------------------------------------------------------------------------
  await test.step('Público y onboarding', async () => {
    const page = await createSeededPage(browser, { withSession: false })

    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { name: 'BilboStack 2027', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Aura Tech/ })).toBeVisible()
    await capture(
      page,
      '01-publico',
      '01-dashboard-publico',
      'Dashboard público',
      'Estadísticas del evento, los 4 rankings y las últimas evoluciones, sin iniciar sesión.',
    )

    await page.goto('/login')
    await expect(page.getByRole('heading', { name: 'BILBOSTACK 2027', exact: true })).toBeVisible()
    await capture(
      page,
      '01-publico',
      '02-login',
      'Inicio de sesión',
      'Pantalla de entrada con email/contraseña y acceso con Gmail o LinkedIn.',
    )

    await page.getByPlaceholder('tu@email.com').fill(TEST_USER.email)
    await page.getByPlaceholder('contraseña').fill('bilbostack')
    await capture(
      page,
      '01-publico',
      '03-login-relleno',
      'Inicio de sesión relleno',
      'Formulario completo, listo para entrar.',
    )

    await page.getByRole('link', { name: 'Regístrate' }).click()
    await expect(page.getByText('Crea tu cuenta')).toBeVisible()
    await capture(
      page,
      '01-publico',
      '04-registro-paso-1',
      'Registro · paso 1',
      'Alta de cuenta: nombre, email y contraseña.',
    )

    await page.getByPlaceholder('Nombre').fill('Nuevo Asistente')
    await page.getByPlaceholder('Email').fill('nuevo.asistente@bilbostack.test')
    await page.getByPlaceholder('Contraseña (mínimo 6 caracteres)').fill('bilbostack')
    await page.getByPlaceholder('Confirmar contraseña').fill('bilbostack')
    await capture(
      page,
      '01-publico',
      '05-registro-paso-1-relleno',
      'Registro · paso 1 relleno',
      'Datos del nuevo asistente antes de continuar.',
    )

    await page.getByRole('button', { name: /Siguiente/ }).click()
    await expect(page.getByText('Elige tu arquetipo')).toBeVisible()
    await capture(
      page,
      '01-publico',
      '06-registro-paso-2-arquetipos',
      'Registro · paso 2',
      'Elección del arquetipo profesional, que define la criatura.',
    )

    await page.getByRole('button', { name: /Developer/ }).click()
    await capture(
      page,
      '01-publico',
      '07-registro-paso-2-seleccionado',
      'Registro · arquetipo elegido',
      'Developer seleccionado antes de crear la cuenta.',
    )

    await page.getByRole('button', { name: 'Confirmar arquetipo' }).click()
    await expect(page.getByRole('heading', { name: 'Nuevo Asistente' })).toBeVisible()
    await capture(
      page,
      '01-publico',
      '08-home-primer-acceso',
      'Home del primer acceso',
      'Criatura recién generada, métricas a cero y accesos rápidos.',
    )

    await spaNavigate(page, '/achievements')
    await expect(page.getByRole('heading', { name: '🏆 Logros', exact: true })).toBeVisible()
    await expect(page.getByText('Progreso')).toBeVisible()
    await capture(
      page,
      '01-publico',
      '09-logros-sin-actividad',
      'Logros de un usuario nuevo',
      'Todos los logros bloqueados salvo los ocultos, con el progreso a cero.',
    )

    await spaNavigate(page, '/contacts')
    await expect(page.getByText('Sin contactos aún')).toBeVisible()
    await capture(
      page,
      '01-publico',
      '10-contactos-vacio',
      'Contactos vacío',
      'Estado vacío con el atajo para escanear el primer QR.',
    )

    await spaNavigate(page, '/inventory')
    await expect(page.getByText('Todavía no obtuviste objetos')).toBeVisible()
    await capture(
      page,
      '01-publico',
      '11-inventario-vacio',
      'Inventario vacío',
      'Estado vacío del inventario con el flag activo.',
    )

    await spaNavigate(page, '/missions')
    await expect(page.getByRole('heading', { name: 'Misiones', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'En curso' })).toBeVisible()
    await capture(
      page,
      '01-publico',
      '12-misiones-nuevo-usuario',
      'Misiones de un usuario nuevo',
      'Las 7 misiones base sin progreso.',
    )

    await page.goto('/dashboard-public-results')
    await expect(page.getByRole('heading', { name: 'Pantalla del evento', exact: true })).toBeVisible()
    await expect(page.getByText('👾 Monstruos de los participantes')).toBeVisible()
    await page.locator('img[src^="/monster-assets/"]').first().waitFor()
    await settle(page, 800)
    await capture(
      page,
      '01-publico',
      '13-pantalla-evento',
      'Pantalla del evento',
      'Vista para proyector: carrusel de monstruos de los participantes, rankings y hueco del QR público.',
    )

    await page.context().close()
  })

  // ---------------------------------------------------------------------------
  // 2. Experiencia del participante (sesión sembrada con actividad)
  // ---------------------------------------------------------------------------
  await test.step('Experiencia del participante', async () => {
    const page = await createSeededPage(browser, { withSession: true, camera: true })

    await page.goto('/')
    await expect(page.getByRole('heading', { name: TEST_USER.name })).toBeVisible()
    await page.locator('img[src^="/monster-assets/"]').first().waitFor()
    await capture(
      page,
      '02-participante',
      '01-home',
      'Home',
      'P1: Home con 3 contenedores — Monstruo (con tipo y evolución), Expertise (total y por arquetipo) y Accesos (logros y tarjeta).',
    )

    await expect(page.getByRole('region', { name: 'Monstruo' }).getByRole('progressbar')).toBeVisible()
    await capture(
      page,
      '02-participante',
      '02-mi-criatura',
      'Monstruo · evolución',
      'Criatura con su nombre, tipo, rareza, nivel y barra de progreso de evolución.',
    )

    await spaNavigate(page, '/qr')
    await expect(page.getByRole('heading', { name: 'Mi Código QR', exact: true })).toBeVisible()
    await page.locator('img[alt="Mi QR"]').first().waitFor()
    await capture(
      page,
      '02-participante',
      '03-mi-qr',
      'Mi Código QR',
      'QR personal con marco amarillo que otros asistentes escanean para combatir o añadirte.',
    )

    await page.locator('img[alt="Mi QR"]').first().click()
    await expect(page.getByText('Toca para cerrar')).toBeVisible()
    await capture(
      page,
      '02-participante',
      '03-mi-qr-pantalla-completa',
      'Mi QR a pantalla completa',
      'QR ampliado para enseñarlo de cerca a otro asistente.',
      { full: false },
    )
    await page.locator('div.fixed.inset-0').click({ position: { x: 12, y: 12 } })
    await expect(page.getByText('Toca para cerrar')).toBeHidden()

    await spaNavigate(page, '/')
    await expect(page.getByRole('heading', { name: TEST_USER.name })).toBeVisible()

    await page.getByRole('button', { name: /Tarjeta compartible/ }).click()
    const shareDialog = page.getByRole('dialog')
    await expect(shareDialog).toBeVisible()
    await expect(shareDialog.locator('canvas')).toBeVisible()
    await settle(page, 900)
    await capture(
      page,
      '02-participante',
      '04-compartir-tarjeta',
      'Compartir tarjeta',
      'Vista previa de la tarjeta compartible con botones de descarga y redes.',
      { full: false },
    )
    await shareDialog.getByRole('button', { name: 'Cerrar' }).click()
    await expect(shareDialog).toBeHidden()

    await spaNavigate(page, '/inventory')
    await expect(page.getByRole('heading', { name: 'Inventario', exact: true })).toBeVisible()
    await expect(page.getByText('Teclado Mecánico', { exact: true })).toBeVisible()
    await capture(
      page,
      '02-participante',
      '05-inventario',
      'Inventario',
      'Objetos obtenidos por logros y QR, con rareza, origen y fecha.',
    )

    await spaNavigate(page, '/missions')
    await expect(page.getByRole('heading', { name: 'Misiones', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'En curso' })).toBeVisible()
    await settle(page, 700)
    await capture(
      page,
      '02-participante',
      '06-misiones',
      'Misiones',
      'Misiones en curso y completadas con barra de progreso y recompensas.',
    )

    await spaNavigate(page, '/rankings')
    await expect(page.getByRole('heading', { name: '📊 Rankings', exact: true })).toBeVisible()
    await page.locator('#rankings-panel li').first().waitFor()
    await capture(
      page,
      '02-participante',
      '07-rankings-expertise',
      'Rankings · Expertise total',
      'Categoría por defecto: Top 20 de Expertise total con la posición propia.',
    )

    await page.getByRole('tab', { name: 'Aura', exact: true }).click()
    await settle(page, 600)
    await capture(
      page,
      '02-participante',
      '08-rankings-aura',
      'Rankings · Aura Tech',
      'Clasificación por Aura Tech.',
    )

    await page.getByRole('tab', { name: 'Developer', exact: true }).click()
    await settle(page, 600)
    await capture(
      page,
      '02-participante',
      '09-rankings-expertise-developer',
      'Rankings · Expertise Developer',
      'Ranking por arquetipo (uno de los 8 paneles nuevos).',
    )

    await page.getByRole('tab', { name: 'Victorias', exact: true }).click()
    await settle(page, 600)
    await capture(
      page,
      '02-participante',
      '10-rankings-victorias',
      'Rankings · Victorias',
      'Clasificación por combates ganados.',
    )

    await spaNavigate(page, '/achievements')
    await expect(page.getByRole('heading', { name: '🏆 Logros', exact: true })).toBeVisible()
    await expect(page.getByText('Primer contacto', { exact: true })).toBeVisible()
    await capture(
      page,
      '02-participante',
      '11-logros',
      'Logros',
      'Logros desbloqueados y bloqueados con el resumen de progreso.',
    )

    await page.getByRole('button', { name: /^Compartir / }).first().click()
    const achievementDialog = page.getByRole('dialog')
    await expect(achievementDialog.locator('canvas')).toBeVisible()
    await settle(page, 900)
    await capture(
      page,
      '02-participante',
      '12-compartir-logro',
      'Compartir un logro',
      'Tarjeta centrada en el logro desbloqueado.',
      { full: false },
    )
    await achievementDialog.getByRole('button', { name: 'Cerrar' }).click()
    await expect(achievementDialog).toBeHidden()

    await spaNavigate(page, '/contacts')
    await expect(page.getByRole('heading', { name: 'Contactos', exact: true })).toBeVisible()
    await expect(page.getByText('Grace Ops', { exact: true })).toBeVisible()
    await capture(
      page,
      '02-participante',
      '13-contactos',
      'Contactos',
      'Lista de contactos con su criatura, arquetipo y origen del contacto.',
    )

    await page.getByRole('button', { name: /Grace Ops/ }).click()
    await expect(page.getByRole('heading', { name: 'Participante encontrado' })).toBeVisible()
    await expect(page.getByText(/Grace Ops/)).toBeVisible()
    await capture(
      page,
      '02-participante',
      '14-jugador-encontrado',
      'Jugador encontrado (ya conectado)',
      'Ficha de otro asistente que ya está en contactos.',
    )

    await spaNavigate(page, '/user/e2e-user-004', {
      payload: {
        type: 'person',
        userId: 'e2e-user-004',
        name: 'Edsger PM',
        email: 'edsger@bilbostack.test',
        archetype: 'product',
      },
    })
    await expect(page.getByRole('heading', { name: 'Participante encontrado' })).toBeVisible()
    await expect(page.getByText(/Edsger PM/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Añadir contacto' })).toBeVisible()
    await capture(
      page,
      '02-participante',
      '15-jugador-sin-conectar',
      'Jugador sin conectar',
      'Otro asistente pendiente de añadir a contactos.',
    )

    await page.getByRole('button', { name: 'Añadir contacto' }).click()
    await expect(page.getByRole('button', { name: 'Añadir contacto' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Combatir/ })).toHaveCount(0)
    await settle(page, 800)
    await capture(
      page,
      '02-participante',
      '16-contacto-conectado',
      'Contacto conectado',
      'Confirmación de contacto y recompensa de Aura Tech (con toast de logro si aplica).',
    )

    await spaNavigate(page, '/user/e2e-user-007', {
      payload: {
        type: 'person',
        userId: 'e2e-user-007',
        name: 'Alan Kay',
        email: 'alan-k@bilbostack.test',
        archetype: 'multiclass',
      },
    })
    await expect(page.getByRole('heading', { name: 'Participante encontrado' })).toBeVisible()
    await page.getByRole('button', { name: /Combatir/ }).click()
    await expect(page.getByRole('heading', { name: /COMBATE/ })).toBeVisible()
    await settle(page, 500)
    await capture(
      page,
      '02-participante',
      '17-combate-intro',
      'Combate · presentación',
      'Criaturas enfrentadas antes de empezar el mejor de 3.',
    )

    await page.getByRole('button', { name: 'Empezar' }).click()
    await expect(page.getByText(/Ronda 1 · Tu pregunta/)).toBeVisible()
    await capture(
      page,
      '02-participante',
      '18-combate-pregunta-1',
      'Combate · ronda 1',
      'Pregunta con temporizador de 10 segundos y cuatro opciones.',
    )

    await page.locator('button.snes-blockquote').first().click()
    await settle(page, 350)
    await capture(
      page,
      '02-participante',
      '19-combate-pregunta-respondida',
      'Combate · respuesta enviada',
      'Respuesta marcada y opción correcta resaltada.',
    )

    await expect(page.getByText(/Ronda 1 resultado/)).toBeVisible({ timeout: 8_000 })
    await capture(
      page,
      '02-participante',
      '20-combate-resultado-1',
      'Combate · resultado de la ronda 1',
      'Ganador de la ronda y tiempos de cada jugador.',
    )

    await page.getByRole('button', { name: 'Siguiente ronda' }).click()
    await expect(page.getByText(/Ronda 2 · Tu pregunta/)).toBeVisible()
    await capture(
      page,
      '02-participante',
      '21-combate-pregunta-2',
      'Combate · ronda 2',
      'Segunda pregunta del combate.',
    )
    await page.locator('button.snes-blockquote').first().click()
    await expect(page.getByText(/Ronda 2 resultado/)).toBeVisible({ timeout: 8_000 })
    await capture(
      page,
      '02-participante',
      '22-combate-resultado-2',
      'Combate · resultado de la ronda 2',
      'Marcador parcial antes de la ronda decisiva.',
    )

    await page.getByRole('button', { name: 'Siguiente ronda' }).click()
    await expect(page.getByText(/Ronda 3 · Tu pregunta/)).toBeVisible()
    await capture(
      page,
      '02-participante',
      '23-combate-pregunta-3',
      'Combate · ronda 3',
      'Ronda decisiva del combate.',
    )
    await page.locator('button.snes-blockquote').first().click()
    await expect(page.getByText(/¡VICTORIA!|DERROTA|EMPATE/)).toBeVisible({ timeout: 10_000 })
    await settle(page, 800)
    await capture(
      page,
      '02-participante',
      '24-combate-final',
      'Combate · resultado final',
      'Resultado del combate con el marcador y las recompensas obtenidas.',
    )

    await spaNavigate(page, '/scan')
    await expect(page.getByRole('heading', { name: '📷 Escanear QR', exact: true })).toBeVisible()
    // Espera a que la camara simulada arranque (o a que la app reporte el fallo).
    await expect
      .poll(
        async () =>
          (await page.getByText('Buscando QR...').isVisible().catch(() => false)) ||
          (await page.getByText('Cámara no disponible').isVisible().catch(() => false)),
        { timeout: 15_000 },
      )
      .toBe(true)
    await capture(
      page,
      '02-participante',
      '25-escanear-qr',
      'Escanear QR',
      'Escáner de cámara (cámara simulada en la captura).',
    )

    await spaNavigate(page, '/talk-checkin', { payload: TALK_PAYLOAD })
    await expect(page.getByText(TALK_PAYLOAD.title)).toBeVisible()
    await capture(
      page,
      '02-participante',
      '26-checkin-charla',
      'Check-in de charla',
      'Resultado de escanear el QR de una charla, antes de confirmar.',
    )

    await page.getByRole('button', { name: 'Hacer check-in' }).click()
    await expect(page.getByText('¡Check-in registrado!')).toBeVisible()
    await settle(page, 700)
    await capture(
      page,
      '02-participante',
      '27-checkin-charla-confirmado',
      'Check-in confirmado',
      'Check-in registrado con la recompensa de +5 Aura Tech.',
    )

    await spaNavigate(page, '/qr-info', { payload: NPC_PAYLOAD })
    await expect(page.getByRole('heading', { name: 'NPC', exact: true })).toBeVisible()
    await capture(
      page,
      '02-participante',
      '28-qr-npc',
      'QR de NPC',
      'Ficha informativa de un NPC del evento.',
    )

    await spaNavigate(page, '/qr-info', { payload: MISSION_PAYLOAD })
    await expect(page.getByRole('heading', { name: 'Misión', exact: true })).toBeVisible()
    await capture(
      page,
      '02-participante',
      '29-qr-mision',
      'QR de misión',
      'QR que presenta una misión del evento.',
    )

    await spaNavigate(page, '/qr-info', { payload: OBJECT_PAYLOAD })
    await expect(page.getByRole('heading', { name: 'Objeto', exact: true })).toBeVisible()
    await expect(page.getByText('¡Objeto añadido a tu inventario!')).toBeVisible()
    await capture(
      page,
      '02-participante',
      '30-qr-objeto',
      'QR de objeto',
      'Objeto entregado automáticamente al inventario.',
    )

    await spaNavigate(page, '/qr-info', { payload: EVENT_PAYLOAD })
    await expect(page.getByRole('heading', { name: 'Evento', exact: true })).toBeVisible()
    await capture(
      page,
      '02-participante',
      '31-qr-evento',
      'QR de evento',
      'QR informativo de una actividad del evento.',
    )

    await spaNavigate(page, '/')
    await expect(page.getByRole('heading', { name: TEST_USER.name })).toBeVisible()
    await settle(page, 800)
    await capture(
      page,
      '02-participante',
      '32-home-actualizado',
      'Home tras la actividad',
      'Métricas, evolución y logros actualizados después de contactos, combate y check-in.',
    )

    await spaNavigate(page, '/inventory')
    await expect(page.getByRole('heading', { name: 'Inventario', exact: true })).toBeVisible()
    await expect(page.getByText('Café de Madrugada', { exact: true })).toBeVisible()
    await capture(
      page,
      '02-participante',
      '33-inventario-actualizado',
      'Inventario actualizado',
      'Inventario con los objetos obtenidos durante el recorrido.',
    )

    // -------------------------------------------------------------------------
    // 3. Panel de administración (misma sesión, rol admin)
    // -------------------------------------------------------------------------
    await test.step('Panel de administración', async () => {
      // Los toasts de logro/misión del recorrido anterior siguen montados
      // (se ocultan solos a los 3 s); se espera para que no tapen la cabecera.
      await settleWithoutToasts(page)
      await spaNavigate(page, '/admin')
      await expect(page.getByRole('heading', { name: 'Panel de administración' })).toBeVisible()
      await settle(page, 600)
      await capture(
        page,
        '03-admin',
        '01-panel-inicio',
        'Admin · inicio',
        'Estadísticas del evento y reparto de participantes por arquetipo y por rol.',
      )

      await spaNavigate(page, '/admin/users')
      await expect(page.getByRole('heading', { name: 'Usuarios registrados' })).toBeVisible()
      await settle(page, 600)
      await capture(
        page,
        '03-admin',
        '02-panel-usuarios',
        'Admin · usuarios',
        'Listado de usuarios con búsqueda, filtros por rol y arquetipo y cambio de rol.',
      )

      await spaNavigate(page, '/admin/flags')
      await expect(page.getByRole('heading', { name: '🚩 Feature flags' })).toBeVisible()
      await settle(page, 600)
      await capture(
        page,
        '03-admin',
        '03-panel-flags',
        'Admin · feature flags',
        'Interruptores para activar o desactivar funciones sin desplegar.',
      )

      await spaNavigate(page, '/admin/achievements')
      await expect(page.getByRole('button', { name: 'Nuevo logro' })).toBeVisible()
      await capture(
        page,
        '03-admin',
        '04-admin-logros',
        'Admin · logros',
        'CRUD de logros con condición, estado y objeto de recompensa.',
      )

      await page.getByRole('button', { name: 'Nuevo logro' }).click()
      await page.getByPlaceholder('Nombre del logro').fill('Ponente estrella')
      await page.getByPlaceholder('Cómo se consigue').fill('Asiste a la charla de un ponente estrella.')
      await capture(
        page,
        '03-admin',
        '05-admin-logro-formulario',
        'Admin · nuevo logro',
        'Formulario de alta de un logro con condición declarativa y objeto de recompensa.',
      )
      await page.getByRole('button', { name: 'Crear logro' }).click()
      await expect(page.getByText('Ponente estrella', { exact: true })).toBeVisible()
      await capture(
        page,
        '03-admin',
        '06-admin-logro-creado',
        'Admin · logro creado',
        'El nuevo logro aparece en el listado, listo para activarse o editarse.',
      )

      await spaNavigate(page, '/admin/objects')
      await expect(page.getByRole('button', { name: 'Nuevo objeto' })).toBeVisible()
      await capture(
        page,
        '03-admin',
        '07-admin-objetos',
        'Admin · objetos',
        'Catálogo de objetos con rareza, beneficio y estado.',
      )

      await page.getByRole('button', { name: 'Nuevo objeto' }).click()
      await page.getByPlaceholder('Nombre del objeto').fill('Pegatina BilboStack')
      await page.getByPlaceholder('Qué hace o representa').fill('Pegatina oficial del evento.')
      await capture(
        page,
        '03-admin',
        '08-admin-objeto-formulario',
        'Admin · nuevo objeto',
        'Formulario de alta de objeto con rareza, beneficio, icono y origen.',
      )
      await page.getByRole('button', { name: 'Crear objeto' }).click()
      await expect(page.getByText('Pegatina BilboStack', { exact: true })).toBeVisible()
      await capture(
        page,
        '03-admin',
        '09-admin-objeto-creado',
        'Admin · objeto creado',
        'El objeto creado queda disponible para logros, misiones y QRs.',
      )

      await spaNavigate(page, '/admin/qrs')
      await expect(page.getByRole('button', { name: 'Generar QR' })).toBeVisible()
      await capture(
        page,
        '03-admin',
        '10-admin-qrs',
        'Admin · códigos QR',
        'Generador de QR por tipo (charla, NPC, misión, objeto y evento).',
      )

      await page.getByLabel('Referencia').selectOption({ index: 1 })
      await settle(page, 300)
      await capture(
        page,
        '03-admin',
        '11-admin-qr-formulario',
        'Admin · QR de charla',
        'QR de charla con los datos autocompletados desde la referencia.',
      )

      await page.getByRole('button', { name: 'Generar QR' }).click()
      await expect(page.locator('img[alt^="QR de"]').first()).toBeVisible({ timeout: 10_000 })
      await settle(page, 600)
      await capture(
        page,
        '03-admin',
        '12-admin-qr-generado',
        'Admin · QR generado',
        'QR renderizado y listo para descargar o imprimir.',
      )

      await page.context().close()
    })
  })

  writeFileSync(path.join(OUT_DIR, 'README.md'), buildReadme())
  writeFileSync(path.join(OUT_DIR, 'galeria.html'), buildGallery())

  const pageErrors = problems.filter((problem) => problem.startsWith('pageerror:'))
  if (problems.length > 0) {
    console.log(`\nAvisos durante el recorrido (${problems.length}):`)
    for (const problem of problems) console.log(`- ${problem}`)
  }
  expect(pageErrors, 'la app no debe lanzar errores de página').toEqual([])
  expect(shots.length).toBeGreaterThan(0)
})
