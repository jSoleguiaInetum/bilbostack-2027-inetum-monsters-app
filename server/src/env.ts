function required(name: string): string {
  const value = Deno.env.get(name)
  if (!value) {
    throw new Error(`Falta la variable de entorno ${name}`)
  }
  return value
}

function sameSite(): 'Lax' | 'None' | 'Strict' {
  const value = (Deno.env.get('COOKIE_SAME_SITE') ?? 'lax').toLowerCase()
  if (value === 'none') return 'None'
  if (value === 'strict') return 'Strict'
  return 'Lax'
}

/**
 * Acceso perezoso a la configuración: importar este módulo no exige variables
 * de entorno, lo que permite ejecutar tests unitarios sin base de datos.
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
    return (Deno.env.get('PUBLIC_APP_URL') ?? 'http://localhost:5173').replace(/\/+$/, '')
  },

  /**
   * Base de los assets del monstruo para los OG. Si no se define, se leen del
   * repo (`App/public`), que solo está disponible en desarrollo local.
   */
  get monsterAssetsUrl(): string | null {
    const value = Deno.env.get('MONSTER_ASSETS_URL')
    return value ? value.replace(/\/+$/, '') : null
  },

  get allowedOrigins(): string[] {
    return (Deno.env.get('ALLOWED_ORIGINS') ?? 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0)
  },

  get cookieSecure(): boolean {
    const raw = Deno.env.get('COOKIE_SECURE')
    if (raw !== undefined) return raw === 'true'
    return Boolean(Deno.env.get('DENO_DEPLOYMENT_ID'))
  },

  get cookieSameSite(): 'Lax' | 'None' | 'Strict' {
    return sameSite()
  },

  get sessionTtlSeconds(): number {
    const days = Number(Deno.env.get('SESSION_TTL_DAYS') ?? '7')
    const safeDays = Number.isFinite(days) && days > 0 ? days : 7
    return Math.floor(safeDays * 86_400)
  },
}
