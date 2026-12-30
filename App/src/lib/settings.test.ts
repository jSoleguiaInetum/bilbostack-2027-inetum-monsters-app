import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_SHARE_CLIPBOARD_TEXT,
  DEFAULT_SHARE_IMAGE_TEXT,
  MAX_PAGE_SIZE,
  MAX_SHARE_IMAGE_TEXT_LENGTH,
  MIN_PAGE_SIZE,
  normalizePageSize,
  normalizeShareText,
  resolveAppSettings,
} from './settings'

describe('settings', () => {
  it('usa 20 elementos por página y los textos por defecto', () => {
    expect(resolveAppSettings(null)).toEqual({
      pageSize: DEFAULT_PAGE_SIZE,
      shareImageText: DEFAULT_SHARE_IMAGE_TEXT,
      shareClipboardText: DEFAULT_SHARE_CLIPBOARD_TEXT,
    })
    expect(resolveAppSettings({})).toEqual({
      pageSize: 20,
      shareImageText: '¡Esta es mi criatura en BilboStack 2027!',
      shareClipboardText: DEFAULT_SHARE_CLIPBOARD_TEXT,
    })
  })

  it('acepta valores válidos y limita los extremos', () => {
    expect(resolveAppSettings({ pageSize: 35 })).toMatchObject({ pageSize: 35 })
    expect(normalizePageSize(0)).toBe(MIN_PAGE_SIZE)
    expect(normalizePageSize(999)).toBe(MAX_PAGE_SIZE)
    expect(normalizePageSize(12.9)).toBe(12)
    expect(normalizePageSize('12')).toBe(DEFAULT_PAGE_SIZE)
    expect(normalizePageSize(Number.NaN)).toBe(DEFAULT_PAGE_SIZE)
  })

  it('normaliza los textos configurables de las tarjetas', () => {
    expect(resolveAppSettings({ shareImageText: '  Hola  ', shareClipboardText: 'Texto {level}' })).toMatchObject({
      shareImageText: 'Hola',
      shareClipboardText: 'Texto {level}',
    })
    expect(resolveAppSettings({ shareImageText: '   ' }).shareImageText).toBe(DEFAULT_SHARE_IMAGE_TEXT)
    expect(resolveAppSettings({ shareImageText: 12 }).shareImageText).toBe(DEFAULT_SHARE_IMAGE_TEXT)
    expect(resolveAppSettings({ shareClipboardText: '' }).shareClipboardText).toBe(DEFAULT_SHARE_CLIPBOARD_TEXT)
    expect(normalizeShareText('x'.repeat(200), DEFAULT_SHARE_IMAGE_TEXT, MAX_SHARE_IMAGE_TEXT_LENGTH))
      .toHaveLength(MAX_SHARE_IMAGE_TEXT_LENGTH)
  })
})
