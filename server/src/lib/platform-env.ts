/**
 * Acceso a variables de entorno portable entre runtimes:
 * - Deno (dev local y tests): `Deno.env`.
 * - Cloudflare Workers: el binding `env` del fetch handler se registra aquí
 *   una vez por isolate desde `worker.ts`.
 */
let platformEnv: Record<string, string | undefined> | null = null

/** Binding ASSETS de Workers para servir los assets estáticos sin HTTP. */
interface AssetsFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
}

let platformAssets: AssetsFetcher | null = null

export function setPlatformEnv(bindings: Record<string, unknown> | undefined): void {
  platformEnv = {}
  for (const [key, value] of Object.entries(bindings ?? {})) {
    if (typeof value === 'string') platformEnv[key] = value
  }
}

export function setPlatformAssets(assets: AssetsFetcher | undefined): void {
  platformAssets = assets ?? null
}

export function getPlatformAssets(): AssetsFetcher | null {
  return platformAssets
}

export function getPlatformEnv(name: string): string | undefined {
  if (platformEnv) return platformEnv[name]
  try {
    return Deno.env.get(name)
  } catch {
    return undefined
  }
}

/** true cuando el binding de Workers ya se registró (producción). */
export function platformIsWorker(): boolean {
  return platformEnv !== null
}
