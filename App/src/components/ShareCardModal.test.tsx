import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DataProvider } from '../data/DataProvider'
import { defaultRepositories } from '../data'
import { ShareCardModal } from './ShareCardModal'
import type { Achievement } from '../lib/achievements'
import { metricFixture } from '../lib/metrics-test-helpers'
import type { User } from '../auth/types'

const canvasMocks = vi.hoisted(() => ({
  canvasToBlob: vi.fn(),
  downloadShareCard: vi.fn(),
}))

vi.mock('../lib/share-card-canvas', () => ({
  drawShareCard: vi.fn().mockResolvedValue(undefined),
  downloadShareCard: canvasMocks.downloadShareCard,
  canvasToBlob: canvasMocks.canvasToBlob,
}))

const user: User = {
  id: 'user-1',
  email: 'ana@example.com',
  name: 'Ana Pérez',
  archetype: 'developer',
  role: 'participant',
  createdAt: '2026-01-01T00:00:00.000Z',
}

const metrics = metricFixture(12, 8)

const achievement: Achievement = {
  id: 'first-contact',
  name: 'Primer contacto',
  description: 'Añade a tu primer contacto',
  icon: '🤝',
  hidden: false,
  condition: () => true,
}

const repositories = {
  ...defaultRepositories,
  achievements: {
    ...defaultRepositories.achievements,
    listDefinitions: async () => [achievement],
    listUnlocked: async () => [{ id: 'first-contact', unlockedAt: '2026-01-01T10:00:00.000Z' }],
  },
}

