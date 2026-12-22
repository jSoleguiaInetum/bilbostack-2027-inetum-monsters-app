import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useRepositories } from '../data/DataProvider'
import { generateMonster } from '../monster/generator'
import { MonsterCard } from '../monster/MonsterCard'
import { Pagination } from '../components/Pagination'
import { ARCHETYPES } from '../lib/constants'
import { DEFAULT_PAGE_SIZE } from '../lib/settings'
import { paginate } from '../lib/pagination'
import type { Contact } from '../lib/contacts'
import type { MonsterParams } from '../monster/types'

interface ContactWithMonster extends Contact {
  params: MonsterParams | null
}

export function ContactsPage() {
  const { user } = useAuth()
  const { contacts: contactsRepository, settings: settingsRepository } = useRepositories()
  const navigate = useNavigate()
  const [contacts, setContacts] = useState<ContactWithMonster[]>([])
  const [loading, setLoading] = useState(true)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [page, setPage] = useState(1)

  useEffect(() => {
    let active = true
    settingsRepository.get()
      .then((next) => {
        if (active) setPageSize(next.pageSize)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [settingsRepository])

  useEffect(() => {
    setPage(1)
  }, [pageSize])

  useEffect(() => {
    if (!user) return

    let active = true
    setLoading(true)
    contactsRepository
      .list(user.id)
      .then(async (raw) => {
        const withMonsters = await Promise.all(
          raw.map(async (contact) => {
            const { params } = await generateMonster(contact.email)
            return { ...contact, params }
          }),
        )
        if (!active) return
        setContacts(withMonsters)
        setLoading(false)
      })
      .catch(() => {
        if (!active) return
        setContacts([])
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [user, contactsRepository])

  if (!user) return null

  const contactSlice = paginate(contacts, page, pageSize)

  const originIcon = (origin: string) => {
    switch (origin) {
      case 'battle_win': return '⚔️👑'
      case 'battle_loss': return '⚔️💀'
      case 'battle_draw': return '⚔️🤗'
      case 'mirror': return '🤝'
      default: return '🤝'
    }
  }

  return (
    <div className="bg-background flex flex-col">
      <header className="flex justify-between items-center px-6 py-4 border-b border-primary">
        <h1 className="text-lg font-bold text-white">Contactos</h1>
        <span className="text-tech text-sm">{contacts.length}</span>
      </header>

      <main className="flex-1 px-4 py-4">
        {loading ? (
          <div className="flex justify-center py-12">
            <div className="border-4 border-surface border-t-secondary rounded-full animate-spin w-10 h-10" />
          </div>
        ) : contacts.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-4xl mb-4">👥</p>
            <p className="text-white font-bold mb-2">Sin contactos aún</p>
            <p className="text-tech text-sm mb-6">Escanea el QR de otros jugadores para añadirlos</p>
            <button
              onClick={() => navigate('/scan')}
              className="snes-button has-rose-color"
            >
              Escanear QR
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3">
              {contactSlice.items.map(contact => {
                const archInfo = ARCHETYPES.find(a => a.key === contact.archetype)
                return (
                  <button
                    key={contact.userId}
                    onClick={() => navigate(`/user/${contact.userId}`)}
                    className="snes-blockquote p-3 flex items-center gap-3 cursor-pointer transition-all hover:border-secondary"
                  >
                    <div className="w-12 h-12 flex-shrink-0">
                      {contact.params && (
                        <MonsterCard
                          params={contact.params}
                          archetype={contact.archetype}
                          evolution={0}
                          size={48}
                        />
                      )}
                    </div>
                    <div className="flex-1 text-left min-w-0">
                      <p className="text-white text-sm font-bold truncate">{contact.name}</p>
                      <p className="text-tech text-[10px]">{archInfo?.icon} {archInfo?.name}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-lg">{originIcon(contact.origin ?? 'contact')}</span>
                      <span className="text-tech text-[9px]">
                        {new Date(contact.connectedAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
            <Pagination
              page={contactSlice.page}
              totalPages={contactSlice.totalPages}
              onPageChange={setPage}
              label="Paginación de contactos"
            />
          </>
        )}
      </main>
    </div>
  )
}
