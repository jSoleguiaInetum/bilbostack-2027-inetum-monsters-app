import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { buildSeed, isRelevantConsoleError, TEST_USER } from './seed'
import { QUESTIONS } from '../src/lib/questions'

/**
 * Helpers de la suite funcional generada a partir de los pasos marcados como
 * 🤖 PW en `documentacion/04-plan-y-riesgos/pruebas-con-usuarios.html`.
 *
 * Limitaciones conocidas del modo `local` (se documentan en los tests):
 * - Cada `browserContext` tiene su propio `localStorage`, así que las
 *   interacciones "entre dos usuarios" se simulan cambiando la sesión en el
 *   mismo contexto (o copiando el storage entre contextos en multi-dispositivo).
 * - `signInWithEmail` no valida la contraseña (solo el email existe).
 * - No hay cámara real: los escaneos se simulan navegando con el `state` que
 *   produce el escáner (`spaNavigate`), igual que en `journey.spec.ts`.
 * - No existen peticiones HTTP en modo local, así que "sin petición" se
 *   comprueba por el comportamiento visible (sección oculta) y no por red.
 */

export const SEED_MARKER = '__e2e_seeded_v1'

export interface SeedOptions {
  withSession?: boolean
  /** Fuerza la sesión inicial a otro usuario del seed (p. ej. `e2e-user-003`). */
  sessionUser?: string
  flags?: Partial<Record<
    | 'inventory'
    | 'missions'
    | 'resultsMonsters'
    | 'resultsRankingsExpertise'
    | 'resultsRankingsExpertiseDeveloper'
    | 'resultsRankingsExpertiseUx'
    | 'resultsRankingsExpertiseDevops'
    | 'resultsRankingsExpertiseQa'
    | 'resultsRankingsExpertiseProduct'
    | 'resultsRankingsExpertiseManagement'
    | 'resultsRankingsExpertiseIa'
    | 'resultsRankingsExpertiseMulticlass'
    | 'resultsRankingsWins'
    | 'resultsRankingsAura'
    | 'resultsQr',
    boolean
  >>
  mutate?: (seed: Record<string, string>) => void
}

function applySeedOptions(seed: Record<string, string>, options: SeedOptions): void {
  if (options.flags) {
    const current = JSON.parse(seed['bilbostack_feature_flags'] ?? '{}')
    seed['bilbostack_feature_flags'] = JSON.stringify({ ...current, ...options.flags })
  }
  options.mutate?.(seed)
  if (options.sessionUser) {
    const users = JSON.parse(seed['bilbostack_users'] ?? '[]') as Array<{ id: string }>
    const user = users.find((candidate) => candidate.id === options.sessionUser)
    if (!user) throw new Error(`Usuario seed no encontrado: ${options.sessionUser}`)
    seed['bilbostack_session'] = JSON.stringify(user)
  }
}

/**
 * Siembra el estado local UNA sola vez por contexto (marca en localStorage).
 * A diferencia de `seedLocalStorage`, las recargas y navegaciones posteriores
 * conservan los cambios hechos por la app (necesario para persistencia,
 * multi-pestaña, refrescos y CRUD).
 */
export async function seedOnce(page: Page, options: SeedOptions = {}): Promise<void> {
  const seed = buildSeed({ withSession: options.withSession })
  applySeedOptions(seed, options)

  await page.addInitScript(({ entries, marker }) => {
    if (window.localStorage.getItem(marker)) return
    for (const [key, value] of Object.entries(entries)) {
      window.localStorage.setItem(key, value)
    }
    window.localStorage.setItem(marker, '1')
  }, { entries: seed, marker: SEED_MARKER })
}

/** Igual que `seedOnce` pero para un contexto creado a mano (multi-dispositivo). */
export async function seedContextOnce(
  context: BrowserContext,
  options: SeedOptions = {},
): Promise<void> {
  const seed = buildSeed({ withSession: options.withSession })
  applySeedOptions(seed, options)

  await context.addInitScript((arg) => {
    const { entries, marker } = arg as { entries: Record<string, string>; marker: string }
    if (window.localStorage.getItem(marker)) return
    for (const [key, value] of Object.entries(entries)) {
      window.localStorage.setItem(key, value)
    }
    window.localStorage.setItem(marker, '1')
  }, { entries: seed, marker: SEED_MARKER })
}

export function skipUnlessIphone14(): void {
  // oxlint-disable-next-line no-empty-pattern
  test.beforeEach(({}, testInfo) => {
    test.skip(
      testInfo.project.name !== 'iphone-14',
      'Suite funcional PW: se ejecuta una sola vez en el proyecto iphone-14',
    )
  })
}

