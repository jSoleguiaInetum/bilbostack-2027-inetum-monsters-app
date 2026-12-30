import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { AdminFlagsPage } from './AdminFlagsPage'
import { defaultFeatureFlags } from '../lib/feature-flags'

const mocks = vi.hoisted(() => {
  const setFlag = vi.fn()
  const getSettings = vi.fn()
  const updateSettings = vi.fn()
  return {
    setFlag,
    getSettings,
    updateSettings,
    featureFlags: {
      flags: {},
      isEnabled: () => false,
      loading: false,
      error: false,
      refresh: () => undefined,
      setFlag,
    },
    repositories: {
      settings: { get: getSettings, update: updateSettings },
    },
  }
})

vi.mock('../lib/FeatureFlagsProvider', () => ({
  useFeatureFlags: () => mocks.featureFlags,
}))

vi.mock('../data/DataProvider', () => ({
  useRepositories: () => mocks.repositories,
}))

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminFlagsPage />
    </MemoryRouter>,
  )
}

describe('AdminFlagsPage', () => {
  beforeEach(() => {
    mocks.featureFlags.flags = defaultFeatureFlags()
    mocks.setFlag.mockReset().mockResolvedValue(undefined)
    const defaults = {
      pageSize: 20,
      shareImageText: '¡Esta es mi criatura en BilboStack 2027!',
      shareClipboardText: '¡Esta es mi criatura {monsterName} en BilboStack 2027!',
    }
    mocks.getSettings.mockReset().mockResolvedValue(defaults)
    mocks.updateSettings.mockReset().mockImplementation(async (patch: Record<string, unknown>) => ({
      ...defaults,
      ...patch,
    }))
  })

  afterEach(() => {
    cleanup()
  })

  it('lists the feature flags', () => {
    renderPage()

    expect(screen.getByText(/Feature flags/)).toBeTruthy()
    expect(screen.getAllByText('Deshabilitado').length).toBeGreaterThan(0)
  })

  it('toggles the inventory flag', async () => {
    renderPage()

    const toggle = await screen.findByRole('switch', { name: /Inventario/i })

    expect(toggle.getAttribute('aria-checked')).toBe('false')

    fireEvent.click(toggle)

    await waitFor(() => {
      expect(mocks.setFlag).toHaveBeenCalledWith('inventory', true)
    })
  })

  it('muestra y guarda los elementos por página', async () => {
    renderPage()

    const input = screen.getByLabelText(/Elementos por p/i) as HTMLInputElement
    await waitFor(() => {
      expect(input.value).toBe('20')
    })

    fireEvent.change(input, { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ajuste' }))

    await waitFor(() => {
      expect(mocks.updateSettings).toHaveBeenCalledWith({ pageSize: 12 })
    })
    expect(await screen.findByText('Ajuste guardado.')).toBeTruthy()
  })

  it('muestra y guarda los textos de las tarjetas compartibles', async () => {
    renderPage()

    const imageInput = screen.getByLabelText('Texto en la imagen') as HTMLInputElement
    const clipboardInput = screen.getByLabelText('Texto para el portapapeles') as HTMLTextAreaElement
    await waitFor(() => {
      expect(imageInput.value).toBe('¡Esta es mi criatura en BilboStack 2027!')
    })
    expect(clipboardInput.value).toContain('{monsterName}')

    fireEvent.change(imageInput, { target: { value: '¡Mira mi criatura!' } })
    fireEvent.change(clipboardInput, { target: { value: 'Mi criatura {monsterName} en BilboStack 2027' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar textos' }))

    await waitFor(() => {
      expect(mocks.updateSettings).toHaveBeenCalledWith({
        shareImageText: '¡Mira mi criatura!',
        shareClipboardText: 'Mi criatura {monsterName} en BilboStack 2027',
      })
    })
    expect(await screen.findByText('Textos guardados.')).toBeTruthy()
  })

  it('rechaza textos vacíos sin llamar al repositorio', async () => {
    renderPage()

    const imageInput = screen.getByLabelText('Texto en la imagen')
    await waitFor(() => {
      expect((imageInput as HTMLInputElement).value).toBe('¡Esta es mi criatura en BilboStack 2027!')
    })

    fireEvent.change(imageInput, { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar textos' }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(mocks.updateSettings).not.toHaveBeenCalled()
  })

  it('rechaza valores fuera de rango sin llamar al repositorio', async () => {
    renderPage()

    const input = screen.getByLabelText(/Elementos por p/i)
    await waitFor(() => {
      expect((input as HTMLInputElement).value).toBe('20')
    })

    fireEvent.change(input, { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ajuste' }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(mocks.updateSettings).not.toHaveBeenCalled()
  })
})
