import { expect, test, type Page } from '@playwright/test'
import {
  correctOptionForQuestion,
  installClock,
  personPayload,
  SEED_PEOPLE,
  seedOnce,
  skipUnlessIphone14,
  spaNavigate,
  switchUser,
} from './pw-helpers'

/**
 * Combates: U1 #7, sección 12 #2-#3 y recompensas de victoria/derrota/empate.
 * El reloj falso de Playwright permite recorrer el timer de 10 s y el timeout
 * de ronda (1,5 s) sin esperas reales.
 */
skipUnlessIphone14()

// P1: la recompensa final solo suma Aura Tech (+5/+3/+1); el expertise son
// +1 por acierto de pregunta (se pasa aparte a `expectRewardMatchesOutcome`).
const AURA_REWARDS: Record<string, number> = {
  '¡VICTORIA!': 5,
  DERROTA: 1,
  EMPATE: 3,
}

async function currentQuestionText(page: Page): Promise<string> {
  return (await page.locator('p.text-white.text-xs').first().innerText()).trim()
}

async function playClockedBattle(
  page: Page,
  mode: 'correct' | 'timeout',
  options: { checkFeedback?: boolean } = {},
): Promise<string> {
  await page.getByRole('button', { name: 'Empezar', exact: true }).click()

  for (let round = 1; round <= 3; round++) {
    await expect(page.getByText(`Ronda ${round} · Tu pregunta`)).toBeVisible()
    await expect(page.locator('p.text-3xl')).toHaveText('10')

    if (mode === 'correct') {
      const question = await currentQuestionText(page)
      const correct = correctOptionForQuestion(question)
      const optionButtons = page.locator('button.snes-blockquote')
      if (correct) {
        await optionButtons.filter({ hasText: correct }).first().click()
      } else {
        await optionButtons.first().click()
      }
      await page.clock.runFor(1_700)
    } else {
      // Deja vencer el timer de 10 s: respuesta incorrecta automática.
      await page.clock.runFor(10_600)
      await page.clock.runFor(1_700)
    }

    if (round < 3) {
      await expect(page.getByText(`Ronda ${round} resultado`)).toBeVisible({ timeout: 6_000 })
      if (options.checkFeedback) {
        const expected = mode === 'correct' ? /Tú: ✓/ : /Tú: ✗/
        await expect(page.getByText(expected)).toBeVisible()
      }
      await page.getByRole('button', { name: 'Siguiente ronda' }).click()
    } else {
      const outcome = page.getByText(/^(¡VICTORIA!|DERROTA|EMPATE)$/)
      await expect(outcome).toBeVisible({ timeout: 8_000 })
      return (await outcome.innerText()).trim()
    }
  }
  throw new Error('El combate no terminó')
}

async function expectRewardMatchesOutcome(page: Page, outcome: string, expertise: number): Promise<void> {
  const auraTech = AURA_REWARDS[outcome]
  expect(auraTech, `resultado inesperado: ${outcome}`).toBeTruthy()
  const overlay = page.locator('div.absolute.inset-0').first()
  await expect(overlay.getByText(`+${expertise}`, { exact: true })).toBeVisible()
  await expect(overlay.getByText(`+${auraTech}`, { exact: true })).toBeVisible()
  await expect(overlay.getByText('Expertise', { exact: true })).toBeVisible()
  await expect(overlay.getByText('Aura Tech', { exact: true })).toBeVisible()
}

