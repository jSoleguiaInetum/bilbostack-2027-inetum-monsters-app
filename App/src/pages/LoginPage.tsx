import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { getOAuthStartUrl } from '../data/api/oauth'
import { DATA_MODE } from '../data/config'

export function LoginPage() {
  const { signInWithEmail, signInWithOAuth, user } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(() => {
    const msg = new URLSearchParams(window.location.search).get('oauthError')
    return msg ? decodeURIComponent(msg) : ''
  })
  const [loading, setLoading] = useState(false)

  // Al volver del callback de OAuth en iOS a veces se restaura un viewport
  // "encogido" (auto-zoom previo) y queda una vista diminuta hasta recargar.
  // Forzamos reset de scroll y un reflow del viewport.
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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await signInWithEmail(email, password)
      navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al iniciar sesión')
    } finally {
      setLoading(false)
    }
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

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="relative mb-4">
            <div
              className="w-16 h-16 rounded-full bg-dark flex items-center justify-center text-3xl"
              style={{ boxShadow: '0 0 24px 4px rgba(226, 0, 116, 0.55)' }}
            >
              👾
            </div>
          </div>
          <h1
            className="text-3xl font-bold leading-tight max-w-[300px] mx-auto"
            style={{
              color: '#F5F340',
              textShadow: '3px 3px 0 #E20074',
            }}
          >
            BILBOSTACK 2027
          </h1>
          <p className="text-tech text-sm mt-3">Tu monstruo tech te espera</p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label htmlFor="login-email" className="sr-only">Email</label>
            <input
              id="login-email"
              type="email"
              placeholder="tu@email.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              autoComplete="email"
              className="snes-input w-full"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="sr-only">Contraseña</label>
            <input
              id="login-password"
              type="password"
              placeholder="contraseña"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              className="snes-input w-full"
            />
          </div>
          {error && <p className="text-rose-color text-sm">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="snes-button has-rose-color w-full"
          >
            {loading ? 'Entrando...' : 'Entrar'}
          </button>
        </form>

        <div className="flex items-center gap-3 my-6">
          <div className="flex-1 h-px bg-primary" />
          <span className="text-tech text-sm">o continúa con</span>
          <div className="flex-1 h-px bg-primary" />
        </div>

        <div className="grid grid-cols-1 gap-3">
          <button
            type="button"
            onClick={() => handleOAuth('linkedin')}
            disabled={loading}
            className="snes-button has-ocean-color w-full"
          >
            in LinkedIn
          </button>
        </div>

        <p className="text-center text-tech text-sm mt-6">
          ¿No tienes cuenta?{' '}
          <Link to="/register" className="snes-link text-ocean-color">Regístrate</Link>
        </p>

        <p className="text-center text-tech text-sm mt-3">
          <Link to="/dashboard" className="snes-link text-tech">Ver dashboard público</Link>
        </p>
      </div>

      <footer className="mt-10 text-center px-4">
        <p className="text-tech text-[10px] leading-relaxed">
          Un proyecto para{' '}
          <span className="text-accent">BilboStack 2027</span>{' '}
          powered by <span className="text-accent">Inetum</span>.
        </p>
      </footer>
    </div>
  )
}