/** Navegación por el router de React sin recargar el documento. */
export async function spaNavigate(page: Page, to: string, state?: unknown): Promise<void> {
  await page.evaluate(({ to, state }) => {
    const current = window.history.state as { idx?: number } | null
    window.history.pushState(
      {
        usr: state ?? null,
        key: `pw-${Date.now()}-${Math.random()}`,
        idx: (current?.idx ?? 0) + 1,
      },
      '',
      to,
    )
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, { to, state })
  await page.waitForTimeout(250)
}

export interface CollectedErrors {
  errors: string[]
  pageErrors: string[]
}

export function collectErrors(page: Page): CollectedErrors {
  const collected: CollectedErrors = { errors: [], pageErrors: [] }
  page.on('console', (message) => {
    if (message.type() === 'error' && isRelevantConsoleError(message.text())) {
      collected.errors.push(message.text())
    }
  })
  page.on('pageerror', (error) => {
    collected.pageErrors.push(error.message)
  })
  return collected
}

export async function measureOverflow(page: Page) {
  return page.evaluate(() => {
    const doc = document.documentElement
    const body = document.body
    return {
      docScroll: doc.scrollWidth,
      docClient: doc.clientWidth,
      bodyScroll: body.scrollWidth,
      bodyClient: body.clientWidth,
    }
  })
}

export async function expectNoOverflow(page: Page, label: string): Promise<void> {
  const overflow = await measureOverflow(page)
  expect(overflow.docScroll, `${label} desborda horizontalmente (doc)`).toBeLessThanOrEqual(
    overflow.docClient + 1,
  )
  expect(overflow.bodyScroll, `${label} desborda horizontalmente (body)`).toBeLessThanOrEqual(
    overflow.bodyClient + 1,
  )
}

export async function expectNoNavOverflow(page: Page, label: string): Promise<void> {
  const nav = page.locator('nav').first()
  if (await nav.count()) {
    const navOverflow = await nav.evaluate((element) => ({
      scroll: element.scrollWidth,
      client: element.clientWidth,
    }))
    expect(
      navOverflow.scroll,
      `${label}: la nav inferior no entra en 375 px`,
    ).toBeLessThanOrEqual(navOverflow.client + 1)
  }
}

export async function loginUI(page: Page, email: string, password = 'secreto123'): Promise<void> {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'BILBOSTACK 2027' })).toBeVisible()
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

export interface RegisterOptions {
  name: string
  email: string
  password?: string
  confirm?: string
  archetype?: string
}

export async function registerUI(page: Page, options: RegisterOptions): Promise<void> {
  await page.goto('/register')
  await page.locator('#register-name').fill(options.name)
  await page.locator('#register-email').fill(options.email)
  await page.locator('#register-password').fill(options.password ?? 'secreto123')
  await page.locator('#register-confirm').fill(options.confirm ?? options.password ?? 'secreto123')
  await page.getByRole('button', { name: 'Siguiente →' }).click()
  await expect(page.getByText('Elige tu arquetipo')).toBeVisible()
  if (options.archetype) {
    await page.getByRole('button', { name: new RegExp(options.archetype) }).first().click()
  }
  await page.getByRole('button', { name: 'Confirmar arquetipo' }).click()
}

export async function logoutUI(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Salir', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
}

/** Cambia la sesión activa en el mismo contexto local (simula otro usuario). */
export async function switchUser(page: Page, userId: string): Promise<void> {
  await page.evaluate((id) => {
    const users = JSON.parse(localStorage.getItem('bilbostack_users') ?? '[]') as Array<{ id: string }>
    const next = users.find((candidate) => candidate.id === id)
    if (!next) throw new Error(`Usuario seed no encontrado: ${id}`)
    localStorage.setItem('bilbostack_session', JSON.stringify(next))
  }, userId)
  await page.reload()
}

export async function readStorage<T>(page: Page, key: string): Promise<T | null> {
  return page.evaluate((storageKey) => {
    const raw = localStorage.getItem(storageKey)
    return raw ? (JSON.parse(raw) as unknown) : null
  }, key) as Promise<T | null>
}

export async function writeStorage(page: Page, key: string, value: unknown): Promise<void> {
  await page.evaluate(({ storageKey, nextValue }) => {
    localStorage.setItem(storageKey, JSON.stringify(nextValue))
  }, { storageKey: key, nextValue: value })
}