describe('ShareCardModal', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renders the achievement card with download and LinkedIn share buttons', async () => {
    const onClose = vi.fn()
    const openMock = vi.spyOn(window, 'open').mockImplementation(() => null)
    canvasMocks.canvasToBlob.mockReset()
    canvasMocks.canvasToBlob.mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
    canvasMocks.downloadShareCard.mockReset()
    canvasMocks.downloadShareCard.mockResolvedValue(undefined)

    render(
      <DataProvider repositories={repositories}>
        <ShareCardModal
          open
          onClose={onClose}
          user={user}
          metrics={metrics}
          featuredAchievementId="first-contact"
          achievement={achievement}
        />
      </DataProvider>,
    )

    expect(screen.getByRole('heading', { name: '🏆 Primer contacto' })).toBeTruthy()
    expect(screen.getByText('Añade a tu primer contacto')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Descargar PNG' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Copiar link/ })).toBeNull()
    expect(screen.queryByText('Vista previa 1080 × 1080 · PNG')).toBeNull()

    const canvas = await screen.findByRole('img', { name: /Primer contacto/ })
    expect(canvas).toBeTruthy()

    fireEvent.click(await screen.findByRole('button', { name: 'Descargar logro' }))
    await waitFor(() => {
      expect(canvasMocks.downloadShareCard).toHaveBeenCalledWith(canvas, 'bilbostack-2027-logro-primer-contacto.png')
    })

    const shareButton = await screen.findByRole('button', { name: 'Compartir en LinkedIn' })
    fireEvent.click(shareButton)
    await waitFor(() => {
      // Genera la imagen al vuelo desde el canvas…
      expect(canvasMocks.canvasToBlob).toHaveBeenCalledWith(canvas)
      // …y sin Web Share con archivos, descarga el PNG y abre LinkedIn.
      expect(canvasMocks.downloadShareCard).toHaveBeenCalledWith(canvas, 'bilbostack-2027-logro-primer-contacto.png')
      expect(openMock).toHaveBeenCalledWith(
        expect.stringContaining('linkedin.com/sharing/share-offsite'),
        '_blank',
        'noopener,noreferrer',
      )
    })
    expect((await screen.findByRole('status')).textContent).toBe(
      'Tu dispositivo no permite compartir la imagen directamente, vamos a generarla para que puedas descargarla y compartirla.',
    )
  })

  it('shows the striped progress indicator while generating the share image', async () => {
    let resolveBlob!: (value: Blob) => void
    canvasMocks.canvasToBlob.mockReset()
    canvasMocks.canvasToBlob.mockReturnValue(new Promise<Blob>(resolve => {
      resolveBlob = resolve
    }))
    canvasMocks.downloadShareCard.mockReset()
    canvasMocks.downloadShareCard.mockResolvedValue(undefined)
    const openMock = vi.spyOn(window, 'open').mockImplementation(() => null)

    render(
      <DataProvider repositories={repositories}>
        <ShareCardModal
          open
          onClose={() => undefined}
          user={user}
          metrics={metrics}
          featuredAchievementId="first-contact"
          achievement={achievement}
        />
      </DataProvider>,
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Compartir en LinkedIn' }))

    const generatingButton = await screen.findByRole('button', { name: 'Generando imagen…' })
    expect((generatingButton as HTMLButtonElement).disabled).toBe(true)
    expect(generatingButton.querySelector('.share-progress')).toBeTruthy()

    resolveBlob(new Blob(['png'], { type: 'image/png' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Compartir en LinkedIn' }).querySelector('.share-progress')).toBeNull()
    })
    expect(openMock).toHaveBeenCalled()
  })

  it('shows the striped progress indicator on download while the image is generated', async () => {
    let resolveDownload!: () => void
    canvasMocks.downloadShareCard.mockReset()
    canvasMocks.downloadShareCard.mockReturnValue(new Promise<void>(resolve => {
      resolveDownload = resolve
    }))

    render(
      <DataProvider repositories={repositories}>
        <ShareCardModal
          open
          onClose={() => undefined}
          user={user}
          metrics={metrics}
          featuredAchievementId="first-contact"
          achievement={achievement}
        />
      </DataProvider>,
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Descargar logro' }))

    const generatingButton = await screen.findByRole('button', { name: 'Generando…' })
    expect((generatingButton as HTMLButtonElement).disabled).toBe(true)
    expect(generatingButton.querySelector('.share-progress')).toBeTruthy()

    resolveDownload()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Descargar logro' }).querySelector('.share-progress')).toBeNull()
    })
  })

  it('shares the achievement PNG via Web Share when files are supported', async () => {
    const onClose = vi.fn()
    const openMock = vi.spyOn(window, 'open').mockImplementation(() => null)
    canvasMocks.canvasToBlob.mockReset()
    canvasMocks.canvasToBlob.mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
    canvasMocks.downloadShareCard.mockReset()
    canvasMocks.downloadShareCard.mockResolvedValue(undefined)
    const shareMock = vi.fn().mockResolvedValue(undefined)
    const canShareMock = vi.fn().mockReturnValue(true)
    const writeTextMock = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { configurable: true, value: shareMock })
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShareMock })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    })

    try {
      render(
        <DataProvider repositories={repositories}>
          <ShareCardModal
            open
            onClose={onClose}
            user={user}
            metrics={metrics}
            featuredAchievementId="first-contact"
            achievement={achievement}
          />
        </DataProvider>,
      )

      await screen.findByRole('img', { name: /Primer contacto/ })
      const shareButton = await screen.findByRole('button', { name: 'Compartir en LinkedIn' })
      fireEvent.click(shareButton)

      await waitFor(() => {
        expect(shareMock).toHaveBeenCalledWith(expect.objectContaining({
          files: [expect.any(File)],
          text: expect.stringContaining('Primer contacto'),
        }))
      })
      // El texto se copia para pegarlo porque LinkedIn descarta el texto al compartir imagen.
      expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('Primer contacto'))
      expect((await screen.findByRole('status')).textContent).toBe(
        'Texto copiado al portapapeles. Pégalo en tu publicación: LinkedIn no añade el texto automáticamente.',
      )
      // Con Web Share con archivos no descarga ni fuerza el fallback.
      expect(canvasMocks.downloadShareCard).not.toHaveBeenCalled()
      expect(openMock).not.toHaveBeenCalled()
    } finally {
      Reflect.deleteProperty(navigator, 'share')
      Reflect.deleteProperty(navigator, 'canShare')
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('keeps the full card actions when no achievement is featured', async () => {
    const openMock = vi.spyOn(window, 'open').mockImplementation(() => null)
    canvasMocks.canvasToBlob.mockReset()
    canvasMocks.canvasToBlob.mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
    canvasMocks.downloadShareCard.mockReset()
    canvasMocks.downloadShareCard.mockResolvedValue(undefined)
    const shareMock = vi.fn().mockResolvedValue(undefined)
    const writeTextMock = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { configurable: true, value: shareMock })
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: vi.fn().mockReturnValue(true) })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    })

    try {
      render(
        <DataProvider repositories={repositories}>
          <ShareCardModal open onClose={() => undefined} user={user} metrics={metrics} />
        </DataProvider>,
      )

      expect(await screen.findByRole('heading', { name: /Tu tarjeta/ })).toBeTruthy()
      expect(await screen.findByRole('button', { name: 'Descargar PNG' })).toBeTruthy()
      expect(screen.queryByRole('button', { name: /Copiar link/ })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Descargar logro' })).toBeNull()
      const shareButton = await screen.findByRole('button', { name: 'Compartir en LinkedIn' })

      const canvas = screen.getByRole('img', { name: /Tu tarjeta/ })
      fireEvent.click(shareButton)
      await waitFor(() => {
        expect(canvasMocks.canvasToBlob).toHaveBeenCalledWith(canvas)
        expect(shareMock).toHaveBeenCalledWith(expect.objectContaining({
          files: [expect.any(File)],
        }))
      })
      expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('BilboStack 2027'))
      expect((await screen.findByRole('status')).textContent).toBe(
        'Texto copiado al portapapeles. Pégalo en tu publicación: LinkedIn no añade el texto automáticamente.',
      )
      // Con Web Share con archivos adjunta el PNG y no descarga ni fuerza el fallback.
      expect(canvasMocks.downloadShareCard).not.toHaveBeenCalled()
      expect(openMock).not.toHaveBeenCalled()
    } finally {
      Reflect.deleteProperty(navigator, 'share')
      Reflect.deleteProperty(navigator, 'canShare')
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })
})
