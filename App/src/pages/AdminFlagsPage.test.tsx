import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { AdminFlagsPage } from './AdminFlagsPage'

const mocks = vi.hoisted(() => {
  const setFlag = vi.fn()
  return {
    setFlag,
    featureFlags: {
      flags: { inventory: false, missions: false },
      isEnabled: () => false,
      loading: false,
      error: false,
      refresh: () => undefined,
      setFlag,
    },
  }
})

vi.mock('../lib/FeatureFlagsProvider', () => ({
  useFeatureFlags: () => mocks.featureFlags,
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
    mocks.setFlag.mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
  })

  it('lists the feature flags', () => {
    renderPage()

    expect(screen.getByText('🚩 Feature flags')).toBeTruthy()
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
})
