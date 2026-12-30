export const DEFAULT_PAGE_SIZE = 20
export const MIN_PAGE_SIZE = 1
export const MAX_PAGE_SIZE = 100

export const DEFAULT_SHARE_IMAGE_TEXT = '¡Esta es mi criatura en BilboStack 2027!'
export const DEFAULT_SHARE_CLIPBOARD_TEXT =
  '¡Esta es mi criatura {monsterName} en BilboStack 2027! ⚡ {expertise} Expertise · 🎖️ Nv. {level} · ✨ {auraTech} Aura Tech · {achievementCount} logros. #BilboStack2027 #Inetum'
export const MIN_SHARE_TEXT_LENGTH = 1
export const MAX_SHARE_IMAGE_TEXT_LENGTH = 80
export const MAX_SHARE_CLIPBOARD_TEXT_LENGTH = 280

export interface AppSettings {
  pageSize: number
  /** Texto que se pinta arriba del todo en las imágenes de las tarjetas. */
  shareImageText: string
  /** Plantilla del texto que se copia al portapapeles al compartir. */
  shareClipboardText: string
}

function clampPageSize(value: number): number {
  return Math.min(MAX_PAGE_SIZE, Math.max(MIN_PAGE_SIZE, Math.floor(value)))
}

export function normalizePageSize(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_PAGE_SIZE
  return clampPageSize(value)
}

export function normalizeShareText(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  if (!trimmed) return fallback
  return trimmed.slice(0, maxLength)
}

export function resolveAppSettings(
  overrides: Partial<Record<string, unknown>> | null | undefined,
): AppSettings {
  return {
    pageSize: overrides && overrides.pageSize !== undefined
      ? normalizePageSize(overrides.pageSize)
      : DEFAULT_PAGE_SIZE,
    shareImageText: normalizeShareText(
      overrides?.shareImageText,
      DEFAULT_SHARE_IMAGE_TEXT,
      MAX_SHARE_IMAGE_TEXT_LENGTH,
    ),
    shareClipboardText: normalizeShareText(
      overrides?.shareClipboardText,
      DEFAULT_SHARE_CLIPBOARD_TEXT,
      MAX_SHARE_CLIPBOARD_TEXT_LENGTH,
    ),
  }
}

export function defaultAppSettings(): AppSettings {
  return {
    pageSize: DEFAULT_PAGE_SIZE,
    shareImageText: DEFAULT_SHARE_IMAGE_TEXT,
    shareClipboardText: DEFAULT_SHARE_CLIPBOARD_TEXT,
  }
}
