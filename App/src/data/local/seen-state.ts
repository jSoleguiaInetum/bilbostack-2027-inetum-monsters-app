import { readJson, writeJson, STORAGE_KEYS, userKey } from './storage'

/**
 * Marca temporal (ISO) del último contacto espejado ya avisado a un usuario.
 * Persiste por usuario en `localStorage` para no repetir el toast al recargar.
 */
export function getSeenAt(userId: string): string | null {
  return readJson<string | null>(userKey(STORAGE_KEYS.seenState, userId), null)
}

export function setSeenAt(userId: string, iso: string): void {
  writeJson(userKey(STORAGE_KEYS.seenState, userId), iso)
}
