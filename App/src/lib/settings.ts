export const DEFAULT_PAGE_SIZE = 20
export const MIN_PAGE_SIZE = 1
export const MAX_PAGE_SIZE = 100

export interface AppSettings {
  pageSize: number
}

function clampPageSize(value: number): number {
  return Math.min(MAX_PAGE_SIZE, Math.max(MIN_PAGE_SIZE, Math.floor(value)))
}

export function normalizePageSize(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_PAGE_SIZE
  return clampPageSize(value)
}

export function resolveAppSettings(
  overrides: Partial<Record<string, unknown>> | null | undefined,
): AppSettings {
  return {
    pageSize: overrides && overrides.pageSize !== undefined
      ? normalizePageSize(overrides.pageSize)
      : DEFAULT_PAGE_SIZE,
  }
}

export function defaultAppSettings(): AppSettings {
  return { pageSize: DEFAULT_PAGE_SIZE }
}
