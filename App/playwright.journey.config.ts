import { defineConfig } from '@playwright/test'

const PORT = 4173
const BASE_URL = `http://127.0.0.1:${PORT}`

/**
 * Configuracion dedicada al recorrido completo de capturas.
 *
 * A diferencia de `playwright.config.ts` (matriz de 6 dispositivos y specs de
 * regresion), esta config corre un unico spec secuencial en un solo worker,
 * con viewport de iPhone 14 y camara simulada, y guarda las capturas en
 * `documentacion/app-full-journey`.
 *
 * Uso: `npm run e2e:journey` desde `App/`.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: 'journey.spec.ts',
  fullyParallel: false,
  forbidOnly: false,
  retries: 0,
  workers: 1,
  timeout: 240_000,
  reporter: [['list']],
  outputDir: 'e2e/.artifacts-journey',
  use: {
    baseURL: BASE_URL,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    trace: 'retain-on-failure',
    // Camara sintetica de Chromium: permite capturar el escaner sin hardware.
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
      ],
    },
  },
  projects: [
    { name: 'iphone-14-full-journey' },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
