import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { ArchetypeSelector } from '../components/ArchetypeSelector'
import { generateMonster } from '../monster/generator'
import { useRepositories } from '../data/DataProvider'
import { getOAuthStartUrl } from '../data/api/oauth'
import { DATA_MODE } from '../data/config'
import type { Archetype } from '../monster/types'

export function RegisterPage() {
  const { signUpWithEmail, signInWithOAuth, user } = useAuth()
  const { metrics } = useRepositories()
  const navigate = useNavigate()
  const [step, setStep] = useState<1 | 2>(1)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [archetype, setArchetype] = useState<Archetype | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  // Evita restauraciones de scroll raras al volver del callback de OAuth.
  // Mitiga el viewport "encogido" al volver de OAuth/auto-zoom en iOS.
  useEffect(() => {
    window.scrollTo(0, 0)
    const meta = document.querySelector('meta[name="viewport"]')
    const content = meta?.getAttribute('content') ?? 'width=device-width, initial-scale=1.0'
    const reset = () => {
      meta?.setAttribute('content', content + ',maximum-scale=1')
      window.setTimeout(() => meta?.setAttribute('content', content), 60)
    }
    reset()
    window.addEventListener('pageshow', reset)
    window.addEventListener('focusin', reset)
    return () => {
      window.removeEventListener('pageshow', reset)
      window.removeEventListener('focusin', reset)
    }
  }, [])

  if (user) {
    navigate('/', { replace: true })
    return null
  }

  function handleStep1(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (name.trim().length < 2) { setError('El nombre debe tener al menos 2 caracteres'); return }
    if (!email.includes('@') || !email.includes('.')) { setError('Email no válido'); return }
    if (password.length < 6) { setError('La contraseña debe tener al menos 6 caracteres'); return }
    if (password !== confirmPassword) { setError('Las contraseñas no coinciden'); return }
    setStep(2)
  }

  async function handleOAuth(provider: 'linkedin') {
    setError('')
    setLoading(true)
    try {
      if (DATA_MODE === 'api') {
        window.location.assign(getOAuthStartUrl(provider, window.location.origin))
        return
      }
      await signInWithOAuth(provider)
      navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error con OAuth')
    } finally {
      setLoading(false)
    }
  }

  async function handleSubmit() {
    if (!archetype) { setError('Selecciona un arquetipo'); return }
    setError('')
    setLoading(true)
    try {
      const newUser = await signUpWithEmail(email, password, name.trim(), archetype)
      const { params } = await generateMonster(email.trim().toLowerCase())
      await metrics.initialize(newUser.id, params.rarity.name, archetype)
      navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrarse')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg">
        <h1 className="text-3xl font-bold text-center mb-2"
          style={{ background: 'linear-gradient(90deg, #232D4B, #E20074, #F5F340)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          BilboStack 2027
        </h1>

        {step === 1 ? (
          <>
            <p className="text-white text-xl font-bold text-center mb-6">Crea tu cuenta</p>
            <form onSubmit={handleStep1} className="flex flex-col gap-4">
              <div>
                <label htmlFor="register-name" className="sr-only">Nombre</label>
                <input
                  id="register-name"
                  type="text"
                  placeholder="Nombre"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  required
                  autoComplete="name"
                  className="snes-input w-full"
                />
              </div>
              <div>
                <label htmlFor="register-email" className="sr-only">Email</label>
                <input
                  id="register-email"
                  type="email"
                  placeholder="Email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  className="snes-input w-full"
                />
              </div>
              <div>
                <label htmlFor="register-password" className="sr-only">Contraseña</label>
                <input
                  id="register-password"
                  type="password"
                  placeholder="Contraseña (mínimo 6 caracteres)"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  autoComplete="new-password"
                  className="snes-input w-full"
                />
              </div>
              <div>
                <label htmlFor="register-confirm" className="sr-only">Confirmar contraseña</label>
                <input
                  id="register-confirm"
                  type="password"
                  placeholder="Confirmar contraseña"
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  required
                  autoComplete="new-password"
                  className="snes-input w-full"
                />
              </div>
              {error && <p className="text-rose-color text-sm">{error}</p>}
              <button
                type="submit"
                className="snes-button has-rose-color w-full"
              >
                Siguiente →
              </button>
            </form>

            <div className="flex items-center gap-3 my-6">
              <div className="flex-1 h-px bg-primary" />
              <span className="text-tech text-sm">o regístrate con</span>
              <div className="flex-1 h-px bg-primary" />
            </div>

            <div className="grid grid-cols-1 gap-3">
              <button type="button" onClick={() => handleOAuth('linkedin')} disabled={loading} className="snes-button has-ocean-color w-full">
                in LinkedIn
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-white text-xl font-bold text-center mb-1">Elige tu arquetipo</p>
            <p className="text-tech text-sm text-center mb-6">Define tu identidad profesional. Tu criatura reflejará tu rol.</p>
            <ArchetypeSelector selected={archetype} onSelect={setArchetype} />
            {error && <p className="text-rose-color text-sm mt-3">{error}</p>}
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!archetype || loading}
              className="snes-button has-nature-color w-full mt-6"
            >
              {loading ? 'Creando...' : 'Confirmar arquetipo'}
            </button>
          </>
        )}

        <p className="text-center text-tech text-sm mt-6">
          ¿Ya tienes cuenta?{' '}
          <Link to="/login" className="snes-link text-ocean-color">Inicia sesión</Link>
        </p>
      </div>
    </div>
  )
}
