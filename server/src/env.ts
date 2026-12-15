import { getPlatformEnv, platformIsWorker } from './lib/platform-env.ts'

function required(name: string): string {
  const value = getPlatformEnv(name)
  if (!value) {
    throw new Error(`Falta la variable de entorno ${name}`)
  }
  return value
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback
}

function sameSite(): 'Lax' | 'None' | 'Strict' {
  const value = (getPlatformEnv('COOKIE_SAME_SITE') ?? 'lax').toLowerCase()
  if (value === 'none') return 'None'
  if (value === 'strict') return 'Strict'
  return 'Lax'
}

/**
 * Acceso perezoso a la configuración: importar este módulo no exige variables
 * de entorno, lo que permite ejecutar tests unitarios sin base de datos.
 * En Deno lee `Deno.env`; en Workers, los bindings registrados en worker.ts.
 */
export const env = {
  get databaseUrl(): string {
    return required('DATABASE_URL')
  },

  get qrSecret(): string {
    return required('QR_SECRET')
  },

  /** URL pública del frontend (para redirigir a los humanos desde /share). */
  get publicAppUrl(): string {
    return (getPlatformEnv('PUBLIC_APP_URL') ?? 'http://localhost:5173').replace(/\/+$/, '')
  },

  /**
   * Base de los assets del monstruo para los OG. Si no se define, se leen del
   * repo (`App/public`), que solo está disponible en desarrollo local con Deno.
   */
  get monsterAssetsUrl(): string | null {
    const value = getPlatformEnv('MONSTER_ASSETS_URL')
    return value ? value.replace(/\/+$/, '') : null
  },

  get allowedOrigins(): string[] {
    return (getPlatformEnv('ALLOWED_ORIGINS') ?? 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0)
  },

  get cookieSecure(): boolean {
    const raw = getPlatformEnv('COOKIE_SECURE')
    if (raw !== undefined) return raw === 'true'
    // En Workers (producción HTTPS) la cookie es segura salvo indicación expresa.
    return platformIsWorker() ? true : Boolean(getPlatformEnv('DENO_DEPLOYMENT_ID'))
  },

  get cookieSameSite(): 'Lax' | 'None' | 'Strict' {
    return sameSite()
  },

  get sessionTtlSeconds(): number {
    const days = Number(getPlatformEnv('SESSION_TTL_DAYS') ?? '7')
    const safeDays = Number.isFinite(days) && days > 0 ? days : 7
    return Math.floor(safeDays * 86_400)
  },

  /**
   * Rate limit de registro por IP (R04: frena scripts masivos; el NAT del
   * venue puede compartir IP, así que el umbral es generoso con humanos).
   */
  get registrationRate(): { max: number; windowMs: number } {
    return {
      max: positiveInt(getPlatformEnv('REGISTER_RATE_MAX'), 60),
      windowMs: positiveInt(getPlatformEnv('REGISTER_RATE_WINDOW_SECONDS'), 60) * 1_000,
    }
  },

  /** Rate limit de login por IP (fuerza bruta). */
  get loginRate(): { max: number; windowMs: number } {
    return {
      max: positiveInt(getPlatformEnv('LOGIN_RATE_MAX'), 20),
      windowMs: positiveInt(getPlatformEnv('LOGIN_RATE_WINDOW_SECONDS'), 60) * 1_000,
    }
  },

  /** Cada cuánto limpiar las sesiones expiradas (disparado por el tráfico de login). */
  get sessionCleanupIntervalMs(): number {
    return positiveInt(getPlatformEnv('SESSION_CLEANUP_MINUTES'), 60) * 60_000
  },

  get linkedinClientId(): string | undefined {
    return getPlatformEnv('LINKEDIN_CLIENT_ID')?.trim() || undefined
  },

  get linkedinClientSecret(): string | undefined {
    return getPlatformEnv('LINKEDIN_CLIENT_SECRET')?.trim() || undefined
  },

  /** Secreto para firmar el state OAuth. Por defecto reutiliza QR_SECRET. */
  get oauthStateSecret(): string {
    return getPlatformEnv('OAUTH_STATE_SECRET')?.trim() || this.qrSecret
  },
}
