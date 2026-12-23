import { expect, test } from '@playwright/test'
import {
  collectErrors,
  expectNoOverflow,
  loginUI,
  logoutUI,
  readStorage,
  SEED_PEOPLE,
  seedOnce,
  setFlagViaAdmin,
  skipUnlessIphone14,
  switchUser,
} from './pw-helpers'
import { TEST_USER } from './seed'

/**
 * U5 — Admin (10 pasos PW), U6 — Pantalla pública / proyector (8 pasos PW)
 * y criterio #3 (gestión completa del admin).
 *
 * Discrepancias con el guion original:
 * - El admin inicia sesión en `/login` con su cuenta (el seed usa Ada E2E).
 * - En modo `local` no existe red: "sin petición" se comprueba porque la
 *   sección desactivada no consulta el repositorio ni pinta datos (no hay
 *   endpoint HTTP que espiar). Además cada `browserContext` aísla su
 *   `localStorage`; los cambios de rol/flags se verifican en el mismo
 *   contexto cambiando la sesión activa.
 */

skipUnlessIphone14()

test.setTimeout(60_000)

const ADMIN_HEADING = 'Panel de administración'

const RANKING_FLAG_NAMES = [
  'Pantalla de evento · ranking Expertise total',
  'Pantalla de evento · ranking Expertise Developer',
  'Pantalla de evento · ranking Expertise UX / Design',
  'Pantalla de evento · ranking Expertise DevOps / Platform',
  'Pantalla de evento · ranking Expertise QA',
  'Pantalla de evento · ranking Expertise Product',
  'Pantalla de evento · ranking Expertise Management',
  'Pantalla de evento · ranking Expertise IA Engineer',
  'Pantalla de evento · ranking Expertise Multiclass',
  'Pantalla de evento · ranking Victorias',
  'Pantalla de evento · ranking Aura Tech',
]

const RANKING_PANEL_LABELS = [
  'Expertise total',
  'Expertise Developer',
  'Expertise UX / Design',
  'Expertise DevOps / Platform',
  'Expertise QA',
  'Expertise Product',
  'Expertise Management',
  'Expertise IA Engineer',
  'Expertise Multiclass',
  'Victorias',
  'Aura Tech',
]

