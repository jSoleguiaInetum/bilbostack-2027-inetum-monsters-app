/**
 * Deploy de producción de un solo comando: construye la SPA en modo `api`
 * apuntando a la URL pública del Worker y despliega con wrangler.
 *
 * Evita desplegar accidentalmente un build en modo `local` (OAuth mock que
 * crea «Usuario LinkedIn» en localStorage, datos fuera del backend) por
 * olvidar las variables VITE_DATA_MODE / VITE_API_BASE_URL.
 *
 * Uso (desde server/):
 *   deno task deploy          # build verificado + wrangler deploy + smoke
 *   deno task deploy --check  # solo verificar lo que hay desplegado en prod
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const serverDir = dirname(dirname(fileURLToPath(import.meta.url)))
const repoDir = dirname(serverDir)
const appDir = join(repoDir, 'App')
const distDir = join(appDir, 'dist')
const wranglerConfigPath = join(serverDir, 'wrangler.jsonc')

function fail(message: string): never {
  console.error(`ERROR: ${message}`)
  Deno.exit(1)
}

/** Lee wrangler.jsonc (JSONC: quita comentarios de línea) para no duplicar la URL de prod. */
function readPublicAppUrl(): string {
  const raw = Deno.readTextFileSync(wranglerConfigPath)
  const withoutComments = raw.replace(/^\s*\/\/.*$/gm, '')
  const config = JSON.parse(withoutComments) as { vars?: { PUBLIC_APP_URL?: string } }
  const url = config.vars?.PUBLIC_APP_URL?.replace(/\/$/, '')
  if (!url) fail('No se encontró vars.PUBLIC_APP_URL en server/wrangler.jsonc')
  return url!
}

async function run(
  command: string,
  args: string[],
  cwd: string,
  env?: Record<string, string>,
): Promise<string> {
  const isWindows = Deno.build.os === 'windows'
  const cmd = isWindows ? 'cmd.exe' : 'sh'
  const shellLine = [command, ...args.map((arg) => (arg.includes(' ') ? `"${arg}"` : arg))].join(
    ' ',
  )
  const cmdArgs = isWindows ? ['/c', shellLine] : ['-c', shellLine]
  const child = new Deno.Command(cmd, {
    args: cmdArgs,
    cwd,
    env: env ? { ...Deno.env.toObject(), ...env } : undefined,
    stdout: 'piped',
    stderr: 'piped',
  })
  const output = await child.output()
  const stdout = new TextDecoder().decode(output.stdout)
  const stderr = new TextDecoder().decode(output.stderr)
  if (!output.success) {
    console.error(stdout)
    console.error(stderr)
    fail(`Falló el comando: ${command} ${args.join(' ')} (cwd: ${cwd})`)
  }
  return stdout + stderr
}

/** Extrae los nombres de los bundles que generó Vite en dist/index.html. */
function readDistBundles(): { mainJs: string; dataProviderJs: string } {
  const html = Deno.readTextFileSync(join(distDir, 'index.html'))
  const mainJs = html.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/)?.[1]
  if (!mainJs) {
    fail('dist/index.html no referencia ningún bundle index-*.js; ¿se ejecutó npm run build?')
  }
  const dataProviderJs = [...Deno.readDirSync(join(distDir, 'assets'))]
    .map((entry) => entry.name)
    .find((name) => /^DataProvider-[A-Za-z0-9_-]+\.js$/.test(name))
  if (!dataProviderJs) fail('No se encontró el chunk DataProvider-*.js en dist/assets')
  return { mainJs: mainJs!, dataProviderJs: dataProviderJs! }
}

/** Comprueba que el build local está en modo api y apunta a la URL de prod. */
function assertApiBuild(dataProviderJs: string, publicAppUrl: string): void {
  const code = Deno.readTextFileSync(join(distDir, 'assets', dataProviderJs))
  if (!code.includes(publicAppUrl)) {
    fail(
      `El build de dist/ NO apunta a ${publicAppUrl}. ` +
        'Vuelve a construir con VITE_DATA_MODE=api y VITE_API_BASE_URL (deno task deploy).',
    )
  }
}

/** Comprueba que prod sirve el build esperado y que el OAuth real está activo. */
async function verifyProd(
  publicAppUrl: string,
  bundles: { mainJs: string; dataProviderJs: string },
): Promise<void> {
  const bust = `?deploy-check=${Date.now()}`
  const htmlResponse = await fetch(`${publicAppUrl}/${bust}`, { cache: 'no-store' })
  if (!htmlResponse.ok) fail(`GET / devolvió ${htmlResponse.status}`)
  const html = await htmlResponse.text()
  if (!html.includes(bundles.mainJs)) {
    fail(
      `prod sirve un index.html distinto: esperaba ${bundles.mainJs}. ` +
        'Puede ser caché de edge; reintenta en unos segundos.',
    )
  }

  const healthResponse = await fetch(`${publicAppUrl}/health`, { cache: 'no-store' })
  if (!healthResponse.ok) fail(`GET /health devolvió ${healthResponse.status}`)

  const chunkResponse = await fetch(`${publicAppUrl}/assets/${bundles.dataProviderJs}`, {
    cache: 'no-store',
  })
  if (!chunkResponse.ok) {
    fail(`GET /assets/${bundles.dataProviderJs} devolvió ${chunkResponse.status}`)
  }
  const chunk = await chunkResponse.text()
  if (!chunk.includes(publicAppUrl)) {
    fail('El chunk DataProvider desplegado NO apunta a la API de prod (modo local)')
  }

  const oauthResponse = await fetch(`${publicAppUrl}/auth/oauth/linkedin/start`, {
    redirect: 'manual',
    cache: 'no-store',
  })
  const location = oauthResponse.headers.get('location') ?? ''
  if (oauthResponse.status !== 302 || !location.includes('linkedin.com/oauth/v2/authorization')) {
    fail(
      `OAuth de LinkedIn no redirige a linkedin.com (status ${oauthResponse.status}, location ${location})`,
    )
  }

  console.log('Verificación de prod OK:')
  console.log(`  · /health 200 y bundle ${bundles.mainJs}`)
  console.log(`  · DataProvider en modo api apuntando a ${publicAppUrl}`)
  console.log('  · /auth/oauth/linkedin/start → 302 a linkedin.com (OAuth real)')
}

const publicAppUrl = readPublicAppUrl()
const checkOnly = Deno.args.includes('--check')

if (checkOnly) {
  const bundles = readDistBundles()
  assertApiBuild(bundles.dataProviderJs, publicAppUrl)
  await verifyProd(publicAppUrl, bundles)
} else {
  console.log(`Build de App en modo api → ${publicAppUrl}`)
  const buildOutput = await run('npm', ['run', 'build'], appDir, {
    VITE_DATA_MODE: 'api',
    VITE_API_BASE_URL: publicAppUrl,
  })
  console.log(buildOutput.trim().split('\n').slice(-3).join('\n'))

  const bundles = readDistBundles()
  // Cortar antes de desplegar si el build salió en modo local.
  assertApiBuild(bundles.dataProviderJs, publicAppUrl)
  console.log(`Build verificado: ${bundles.mainJs} + ${bundles.dataProviderJs}`)

  const deployOutput = await run('npx', ['wrangler', 'deploy'], serverDir)
  const versionId = deployOutput.match(/Current Version ID:\s*(\S+)/)?.[1]
  console.log(
    versionId
      ? `Deployed Version ID: ${versionId}`
      : deployOutput.trim().split('\n').slice(-4).join('\n'),
  )

  await verifyProd(publicAppUrl, bundles)
}
