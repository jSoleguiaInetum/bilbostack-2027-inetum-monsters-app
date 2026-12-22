import { describe, expect, it } from 'vitest'
import { paginate } from './pagination'

const items = Array.from({ length: 45 }, (_, index) => index + 1)

describe('paginate', () => {
  it('corta en páginas de 20 por defecto y calcula el rango', () => {
    const first = paginate(items, 1, 20)
    expect(first.items).toHaveLength(20)
    expect(first.items[0]).toBe(1)
    expect(first.items[19]).toBe(20)
    expect(first.totalPages).toBe(3)
    expect(first.startIndex).toBe(0)
    expect(first.endIndex).toBe(20)

    const last = paginate(items, 3, 20)
    expect(last.items).toEqual([41, 42, 43, 44, 45])
    expect(last.startIndex).toBe(40)
    expect(last.endIndex).toBe(45)
  })

  it('ajusta la página solicitada al rango válido', () => {
    expect(paginate(items, 0, 10).page).toBe(1)
    expect(paginate(items, 99, 10).page).toBe(5)
    expect(paginate([], 3, 10)).toMatchObject({
      items: [],
      page: 1,
      totalPages: 1,
      totalItems: 0,
    })
  })

  it('admite un tamaño de página configurable', () => {
    const slice = paginate(items, 2, 12)
    expect(slice.items).toHaveLength(12)
    expect(slice.items[0]).toBe(13)
    expect(slice.totalPages).toBe(4)
  })
})
