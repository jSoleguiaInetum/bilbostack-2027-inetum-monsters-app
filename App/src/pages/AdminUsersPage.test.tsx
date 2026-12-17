import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { AdminUsersPage } from './AdminUsersPage'
import type { User } from '../auth/types'

const mocks = vi.hoisted(() => {
  const list = vi.fn()
  const updateRole = vi.fn()
  return {
    auth: { user: { id: 'admin-1', name: 'Admin', role: 'admin' }, loading: false },
    list,
    updateRole,
    repositories: {
      users: { list, updateRole },
    },
  }
})

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => mocks.auth,
}))

vi.mock('../data/DataProvider', () => ({
  useRepositories: () => mocks.repositories,
}))

const USERS: User[] = [
  {
    id: 'admin-1',
    email: 'admin@example.com',
    name: 'Admin',
    archetype: 'developer',
    role: 'admin',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'user-2',
    email: 'bob@example.com',
    name: 'Bob',
    archetype: 'ux',
    role: 'participant',
    createdAt: '2026-01-02T00:00:00.000Z',
  },
]

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminUsersPage />
    </MemoryRouter>,
  )
}

describe('AdminUsersPage', () => {
  beforeEach(() => {
    mocks.list.mockReset().mockResolvedValue(USERS)
    mocks.updateRole.mockReset()
  })

  afterEach(() => {
    cleanup()
  })

  it('renders the registered users', async () => {
    renderPage()

    expect(await screen.findByText('Bob')).toBeTruthy()
    expect(screen.getByText('admin@example.com · Developer')).toBeTruthy()
    expect(screen.getByText('bob@example.com · UX / Design')).toBeTruthy()
  })

  it('filters users by search term', async () => {
    renderPage()

    expect(await screen.findByText('bob@example.com · UX / Design')).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('Nombre o email'), {
      target: { value: 'bob' },
    })

    expect(screen.queryByText('admin@example.com · Developer')).toBeNull()
    expect(screen.getByText('bob@example.com · UX / Design')).toBeTruthy()
  })

  it('promotes a participant to admin', async () => {
    mocks.updateRole.mockResolvedValueOnce({ ...USERS[1], role: 'admin' })

    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: /Hacer admin/i }))

    await waitFor(() => {
      expect(mocks.updateRole).toHaveBeenCalledWith('user-2', 'admin')
    })
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Quitar admin/i })).toHaveLength(2)
    })
  })

  it('does not allow changing the current user role', async () => {
    renderPage()

    const selfButton = await screen.findByRole('button', { name: /Quitar admin/i })

    expect((selfButton as HTMLButtonElement).disabled).toBe(true)
  })
})
