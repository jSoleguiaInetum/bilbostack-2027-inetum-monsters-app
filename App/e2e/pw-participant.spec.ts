import { expect, test, type Page } from '@playwright/test'
import {
  collectErrors,
  expectNoOverflow,
  expectNoNavOverflow,
  installClock,
  loginUI,
  logoutUI,
  personPayload,
  playBattle,
  registerUI,
  SEED_PEOPLE,
  seedContextOnce,
  seedOnce,
  setFlagViaAdmin,
  skipUnlessIphone14,
  spaNavigate,
  switchUser,
  syncStorage,
  TALK_PAYLOAD,
  readStorage,
  writeStorage,
} from './pw-helpers'

/**
 * Participante estándar (U1, 10 pasos), segundo participante (U2, 5 pasos),
 * interacciones cruzadas 12 #7/#8/#10 y criterios #2/#4/#6/#7.
 *
 * Discrepancias del guion original respecto al código actual:
 * - `/my-monster` redirige a `/` (Home unificada); los logros recientes se
 *   consultan en `/achievements` y la evolución en el panel `Evolución`.
 * - `/rankings` y `/dashboard` refrescan cada 60 s (la pantalla de evento
 *   `/dashboard-public-results` es la que refresca cada 30 s).
 * - En modo local no hay servidor ni peticiones HTTP: cada `browserContext`
 *   aísla su `localStorage`. Las interacciones entre dos usuarios se simulan
 *   secuencialmente en el mismo contexto (ver `switchUser`).
 */
skipUnlessIphone14()

const MONSTER_LAYERS = ['aura', 'body', 'pattern', 'eyes', 'mouth', 'accessory', 'badge']

async function waitForMonster(page: Page, root = 'main'): Promise<string> {
  const nameLocator = page.locator(`${root} section p.text-xl`).first()
  await expect(nameLocator).not.toHaveText(/^…$/)
  await page.waitForFunction(
    (selector) => {
      const images = Array.from(document.querySelectorAll(selector)) as HTMLImageElement[]
      return images.length >= 7 && images.every((image) => image.complete && image.naturalWidth > 0)
    },
    'img[src^="/monster-assets/"]',
  )
  return (await nameLocator.innerText()).trim()
}

async function monsterSnapshot(page: Page): Promise<{ name: string; layers: string[] }> {
  const name = await waitForMonster(page)
  const layers = await page.$$eval('img[src^="/monster-assets/"]', (images) =>
    images.map((image) => image.getAttribute('src') ?? ''),
  )
  for (const layer of MONSTER_LAYERS) {
    expect(
      await page.locator(`img[alt="${layer}"]`).count(),
      `falta la capa ${layer} del monstruo`,
    ).toBeGreaterThan(0)
  }
  return { name, layers }
}

async function metricValue(page: Page, label: 'Expertise' | 'Aura Tech'): Promise<string> {
  return (
    (await page.getByRole('progressbar', { name: label }).getAttribute('aria-valuenow')) ?? ''
  )
}

test.setTimeout(60_000)

