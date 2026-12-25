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
    mocks.getSettings.mockReset().mockResolvedValue({ pageSize: 20 })
    mocks.updateSettings.mockReset().mockImplementation(async (patch: { pageSize: number }) => patch)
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
