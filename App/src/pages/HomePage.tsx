import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { isAdminRole } from '../auth/roles'
import { useMetrics } from '../lib/MetricsProvider'
import { useFeatureFlags } from '../lib/FeatureFlagsProvider'
import { useRepositories } from '../data/DataProvider'
import { MonsterCard } from '../monster/MonsterCard'
import { MonsterFrame } from '../components/MonsterFrame'
import { MonsterSkeleton } from '../components/MonsterSkeleton'
import { MetricsDisplay } from '../components/MetricsDisplay'
import { EvolutionProgress } from '../components/EvolutionProgress'
import { RarityBadge } from '../monster/RarityBadge'
import { ShareCardModal } from '../components/ShareCardModal'
import { Pagination } from '../components/Pagination'
import { QrIcon } from '../components/icons/QrIcon'
import { generateMonster } from '../monster/generator'
import { getEvolutionStage } from '../lib/evolution'
import { DEFAULT_PAGE_SIZE } from '../lib/settings'
import { paginate } from '../lib/pagination'
import { ARCHETYPES } from '../lib/constants'
import type { MonsterParams } from '../monster/types'
import type { Contact } from '../lib/contacts'
import type { GameObject, UserObject } from '../lib/objects'
import type { MetricsEntry } from '../lib/metrics'

type Panel = 'evolution' | 'inventory' | 'history' | 'contacts' | null

interface HistoryRow {
  icon: string
  label: string
  time: string
}

const ACTION_META: Record<string, { icon: string; label: string }> = {
  register: { icon: '🥚', label: 'Nacimiento' },
  contact_add: { icon: '🤝', label: 'Nuevo contacto' },
  contact_diverse: { icon: '🎭', label: 'Contacto de otro arquetipo' },
  battle_win: { icon: '⚔️', label: 'Victoria en combate' },
  battle_loss: { icon: '💀', label: 'Derrota en combate' },
  battle_draw: { icon: '🤝', label: 'Empate en combate' },
  talk_checkin: { icon: '🎤', label: 'Check-in de charla' },
  achievement: { icon: '🏅', label: 'Logro desbloqueado' },
  question_correct: { icon: '✅', label: 'Respuesta correcta' },
  question_wrong: { icon: '❌', label: 'Respuesta incorrecta' },
  mission_complete: { icon: '🎯', label: 'Misión completada' },
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
}

function buildHistory(history: MetricsEntry[]): HistoryRow[] {
  return [...history].reverse().map((entry) => {
    const meta = ACTION_META[entry.action] ?? { icon: '📌', label: entry.action }
    return { icon: meta.icon, label: meta.label, time: formatTime(entry.timestamp) }
  })
}