test.describe('U1 — Participante estándar', () => {
  test('U1 #1-2: registro válido con arquetipo y criatura determinista', async ({ page }) => {
    await seedOnce(page, { withSession: false })
    const errors = collectErrors(page)

    await registerUI(page, {
      name: 'Nora Nueva',
      email: 'nora@bilbostack.test',
      password: 'secreto123',
      archetype: 'Developer',
    })

    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Nora Nueva', exact: true })).toBeVisible()
    await expect(page.getByText('Developer', { exact: true }).first()).toBeVisible()

    const users = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_users') ?? '[]'),
    ) as Array<{ id: string; email: string; name: string; archetype: string; role: string }>
    const created = users.find((user) => user.email === 'nora@bilbostack.test')
    expect(created, 'el usuario registrado debe persistir').toBeTruthy()
    expect(created?.name).toBe('Nora Nueva')
    expect(created?.archetype).toBe('developer')
    expect(created?.role).toBe('participant')

    const first = await monsterSnapshot(page)

    // Misma criatura tras recargar y tras cerrar sesión y volver a entrar.
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Nora Nueva', exact: true })).toBeVisible()
    expect(await monsterSnapshot(page)).toEqual(first)

    await logoutUI(page)
    await loginUI(page, 'nora@bilbostack.test', 'secreto123')
    await expect(page.getByRole('heading', { name: 'Nora Nueva', exact: true })).toBeVisible()
    expect(await monsterSnapshot(page)).toEqual(first)

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U1 #3: /my-monster redirige a la Home con monstruo, métricas, próxima evolución y logros', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto('/my-monster')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()

    await waitForMonster(page)
    expect(await metricValue(page, 'Expertise')).toBe('34')
    expect(await metricValue(page, 'Aura Tech')).toBe('27')

    // Próxima evolución en el panel de evolución de la Home.
    await page.getByRole('button', { name: /Evolución/ }).click()
    const evolutionPanel = page.locator('#panel-evolution')
    await expect(evolutionPanel).toBeVisible()
    await expect(evolutionPanel.getByRole('heading', { name: 'Progreso de evolución' })).toBeVisible()
    await expect(evolutionPanel.getByText(/Siguiente:/)).toBeVisible()
    await expect(evolutionPanel.getByText(/Evolución III/)).toBeVisible()
    await expect(evolutionPanel.getByText(/\(61\/120\)/)).toBeVisible()

    // Los logros recientes viven en /achievements (la Home actual no los pinta).
    await page.goto('/achievements')
    await expect(page.getByRole('heading', { name: '🏆 Logros', exact: true })).toBeVisible()
    await expect(page.getByText('3 / 12 desbloqueados')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Compartir Primer contacto' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Compartir Networker' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Compartir Experto' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'First Blood (bloqueado)' })).toBeDisabled()

    // Los desbloqueados (3 en el seed) se listan primero; después los bloqueados.
    const achievementCards = page.locator('main .grid > button')
    await expect(achievementCards.nth(0)).toBeEnabled()
    await expect(achievementCards.nth(1)).toBeEnabled()
    await expect(achievementCards.nth(2)).toBeEnabled()
    await expect(achievementCards.nth(3)).toBeDisabled()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U1 #4: accesos de 1 tap de la Home y visibilidad según flags', async ({ page }) => {
    await seedOnce(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()

    const nav = page.locator('nav').first()
    await expect(nav.getByRole('button', { name: /Monstruo/ })).toHaveAttribute('aria-current', 'page')

    // Mi QR y Escanear en la Home (el botón de Escanear también existe en el nav inferior)
    const homeMain = page.locator('main')
    await expect(homeMain.getByRole('button', { name: 'Mi QR', exact: true })).toBeVisible()
    await expect(homeMain.getByRole('button', { name: 'Escanear', exact: true })).toBeVisible()
    await homeMain.getByRole('button', { name: 'Mi QR', exact: true }).click()
    await expect(page).toHaveURL(/\/qr$/)
    await expect(page.getByRole('heading', { name: 'Mi Código QR' })).toBeVisible()

    // Paneles de la criatura con flags activos
    await nav.getByRole('button', { name: /Monstruo/ }).click()
    await expect(page).toHaveURL(/\/$/)
    await page.getByRole('button', { name: /Evolución/ }).click()
    await expect(page.locator('#panel-evolution')).toBeVisible()
    await page.getByRole('button', { name: /Inventario/ }).click()
    await expect(page.locator('#panel-inventory')).toBeVisible()
    await expect(page.locator('#panel-inventory').getByRole('link', { name: 'Ver todo' })).toHaveAttribute('href', '/inventory')
    await page.getByRole('button', { name: /Historial/ }).click()
    await expect(page.locator('#panel-history')).toBeVisible()
    await page.getByRole('button', { name: /Contactos/ }).click()
    const contactsPanel = page.locator('#panel-contacts')
    await expect(contactsPanel).toBeVisible()
    await expect(contactsPanel.getByRole('link', { name: 'Ver todos' })).toHaveAttribute('href', '/contacts')
    await expect(contactsPanel.getByRole('link', { name: /Misiones/ })).toHaveAttribute('href', '/missions')

    // Tabs inferiores: Escanear, Logros y Rankings
    await nav.getByRole('button', { name: /Escanear/ }).click()
    await expect(page).toHaveURL(/\/scan$/)
    await expect(page.getByRole('heading', { name: '📷 Escanear QR', exact: true })).toBeVisible()
    await nav.getByRole('button', { name: /Logros/ }).click()
    await expect(page).toHaveURL(/\/achievements$/)
    await nav.getByRole('button', { name: /Rankings/ }).click()
    await expect(page).toHaveURL(/\/rankings$/)

    // Con los flags apagados desaparecen Inventario y Misiones.
    await writeStorage(page, 'bilbostack_feature_flags', {
      inventory: false,
      missions: false,
      resultsMonsters: true,
      resultsRankings: true,
      resultsQr: true,
    })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /Inventario/ })).toHaveCount(0)
    await page.getByRole('button', { name: /Contactos/ }).click()
    await expect(page.locator('#panel-contacts')).toBeVisible()
    await expect(page.getByRole('link', { name: /Misiones/ })).toHaveCount(0)
  })

  test('U1 #5: /qr muestra el QR personal', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto('/qr')
    await expect(page.getByRole('heading', { name: 'Mi Código QR' })).toBeVisible()
    await expect(page.getByText('Muestra este código para interactuar')).toBeVisible()
    const qr = page.getByRole('img', { name: 'Mi QR' })
    await expect(qr).toBeVisible()
    await expect(qr).toHaveAttribute('src', /^data:image\/png;base64,/)
    await expect(page.getByText('Ada E2E', { exact: true })).toBeVisible()
    await expect(page.getByText('Al escanear tu QR, pueden:')).toBeVisible()
    await expect(page.getByText(/Retarte a un combate/)).toBeVisible()
    await expect(page.getByText(/Añadirte como contacto/)).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U1 #9 + 12 #7: logro con objeto de recompensa, toast y entrega en inventario', async ({ page }) => {
    await seedOnce(page, {
      mutate: (seed) => {
        // Evita que se desbloqueen otros logros base en la misma acción.
        // Todos los logros base ya desbloqueados: así el único toast que se
        // encola tras el check-in es el del logro personalizado con objeto.
        const baseIds = [
          'first-contact', 'networker', 'social-butterfly', 'first-blood',
          'gladiator', 'battle-veteran', 'diverse-network', 'all-archetypes',
          'expert', 'aura-master', 'evolved', 'max-evolution',
        ]
        seed['bilbostack_achievements_e2e-user-000'] = JSON.stringify(
          baseIds.map((id, index) => ({
            id,
            unlockedAt: `2027-01-01T10:${String(index).padStart(2, '0')}:00.000Z`,
          })),
        )
        seed['bilbostack_achievement_definitions'] = JSON.stringify({
          created: [
            {
              id: 'pw-logro-objeto',
              name: 'Logro con objeto PW',
              description: 'Desbloquea un objeto al participar',
              icon: '🎁',
              hidden: false,
              isActive: true,
              conditionType: 'contacts',
              conditionTarget: 3,
              objectId: 'object-03',
            },
          ],
          updated: {},
          deleted: [],
        })
      },
    })
    const errors = collectErrors(page)

    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()

    await spaNavigate(page, '/talk-checkin', { payload: TALK_PAYLOAD })
    await page.getByRole('button', { name: 'Hacer check-in' }).click()
    await expect(page.getByText('¡Check-in registrado!')).toBeVisible()
    await expect(page.getByText('✨ +5 Aura Tech')).toBeVisible()

    // Toast de logro desbloqueado
    await expect(page.getByText('LOGRO DESBLOQUEADO')).toBeVisible()
    await expect(page.getByText('Logro con objeto PW')).toBeVisible()

    // El logro queda desbloqueado en /achievements y el objeto en el inventario.
    await page.goto('/achievements')
    await expect(page.getByRole('heading', { name: '🏆 Logros', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Compartir Logro con objeto PW' })).toBeVisible()

    await page.goto('/inventory')
    await expect(page.getByRole('heading', { name: 'Inventario', exact: true })).toBeVisible()
    await expect(page.getByText('Café de Madrugada', { exact: true })).toBeVisible()

    const inventory = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_inventory_e2e-user-000') ?? '[]'),
    ) as Array<{ objectId: string; source: string }>
    expect(inventory).toContainEqual(
      expect.objectContaining({ objectId: 'object-03', source: 'achievement' }),
    )

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U1 #10: /inventory y /missions solo con los flags activos', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto('/inventory')
    await expect(page.getByRole('heading', { name: 'Inventario', exact: true })).toBeVisible()
    await expect(page.getByText('3 objetos')).toBeVisible()
    await expect(page.getByText('Teclado Mecánico', { exact: true })).toBeVisible()

    await page.goto('/missions')
    await expect(page.getByRole('heading', { name: 'Misiones', exact: true })).toBeVisible()
    await expect(page.getByText('Primera charla', { exact: true })).toBeVisible()
    await expect(page.getByText('Primer movimiento', { exact: true })).toBeVisible()

    await writeStorage(page, 'bilbostack_feature_flags', {
      inventory: false,
      missions: false,
      resultsMonsters: true,
      resultsRankings: true,
      resultsQr: true,
    })
    await page.goto('/inventory')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    await page.goto('/missions')
    await expect(page).toHaveURL(/\/$/)

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U1 #12: /rankings con 4 categorías, top 20, posición propia y refresco de 60 s', async ({ page }) => {
    await installClock(page)
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto('/rankings')
    await expect(page.getByRole('heading', { name: '📊 Rankings', exact: true })).toBeVisible()
    await expect(page.getByText('Top 20 · se actualiza cada minuto')).toBeVisible()
    await expect(page.getByText('8 jugadores')).toBeVisible()

    const tabs = page.getByRole('tab')
    await expect(tabs).toHaveCount(4)
    expect((await tabs.allInnerTexts()).map((text) => text.trim())).toEqual([
      'Aura Tech',
      'Expertise',
      'Contactos',
      'Victorias',
    ])
    await expect(page.locator('#rankings-panel li')).toHaveCount(8)

    // Posición propia en la categoría activa (Aura Tech: 27)
    const ownRow = page.locator('#rankings-panel li[aria-current="true"]')
    await expect(ownRow).toContainText('Ada E2E')
    await expect(ownRow).toContainText('(Tú)')
    await expect(ownRow).toContainText('27')

    // Resto de categorías con la posición propia
    await page.getByRole('tab', { name: 'Expertise' }).click()
    await expect(page.getByRole('tab', { name: 'Expertise' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('#rankings-panel li[aria-current="true"]')).toContainText('34')
    await page.getByRole('tab', { name: 'Contactos' }).click()
    await expect(page.locator('#rankings-panel li[aria-current="true"]')).toContainText('3')
    await page.getByRole('tab', { name: 'Victorias' }).click()
    await expect(page.locator('#rankings-panel li[aria-current="true"]')).toContainText('1')

    // Refresco: cambia la puntuación de otro usuario y avanza el reloj 60 s.
    await page.getByRole('tab', { name: 'Aura Tech' }).click()
    await writeStorage(page, 'bilbostack_metrics_e2e-user-006', {
      expertise: 37,
      auraTech: 999,
      history: [
        { action: 'contact', expertise: 0, auraTech: 2, timestamp: '2027-01-01T10:00:00.000Z' },
      ],
    })
    await page.clock.runFor(60_000)
    const andrejRow = page.locator('#rankings-panel li').filter({ hasText: 'Andrej IA' })
    await expect(andrejRow).toContainText('999')

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U1 #13: cerrar sesión y reentrar conserva criatura, métricas y contactos', async ({ page }) => {
    await seedOnce(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()

    const before = await monsterSnapshot(page)
    const beforeExpertise = await metricValue(page, 'Expertise')
    const beforeAura = await metricValue(page, 'Aura Tech')
    const beforeContacts = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_contacts_e2e-user-000') ?? '[]'),
    ) as Array<{ userId: string }>

    await logoutUI(page)
    await loginUI(page, 'ada@bilbostack.test', 'secreto123')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()

    expect(await monsterSnapshot(page)).toEqual(before)
    expect(await metricValue(page, 'Expertise')).toBe(beforeExpertise)
    expect(await metricValue(page, 'Aura Tech')).toBe(beforeAura)
    await page.getByRole('button', { name: /Contactos/ }).click()
    const contactsPanel = page.locator('#panel-contacts')
    await expect(contactsPanel).toBeVisible()
    for (const contact of beforeContacts.slice(0, 4)) {
      const name = await page.evaluate((id) => {
        const users = JSON.parse(localStorage.getItem('bilbostack_users') ?? '[]') as Array<{ id: string; name: string }>
        return users.find((user) => user.id === id)?.name ?? id
      }, contact.userId)
      await expect(contactsPanel.getByText(name, { exact: true })).toBeVisible()
    }
  })
})

test.describe('U2 — Participante con otro arquetipo', () => {
  test('U2 #1: registro con un arquetipo distinto', async ({ page }) => {
    await seedOnce(page, { withSession: false })
    const errors = collectErrors(page)

    await registerUI(page, {
      name: 'Uma UX',
      email: 'uma.ux@bilbostack.test',
      password: 'secreto123',
      archetype: 'UX / Design',
    })

    await expect(page.getByRole('heading', { name: 'Uma UX', exact: true })).toBeVisible()
    await expect(page.getByText('UX / Design', { exact: true }).first()).toBeVisible()
    const users = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_users') ?? '[]'),
    ) as Array<{ email: string; archetype: string }>
    expect(users.find((user) => user.email === 'uma.ux@bilbostack.test')?.archetype).toBe('ux')
    await waitForMonster(page)

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U2 #2 + #6: ciclo completo (contacto, combate, check-in) e historial de métricas', async ({ page }) => {
    test.setTimeout(90_000)
    await seedOnce(page, { withSession: false })
    const errors = collectErrors(page)

    await registerUI(page, {
      name: 'Uma UX',
      email: 'uma.ux@bilbostack.test',
      password: 'secreto123',
      archetype: 'UX / Design',
    })
    await expect(page.getByRole('heading', { name: 'Uma UX', exact: true })).toBeVisible()
    const newUser = await page.evaluate(() => JSON.parse(localStorage.getItem('bilbostack_session') ?? 'null')) as { id: string }

    // 1) Añadir contacto con U1 (Ada, developer) escaneando su QR.
    await spaNavigate(page, `/user/${SEED_PEOPLE.ada.id}`, {
      state: undefined,
      payload: personPayload(SEED_PEOPLE.ada),
    })
    await expect(page.getByRole('heading', { name: '👤 Participante encontrado' })).toBeVisible()
    await page.getByRole('button', { name: /Añadir contacto/ }).click()
    await expect(page.getByRole('button', { name: /Añadir contacto/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Combatir/ })).toBeVisible()

    // 2) Librar un combate contra un usuario con el que no ha combatido.
    await spaNavigate(page, `/battle/${SEED_PEOPLE.grace.id}`, {
      name: SEED_PEOPLE.grace.name,
      email: SEED_PEOPLE.grace.email,
      archetype: SEED_PEOPLE.grace.archetype,
    })
    await expect(page.getByRole('heading', { name: '⚔️ COMBATE ⚔️' })).toBeVisible()
    await page.evaluate(() => { Math.random = () => 0.99 })
    const outcome = await playBattle(page, 'correct')
    expect(outcome).toBe('¡VICTORIA!')
    await expect(page.getByText(/Grace Ops\s+se ha añadido como contacto/)).toBeVisible()
    await page.getByRole('button', { name: 'Volver a Inicio' }).click()
    await expect(page.getByRole('heading', { name: 'Uma UX', exact: true })).toBeVisible()

    // 3) Check-in de charla
    await spaNavigate(page, '/talk-checkin', { payload: TALK_PAYLOAD })
    await page.getByRole('button', { name: 'Hacer check-in' }).click()
    await expect(page.getByText('¡Check-in registrado!')).toBeVisible()
    await expect(page.getByText('✨ +5 Aura Tech')).toBeVisible()

    // Historial en localStorage: todas las recompensas quedan reflejadas.
    const metrics = await page.evaluate((id) =>
      JSON.parse(localStorage.getItem(`bilbostack_metrics_${id}`) ?? '{}'),
      newUser.id,
    ) as { expertise: number; auraTech: number; history: Array<{ action: string; expertise: number; auraTech: number }> }
    const actions = metrics.history.map((entry) => entry.action)
    expect(actions).toContain('contact_add')
    expect(actions).toContain('question_correct')
    expect(actions).toContain('battle_win')
    expect(actions).toContain('talk_checkin')
    expect(actions).toContain('mission_complete')
    expect(metrics.expertise).toBeGreaterThan(0)
    expect(metrics.auraTech).toBeGreaterThan(0)

    const contacts = await page.evaluate((id) =>
      JSON.parse(localStorage.getItem(`bilbostack_contacts_${id}`) ?? '[]'),
      newUser.id,
    ) as Array<{ userId: string; origin?: string }>
    expect(contacts).toEqual(expect.arrayContaining([
      expect.objectContaining({ userId: SEED_PEOPLE.ada.id }),
      expect.objectContaining({ userId: SEED_PEOPLE.grace.id, origin: 'battle_win' }),
    ]))

    // Panel Historial de la Home
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Uma UX', exact: true })).toBeVisible()
    await page.getByRole('button', { name: /Historial/ }).click()
    const historyPanel = page.locator('#panel-history')
    await expect(historyPanel).toBeVisible()
    await expect(historyPanel.getByText('Check-in de charla')).toBeVisible()
    await expect(historyPanel.getByText('Victoria en combate')).toBeVisible()
    await expect(historyPanel.getByText(/Respuesta correcta/).first()).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U2 #3: /contacts muestra los iconos de origen 🤝, ⚔️👑, ⚔️💀 y ⚔️🤗', async ({ page }) => {
    await seedOnce(page, {
      mutate: (seed) => {
        seed['bilbostack_contacts_e2e-user-000'] = JSON.stringify([
          {
            userId: SEED_PEOPLE.grace.id,
            name: SEED_PEOPLE.grace.name,
            email: SEED_PEOPLE.grace.email,
            archetype: SEED_PEOPLE.grace.archetype,
            connectedAt: '2027-01-01T10:00:00.000Z',
            origin: 'contact',
          },
          {
            userId: SEED_PEOPLE.linus.id,
            name: SEED_PEOPLE.linus.name,
            email: SEED_PEOPLE.linus.email,
            archetype: SEED_PEOPLE.linus.archetype,
            connectedAt: '2027-01-01T10:01:00.000Z',
            origin: 'battle_win',
          },
          {
            userId: SEED_PEOPLE.alan.id,
            name: SEED_PEOPLE.alan.name,
            email: SEED_PEOPLE.alan.email,
            archetype: SEED_PEOPLE.alan.archetype,
            connectedAt: '2027-01-01T10:02:00.000Z',
            origin: 'battle_loss',
          },
          {
            userId: SEED_PEOPLE.edsger.id,
            name: SEED_PEOPLE.edsger.name,
            email: SEED_PEOPLE.edsger.email,
            archetype: SEED_PEOPLE.edsger.archetype,
            connectedAt: '2027-01-01T10:03:00.000Z',
            origin: 'battle_draw',
          },
        ])
      },
    })
    const errors = collectErrors(page)

    await page.goto('/contacts')
    await expect(page.getByRole('heading', { name: 'Contactos', exact: true })).toBeVisible()

    await expect(page.getByRole('button', { name: /Grace Ops/ })).toContainText('🤝')
    await expect(page.getByRole('button', { name: /Linus QA/ })).toContainText('⚔️👑')
    await expect(page.getByRole('button', { name: /Alan UX/ })).toContainText('⚔️💀')
    await expect(page.getByRole('button', { name: /Edsger PM/ })).toContainText('⚔️🤗')

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U2 #3b: Historial y Contactos se paginan de 20 en 20 elementos', async ({ page }) => {
    const contacts = Array.from({ length: 25 }, (_, index) => ({
      userId: `e2e-extra-${String(index).padStart(3, '0')}`,
      name: `Contacto ${index + 1}`,
      email: `contacto-${index + 1}@bilbostack.test`,
      archetype: 'developer',
      connectedAt: `2027-01-01T10:${String(index).padStart(2, '0')}:00.000Z`,
      origin: 'contact',
    }))
    const history = Array.from({ length: 25 }, (_, index) => ({
      action: 'contact_add',
      expertise: 0,
      auraTech: 2,
      timestamp: `2027-01-01T10:${String(index).padStart(2, '0')}:00.000Z`,
    }))

    await seedOnce(page, {
      mutate: (seed) => {
        seed['bilbostack_contacts_e2e-user-000'] = JSON.stringify(contacts)
        seed['bilbostack_metrics_e2e-user-000'] = JSON.stringify({
          expertise: 34,
          auraTech: 27,
          history,
        })
      },
    })
    const errors = collectErrors(page)

    await page.goto('/contacts')
    await expect(page.getByRole('heading', { name: 'Contactos', exact: true })).toBeVisible()
    await expect(page.locator('main button.snes-blockquote')).toHaveCount(20)
    await expect(page.getByText('Página 1 de 2')).toBeVisible()

    await page.getByRole('button', { name: 'Página siguiente' }).click()
    await expect(page.locator('main button.snes-blockquote')).toHaveCount(5)
    await expect(page.getByText('Página 2 de 2')).toBeVisible()

    await page.goto('/')
    await page.getByRole('button', { name: /Historial/ }).click()
    const historyPanel = page.locator('#panel-history')
    await expect(historyPanel).toBeVisible()
    await expect(historyPanel.locator('ol li')).toHaveCount(20)
    await historyPanel.getByRole('button', { name: 'Página siguiente' }).click()
    await expect(historyPanel.locator('ol li')).toHaveCount(5)
    await expect(historyPanel.getByText('Página 2 de 2')).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U2 #4: ambos usuarios aparecen en las 4 categorías de /rankings', async ({ page }) => {
    await seedOnce(page)
    await page.goto('/rankings')
    await expect(page.getByRole('heading', { name: '📊 Rankings', exact: true })).toBeVisible()

    for (const tab of ['Aura Tech', 'Expertise', 'Contactos', 'Victorias']) {
      await page.getByRole('tab', { name: tab }).click()
      const panel = page.locator('#rankings-panel')
      await expect(panel.getByText('Ada E2E', { exact: false }), `${tab}: falta U1`).toBeVisible()
      await expect(panel.getByText('Grace Ops', { exact: false }), `${tab}: falta U2`).toBeVisible()
    }
  })
})

