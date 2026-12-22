import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  MIN_PAGE_SIZE,
  normalizePageSize,
  resolveAppSettings,
} from './settings'

describe('settings', () => {
  it('usa 20 elementos por página por defecto', () => {
    expect(resolveAppSettings(null)).toEqual({ pageSize: DEFAULT_PAGE_SIZE })
    expect(resolveAppSettings({})).toEqual({ pageSize: 20 })
  })

  it('acepta valores válidos y limita los extremos', () => {
    expect(resolveAppSettings({ pageSize: 35 })).toEqual({ pageSize: 35 })
    expect(normalizePageSize(0)).toBe(MIN_PAGE_SIZE)
    expect(normalizePageSize(999)).toBe(MAX_PAGE_SIZE)
    expect(normalizePageSize(12.9)).toBe(12)
    expect(normalizePageSize('12')).toBe(DEFAULT_PAGE_SIZE)
    expect(normalizePageSize(Number.NaN)).toBe(DEFAULT_PAGE_SIZE)
  })
})