export async function setUserMetrics(
  page: Page,
  userId: string,
  metrics: { expertise: number; auraTech: number; history?: unknown[] },
): Promise<void> {
  const history = metrics.history ?? [
    { action: 'contact', expertise: 0, auraTech: 2, timestamp: '2027-01-01T10:00:00.000Z' },
  ]
  await writeStorage(page, `bilbostack_metrics_${userId}`, {
    expertise: metrics.expertise,
    auraTech: metrics.auraTech,
    history,
  })
}

export const UUID = {
  ada: TEST_USER.id,
  grace: 'e2e-user-001',
  linus: 'e2e-user-002',
  alan: 'e2e-user-003',
  edsger: 'e2e-user-004',
  barbara: 'e2e-user-005',
  andrej: 'e2e-user-006',
  alanKay: 'e2e-user-007',
} as const

export const TALK_PAYLOAD = {
  type: 'talk' as const,
  talkId: 'reconstruyendo-equipo-plataforma-ted-lasso',
  title: 'Reconstruyendo un equipo de Plataforma con el playbook de Ted Lasso',
  speaker: 'Anastasia Kondratieva',
}

export const NPC_PAYLOAD = {
  type: 'npc' as const,
  npcId: 'npc-01',
  name: 'Guardián del stand',
  description: 'Un NPC del evento que custodia los objetos legendarios.',
}

export const MISSION_PAYLOAD = {
  type: 'mission' as const,
  missionId: 'mission-network-3',
  name: 'Red de tres',
  description: 'Consigue 3 contactos para completar la misión.',
}

export const OBJECT_PAYLOAD = {
  type: 'object' as const,
  objectId: 'object-03',
  name: 'Café de Madrugada',
  description: 'El combustible de todo developer. Despierta tu Expertise.',
}

export const EVENT_PAYLOAD = {
  type: 'event' as const,
  eventId: 'event-karaoke',
  name: 'Karaoke de cierre',
  description: 'Encuentro informal al terminar las charlas del día.',
}

export function personPayload(user: {
  id: string
  name: string
  email: string
  archetype: string
}) {
  return {
    type: 'person' as const,
    userId: user.id,
    name: user.name,
    email: user.email,
    archetype: user.archetype,
  }
}

export const SEED_PEOPLE = {
  ada: { id: 'e2e-user-000', name: 'Ada E2E', email: 'ada@bilbostack.test', archetype: 'developer' },
  grace: { id: 'e2e-user-001', name: 'Grace Ops', email: 'grace@bilbostack.test', archetype: 'devops' },
  linus: { id: 'e2e-user-002', name: 'Linus QA', email: 'linus@bilbostack.test', archetype: 'qa' },
  alan: { id: 'e2e-user-003', name: 'Alan UX', email: 'alan@bilbostack.test', archetype: 'ux' },
  edsger: { id: 'e2e-user-004', name: 'Edsger PM', email: 'edsger@bilbostack.test', archetype: 'product' },
  barbara: { id: 'e2e-user-005', name: 'Barbara Mng', email: 'barbara@bilbostack.test', archetype: 'management' },
  andrej: { id: 'e2e-user-006', name: 'Andrej IA', email: 'andrej@bilbostack.test', archetype: 'ia' },
  alanKay: { id: 'e2e-user-007', name: 'Alan Kay', email: 'alan-k@bilbostack.test', archetype: 'multiclass' },
}

const UX_CORRECT_OPTION: Record<string, string> = {
  '¿Qué ley de UX dice que los usuarios pasan más tiempo en otros sitios que en el tuyo?': 'Ley de Jakob',
  '¿Cuántos elementos puede retener la memoria de trabajo según Miller?': '7 ± 2',
  '¿Qué técnica de investigación UX observa al usuario usando el producto?': 'Test de usabilidad',
  '¿Qué principio de Gestalt agrupa elementos cercanos?': 'Proximidad',
  '¿Qué es un wireframe?': 'Esquema estructural de baja fidelidad',
  '¿Qué ratio de contraste mínimo recomienda WCAG AA para texto normal?': '4.5:1',
}

const DEV_CORRECT_OPTION: Record<string, string> = {
  '¿Qué patrón de diseño usa un objeto para crear otros objetos?': 'Factory',
  '¿Cuál es la complejidad de búsqueda en un HashMap?': 'O(1)',
  '¿Qué principio SOLID dice que una clase debe tener una sola razón para cambiar?': 'SRP',
  '¿Qué estructura de datos usa LIFO?': 'Pila',
  '¿Qué es un deadlock?': 'Bloqueo mutuo entre procesos',
  '¿Qué tipo de testing prueba unidades individuales de código?': 'Unitario',
}

