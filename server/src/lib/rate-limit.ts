export interface RateLimitConfig {
  max: number
  windowMs: number
}

export interface RateLimitResult {
  allowed: boolean
  retryAfterSeconds: number
}

/**
 * Limitador de ventana deslizante en memoria. En Deno Deploy cada isolate
 * tiene su propia instancia (documentado: el límite real es por isolate); para
 * el objetivo de R04 (frenar scripts masivos desde una IP) es suficiente.
 */
export function createRateLimiter() {
  const hits = new Map<string, number[]>()

  function check(key: string, config: RateLimitConfig, now = Date.now()): RateLimitResult {
    const windowStart = now - config.windowMs
    const entries = (hits.get(key) ?? []).filter((timestamp) => timestamp > windowStart)

    if (entries.length >= config.max) {
      hits.set(key, entries)
      const retryMs = entries[0] + config.windowMs - now
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil(retryMs / 1000)),
      }
    }

    entries.push(now)
    hits.set(key, entries)
    return { allowed: true, retryAfterSeconds: 0 }
  }

  function reset(key?: string) {
    if (key === undefined) hits.clear()
    else hits.delete(key)
  }

  return { check, reset }
}

/**
 * IP del cliente. En Deno Deploy el edge inyecta `x-forwarded-for`; se toma
 * el primer salto. Sin cabecera (dev local) se agrupa todo como `unknown`.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim()
  return headers.get('cf-connecting-ip')?.trim() || 'unknown'
}