test.describe('Interacciones cruzadas (sección 12)', () => {
  test('12 #8: dos usuarios con arquetipos distintos se añaden como contactos', async ({ page }) => {
    // Edsger (product) y Andrej (ia) no son contactos entre sí en el seed.
    await seedOnce(page, { withSession: false, sessionUser: SEED_PEOPLE.edsger.id })
    const errors = collectErrors(page)

    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Edsger PM', exact: true })).toBeVisible()

    await spaNavigate(page, `/user/${SEED_PEOPLE.andrej.id}`, {
      payload: personPayload(SEED_PEOPLE.andrej),
    })
    await expect(page.getByRole('heading', { name: '👤 Participante encontrado' })).toBeVisible()
    await page.getByRole('button', { name: /Añadir contacto/ }).click()
    await expect(page.getByRole('button', { name: /Añadir contacto/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Combatir/ })).toBeVisible()

    const edsgerMetrics = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_metrics_e2e-user-004') ?? '{}'),
    ) as { auraTech: number; history: Array<{ action: string; auraTech: number }> }
    const contactReward = edsgerMetrics.history.find(entry => entry.action === 'contact_add')
    expect(contactReward, 'debe quedar registrada la recompensa del contacto').toBeTruthy()
    // Contacto de arquetipo distinto: +2 Aura Tech +3 extra = +5
    expect(contactReward?.auraTech).toBe(5)

    // El otro usuario (Andrej) añade a Edsger tras cambiar de sesión.
    await switchUser(page, SEED_PEOPLE.andrej.id)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Andrej IA', exact: true })).toBeVisible()
    await spaNavigate(page, `/user/${SEED_PEOPLE.edsger.id}`, {
      payload: personPayload(SEED_PEOPLE.edsger),
    })
    await page.getByRole('button', { name: /Añadir contacto/ }).click()
    await expect(page.getByRole('button', { name: /Añadir contacto/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Combatir/ })).toBeVisible()

    const edsgerContacts = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_contacts_e2e-user-004') ?? '[]'),
    ) as Array<{ userId: string }>
    const andrejContacts = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_contacts_e2e-user-006') ?? '[]'),
    ) as Array<{ userId: string }>
    expect(edsgerContacts.some((contact) => contact.userId === SEED_PEOPLE.andrej.id)).toBe(true)
    expect(andrejContacts.some((contact) => contact.userId === SEED_PEOPLE.edsger.id)).toBe(true)

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('12 #10: /rankings y /dashboard se actualizan al refresco cuando otro usuario actúa', async ({ page }) => {
    // Discrepancia documentada: el HTML atribuye 30 s a rankings; el código
    // actual refresca rankings y dashboard cada 60 s. La pantalla de evento
    // (/dashboard-public-results) es la que refresca cada 30 s (ver U6 #9).
    await installClock(page)
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto('/rankings')
    await expect(page.getByRole('heading', { name: '📊 Rankings', exact: true })).toBeVisible()
    await expect(page.locator('#rankings-panel li').filter({ hasText: 'Andrej IA' })).toContainText('12')

    // "Otro usuario" (Andrej IA) gana Aura Tech en el almacén compartido.
    await writeStorage(page, 'bilbostack_metrics_e2e-user-006', {
      expertise: 37,
      auraTech: 999,
      history: [
        { action: 'talk_checkin', expertise: 0, auraTech: 5, timestamp: '2027-01-01T12:00:00.000Z' },
      ],
    })
    await page.clock.runFor(60_000)
    await expect(page.locator('#rankings-panel li').filter({ hasText: 'Andrej IA' })).toContainText('999')

    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { name: 'BilboStack 2027', exact: true })).toBeVisible()
    const auraPanel = page.locator('section[aria-label="Rankings"] section').filter({ hasText: 'Aura Tech' })
    await expect(auraPanel).toContainText('Andrej IA')
    await expect(auraPanel).toContainText('999')

    await writeStorage(page, 'bilbostack_metrics_e2e-user-006', {
      expertise: 37,
      auraTech: 777,
      history: [
        { action: 'talk_checkin', expertise: 0, auraTech: 5, timestamp: '2027-01-01T12:00:00.000Z' },
      ],
    })
    await page.clock.runFor(60_000)
    await expect(auraPanel).toContainText('777')

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })
})