export function HomePage() {
  const { user, signOut } = useAuth()
  const { metrics } = useMetrics()
  const { isEnabled } = useFeatureFlags()
  const { contacts: contactsRepository, inventory, settings: settingsRepository } = useRepositories()
  const navigate = useNavigate()

  const [params, setParams] = useState<MonsterParams | null>(null)
  const [contacts, setContacts] = useState<Contact[]>([])
  const [objects, setObjects] = useState<{ owned: UserObject; definition: GameObject }[]>([])
  const [panel, setPanel] = useState<Panel>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [historyPage, setHistoryPage] = useState(1)
  const panelRef = useRef<HTMLElement | null>(null)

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
    setHistoryPage(1)
  }, [pageSize])

  useEffect(() => {
    if (!user) return
    let active = true
    generateMonster(user.email).then(({ params }) => {
      if (active) setParams(params)
    })
    return () => {
      active = false
    }
  }, [user])

  useEffect(() => {
    if (!user) return
    let active = true
    contactsRepository.list(user.id).then((list) => {
      if (active) setContacts(list)
    }).catch(() => {
      if (active) setContacts([])
    })
    return () => {
      active = false
    }
  }, [user, contactsRepository])

  useEffect(() => {
    if (!user || !isEnabled('inventory')) return
    let active = true
    Promise.all([
      inventory.listDefinitions(),
      inventory.listOwned(user.id),
    ]).then(([definitions, owned]) => {
      if (!active) return
      const byId = new Map(definitions.map(object => [object.id, object]))
      setObjects(owned
        .map(item => {
          const definition = byId.get(item.objectId)
          return definition ? { owned: item, definition } : null
        })
        .filter((entry): entry is { owned: UserObject; definition: GameObject } => entry !== null))
    }).catch(() => {
      if (active) setObjects([])
    })
    return () => {
      active = false
    }
  }, [user, isEnabled, inventory])

  if (!user) return null

  const archetypeInfo = ARCHETYPES.find(archetype => archetype.key === user.archetype)
  const evolution = getEvolutionStage(metrics)
  const evoLabel = `Evo ${evolution}/3`
  const historyRows = buildHistory(metrics.history)
  const historySlice = paginate(historyRows, historyPage, pageSize)

  const cards: Array<{ key: Exclude<Panel, null>; icon: string; label: string; value: string; valueClass: string }> = [
    { key: 'evolution', icon: '🧬', label: 'Evolución', value: evoLabel, valueClass: 'text-accent' },
    ...(isEnabled('inventory')
      ? [{
        key: 'inventory' as const,
        icon: '🎒',
        label: 'Inventario',
        value: `${objects.length} objetos`,
        valueClass: 'text-accent',
      }]
      : []),
    { key: 'history', icon: '📜', label: 'Historial', value: `${metrics.history.length} eventos`, valueClass: 'text-accent' },
    { key: 'contacts', icon: '🤝', label: 'Contactos', value: `${contacts.length}`, valueClass: 'text-accent' },
  ]

  const activePanel = panel && cards.some(card => card.key === panel) ? panel : null

  function togglePanel(key: Panel) {
    const opening = panel !== key
    setPanel(opening ? key : null)
    if (opening) {
      // Deja que React pinte el panel antes de desplazar la vista hasta él.
      window.setTimeout(() => {
        panelRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
      }, 60)
    }
  }

  return (
    <div className="bg-background flex flex-col">
      <header className="page-header flex items-start justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <p className="text-tech text-[9px]">Bienvenid@</p>
          <h1 className="text-lg font-bold text-white truncate">{user.name}</h1>
        </div>
        <div className="flex flex-col items-end gap-2">
          <span className="pixel-badge text-[9px] font-bold" style={{ color: '#4DC9FF' }}>
            {archetypeInfo?.name ?? user.archetype}
          </span>
          <div className="flex items-center gap-3">
            {isAdminRole(user.role) && (
              <Link to="/admin" className="text-tech hover:text-white text-[9px] transition-colors">
                Admin
              </Link>
            )}
            <button
              onClick={() => signOut().then(() => navigate('/login'))}
              className="text-tech hover:text-white text-[9px] transition-colors inline-flex items-center min-h-[44px] px-1"
            >
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="flex flex-col items-center gap-7 px-4 py-6">
        <section className="flex flex-col items-center gap-4 text-center">
          <MonsterFrame borderColor="#F5F340" size={200}>
            {params ? (
              <MonsterCard params={params} archetype={user.archetype} evolution={evolution} size={164} />
            ) : (
              <MonsterSkeleton size={164} />
            )}
          </MonsterFrame>

          <div className="flex flex-col items-center gap-2">
            <p className="text-xl font-bold text-white">{params?.monsterName ?? '…'}</p>
            <p className="text-tech text-[10px]">{params?.fullSpecies ?? '…'}</p>
          </div>

          <div className="flex items-center gap-3 flex-wrap justify-center">
            {params && <RarityBadge rarity={params.rarity} />}
            <span className="text-accent text-[10px] font-bold">{evoLabel}</span>
          </div>
        </section>

        <div className="grid grid-cols-2 gap-3 w-full max-w-sm">
          <button
            type="button"
            onClick={() => navigate('/qr')}
            className="snes-button has-ocean-color pixel-button-ocean flex flex-col items-center justify-center gap-3 px-2 py-3 min-h-16"
          >
            <QrIcon size={18} />
            <span>Mi QR</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/scan')}
            className="snes-button has-turquoise-color pixel-button-turquoise flex flex-col items-center justify-center gap-3 px-2 py-3 min-h-16"
          >
            <span className="text-lg leading-none" aria-hidden="true">📷</span>
            <span>Escanear</span>
          </button>
        </div>

        <MetricsDisplay metrics={metrics} />

        <section aria-label="Paneles de la criatura" className="w-full max-w-sm grid grid-cols-2 gap-4">
          {cards.map(card => {
            const isOpen = activePanel === card.key
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => togglePanel(card.key)}
                aria-expanded={isOpen}
                aria-controls={`panel-${card.key}`}
                className={[
                  'pixel-panel flex flex-col items-center justify-center gap-2 px-3 py-4 min-h-24 cursor-pointer transition-all text-center',
                  isOpen ? 'is-selected' : '',
                ].join(' ')}
              >
                <span className="text-2xl leading-none">{card.icon}</span>
                <span className="text-[10px] font-bold text-white">{card.label}</span>
                <span className={['text-[9px]', card.valueClass].join(' ')}>{card.value}</span>
              </button>
            )
          })}

          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="pixel-panel flex flex-col items-center justify-center gap-2 px-3 py-4 min-h-24 cursor-pointer transition-all text-center"
          >
            <span className="text-2xl leading-none">📤</span>
            <span className="text-[10px] font-bold text-white">Tarjeta</span>
          </button>
        </section>

        {activePanel === 'evolution' && (
          <section ref={panelRef} id="panel-evolution" className="w-full max-w-sm pixel-panel p-4">
            <h2 className="text-[10px] font-bold text-white mb-3">Progreso de evolución</h2>
            <EvolutionProgress metrics={metrics} />
          </section>
        )}

        {activePanel === 'inventory' && isEnabled('inventory') && (
          <section ref={panelRef} id="panel-inventory" className="w-full max-w-sm pixel-panel p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[10px] font-bold text-white">Inventario</h2>
              <Link to="/inventory" className="text-tech text-[9px]">Ver todo</Link>
            </div>
            {objects.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {objects.slice(0, 4).map(({ definition }) => (
                  <li key={definition.id} className="flex items-center gap-2">
                    <img src={definition.iconUrl} alt="" className="w-8 h-8 shrink-0" />
                    <span className="text-[10px] text-white truncate">{definition.name}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-tech text-[9px]">Todavía no obtuviste objetos.</p>
            )}
          </section>
        )}

        {activePanel === 'history' && (
          <section ref={panelRef} id="panel-history" className="w-full max-w-sm pixel-panel p-4">
            <h2 className="text-[10px] font-bold text-white mb-3">Historial</h2>
            {historyRows.length > 0 ? (
              <>
                <ol className="flex flex-col gap-2">
                  {historySlice.items.map((row, index) => (
                    <li
                      key={`${historySlice.startIndex + index}-${row.time}-${row.label}`}
                      className="flex items-center gap-2"
                    >
                      <span className="text-[8px] text-tech shrink-0">{row.time}</span>
                      <span className="flex-1 text-[9px] text-white truncate">{row.label}</span>
                      <span className="text-base leading-none shrink-0">{row.icon}</span>
                    </li>
                  ))}
                </ol>
                <Pagination
                  page={historySlice.page}
                  totalPages={historySlice.totalPages}
                  onPageChange={setHistoryPage}
                  label="Paginación del historial"
                />
              </>
            ) : (
              <p className="text-tech text-[9px]">Sin actividad todavía.</p>
            )}
          </section>
        )}

        {activePanel === 'contacts' && (
          <section ref={panelRef} id="panel-contacts" className="w-full max-w-sm pixel-panel p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[10px] font-bold text-white">Contactos</h2>
              <Link to="/contacts" className="text-crystal underline font-bold text-[9px]">
                Ver todos →
              </Link>
            </div>
            {contacts.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {contacts.slice(0, 4).map(contact => (
                  <li key={contact.userId} className="flex items-center gap-2">
                    <span className="text-base leading-none">🤝</span>
                    <Link
                      to={`/user/${contact.userId}`}
                      state={{ name: contact.name, email: contact.email, archetype: contact.archetype }}
                      className="flex-1 text-left text-[9px] text-white truncate hover:underline"
                    >
                      {contact.name}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-tech text-[9px]">Escanea un QR para añadir contactos.</p>
            )}
            {isEnabled('missions') && (
              <Link
                to="/missions"
                className="snes-button has-phantom-color pixel-button-phantom w-full mt-3"
              >
                🎯 Misiones
              </Link>
            )}
          </section>
        )}
      </main>

      <ShareCardModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        user={user}
        metrics={metrics}
      />
    </div>
  )
}

