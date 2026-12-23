import { initWasm, Resvg } from '@resvg/resvg-wasm'
import { env } from '../env.ts'
import { getPlatformAssets } from './platform-env.ts'
import { OG_FONT_B64 } from './og-font-b64.ts'
import type { MonsterAssetPaths, MonsterRarity } from './monster.ts'
import type { RankingCategory } from './rankings.ts'

const encoder = new TextEncoder()

const LOCAL_ASSETS_ROOT = new URL('../../../App/public/', import.meta.url)

export const OG_WIDTH = 1200
export const OG_HEIGHT = 630

const FONT_FAMILY = 'Press Start 2P'
const COLOR_BACKGROUND = '#0a0a14'
const COLOR_PRIMARY = '#232D4B'
const COLOR_ACCENT = '#F5F340'
const COLOR_TECH = '#8BB9FE'
const COLOR_MUTED = '#9ca3af'

const assetCache = new Map<string, Promise<string>>()
let wasmReady: Promise<void> | null = null

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`
}

/**
 * Carga un asset SVG del monstruo. En Workers se sirve del propio binding
 * ASSETS (un Worker no puede hacer fetch a su propia URL pública: error 1042
 * de zona compartida en *.workers.dev). Si hay `MONSTER_ASSETS_URL` se hace
 * fetch contra un frontend externo; en desarrollo con Deno se lee del repo
 * (`App/public`).
 */
function loadAssetText(relativePath: string): Promise<string> {
  const cached = assetCache.get(relativePath)
  if (cached) return cached

  const load = (async () => {
    const assets = getPlatformAssets()
    if (assets) {
      const response = await assets.fetch(new URL(relativePath, 'https://assets.internal/'))
      if (!response.ok) {
        throw new Error(`No se pudo cargar el asset ${relativePath}: HTTP ${response.status}`)
      }
      return await response.text()
    }

    const base = env.monsterAssetsUrl
    if (base) {
      const response = await fetch(`${base.replace(/\/+$/, '')}${relativePath}`)
      if (!response.ok) {
        const detail = await response.text().catch(() => '')
        throw new Error(
          `No se pudo cargar el asset ${relativePath}: HTTP ${response.status} :: ${detail.slice(0, 120)}`,
        )
      }
      return await response.text()
    }

    // Sin binding ni MONSTER_ASSETS_URL solo queda el repo local (Deno).
    return await Deno.readTextFile(
      new URL(relativePath.replace(/^\//, ''), LOCAL_ASSETS_ROOT),
    )
  })()

  load.catch(() => assetCache.delete(relativePath))
  assetCache.set(relativePath, load)
  return load
}

function toDataUri(svg: string): string {
  let binary = ''
  const bytes = encoder.encode(svg)
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `data:image/svg+xml;base64,${btoa(binary)}`
}

function loadFont(): Uint8Array {
  const binary = atob(OG_FONT_B64)
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

async function ensureWasm(): Promise<void> {
  if (!wasmReady) {
    wasmReady = (async () => {
      try {
        // Deno: el paquete no deduce la base del wasm; se le pasa la URL
        // explícita del caché local del paquete.
        const moduleUrl = import.meta.resolve('@resvg/resvg-wasm')
        const wasmUrl = moduleUrl.replace(/index\.mjs(\?|$)/, 'index_bg.wasm$1')
        await initWasm(wasmUrl)
      } catch {
        // Workers: prohibido compilar wasm en runtime. El bundler inyecta el
        // módulo precompilado (server/assets/wasm/resvg.wasm.bin) vía el
        // puente y solo hay que instanciarlo.
        const { resvgWasmModule } = await import('./resvg-wasm-module.ts')
        await initWasm(resvgWasmModule)
      }
    })()
  }
  return wasmReady
}

export interface OgRankingPosition {
  category: RankingCategory
  rank: number
}

export interface OgCardInput {
  userName: string
  archetypeName: string
  rarity: MonsterRarity
  /** Etiqueta de evolución; `null` en el estadio Base (no se muestra nada). */
  evolutionLabel: string | null
  expertise: number
  auraTech: number
  /** Las 3 mejores posiciones de ranking del usuario, de mejor a peor. */
  rankings: OgRankingPosition[]
  assets: MonsterAssetPaths
}

const RANKING_LABELS: Record<RankingCategory, string> = {
  expertise: 'EXPERTISE',
  expertise_developer: 'EXP. DEV',
  expertise_ux: 'EXP. UX',
  expertise_devops: 'EXP. DEVOPS',
  expertise_qa: 'EXP. QA',
  expertise_product: 'EXP. PRODUCT',
  expertise_management: 'EXP. MGMT',
  expertise_ia: 'EXP. IA',
  expertise_multiclass: 'EXP. MULTI',
  wins: 'VICTORIAS',
  aura: 'AURA TECH',
}

/** Rayo (⚡) vectorial: la fuente embebida no tiene glifos de símbolos. */
function lightningIcon(x: number, y: number, color: string): string {
  return `<path d="M ${x + 11},${y} L ${x},${y + 13} L ${x + 6},${y + 13} L ${x + 5},${y + 24} L ${x + 18},${y + 10} L ${x + 10},${y + 10} Z" fill="${color}"/>`
}

/** Destello (✨) vectorial: estrella de 4 puntas con destello secundario. */
function sparkleIcon(x: number, y: number, color: string): string {
  const cx = x + 10
  const cy = y + 12
  return `<path d="M ${cx},${cy - 12} L ${cx + 2.5},${cy - 2.5} L ${cx + 12},${cy} L ${cx + 2.5},${cy + 2.5} L ${cx},${cy + 12} L ${cx - 2.5},${cy + 2.5} L ${cx - 12},${cy} L ${cx - 2.5},${cy - 2.5} Z" fill="${color}"/>` +
    `<path d="M ${cx + 8},${cy - 8} L ${cx + 9},${cy - 5} L ${cx + 12},${cy - 4} L ${cx + 9},${cy - 3} L ${cx + 8},${cy} L ${cx + 7},${cy - 3} L ${cx + 4},${cy - 4} L ${cx + 7},${cy - 5} Z" fill="${color}"/>`
}

/** Compone el SVG 1200×630 de la tarjeta OG con las 7 capas del monstruo. */
export async function buildOgSvg(input: OgCardInput): Promise<string> {
  const layerPaths = [
    input.assets.aura,
    input.assets.body,
    input.assets.pattern,
    input.assets.eyes,
    input.assets.mouth,
    input.assets.accessory,
    input.assets.badge,
  ]

  const layerTexts = await Promise.all(layerPaths.map(loadAssetText))
  const monsterLayers = layerTexts
    .map((svg) => `<image x="70" y="105" width="420" height="420" href="${toDataUri(svg)}"/>`)
    .join('')

  const name = escapeXml(truncate(input.userName, 16))
  const archetype = escapeXml(input.archetypeName.toUpperCase())
  const rarity = escapeXml(input.rarity.name.toUpperCase())

  const evolutionText = input.evolutionLabel
    ? `<text x="560" y="295" font-family="${FONT_FAMILY}" font-size="15" fill="${COLOR_TECH}">${escapeXml(input.evolutionLabel)}</text>`
    : ''

  const rankingsText = input.rankings.length > 0
    ? `<text x="560" y="475" font-family="${FONT_FAMILY}" font-size="13" fill="${COLOR_MUTED}">${escapeXml(
        input.rankings.map((position) => `#${position.rank} ${RANKING_LABELS[position.category]}`).join(' · '),
      )}</text>`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="${COLOR_BACKGROUND}"/>
  <rect x="8" y="8" width="${OG_WIDTH - 16}" height="${OG_HEIGHT - 16}" fill="none" stroke="${COLOR_PRIMARY}" stroke-width="4"/>
  ${monsterLayers}
  <text x="560" y="150" font-family="${FONT_FAMILY}" font-size="34" fill="#ffffff">${name}</text>
  <text x="560" y="205" font-family="${FONT_FAMILY}" font-size="15" fill="${COLOR_ACCENT}">${archetype}</text>
  <text x="560" y="250" font-family="${FONT_FAMILY}" font-size="15" fill="${input.rarity.color}">${rarity}</text>
  ${evolutionText}
  <line x1="560" y1="330" x2="1120" y2="330" stroke="${COLOR_PRIMARY}" stroke-width="3"/>
  ${lightningIcon(560, 361, COLOR_ACCENT)}
  <text x="600" y="385" font-family="${FONT_FAMILY}" font-size="20" fill="#ffffff">EXPERTISE ${input.expertise}</text>
  ${sparkleIcon(560, 361, COLOR_ACCENT)}
  <text x="600" y="430" font-family="${FONT_FAMILY}" font-size="20" fill="#ffffff">AURA TECH ${input.auraTech}</text>
  ${rankingsText}
  <text x="560" y="575" font-family="${FONT_FAMILY}" font-size="18" fill="${COLOR_ACCENT}">BILBOSTACK 2027</text>
  <text x="1120" y="575" text-anchor="end" font-family="${FONT_FAMILY}" font-size="12" fill="${COLOR_TECH}">powered by INETUM</text>
</svg>`
}

/** Rasteriza el SVG de la tarjeta a PNG con la fuente Press Start 2P embebida. */
export async function renderOgPng(svg: string): Promise<Uint8Array<ArrayBuffer>> {
  await ensureWasm()
  const resvg = new Resvg(svg, {
    font: {
      fontBuffers: [loadFont()],
      loadSystemFonts: false,
      defaultFontFamily: FONT_FAMILY,
    },
    background: COLOR_BACKGROUND,
    fitTo: { mode: 'original' },
  })
  // Copia a un buffer propio: Hono exige Uint8Array<ArrayBuffer> como BodyInit.
  const raw = resvg.render().asPng()
  const png = new Uint8Array(raw.byteLength)
  png.set(raw)
  return png
}