const ALL_CORRECT_OPTIONS: Record<string, string> = Object.fromEntries(
  QUESTIONS.map(question => [question.text, question.options[question.correctIndex]]),
)

export function correctOptionForQuestion(questionText: string): string | null {
  const key = questionText.trim()
  return ALL_CORRECT_OPTIONS[key] ?? UX_CORRECT_OPTION[key] ?? DEV_CORRECT_OPTION[key] ?? null
}

export function correctUxOption(questionText: string): string | null {
  return UX_CORRECT_OPTION[questionText.trim()] ?? null
}

/**
 * Completa un combate de 3 rondas desde la pantalla de introducción.
 * Devuelve el texto del resultado final (¡VICTORIA!, DERROTA o EMPATE).
 */
export async function playBattle(
  page: Page,
  mode: 'correct' | 'wrong' = 'correct',
): Promise<string> {
  await expect(page.getByRole('heading', { name: '⚔️ COMBATE ⚔️' })).toBeVisible()
  await page.getByRole('button', { name: 'Empezar', exact: true }).click()

  for (let round = 1; round <= 3; round++) {
    await expect(page.getByText(`Ronda ${round} · Tu pregunta`)).toBeVisible()
    const questionText = (await page.locator('p.text-white.text-xs').first().innerText()).trim()
    const correct = correctOptionForQuestion(questionText)
    const optionButtons = page.locator('button.snes-blockquote')
    if (mode === 'correct' && correct) {
      await optionButtons.filter({ hasText: correct }).first().click()
    } else if (mode === 'wrong' && correct) {
      await optionButtons.filter({ hasNotText: correct }).first().click()
    } else {
      await optionButtons.first().click()
    }

    if (round < 3) {
      await expect(page.getByText(`Ronda ${round} resultado`)).toBeVisible({ timeout: 6_000 })
      await page.getByRole('button', { name: 'Siguiente ronda' }).click()
    } else {
      const outcome = page.getByText(/^(¡VICTORIA!|DERROTA|EMPATE)$/)
      await expect(outcome).toBeVisible({ timeout: 8_000 })
      return (await outcome.innerText()).trim()
    }
  }
  throw new Error('El combate no terminó')
}

/** Copia todo `localStorage` de una página a otra (simula sincronización). */
export async function syncStorage(source: Page, target: Page): Promise<void> {
  const snapshot = await source.evaluate(() => {
    const entries: Record<string, string> = {}
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index)
      if (key && key.startsWith('bilbostack_')) {
        const value = localStorage.getItem(key)
        if (value !== null) entries[key] = value
      }
    }
    return entries
  })

  await target.evaluate((entries) => {
    for (const [key, value] of Object.entries(entries)) {
      localStorage.setItem(key, value)
    }
  }, snapshot)
}

/** Pulsa un switch de feature flag en `/admin/flags` hasta dejarlo en `enabled`. */
export async function setFlagViaAdmin(
  page: Page,
  name: string,
  enabled: boolean,
): Promise<void> {
  await page.goto('/admin/flags')
  await expect(page.getByRole('heading', { name: '🚩 Feature flags' })).toBeVisible()
  const selector = new RegExp(`^${name}:`)
  const toggle = page.getByRole('switch', { name: selector })
  await expect(toggle).toBeEnabled()
  const current = (await toggle.getAttribute('aria-checked')) === 'true'
  if (current !== enabled) {
    await toggle.click()
    await expect(
      page.getByRole('switch', {
        name: `${name}: ${enabled ? 'habilitado' : 'deshabilitado'}`,
        exact: true,
      }),
    ).toBeVisible()
  }
}

export async function startBattleViaUserCard(
  page: Page,
  target: { id: string; name: string; email: string; archetype: string },
): Promise<void> {
  await spaNavigate(page, `/user/${target.id}`, { payload: personPayload(target) })
  await expect(page.getByRole('heading', { name: '👤 Participante encontrado' })).toBeVisible()
  await page.getByRole('button', { name: /Combatir/ }).click()
  await expect(page.getByRole('heading', { name: '⚔️ COMBATE ⚔️' })).toBeVisible()
}

/** Instala el reloj falso de Playwright antes de navegar. */
export async function installClock(page: Page): Promise<void> {
  await page.clock.install()
}
