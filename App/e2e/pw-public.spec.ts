import { expect, test } from '@playwright/test'
import {
  collectErrors,
  expectNoOverflow,
  expectNoNavOverflow,
  seedOnce,
  skipUnlessIphone14,
} from './pw-helpers'

/**
 * U0 — Visitante sin cuenta (#1-#9) y U3 #1 (botón LinkedIn).
 * Pasos 🤖 PW de `documentacion/04-plan-y-riesgos/pruebas-con-usuarios.html`.
 *
 * Discrepancias con el guion original (se comprueba el comportamiento real):
 * - `/` es una ruta protegida: sin sesión redirige a `/login`, que es la
 *   entrada pública (no existe una "Home pública" en `/`).
 * - El nav inferior tiene 4 tabs (Monstruo, Escanear, Logros, Rankings), no 5.
 * - `/share/:userId` lo sirve el backend (OG dinámico); en preview local cae
 *   en el SPA y redirige a `/login`.
 */
skipUnlessIphone14()

test.describe('U0 — Visitante sin cuenta', () => {
  test('U0 #1-2: abrir / sin sesión redirige a la entrada pública', async ({ page }) => {
    await seedOnce(page, { withSession: false })
    const errors = collectErrors(page)

    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'BILBOSTACK 2027' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Regístrate' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ver dashboard público' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ver dashboard público' })).toHaveAttribute(
      'href',
      '/dashboard',
    )

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U0 #3: /dashboard es pública y /rankings exige sesión', async ({ page }) => {
    await seedOnce(page, { withSession: false })
    const errors = collectErrors(page)

    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { name: 'BilboStack 2027', exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Estadísticas globales' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Rankings' })).toBeVisible()

    await page.goto('/rankings')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'BILBOSTACK 2027' })).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U0 #4: todas las rutas protegidas redirigen a /login sin sesión', async ({ page }) => {
    await seedOnce(page, { withSession: false })
    const errors = collectErrors(page)
    const protectedRoutes = [
      '/my-monster',
      '/qr',
      '/scan',
      '/contacts',
      '/achievements',
      '/inventory',
      '/missions',
      '/admin',
    ]

    for (const route of protectedRoutes) {
      await page.goto(route)
      await expect(page, `${route} debe redirigir a /login`).toHaveURL(/\/login$/)
      await expect(page.getByRole('heading', { name: 'BILBOSTACK 2027' })).toBeVisible()
    }

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U0 #5: login con credenciales inválidas muestra error', async ({ page }) => {
    await seedOnce(page, { withSession: false })

    await page.goto('/login')
    await page.locator('#login-email').fill('nadie@bilbostack.test')
    await page.locator('#login-password').fill('loquesea')
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()

    await expect(page.getByText('Usuario no encontrado')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
    // Nota: en modo local el adaptador no valida la contraseña de un email
    // existente (ver caso límite #4 y `api-repositories.integration.test.ts`).
  })

  test('U0 #6: un enlace compartido /share/:userId no rompe la app en local', async ({ page }) => {
    await seedOnce(page, { withSession: false })
    const errors = collectErrors(page)

    // En producción con backend, /share/:userId sirve el OG dinámico. En el
    // preview local (modo local) cae en el catch-all del SPA -> /login.
    await page.goto('/share/e2e-user-001')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'BILBOSTACK 2027' })).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U0 #7: /dashboard-public-results carga sin autenticación', async ({ page }) => {
    await seedOnce(page, { withSession: false })
    const errors = collectErrors(page)

    await page.goto('/dashboard-public-results')
    await expect(page.getByRole('heading', { name: 'Pantalla del evento' })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Monstruos de los participantes/ })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Rankings/ })).toBeVisible()
    await expect(page.getByRole('heading', { name: /QR del evento/ })).toBeVisible()

    expect(errors.pageErrors).toEqual([])
    expect(errors.errors).toEqual([])
  })

  test('U0 #8: páginas públicas sin desbordamiento horizontal a 375 px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await seedOnce(page, { withSession: false })
    const pages = [
      { path: '/login', heading: 'BILBOSTACK 2027' },
      { path: '/register', heading: 'BilboStack 2027' },
      { path: '/dashboard', heading: 'BilboStack 2027' },
      { path: '/dashboard-public-results', heading: 'Pantalla del evento' },
    ]

    for (const entry of pages) {
      await page.goto(entry.path)
      await expect(page.getByRole('heading', { name: entry.heading, exact: false }).first()).toBeVisible()
      await page.waitForTimeout(300)
      await expectNoOverflow(page, entry.path)
    }
  })

  test('U0 #9: el nav inferior tiene exactamente las 4 tabs correctas', async ({ page }) => {
    await seedOnce(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Ada E2E', exact: true })).toBeVisible()

    const nav = page.locator('nav').first()
    await expect(nav).toBeVisible()
    const tabs = nav.getByRole('button')
    await expect(tabs).toHaveCount(4)

    const labels = await tabs.allInnerTexts()
    const normalized = labels.map((label) => label.replace(/\s+/g, ' ').trim())
    expect(normalized).toEqual([
      expect.stringContaining('Monstruo'),
      expect.stringContaining('Escanear'),
      expect.stringContaining('Logros'),
      expect.stringContaining('Rankings'),
    ])

    for (const label of ['Monstruo', 'Escanear', 'Logros', 'Rankings']) {
      await expect(nav.getByRole('button', { name: new RegExp(label) })).toBeVisible()
    }
    await expect(nav.getByRole('button', { name: /Monstruo/ })).toHaveAttribute('aria-current', 'page')

    await nav.getByRole('button', { name: /Escanear/ }).click()
    await expect(page).toHaveURL(/\/scan$/)
    await expect(nav.getByRole('button', { name: /Escanear/ })).toHaveAttribute('aria-current', 'page')
    await expectNoNavOverflow(page, '/scan')
  })
})

test.describe('U3 — LinkedIn', () => {
  test('U3 #1: el botón de LinkedIn usa el azul de marca', async ({ page }) => {
    await seedOnce(page, { withSession: false })
    await page.goto('/login')

    const linkedIn = page.getByRole('button', { name: 'in LinkedIn' })
    await expect(linkedIn).toBeVisible()
    await expect(linkedIn).toHaveClass(/has-ocean-color/)

    const background = await linkedIn.evaluate((element) => getComputedStyle(element).backgroundColor)
    expect(background).toBe('rgb(78, 182, 217)')

    // El botón de registro también lo usa (mismo componente visual).
    await page.goto('/register')
    const registerLinkedIn = page.getByRole('button', { name: 'in LinkedIn' })
    await expect(registerLinkedIn).toHaveClass(/has-ocean-color/)
  })
})