test.describe('U5 — Admin', () => {
  test('U5 #1: entrar con cuenta admin y acceder al panel', async ({ page }) => {
    await seedOnce(page, { withSession: false })
    const errors = collectErrors(page)

    await loginUI(page, TEST_USER.email)
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    const adminLink = page.getByRole('link', { name: 'Admin', exact: true })
    await expect(adminLink).toBeVisible()
    await adminLink.click()
    await expect(page).toHaveURL(/\/admin$/)
    await expect(page.getByRole('heading', { name: ADMIN_HEADING })).toBeVisible()
    await expect(page.getByText('Ada E2E · Administrador')).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U5 #2: las seis páginas del panel cargan', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    const routes: Array<{
      path: string
      heading: string
      check: () => Promise<void>
    }> = [
      {
        path: '/admin',
        heading: '🧬 Reparto por arquetipo',
        check: async () => {
          await expect(page.getByRole('heading', { name: '🛡️ Reparto por rol' })).toBeVisible()
          await expect(page.getByLabel('Estadísticas del evento')).toBeVisible()
        },
      },
      {
        path: '/admin/users',
        heading: '👥 Usuarios registrados',
        check: async () => {
          await expect(page.getByText('8 de 8 · 1 admin · 7 participantes')).toBeVisible()
        },
      },
      {
        path: '/admin/flags',
        heading: '🚩 Feature flags',
        check: async () => {
          await expect(page.getByRole('switch', { name: /^Inventario:/ })).toBeVisible()
          await expect(page.getByRole('switch', { name: /^Misiones:/ })).toBeVisible()
          await expect(page.getByRole('switch', { name: /^Pantalla de evento · carrusel de monstruos:/ })).toBeVisible()
        },
      },
      {
        path: '/admin/achievements',
        heading: '🏅 Logros',
        check: async () => {
          await expect(page.getByText('12 definiciones · 12 activos')).toBeVisible()
        },
      },
      {
        path: '/admin/objects',
        heading: '📦 Objetos',
        check: async () => {
          await expect(page.getByText('16 definiciones · 16 activos')).toBeVisible()
        },
      },
      {
        path: '/admin/qrs',
        heading: '🔳 Códigos QR',
        check: async () => {
          await expect(page.getByRole('button', { name: 'Generar QR' })).toBeVisible()
        },
      },
    ]

    for (const route of routes) {
      await page.goto(route.path)
      await expect(page.getByRole('heading', { name: ADMIN_HEADING })).toBeVisible()
      await expect(page.getByRole('heading', { name: route.heading })).toBeVisible()
      await route.check()
      await expectNoOverflow(page, route.path)
    }

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U5 #3: usuarios — buscar, filtrar, cambiar rol a admin y volver', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto('/admin/users')
    await expect(page.getByText('8 de 8 · 1 admin · 7 participantes')).toBeVisible()

    const search = page.getByPlaceholder('Nombre o email')
    await search.fill('grace')
    await expect(page.getByText('1 de 8 · 1 admin · 7 participantes')).toBeVisible()
    const usersSection = page.locator('section[aria-label="Usuarios"]')
    await expect(usersSection.locator('li')).toHaveCount(1)
    await expect(usersSection).toContainText('Grace Ops')
    await expect(usersSection).not.toContainText('Ada E2E')

    // Buscar por email
    await search.fill('ada@bilbostack.test')
    await expect(usersSection.locator('li')).toHaveCount(1)
    await expect(usersSection).toContainText('Ada E2E')
    await search.fill('')

    const filters = page.locator('section[aria-label="Filtros de usuarios"]')
    const roleSelect = filters.locator('select').nth(0)
    const archetypeSelect = filters.locator('select').nth(1)

    // Filtrar por rol
    await roleSelect.selectOption('admin')
    await expect(page.getByText('1 de 8 · 1 admin · 7 participantes')).toBeVisible()
    await expect(usersSection.locator('li')).toHaveCount(1)
    await expect(usersSection).toContainText('Ada E2E')

    await roleSelect.selectOption('participant')
    await expect(usersSection.locator('li')).toHaveCount(7)
    await expect(usersSection).not.toContainText('Ada E2E')

    await roleSelect.selectOption('all')

    // Filtrar por arquetipo
    await archetypeSelect.selectOption('ux')
    await expect(usersSection.locator('li')).toHaveCount(1)
    await expect(usersSection).toContainText('Alan UX')
    await archetypeSelect.selectOption('all')
    await expect(usersSection.locator('li')).toHaveCount(8)

    // Cambiar un participante a admin y volver
    const graceRow = usersSection.locator('li').filter({ hasText: 'Grace Ops' })
    await expect(graceRow).toContainText('Participante')
    await graceRow.getByRole('button', { name: 'Hacer admin' }).click()
    await expect(graceRow.getByRole('button', { name: 'Quitar admin' })).toBeVisible()
    await expect(graceRow).toContainText('Administrador')
    await expect(page.getByText('8 de 8 · 2 admin · 6 participantes')).toBeVisible()

    let storedUsers = await readStorage<Array<{ id: string; role: string }>>(page, 'bilbostack_users')
    expect(storedUsers?.find((user) => user.id === SEED_PEOPLE.grace.id)?.role).toBe('admin')

    await graceRow.getByRole('button', { name: 'Quitar admin' }).click()
    await expect(graceRow.getByRole('button', { name: 'Hacer admin' })).toBeVisible()
    await expect(graceRow).toContainText('Participante')
    await expect(page.getByText('8 de 8 · 1 admin · 7 participantes')).toBeVisible()

    storedUsers = await readStorage<Array<{ id: string; role: string }>>(page, 'bilbostack_users')
    expect(storedUsers?.find((user) => user.id === SEED_PEOPLE.grace.id)?.role).toBe('participant')

    const selfRow = usersSection.locator('li').filter({ hasText: 'Ada E2E' })
    await expect(selfRow.getByRole('button', { name: 'Quitar admin' })).toBeDisabled()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U5 #4: flags — activar y desactivar los 15 flags (2 generales + 13 de pantalla de evento)', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    const flags: Array<{ name: string; initial: boolean }> = [
      { name: 'Inventario', initial: true },
      { name: 'Misiones', initial: true },
      { name: 'Pantalla de evento · carrusel de monstruos', initial: true },
      ...RANKING_FLAG_NAMES.map(name => ({ name, initial: true })),
      { name: 'Pantalla de evento · QR', initial: true },
    ]

    await page.goto('/admin/flags')
    await expect(page.getByRole('heading', { name: '🚩 Feature flags' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '📺 Pantalla del evento' })).toBeVisible()

    for (const flag of flags) {
      const initialToggle = page.getByRole('switch', { name: new RegExp(`^${flag.name}:`) })
      await expect(initialToggle).toHaveAttribute('aria-checked', String(flag.initial))

      await setFlagViaAdmin(page, flag.name, !flag.initial)
      await setFlagViaAdmin(page, flag.name, flag.initial)
    }

    const storedFlags = await readStorage<Record<string, boolean>>(page, 'bilbostack_feature_flags')
    expect(storedFlags).toMatchObject({
      inventory: true,
      missions: true,
      resultsMonsters: true,
      resultsRankingsExpertise: true,
      resultsRankingsExpertiseDeveloper: true,
      resultsRankingsExpertiseUx: true,
      resultsRankingsExpertiseDevops: true,
      resultsRankingsExpertiseQa: true,
      resultsRankingsExpertiseProduct: true,
      resultsRankingsExpertiseManagement: true,
      resultsRankingsExpertiseIa: true,
      resultsRankingsExpertiseMulticlass: true,
      resultsRankingsWins: true,
      resultsRankingsAura: true,
      resultsQr: true,
    })

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U5 #4b: el paginado configurable desde admin se aplica a Contactos', async ({ page }) => {
    const contacts = Array.from({ length: 12 }, (_, index) => ({
      userId: `e2e-extra-${String(index).padStart(3, '0')}`,
      name: `Contacto ${index + 1}`,
      email: `contacto-${index + 1}@bilbostack.test`,
      archetype: 'developer',
      connectedAt: `2027-01-01T10:${String(index).padStart(2, '0')}:00.000Z`,
      origin: 'contact',
    }))
    await seedOnce(page, {
      mutate: (seed) => {
        seed['bilbostack_contacts_e2e-user-000'] = JSON.stringify(contacts)
      },
    })
    const errors = collectErrors(page)

    await page.goto('/admin/flags')
    await expect(page.getByRole('heading', { name: '🚩 Feature flags' })).toBeVisible()
    const input = page.getByLabel('Elementos por página')
    await expect(input).toHaveValue('20')
    await input.fill('5')
    await page.getByRole('button', { name: 'Guardar ajuste' }).click()
    await expect(page.getByText('Ajuste guardado.')).toBeVisible()

    await page.goto('/contacts')
    await expect(page.getByRole('heading', { name: 'Contactos', exact: true })).toBeVisible()
    await expect(page.locator('main button.snes-blockquote')).toHaveCount(5)
    await expect(page.getByText('Página 1 de 3')).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U5 #5: los flags apagados ocultan la función al participante y bloquean la URL', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await setFlagViaAdmin(page, 'Inventario', false)
    await setFlagViaAdmin(page, 'Misiones', false)

    await switchUser(page, SEED_PEOPLE.grace.id)
    await expect(page.getByRole('heading', { name: 'Grace Ops', exact: true })).toBeVisible()

    // P1: la Home ya no tiene bloques de Inventario/Misiones/Contactos.
    await expect(page.getByRole('button', { name: /Inventario/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Contactos/ })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /Misiones/ })).toHaveCount(0)

    await page.goto('/inventory')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Grace Ops', exact: true })).toBeVisible()

    await page.goto('/missions')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Grace Ops', exact: true })).toBeVisible()

    // Al reactivarlos vuelven a estar disponibles.
    await switchUser(page, TEST_USER.id)
    await setFlagViaAdmin(page, 'Inventario', true)
    await setFlagViaAdmin(page, 'Misiones', true)
    await switchUser(page, SEED_PEOPLE.grace.id)
    await page.goto('/inventory')
    await expect(page).toHaveURL(/\/inventory$/)
    await expect(page.getByRole('heading', { name: 'Inventario' })).toBeVisible()
    await page.goto('/missions')
    await expect(page).toHaveURL(/\/missions$/)
    await expect(page.getByRole('heading', { name: 'Misiones' })).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U5 #6: logros — crear con objeto, editar, desactivar/activar y eliminar', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)
    page.on('dialog', (dialog) => void dialog.accept())

    await page.goto('/admin/achievements')
    await expect(page.getByText('12 definiciones · 12 activos')).toBeVisible()
    const list = page.locator('section[aria-label="Logros"] li')

    // Crear con objeto de recompensa
    await page.getByRole('button', { name: 'Nuevo logro' }).click()
    const form = page.locator('section[aria-label="Logros"] form')
    await page.getByLabel('Nombre', { exact: true }).fill('Logro de prueba E2E')
    await page.getByLabel('Descripción', { exact: true }).fill('Se desbloquea en el test')
    await form.locator('select').nth(0).selectOption('battles')
    await page.getByLabel('Objetivo', { exact: true }).fill('2')
    await form.locator('select').nth(1).selectOption('object-03')
    await page.getByRole('button', { name: 'Crear logro' }).click()

    await expect(page.getByText('13 definiciones · 13 activos')).toBeVisible()
    const createdRow = list.filter({ hasText: 'Logro de prueba E2E' })
    await expect(createdRow).toBeVisible()
    await expect(createdRow).toContainText('Se desbloquea en el test')
    await expect(createdRow).toContainText('Combates jugados ≥ 2')

    const achievementStore = await readStorage<{
      created: Array<{ name: string; objectId?: string; conditionType?: string; conditionTarget?: number }>
    }>(page, 'bilbostack_achievement_definitions')
    const createdDefinition = achievementStore?.created.find(
      (definition) => definition.name === 'Logro de prueba E2E',
    )
    expect(createdDefinition?.objectId).toBe('object-03')
    expect(createdDefinition?.conditionType).toBe('battles')
    expect(createdDefinition?.conditionTarget).toBe(2)

    // Editar
    await createdRow.getByRole('button', { name: 'Editar', exact: true }).click()
    await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Logro de prueba E2E')
    await page.getByLabel('Nombre', { exact: true }).fill('Logro E2E editado')
    await page.getByLabel('Descripción', { exact: true }).fill('Descripción actualizada')
    await page.getByRole('button', { name: 'Guardar cambios' }).click()

    const updatedRow = list.filter({ hasText: 'Logro E2E editado' })
    await expect(updatedRow).toBeVisible()
    await expect(updatedRow).toContainText('Descripción actualizada')
    await expect(list.filter({ hasText: 'Logro de prueba E2E' })).toHaveCount(0)

    // Desactivar / reactivar
    await updatedRow.getByRole('button', { name: 'Desactivar', exact: true }).click()
    await expect(updatedRow.getByText('Inactivo', { exact: true })).toBeVisible()
    await expect(page.getByText('13 definiciones · 12 activos')).toBeVisible()
    await updatedRow.getByRole('button', { name: 'Activar', exact: true }).click()
    await expect(updatedRow.getByText('Activo', { exact: true })).toBeVisible()
    await expect(page.getByText('13 definiciones · 13 activos')).toBeVisible()

    // Eliminar
    await updatedRow.getByRole('button', { name: 'Eliminar', exact: true }).click()
    await expect(list.filter({ hasText: 'Logro E2E editado' })).toHaveCount(0)
    await expect(page.getByText('12 definiciones · 12 activos')).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U5 #7: objetos — crear, editar, desactivar/activar y eliminar', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)
    page.on('dialog', (dialog) => void dialog.accept())

    await page.goto('/admin/objects')
    await expect(page.getByText('16 definiciones · 16 activos')).toBeVisible()
    const list = page.locator('section[aria-label="Objetos"] li')

    // Crear
    await page.getByRole('button', { name: 'Nuevo objeto' }).click()
    const form = page.locator('section[aria-label="Objetos"] form')
    await page.getByLabel('Nombre', { exact: true }).fill('Objeto de prueba E2E')
    await page.getByLabel('Descripción', { exact: true }).fill('Regalo del test')
    await form.locator('select').nth(0).selectOption({ label: 'Épico' })
    await form.locator('select').nth(1).selectOption('AuraTechBoost')
    await page.getByLabel('Beneficio', { exact: true }).fill('Aura extra')
    await page.getByLabel('Valor del beneficio', { exact: true }).fill('2')
    await page.getByRole('button', { name: 'Crear objeto' }).click()

    await expect(page.getByText('17 definiciones · 17 activos')).toBeVisible()
    const createdRow = list.filter({ hasText: 'Objeto de prueba E2E' })
    await expect(createdRow).toBeVisible()
    await expect(createdRow).toContainText('Regalo del test')
    await expect(createdRow).toContainText('Épico · AuraTechBoost +2')

    const objectStore = await readStorage<{ created: Array<{ name: string; rarity: string; benefitType: string; benefitValue: number }> }>(
      page,
      'bilbostack_object_definitions',
    )
    const createdDefinition = objectStore?.created.find(
      (definition) => definition.name === 'Objeto de prueba E2E',
    )
    expect(createdDefinition?.rarity).toBe('Épico')
    expect(createdDefinition?.benefitType).toBe('AuraTechBoost')
    expect(createdDefinition?.benefitValue).toBe(2)

    // Editar
    await createdRow.getByRole('button', { name: 'Editar', exact: true }).click()
    await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Objeto de prueba E2E')
    await page.getByLabel('Nombre', { exact: true }).fill('Objeto E2E editado')
    await page.getByLabel('Descripción', { exact: true }).fill('Regalo actualizado')
    await page.getByRole('button', { name: 'Guardar cambios' }).click()

    const updatedRow = list.filter({ hasText: 'Objeto E2E editado' })
    await expect(updatedRow).toBeVisible()
    await expect(updatedRow).toContainText('Regalo actualizado')
    await expect(list.filter({ hasText: 'Objeto de prueba E2E' })).toHaveCount(0)

    // Desactivar / reactivar
    await updatedRow.getByRole('button', { name: 'Desactivar', exact: true }).click()
    await expect(updatedRow.getByText('Inactivo', { exact: true })).toBeVisible()
    await expect(page.getByText('17 definiciones · 16 activos')).toBeVisible()
    await updatedRow.getByRole('button', { name: 'Activar', exact: true }).click()
    await expect(updatedRow.getByText('Activo', { exact: true })).toBeVisible()
    await expect(page.getByText('17 definiciones · 17 activos')).toBeVisible()

    // Eliminar
    await updatedRow.getByRole('button', { name: 'Eliminar', exact: true }).click()
    await expect(list.filter({ hasText: 'Objeto E2E editado' })).toHaveCount(0)
    await expect(page.getByText('16 definiciones · 16 activos')).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U5 #9: el enlace “Resultados públicos” del menú admin abre la pantalla del evento', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: ADMIN_HEADING })).toBeVisible()
    const link = page.getByRole('link', { name: /Resultados públicos/ })
    await expect(link).toBeVisible()
    await link.click()
    await expect(page).toHaveURL(/\/dashboard-public-results$/)
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U5 #10: /dashboard-public-results refleja las secciones según los flags', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto('/dashboard-public-results')
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()
    await expect(page.locator('section[aria-label="Monstruos de los participantes"]')).toBeVisible()
    await expect(page.locator('section[aria-label="Rankings"]')).toBeVisible()
    await expect(page.getByRole('heading', { name: '🔳 QR del evento' })).toBeVisible()
    await expectNoOverflow(page, 'dashboard-public-results con todos los flags')

    await setFlagViaAdmin(page, 'Pantalla de evento · carrusel de monstruos', false)
    await page.goto('/dashboard-public-results')
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()
    await expect(page.locator('section[aria-label="Monstruos de los participantes"]')).toHaveCount(0)
    await expect(page.getByText('👾 Monstruos de los participantes')).toHaveCount(0)
    await expect(page.locator('section[aria-label="Rankings"]')).toBeVisible()
    await expect(page.getByRole('heading', { name: '🔳 QR del evento' })).toBeVisible()

    for (const name of RANKING_FLAG_NAMES) {
      await setFlagViaAdmin(page, name, false)
    }
    await page.goto('/dashboard-public-results')
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()
    await expect(page.locator('section[aria-label="Monstruos de los participantes"]')).toHaveCount(0)
    await expect(page.locator('section[aria-label="Rankings"]')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '🔳 QR del evento' })).toBeVisible()

    await setFlagViaAdmin(page, 'Pantalla de evento · QR', false)
    await page.goto('/dashboard-public-results')
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()
    await expect(page.locator('section[aria-label="Monstruos de los participantes"]')).toHaveCount(0)
    await expect(page.locator('section[aria-label="Rankings"]')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '🔳 QR del evento' })).toHaveCount(0)

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U5 #11: /admin refresca los datos cada 30 s', async ({ page }) => {
    await page.clock.install()
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: ADMIN_HEADING })).toBeVisible()
    const participantsStat = page
      .locator('section[aria-label="Estadísticas del evento"] > div')
      .filter({ hasText: 'Participantes' })
      .locator('p')
      .nth(1)
    await expect(participantsStat).toHaveText('8')

    // Otro dispositivo registra un usuario: el panel debe verlo al refrescar.
    await page.evaluate(() => {
      const users = JSON.parse(localStorage.getItem('bilbostack_users') ?? '[]') as unknown[]
      users.push({
        id: 'e2e-user-008',
        email: 'nuevo@bilbostack.test',
        name: 'Nuevo Participante',
        archetype: 'developer',
        role: 'participant',
        createdAt: '2027-01-01T12:00:00.000Z',
      })
      localStorage.setItem('bilbostack_users', JSON.stringify(users))
    })

    // Antes de 30 s no se ha refrescado.
    await page.clock.runFor(25_000)
    await expect(participantsStat).toHaveText('8')

    await page.clock.runFor(5_000)
    await expect(participantsStat).toHaveText('9')

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U5 #12: cerrar sesión deja /admin inaccesible', async ({ page }) => {
    await seedOnce(page)
    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: ADMIN_HEADING })).toBeVisible()

    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    await logoutUI(page)

    await page.goto('/admin')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'BILBOSTACK 2027' })).toBeVisible()

    await page.goto('/admin/users')
    await expect(page).toHaveURL(/\/login$/)
  })
})

