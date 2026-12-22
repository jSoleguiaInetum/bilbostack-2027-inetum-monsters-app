export interface PageSlice<T> {
  items: T[]
  page: number
  totalPages: number
  totalItems: number
  startIndex: number
  endIndex: number
}

/**
 * Corta `items` en páginas de `pageSize` elementos. La página solicitada se
 * ajusta al rango válido (1..totalPages) para que nunca quede vacía.
 */
export function paginate<T>(items: T[], page: number, pageSize: number): PageSlice<T> {
  const size = Math.max(1, Math.floor(pageSize) || 1)
  const totalItems = items.length
  const totalPages = Math.max(1, Math.ceil(totalItems / size))
  const requested = Math.floor(page) || 1
  const safePage = Math.min(Math.max(1, requested), totalPages)
  const startIndex = (safePage - 1) * size
  const pageItems = items.slice(startIndex, startIndex + size)
  return {
    items: pageItems,
    page: safePage,
    totalPages,
    totalItems,
    startIndex,
    endIndex: startIndex + pageItems.length,
  }
}
