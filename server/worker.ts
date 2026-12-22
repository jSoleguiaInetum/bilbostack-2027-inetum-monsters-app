import { createApp } from './src/app.ts'
import { setPlatformAssets, setPlatformEnv } from './src/lib/platform-env.ts'

/**
 * Entrypoint de Cloudflare Workers: un solo Worker sirve la API (Hono) y el
 * SPA (assets estáticos del binding ASSETS). Al vivir frontend y API en el
 * mismo dominio `*.workers.dev`, la cookie de sesión es same-site (Lax) y
 * funciona en iOS/Safari sin comprar dominio.
 */

const app = createApp()

/** Prefijos de la API REST (todo lo demás es SPA o asset estático). */
const API_PREFIXES = [
  '/auth',
  '/users',
  '/qr',
  '/share',
  '/admin',
  '/talks',
  '/rankings',
  '/dashboard',
  '/feature-flags',
  '/settings',
  '/objects',
  '/achievements',
  '/health',
]

interface AssetsBinding {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
}

interface WorkerEnv {
  ASSETS: AssetsBinding
  [key: string]: unknown
}

function isApiRequest(pathname: string, request: Request): boolean {
  for (const prefix of API_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      // `/rankings` es también una página del frontend: la navegación del
      // navegador (Accept: text/html) sirve el SPA; el resto, la API.
      if (prefix === '/rankings' && pathname === prefix) {
        return !(request.headers.get('accept') ?? '').includes('text/html')
      }
      return true
    }
  }
  return false
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    setPlatformEnv(env)
    setPlatformAssets(env.ASSETS)

    const { pathname } = new URL(request.url)
    if (isApiRequest(pathname, request)) {
      return app.fetch(request)
    }

    const asset = await env.ASSETS.fetch(request)
    if (asset.status !== 404) return asset

    // SPA: cualquier otra ruta de cliente responde con el index.html.
    return env.ASSETS.fetch(new URL('/index.html', request.url))
  },
}