const RESULTS_URL = '/dashboard-public-results'

test.describe('U6 — Pantalla pública / proyector', () => {
  test('U6 #2: el carrusel de monstruos rota cada 6 s', async ({ page }) => {
    await page.clock.install()
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto(RESULTS_URL)
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()
    const carousel = page.locator('section[aria-label="Monstruos de los participantes"]')
    const figures = carousel.locator('[data-active="true"] figure')
    await expect(figures).toHaveCount(6)
    await expect(figures.filter({ hasText: 'Grace Ops' })).toHaveCount(1)

    // 8 participantes en el seed → 2 páginas (6 + 2).
    await page.clock.runFor(6_000)
    await expect(figures).toHaveCount(2)
    await expect(figures.filter({ hasText: 'Barbara Mng' })).toHaveCount(1)
    await expect(figures.filter({ hasText: 'Grace Ops' })).toHaveCount(0)

    await page.clock.runFor(6_000)
    await expect(figures).toHaveCount(6)
    await expect(figures.filter({ hasText: 'Grace Ops' })).toHaveCount(1)

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U6 #3: no se muestran emails en la pantalla pública', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto(RESULTS_URL)
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()
    await expect(page.locator('section[aria-label="Rankings"]')).toBeVisible()

    const bodyText = await page.locator('body').innerText()
    expect(bodyText).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/)
    expect(bodyText).not.toContain('@bilbostack.test')
    for (const person of Object.values(SEED_PEOPLE)) {
      expect(bodyText).not.toContain(person.email)
    }
    await expect(page.getByText(TEST_USER.email)).toHaveCount(0)

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U6 #4 y #5: rankings top 5 en 11 paneles y QR real de acceso a la app', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto(RESULTS_URL)
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()

    const rankings = page.locator('section[aria-label="Rankings"]')
    await expect(rankings).toBeVisible()
    const panels = rankings.locator('section')
    await expect(panels).toHaveCount(11)
    for (const label of RANKING_PANEL_LABELS) {
      await expect(rankings.getByRole('heading', { name: new RegExp(label) })).toBeVisible()
    }
    await expect(rankings.getByRole('heading', { name: /Contactos/i })).toHaveCount(0)
    for (let index = 0; index < 11; index++) {
      const items = panels.nth(index).locator('ol li')
      await expect(items).toHaveCount(5)
      await expect(items.first()).toContainText('1')
      await expect(items.first()).not.toContainText('@')
    }
    // Grace Ops lidera Aura Tech en el seed (44) y el top 5 deja fuera a los últimos.
    const auraPanel = panels.filter({ hasText: 'Aura Tech' }).first()
    await expect(auraPanel.locator('ol li').first()).toContainText('Grace Ops')

    // QR real del evento: codifica la URL de la app.
    await expect(page.getByRole('heading', { name: '🔳 QR del evento' })).toBeVisible()
    const qr = page.getByRole('img', { name: 'QR del evento' })
    await expect(qr).toBeVisible()
    await expect(qr).toHaveAttribute('src', /^data:image\/png;base64,/)
    await expect(page.getByText('Escanea para acceder a la app')).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U6 #6: apagar resultsMonsters oculta la sección y evita consultar participantes', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)
    const requestedUrls: string[] = []
    page.on('request', (request) => requestedUrls.push(request.url()))

    await setFlagViaAdmin(page, 'Pantalla de evento · carrusel de monstruos', false)
    await page.goto(RESULTS_URL)
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()
    await expect(page.locator('section[aria-label="Monstruos de los participantes"]')).toHaveCount(0)
    await expect(page.getByText('👾 Monstruos de los participantes')).toHaveCount(0)
    await expect(page.locator('section[aria-label="Rankings"]')).toBeVisible()
    await expect(page.getByRole('heading', { name: '🔳 QR del evento' })).toBeVisible()

    // En modo local no hay red; comprobamos que no se pidió ningún endpoint
    // de participantes y que la sección no renderiza datos.
    expect(requestedUrls.filter((url) => url.includes('/dashboard/participants'))).toEqual([])

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U6 #7: apagar el flag de un panel oculta solo ese panel de ranking', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await setFlagViaAdmin(page, 'Pantalla de evento · ranking Aura Tech', false)
    await page.goto(RESULTS_URL)
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()
    await expect(page.locator('section[aria-label="Rankings"]')).toBeVisible()
    await expect(page.locator('section[aria-label="Rankings"]').getByRole('heading', { name: /Aura Tech/i })).toHaveCount(0)
    await expect(page.locator('section[aria-label="Rankings"]').getByRole('heading', { name: /Expertise total/i })).toBeVisible()
    await expect(page.locator('section[aria-label="Monstruos de los participantes"]')).toBeVisible()
    await expect(page.getByRole('heading', { name: '🔳 QR del evento' })).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U6 #8: apagar el QR oculta el panel del QR', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await setFlagViaAdmin(page, 'Pantalla de evento · QR', false)
    await page.goto(RESULTS_URL)
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '🔳 QR del evento' })).toHaveCount(0)
    await expect(page.getByRole('img', { name: 'QR del evento' })).toHaveCount(0)
    await expect(page.locator('section[aria-label="Monstruos de los participantes"]')).toBeVisible()
    await expect(page.locator('section[aria-label="Rankings"]')).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U6 #9: refresco cada 30 s solo con la pestaña visible', async ({ page }) => {
    await page.clock.install()
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto(RESULTS_URL)
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()
    const auraPanel = page
      .locator('section[aria-label="Rankings"] section')
      .filter({ hasText: 'Aura Tech' })
      .first()
    await expect(auraPanel.locator('ol li').first()).toContainText('Grace Ops')

    // Otro dispositivo sube el Aura de Alan UX: el ranking se actualiza a los 30 s.
    await page.evaluate(() => {
      const key = 'bilbostack_metrics_e2e-user-003'
      const metrics = JSON.parse(localStorage.getItem(key) ?? '{}') as { auraTech?: number }
      metrics.auraTech = 999
      localStorage.setItem(key, JSON.stringify(metrics))
    })
    await page.clock.runFor(30_000)
    await expect(auraPanel.locator('ol li').first()).toContainText('Alan UX')

    // Con la pestaña oculta no se refresca aunque pasen 30 s.
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      })
      const key = 'bilbostack_metrics_e2e-user-005'
      const metrics = JSON.parse(localStorage.getItem(key) ?? '{}') as { auraTech?: number }
      metrics.auraTech = 1500
      localStorage.setItem(key, JSON.stringify(metrics))
    })
    await page.clock.runFor(30_000)
    await expect(auraPanel.locator('ol li').first()).toContainText('Alan UX')
    await expect(auraPanel).not.toContainText('Barbara Mng')

    // Al volver a ser visible se recarga al momento.
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect(auraPanel.locator('ol li').first()).toContainText('Barbara Mng')

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })
})

