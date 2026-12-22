interface PaginationProps {
  page: number
  totalPages: number
  onPageChange: (page: number) => void
  label?: string
}

/**
 * Controles de paginado compactos (caben a 375 px y en el panel del Home).
 * No se renderiza si solo hay una página.
 */
export function Pagination({ page, totalPages, onPageChange, label = 'Paginación' }: PaginationProps) {
  if (totalPages <= 1) return null

  return (
    <nav aria-label={label} className="mt-4 flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={page <= 1}
        aria-label="Página anterior"
        className="snes-button has-ocean-color text-[9px] min-w-[44px] px-2"
      >
        ←
      </button>
      <span className="text-[9px] text-tech">
        Página {page} de {totalPages}
      </span>
      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={page >= totalPages}
        aria-label="Página siguiente"
        className="snes-button has-ocean-color text-[9px] min-w-[44px] px-2"
      >
        →
      </button>
    </nav>
  )
}
