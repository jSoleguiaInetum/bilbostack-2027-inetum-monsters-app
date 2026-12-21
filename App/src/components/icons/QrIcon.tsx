export function QrIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Esquinas tipo "finder" */}
      <path d="M2 2h7v7H2zM4 4v3h3V4z" />
      <path d="M15 2h7v7h-7zM17 4v3h3V4z" />
      <path d="M2 15h7v7H2zM4 17v3h3v-3z" />
      {/* Módulos sueltos del centro y la derecha */}
      <path d="M11 2h2v2h-2zM11 7h2v2h-2zM2 11h2v2H2zM7 11h2v2H7zM11 11h2v2h-2zM15 11h2v2h-2zM20 11h2v2h-2zM11 15h2v2h-2zM11 20h2v2h-2zM15 15h2v2h-2zM18 18h2v2h-2zM20 15h2v2h-2zM15 20h4v2h-4z" />
    </svg>
  )
}
