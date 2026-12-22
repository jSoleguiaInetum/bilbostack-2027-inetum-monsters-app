import { beforeEach, describe, expect, it } from 'vitest'
import { getSeenAt, setSeenAt } from './seen-state'
import { STORAGE_KEYS, userKey } from './storage'

beforeEach(() => {
  localStorage.clear()
})

describe('seen state', () => {
  it('stores and reads the seen timestamp per user', () => {
    expect(getSeenAt('user-1')).toBeNull()
    setSeenAt('user-1', '2026-12-22T10:00:00.000Z')
    expect(getSeenAt('user-1')).toBe('2026-12-22T10:00:00.000Z')
    expect(getSeenAt('user-2')).toBeNull()
    expect(localStorage.getItem(userKey(STORAGE_KEYS.seenState, 'user-1'))).toBe(
      JSON.stringify('2026-12-22T10:00:00.000Z'),
    )
  })

  it('falls back to null when the stored value is corrupt', () => {
    localStorage.setItem(userKey(STORAGE_KEYS.seenState, 'user-1'), '{no-json')
    expect(getSeenAt('user-1')).toBeNull()
  })
})