test.describe('Criterios para darlo por cubierto', () => {
  test('Criterio #2: recorrido completo de un participante nuevo', async ({ page }) => {
    test.setTimeout(90_000)
    await seedOnce(page, { withSession: false })
    const errors = collectErrors(page)

    // Registrarse
    await registerUI(page, {
      name: 'Cris Completo',
      email: 'cris@bilbostack.test',
      password: 'secreto123',
      archetype: 'Developer',
    })
    await expect(page.getByRole('heading', { name: 'Cris Completo', exact: true })).toBeVisible()

    // Ver su criatura
    await monsterSnapshot(page)

    // Escanear un QR (persona) y añadir un contacto
    await page.goto('/scan')
    await expect(page.getByRole('heading', { name: '📷 Escanear QR', exact: true })).toBeVisible()
    await spaNavigate(page, `/user/${SEED_PEOPLE.ada.id}`, {
      payload: personPayload(SEED_PEOPLE.ada),
    })
    await expect(page.getByRole('heading', { name: '👤 Participante encontrado' })).toBeVisible()
    await page.getByRole('button', { name: /Añadir contacto/ }).click()
    await expect(page.getByRole('button', { name: /Añadir contacto/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Combatir/ })).toBeVisible()

    // Librar un combate
    await spaNavigate(page, `/battle/${SEED_PEOPLE.grace.id}`, {
      name: SEED_PEOPLE.grace.name,
      email: SEED_PEOPLE.grace.email,
      archetype: SEED_PEOPLE.grace.archetype,
    })
    await expect(page.getByRole('heading', { name: '⚔️ COMBATE ⚔️' })).toBeVisible()
    await page.evaluate(() => { Math.random = () => 0.99 })
    const outcome = await playBattle(page, 'correct')
    expect(['¡VICTORIA!', 'DERROTA', 'EMPATE']).toContain(outcome)
    await page.getByRole('button', { name: 'Volver a Inicio' }).click()
    await expect(page.getByRole('heading', { name: 'Cris Completo', exact: true })).toBeVisible()

    // Check-in de charla
    await spaNavigate(page, '/talk-checkin', { payload: TALK_PAYLOAD })
    await page.getByRole('button', { name: 'Hacer check-in' }).click()
    await expect(page.getByText('¡Check-in registrado!')).toBeVisible()

    // Ver sus logros
    await page.goto('/achievements')
    await expect(page.getByRole('heading', { name: '🏆 Logros', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Compartir Primer contacto' })).toBeVisible()
    // Ver su posición en rankings
    await page.goto('/rankings')
    await expect(page.getByRole('heading', { name: '📊 Rankings', exact: true })).toBeVisible()
    const ownRow = page.locator('#rankings-panel li[aria-current="true"]')
    await expect(ownRow).toContainText('Cris Completo')
    await expect(ownRow).toContainText('(Tú)')

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('Criterio #4: los flags ocultan la funcionalidad y bloquean la URL directa', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await setFlagViaAdmin(page, 'Inventario', false)
    await setFlagViaAdmin(page, 'Misiones', false)

    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    await logoutUI(page)
    await loginUI(page, 'grace@bilbostack.test', 'secreto123')
    await expect(page.getByRole('heading', { name: 'Grace Ops', exact: true })).toBeVisible()

    await expect(page.getByRole('button', { name: /Inventario/ })).toHaveCount(0)
    await page.getByRole('button', { name: /Contactos/ }).click()
    await expect(page.locator('#panel-contacts')).toBeVisible()
    await expect(page.getByRole('link', { name: /Misiones/ })).toHaveCount(0)

    await page.goto('/inventory')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Grace Ops', exact: true })).toBeVisible()
    await page.goto('/missions')
    await expect(page).toHaveURL(/\/$/)

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('Criterio #6: sin errores de consola ni de página en las pantallas principales', async ({ page }) => {
    test.setTimeout(90_000)
    await seedOnce(page)
    const errors = collectErrors(page)

    const pages: Array<{ path: string; heading: string }> = [
      { path: '/', heading: 'Ada E2E' },
      { path: '/qr', heading: 'Mi Código QR' },
      { path: '/contacts', heading: 'Contactos' },
      { path: '/achievements', heading: '🏆 Logros' },
      { path: '/rankings', heading: '📊 Rankings' },
      { path: '/inventory', heading: 'Inventario' },
      { path: '/missions', heading: 'Misiones' },
      { path: '/dashboard', heading: 'BilboStack 2027' },
      { path: '/dashboard-public-results', heading: 'Pantalla del evento' },
      { path: '/admin', heading: 'Panel de administración' },
      { path: '/admin/users', heading: '👥 Usuarios registrados' },
      { path: '/admin/flags', heading: '🚩 Feature flags' },
      { path: '/admin/achievements', heading: '🏅 Logros' },
      { path: '/admin/objects', heading: '📦 Objetos' },
      { path: '/admin/qrs', heading: '🔳 Códigos QR' },
    ]

    for (const entry of pages) {
      await page.goto(entry.path)
      await expect(
        page.getByRole('heading', { name: entry.heading, exact: false }).first(),
        `no carga ${entry.path}`,
      ).toBeVisible()
      await page.waitForTimeout(200)
      expect(errors.pageErrors, `errores de página en ${entry.path}`).toEqual([])
      expect(errors.errors, `errores de consola en ${entry.path}`).toEqual([])
    }

    // El escáner sin cámara física puede registrar avisos de consola del
    // navegador; se comprueba que no haya errores de página.
    await page.goto('/scan')
    await expect(page.getByRole('heading', { name: '📷 Escanear QR', exact: true })).toBeVisible()
    expect(errors.pageErrors, 'errores de página en /scan').toEqual([])
  })

  test('Criterio #7: sin desbordamiento horizontal a 375 px en todas las pantallas', async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width: 375, height: 667 })
    await seedOnce(page)
    const errors = collectErrors(page)

    const pages: Array<{ path: string; heading: string; layout: boolean }> = [
      { path: '/', heading: 'Ada E2E', layout: true },
      { path: '/qr', heading: 'Mi Código QR', layout: true },
      { path: '/contacts', heading: 'Contactos', layout: true },
      { path: '/achievements', heading: '🏆 Logros', layout: true },
      { path: '/rankings', heading: '📊 Rankings', layout: true },
      { path: '/inventory', heading: 'Inventario', layout: true },
      { path: '/missions', heading: 'Misiones', layout: true },
      { path: '/dashboard', heading: 'BilboStack 2027', layout: false },
      { path: '/dashboard-public-results', heading: 'Pantalla del evento', layout: false },
      { path: '/admin', heading: 'Panel de administración', layout: false },
      { path: '/admin/users', heading: '👥 Usuarios registrados', layout: false },
      { path: '/admin/flags', heading: '🚩 Feature flags', layout: false },
      { path: '/admin/achievements', heading: '🏅 Logros', layout: false },
      { path: '/admin/objects', heading: '📦 Objetos', layout: false },
      { path: '/admin/qrs', heading: '🔳 Códigos QR', layout: false },
    ]

    for (const entry of pages) {
      await page.goto(entry.path)
      await expect(
        page.getByRole('heading', { name: entry.heading, exact: false }).first(),
        `no carga ${entry.path}`,
      ).toBeVisible()
      await page.waitForTimeout(200)
      await expectNoOverflow(page, entry.path)
      if (entry.layout) await expectNoNavOverflow(page, entry.path)
    }

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })
})

test.describe('Casos límite relacionados con flags y QR', () => {
  test('Caso límite #10: QR ya usado es idempotente (objeto, charla y contacto)', async ({ page }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    // Objeto ya obtenido (Ada ya tiene object-07 en el seed)
    await page.goto('/')
    await spaNavigate(page, '/qr-info', {
      payload: { type: 'object', objectId: 'object-07', name: 'Lupa Cazabugs' },
    })
    await expect(page.getByText('Ya tenías este objeto.')).toBeVisible()

    // Check-in repetido de la misma charla
    await spaNavigate(page, '/talk-checkin', { payload: TALK_PAYLOAD })
    await page.getByRole('button', { name: 'Hacer check-in' }).click()
    await expect(page.getByText('¡Check-in registrado!')).toBeVisible()
    // Salir y volver a entrar para remontar la pantalla (y no conservar el
    // estado local `justCheckedIn` de la misma instancia del componente).
    await spaNavigate(page, '/')
    await spaNavigate(page, '/talk-checkin', { payload: TALK_PAYLOAD })
    await expect(page.getByText('Ya tienes check-in')).toBeVisible()

    const checkins = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_checkins_e2e-user-000') ?? '[]'),
    ) as Array<{ talkId: string }>
    expect(checkins.filter((checkIn) => checkIn.talkId === TALK_PAYLOAD.talkId)).toHaveLength(1)
    const metrics = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_metrics_e2e-user-000') ?? '{}'),
    ) as { history: Array<{ action: string }> }
    expect(metrics.history.filter((entry) => entry.action === 'talk_checkin')).toHaveLength(1)

    // Contacto ya existente y ya combatido (Ada ya tiene a Grace en el seed).
    await spaNavigate(page, `/user/${SEED_PEOPLE.grace.id}`, {
      payload: personPayload(SEED_PEOPLE.grace),
    })
    await expect(page.getByRole('button', { name: /Añadir contacto/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Combatir/ })).toHaveCount(0)
    await expect(page.getByText('✅ Ya es tu contacto · ⚔️ Ya combatiste')).toBeVisible()
    const contacts = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_contacts_e2e-user-000') ?? '[]'),
    ) as Array<{ userId: string }>
    expect(contacts.filter((contact) => contact.userId === SEED_PEOPLE.grace.id)).toHaveLength(1)

    // Además, el objeto ya añadido no se duplica en el inventario.
    const inventory = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_inventory_e2e-user-000') ?? '[]'),
    ) as Array<{ objectId: string }>
    expect(inventory.filter((item) => item.objectId === 'object-07')).toHaveLength(1)

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('Caso límite #4: en modo local el login no valida la contraseña (limitación documentada)', async ({ page }) => {
    // En modo `api` el backend valida la contraseña y devuelve 401 (cubierto
    // por `api-repositories.integration.test.ts`). El adaptador `local` solo
    // comprueba que el email exista; se deja constancia explícita.
    await seedOnce(page, { withSession: false })
    await loginUI(page, 'ada@bilbostack.test', 'contrasena-incorrecta')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
  })

  test('Caso límite #12: refresco en mitad de un flujo (registro y combate)', async ({ page }) => {
    await seedOnce(page, { withSession: false })
    const errors = collectErrors(page)

    // Refresco en el paso 2 del registro: vuelve al paso 1 sin romper la app.
    await page.goto('/register')
    await page.locator('#register-name').fill('Refresco Test')
    await page.locator('#register-email').fill('refresco@bilbostack.test')
    await page.locator('#register-password').fill('secreto123')
    await page.locator('#register-confirm').fill('secreto123')
    await page.getByRole('button', { name: 'Siguiente →' }).click()
    await expect(page.getByText('Elige tu arquetipo')).toBeVisible()
    await page.reload()
    await expect(page.getByText('Crea tu cuenta')).toBeVisible()
    await expect(page.locator('#register-name')).toHaveValue('')
    await expect(page.locator('#register-email')).toHaveValue('')

    // Refresco en mitad de un combate: vuelve a la intro del combate.
    await page.evaluate(() => {
      const users = JSON.parse(localStorage.getItem('bilbostack_users') ?? '[]') as Array<{ id: string }>
      const ada = users.find(user => user.id === 'e2e-user-000')
      localStorage.setItem('bilbostack_session', JSON.stringify(ada))
    })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    await spaNavigate(page, `/battle/${SEED_PEOPLE.alan.id}`, {
      name: SEED_PEOPLE.alan.name,
      email: SEED_PEOPLE.alan.email,
      archetype: SEED_PEOPLE.alan.archetype,
    })
    await page.getByRole('button', { name: 'Empezar', exact: true }).click()
    await expect(page.getByText('Ronda 1 · Tu pregunta')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: '⚔️ COMBATE ⚔️' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Empezar', exact: true })).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('Caso límite #13: dos pestañas con la misma sesión comparten estado', async ({ page, context }) => {
    await seedOnce(page)
    const errors = collectErrors(page)

    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()

    const secondPage = await context.newPage()
    await secondPage.goto('/')
    await expect(secondPage.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    const firstMonster = await monsterSnapshot(page)
    expect(await monsterSnapshot(secondPage)).toEqual(firstMonster)

    // Un cambio en la pestaña 1 (check-in) se ve en la pestaña 2 al recargar.
    await spaNavigate(page, '/talk-checkin', { payload: TALK_PAYLOAD })
    await page.getByRole('button', { name: 'Hacer check-in' }).click()
    await expect(page.getByText('¡Check-in registrado!')).toBeVisible()

    await secondPage.reload()
    await expect(secondPage.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    const checkins = await secondPage.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_checkins_e2e-user-000') ?? '[]'),
    ) as Array<{ talkId: string }>
    expect(checkins.some((checkIn) => checkIn.talkId === TALK_PAYLOAD.talkId)).toBe(true)

    await secondPage.close()
    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('Casos límite #1 y #2: email duplicado y contraseña demasiado corta', async ({ page }) => {
    await seedOnce(page, { withSession: false })

    // #1 Email ya existente
    await registerUI(page, {
      name: 'Otra Ada',
      email: 'ada@bilbostack.test',
      password: 'secreto123',
      archetype: 'Developer',
    })
    await expect(page.getByText('Email ya registrado')).toBeVisible()
    await expect(page).toHaveURL(/\/register$/)
    const users = await readStorage<Array<{ email: string }>>(page, 'bilbostack_users')
    expect(users?.filter(user => user.email === 'ada@bilbostack.test')).toHaveLength(1)
    expect(users).toHaveLength(8)

    // #2 Contraseña demasiado corta: se queda en el paso 1
    await page.goto('/register')
    await page.locator('#register-name').fill('Corta Clave')
    await page.locator('#register-email').fill('corta@bilbostack.test')
    await page.locator('#register-password').fill('123')
    await page.locator('#register-confirm').fill('123')
    await page.getByRole('button', { name: 'Siguiente →' }).click()
    await expect(page.getByText('La contraseña debe tener al menos 6 caracteres')).toBeVisible()
    await expect(page.getByText('Elige tu arquetipo')).toHaveCount(0)
    await expect(page.getByText('Crea tu cuenta')).toBeVisible()
  })

  test('Caso límite #3: login con email inexistente muestra error', async ({ page }) => {
    await seedOnce(page, { withSession: false })
    await loginUI(page, 'fantasma@bilbostack.test', 'secreto123')
    await expect(page.getByText('Usuario no encontrado')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
  })

  test('Caso límite #5: campos vacíos en login y registro', async ({ page }) => {
    await seedOnce(page, { withSession: false })

    await page.goto('/login')
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await expect(page).toHaveURL(/\/login$/)
    expect(await page.locator('#login-email').evaluate((input: HTMLInputElement) => input.validity.valueMissing)).toBe(true)
    expect(await readStorage<unknown>(page, 'bilbostack_session')).toBeNull()

    await page.goto('/register')
    await page.getByRole('button', { name: 'Siguiente →' }).click()
    await expect(page.getByText('Crea tu cuenta')).toBeVisible()
    await expect(page.getByText('Elige tu arquetipo')).toHaveCount(0)
    expect(await page.locator('#register-name').evaluate((input: HTMLInputElement) => input.validity.valueMissing)).toBe(true)
  })

  test('Caso límite #6: nombre con caracteres especiales y emoji', async ({ page }) => {
    await seedOnce(page, { withSession: false })
    const specialName = '🚀 Nora <3 & 💜'

    await registerUI(page, {
      name: specialName,
      email: 'nora.emoji@bilbostack.test',
      password: 'secreto123',
      archetype: 'Developer',
    })
    await expect(page.getByRole('heading', { name: specialName, exact: true })).toBeVisible()
    const users = await readStorage<Array<{ email: string; name: string }>>(page, 'bilbostack_users')
    expect(users?.find(user => user.email === 'nora.emoji@bilbostack.test')?.name).toBe(specialName)
    await waitForMonster(page)
  })

  test('Caso límite #7: acceso directo a /inventory y /missions con los flags apagados', async ({ page }) => {
    await seedOnce(page, { flags: { inventory: false, missions: false } })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()

    await page.goto('/inventory')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    await page.goto('/missions')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
  })

  test('Caso límite #8: un participante no puede acceder a /admin', async ({ page }) => {
    await seedOnce(page, { withSession: false, sessionUser: SEED_PEOPLE.grace.id })

    await page.goto('/admin')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Grace Ops', exact: true })).toBeVisible()

    await page.goto('/admin/users')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Grace Ops', exact: true })).toBeVisible()
  })

  test('Caso límite #14: cerrar sesión y recargar mantiene la sesión cerrada', async ({ page }) => {
    await seedOnce(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    await logoutUI(page)

    await page.reload()
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'BILBOSTACK 2027' })).toBeVisible()

    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/)
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/login$/)
  })
})

test.describe('U4 — Participante multi-dispositivo', () => {
  test('U4 #2 y #4: dos contextos ven los mismos datos y el refresco muestra lo nuevo', async ({ browser }) => {
    test.setTimeout(90_000)
    const baseURL = 'http://127.0.0.1:4173'
    const mobileContext = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    const desktopContext = await browser.newContext({
      baseURL,
      viewport: { width: 1280, height: 800 },
    })
    // En modo `local` cada contexto tiene su propio localStorage: se siembran
    // ambos con la misma cuenta y se sincroniza el storage tras cada acción
    // para simular la persistencia compartida del backend.
    await seedContextOnce(mobileContext)
    await seedContextOnce(desktopContext)
    const mobile = await mobileContext.newPage()
    const desktop = await desktopContext.newPage()
    const errors = collectErrors(mobile)
    const desktopErrors = collectErrors(desktop)

    await mobile.goto('/')
    await desktop.goto('/')
    await expect(mobile.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    await expect(desktop.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()

    // #2 Misma criatura, mismas métricas, contactos y logros en ambos.
    const mobileMonster = await monsterSnapshot(mobile)
    const desktopMonster = await monsterSnapshot(desktop)
    expect(desktopMonster).toEqual(mobileMonster)
    expect(await metricValue(desktop, 'Expertise')).toBe(await metricValue(mobile, 'Expertise'))
    expect(await metricValue(desktop, 'Aura Tech')).toBe(await metricValue(mobile, 'Aura Tech'))
    for (const key of [
      'bilbostack_contacts_e2e-user-000',
      'bilbostack_achievements_e2e-user-000',
      'bilbostack_inventory_e2e-user-000',
    ]) {
      expect(await readStorage(desktop, key), `${key} debe coincidir`).toEqual(
        await readStorage(mobile, key),
      )
    }

    // #4 El móvil hace check-in y el escritorio lo ve al refrescar.
    const auraBefore = Number(await metricValue(desktop, 'Aura Tech'))
    await spaNavigate(mobile, '/talk-checkin', { payload: TALK_PAYLOAD })
    await mobile.getByRole('button', { name: 'Hacer check-in' }).click()
    await expect(mobile.getByText('¡Check-in registrado!')).toBeVisible()

    await syncStorage(mobile, desktop)
    await desktop.reload()
    await expect(desktop.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    const auraAfter = Number(await metricValue(desktop, 'Aura Tech'))
    expect(auraAfter).toBeGreaterThan(auraBefore)

    await desktop.getByRole('button', { name: /Historial/ }).click()
    await expect(desktop.locator('#panel-history').getByText('Check-in de charla')).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
    expect(desktopErrors.pageErrors).toEqual([])
    expect(desktopErrors.errors).toEqual([])
    await mobileContext.close()
    await desktopContext.close()
  })
})