test.describe('Combates', () => {
  test('U1 #7 + 12 #3: mejor de 3, timer de 10 s, acierto/fallo, recompensa y bloqueo por pareja', async ({ page }) => {
    await installClock(page)
    await seedOnce(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()

    await spaNavigate(page, `/battle/${SEED_PEOPLE.alan.id}`, {
      name: SEED_PEOPLE.alan.name,
      email: SEED_PEOPLE.alan.email,
      archetype: SEED_PEOPLE.alan.archetype,
    })
    await expect(page.getByRole('heading', { name: '⚔️ COMBATE ⚔️' })).toBeVisible()
    await expect(page.getByText('3 preguntas: 2 de tu arquetipo + 1 de otro · 10s por pregunta')).toBeVisible()

    // Ronda 1: timeout -> fallo. Rondas 2 y 3: respuesta correcta.
    await page.getByRole('button', { name: 'Empezar', exact: true }).click()

    for (let round = 1; round <= 3; round++) {
      await expect(page.getByText(`Ronda ${round} · Tu pregunta`)).toBeVisible()
      if (round === 1) {
        await page.clock.runFor(10_600)
        // Timeout sin respuesta: solo la correcta se marca en verde con ✓.
        await expect(page.locator('button.snes-blockquote.answer-correct')).toHaveCount(1)
        await expect(page.locator('button.snes-blockquote.answer-correct')).toContainText('✓')
        await expect(page.locator('button.snes-blockquote.answer-wrong')).toHaveCount(0)
        await page.clock.runFor(1_700)
      } else {
        const question = await currentQuestionText(page)
        const correct = correctOptionForQuestion(question)
        await page.locator('button.snes-blockquote').filter({ hasText: correct ?? '' }).first().click()
        // Acierto: la correcta se marca en verde con ✓ y no hay ninguna en rojo.
        await expect(page.locator('button.snes-blockquote.answer-correct')).toHaveCount(1)
        await expect(page.locator('button.snes-blockquote.answer-correct')).toContainText('✓')
        await expect(page.locator('button.snes-blockquote.answer-wrong')).toHaveCount(0)
        await page.clock.runFor(1_700)
      }

      if (round < 3) {
        await expect(page.getByText(`Ronda ${round} resultado`)).toBeVisible({ timeout: 6_000 })
        await expect(page.getByText(round === 1 ? /Tú: ✗/ : /Tú: ✓/)).toBeVisible()
        await page.getByRole('button', { name: 'Siguiente ronda' }).click()
      }
    }

    const outcome = page.getByText(/^(¡VICTORIA!|DERROTA|EMPATE)$/)
    await expect(outcome).toBeVisible({ timeout: 8_000 })
    const outcomeText = (await outcome.innerText()).trim()
    // 2 aciertos (rondas 2 y 3) → +2 Expertise; Aura según el resultado.
    await expectRewardMatchesOutcome(page, outcomeText, 2)
    // Alan UX ya era contacto de Ada en el seed: no debe repetir el aviso.
    await expect(page.getByText(/se ha añadido como contacto/)).toHaveCount(0)

    // 12 #3: segundo combate contra la misma pareja bloqueado.
    await page.getByRole('button', { name: 'Volver a Inicio' }).click()
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()
    await spaNavigate(page, `/battle/${SEED_PEOPLE.alan.id}`, {
      name: SEED_PEOPLE.alan.name,
      email: SEED_PEOPLE.alan.email,
      archetype: SEED_PEOPLE.alan.archetype,
    })
    await expect(page.getByText('Ya has combatido contra Alan UX')).toBeVisible()
    await expect(page.getByText('Solo puedes combatir una vez contra cada jugador')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Empezar' })).toHaveCount(0)
  })

  test('B1: fallar marca la opción pulsada en rojo y la correcta en verde', async ({ page }) => {
    await installClock(page)
    await seedOnce(page)
    await page.goto('/')
    await spaNavigate(page, `/battle/${SEED_PEOPLE.alan.id}`, {
      name: SEED_PEOPLE.alan.name,
      email: SEED_PEOPLE.alan.email,
      archetype: SEED_PEOPLE.alan.archetype,
    })
    await page.getByRole('button', { name: 'Empezar', exact: true }).click()

    for (let round = 1; round <= 3; round++) {
      await expect(page.getByText(`Ronda ${round} · Tu pregunta`)).toBeVisible()
      const question = await currentQuestionText(page)
      const correct = correctOptionForQuestion(question)
      expect(correct, 'la pregunta debe estar en el mapa de respuestas').toBeTruthy()
      await page.locator('button.snes-blockquote').filter({ hasNotText: correct ?? '' }).first().click()

      const correctBtn = page.locator('button.snes-blockquote.answer-correct')
      const wrongBtn = page.locator('button.snes-blockquote.answer-wrong')
      await expect(correctBtn).toHaveCount(1)
      await expect(correctBtn).toContainText(correct ?? '')
      await expect(correctBtn).toContainText('✓')
      await expect(wrongBtn).toHaveCount(1)
      await expect(wrongBtn).toContainText('✗')

      await page.clock.runFor(1_700)
      if (round < 3) {
        await expect(page.getByText(`Ronda ${round} resultado`)).toBeVisible({ timeout: 6_000 })
        await page.getByRole('button', { name: 'Siguiente ronda' }).click()
      }
    }
    await expect(page.getByText(/^(¡VICTORIA!|DERROTA|EMPATE)$/)).toBeVisible({ timeout: 8_000 })
  })

  test('U1 #7: recompensa de VICTORIA (+3 Expertise por aciertos / +5 Aura Tech)', async ({ page }) => {
    await installClock(page)
    await seedOnce(page)
    await page.goto('/')
    await spaNavigate(page, `/battle/${SEED_PEOPLE.alan.id}`, {
      name: SEED_PEOPLE.alan.name,
      email: SEED_PEOPLE.alan.email,
      archetype: SEED_PEOPLE.alan.archetype,
    })
    // El rival falla siempre (Math.random alto) y el jugador acierta siempre.
    await page.evaluate(() => { Math.random = () => 0.99 })
    const outcome = await playClockedBattle(page, 'correct')
    expect(outcome).toBe('¡VICTORIA!')
    await expectRewardMatchesOutcome(page, outcome, 3)
  })

  test('U1 #7: recompensa de DERROTA (+0 Expertise / +1 Aura Tech)', async ({ page }) => {
    await installClock(page)
    await seedOnce(page)
    await page.goto('/')
    await spaNavigate(page, `/battle/${SEED_PEOPLE.alan.id}`, {
      name: SEED_PEOPLE.alan.name,
      email: SEED_PEOPLE.alan.email,
      archetype: SEED_PEOPLE.alan.archetype,
    })
    // El rival acierta siempre (Math.random bajo) y el jugador deja vencer el timer.
    await page.evaluate(() => { Math.random = () => 0.01 })
    const outcome = await playClockedBattle(page, 'timeout')
    expect(outcome).toBe('DERROTA')
    await expectRewardMatchesOutcome(page, outcome, 0)
  })

  test('U1 #7: recompensa de EMPATE (+0 Expertise / +3 Aura Tech)', async ({ page }) => {
    await installClock(page)
    await seedOnce(page)
    await page.goto('/')
    await spaNavigate(page, `/battle/${SEED_PEOPLE.alan.id}`, {
      name: SEED_PEOPLE.alan.name,
      email: SEED_PEOPLE.alan.email,
      archetype: SEED_PEOPLE.alan.archetype,
    })
    // Ambos fallan: el rival por Math.random alto y el jugador por timeout.
    await page.evaluate(() => { Math.random = () => 0.99 })
    const outcome = await playClockedBattle(page, 'timeout')
    expect(outcome).toBe('EMPATE')
    await expectRewardMatchesOutcome(page, outcome, 0)
  })

  test('12 #2: A y B libran un combate y queda registrado', async ({ page }) => {
    await installClock(page)
    await seedOnce(page, { withSession: false, sessionUser: SEED_PEOPLE.alan.id })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Alan UX', exact: true })).toBeVisible()

    await spaNavigate(page, `/user/${SEED_PEOPLE.andrej.id}`, {
      payload: personPayload(SEED_PEOPLE.andrej),
    })
    await expect(page.getByRole('heading', { name: '👤 Participante encontrado' })).toBeVisible()
    await page.getByRole('button', { name: /Combatir/ }).click()
    await expect(page.getByRole('heading', { name: '⚔️ COMBATE ⚔️' })).toBeVisible()

    await page.evaluate(() => { Math.random = () => 0.99 })
    const outcome = await playClockedBattle(page, 'correct')
    expect(['¡VICTORIA!', 'DERROTA', 'EMPATE']).toContain(outcome)
    await expectRewardMatchesOutcome(page, outcome, 3)

    const battles = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_battles_e2e-user-003') ?? '[]'),
    ) as Array<{ opponentId: string; outcome: string }>
    const saved = battles.find((battle) => battle.opponentId === SEED_PEOPLE.andrej.id)
    expect(saved, 'el combate de A contra B debe guardarse').toBeTruthy()
    expect(saved?.outcome).toBeTruthy()

    const contacts = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bilbostack_contacts_e2e-user-003') ?? '[]'),
    ) as Array<{ userId: string; origin?: string }>
    expect(contacts.some((contact) => contact.userId === SEED_PEOPLE.andrej.id)).toBe(true)

    // El otro usuario sigue existiendo y puede iniciar sesión en el mismo dispositivo.
    await switchUser(page, SEED_PEOPLE.andrej.id)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Andrej IA', exact: true })).toBeVisible()
  })
})