test.describe('Criterio #3 — Gestión completa del admin', () => {
  test('Criterio #3: el admin gestiona usuarios, flags, logros, objetos y QRs', async ({ page }) => {
    test.setTimeout(90_000)
    await seedOnce(page)
    const errors = collectErrors(page)
    page.on('dialog', (dialog) => void dialog.accept())

    // Usuarios: participante -> admin -> participante
    await page.goto('/admin/users')
    const usersSection = page.locator('section[aria-label="Usuarios"]')
    const graceRow = usersSection.locator('li').filter({ hasText: 'Grace Ops' })
    await graceRow.getByRole('button', { name: 'Hacer admin' }).click()
    await expect(graceRow.getByRole('button', { name: 'Quitar admin' })).toBeVisible()
    await graceRow.getByRole('button', { name: 'Quitar admin' }).click()
    await expect(graceRow.getByRole('button', { name: 'Hacer admin' })).toBeVisible()

    // Flags: apagar y encender
    await setFlagViaAdmin(page, 'Inventario', false)
    await setFlagViaAdmin(page, 'Inventario', true)

    // Logros: crear y eliminar
    await page.goto('/admin/achievements')
    const achievementsList = page.locator('section[aria-label="Logros"] li')
    await page.getByRole('button', { name: 'Nuevo logro' }).click()
    await page.getByLabel('Nombre', { exact: true }).fill('Logro criterio E2E')
    await page.getByLabel('Descripción', { exact: true }).fill('Creado desde el criterio #3')
    await page.getByRole('button', { name: 'Crear logro' }).click()
    const achievementRow = achievementsList.filter({ hasText: 'Logro criterio E2E' })
    await expect(achievementRow).toBeVisible()
    await achievementRow.getByRole('button', { name: 'Eliminar', exact: true }).click()
    await expect(achievementRow).toHaveCount(0)

    // Objetos: crear y eliminar
    await page.goto('/admin/objects')
    const objectsList = page.locator('section[aria-label="Objetos"] li')
    await page.getByRole('button', { name: 'Nuevo objeto' }).click()
    await page.getByLabel('Nombre', { exact: true }).fill('Objeto criterio E2E')
    await page.getByLabel('Descripción', { exact: true }).fill('Creado desde el criterio #3')
    await page.getByRole('button', { name: 'Crear objeto' }).click()
    const objectRow = objectsList.filter({ hasText: 'Objeto criterio E2E' })
    await expect(objectRow).toBeVisible()
    await objectRow.getByRole('button', { name: 'Eliminar', exact: true }).click()
    await expect(objectRow).toHaveCount(0)

    // QRs: generar, comprobar descarga/impresión y eliminar
    await page.goto('/admin/qrs')
    await expect(page.getByRole('heading', { name: '🔳 Códigos QR' })).toBeVisible()
    const qrForm = page.locator('section[aria-label="Códigos QR"] form')
    await qrForm.locator('select').first().selectOption('npc')
    await page.getByLabel('Identificador', { exact: true }).fill('npc-e2e')
    await page.getByLabel('Etiqueta', { exact: true }).fill('NPC de prueba')
    await page.getByLabel('Descripción', { exact: true }).fill('QR generado desde el criterio #3')
    await page.getByRole('button', { name: 'Generar QR' }).click()

    const qrRow = page.locator('section[aria-label="Códigos QR"] li').filter({ hasText: 'NPC de prueba' })
    await expect(qrRow).toBeVisible()
    const qrImage = page.getByAltText('QR de NPC de prueba')
    await expect(qrImage).toBeVisible()
    const download = qrRow.getByRole('link', { name: 'Descargar' })
    await expect(download).toHaveAttribute('download', 'qr-npc-npc-de-prueba.png')
    await expect(qrRow.getByRole('button', { name: 'Imprimir' })).toBeEnabled()

    const storedQrs = await readStorage<Array<{ type: string; label: string; payload: { type: string } }>>(
      page,
      'bilbostack_admin_qrs',
    )
    expect(storedQrs).toHaveLength(1)
    expect(storedQrs?.[0].type).toBe('npc')
    expect(storedQrs?.[0].payload.type).toBe('npc')

    await qrRow.getByRole('button', { name: 'Eliminar', exact: true }).click()
    await expect(qrRow).toHaveCount(0)
    await expect(page.getByText('Todavía no hay QR generados.')).toBeVisible()
    expect(await readStorage<unknown[]>(page, 'bilbostack_admin_qrs')).toEqual([])

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })
})
