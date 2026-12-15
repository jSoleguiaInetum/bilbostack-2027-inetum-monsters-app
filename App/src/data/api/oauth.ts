import { API_BASE_URL } from '../config'

/** Construye la URL de inicio de OAuth del backend. */
export function getOAuthStartUrl(provider: 'linkedin', returnTo: string = window.location.origin): string {
  const base = (API_BASE_URL || '').replace(/\/$/, '')
  // URL() con base absoluta resuelve correctamente tanto base absoluta como relativa.
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
  const url = base
    ? new URL(`${base}/auth/oauth/${provider}/start`)
    : new URL(`/auth/oauth/${provider}/start`, origin)
  url.searchParams.set('returnTo', returnTo)
  return url.toString()
}
