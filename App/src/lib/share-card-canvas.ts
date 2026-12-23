import {
  SHARE_CARD_HEIGHT,
  SHARE_CARD_LAYERS,
  SHARE_CARD_WIDTH,
  type ShareCardModel,
} from './share-card'
import { ARCHETYPES } from './constants'

const FONT_FAMILY = '"Press Start 2P", monospace'
const COLORS = {
  background: '#1B223B',
  surface: '#232D4B',
  primary: '#2F3C66',
  secondary: '#E20074',
  accent: '#F5F340',
  tech: '#94A3B8',
  text: '#FFFFFF',
  muted: '#6B7280',
}

const CENTER_X = SHARE_CARD_WIDTH / 2
const MARGIN = 70

const imageCache = new Map<string, Promise<HTMLImageElement>>()

function loadImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src)
  if (cached) return cached

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`No se pudo cargar ${src}`))
    image.src = src
  })
  imageCache.set(src, promise)
  return promise
}

function setFont(ctx: CanvasRenderingContext2D, size: number, weight = 'normal'): void {
  ctx.font = `${weight} ${size}px ${FONT_FAMILY}`
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + width - radius, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius)
  ctx.lineTo(x + width, y + height - radius)
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height)
  ctx.lineTo(x + radius, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  color: string,
): void {
  ctx.fillStyle = color
  roundedRect(ctx, x, y, width, height, radius)
  ctx.fill()
}

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  color: string,
): void {
  ctx.strokeStyle = color
  roundedRect(ctx, x, y, width, height, radius)
  ctx.stroke()
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
): number {
  let size = startSize
  while (size > minSize) {
    setFont(ctx, size, 'bold')
    if (ctx.measureText(text).width <= maxWidth) break
    size -= 2
  }
  return size
}

function drawBackground(ctx: CanvasRenderingContext2D): void {
  // Fondo navy base.
  ctx.fillStyle = COLORS.background
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT)

  // Degradado diagonal navy → magenta (esquina inferior derecha).
  const gradient = ctx.createLinearGradient(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT)
  gradient.addColorStop(0, '#1B223B')
  gradient.addColorStop(0.55, '#2B1840')
  gradient.addColorStop(1, '#C2185B')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT)

  // Marco exterior amarillo.
  ctx.strokeStyle = COLORS.accent
  ctx.lineWidth = 6
  ctx.strokeRect(18, 18, SHARE_CARD_WIDTH - 36, SHARE_CARD_HEIGHT - 36)
}

function drawMonster(
  ctx: CanvasRenderingContext2D,
  images: HTMLImageElement[],
): void {
  const centerY = 250
  const radius = 210

  const glow = ctx.createRadialGradient(CENTER_X, centerY, 0, CENTER_X, centerY, radius)
  glow.addColorStop(0, 'rgba(226, 0, 116, 0.35)')
  glow.addColorStop(0.55, 'rgba(43, 24, 64, 0.4)')
  glow.addColorStop(1, 'rgba(27, 34, 59, 0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(CENTER_X, centerY, radius, 0, Math.PI * 2)
  ctx.fill()

  const monsterSize = 330
  const monsterX = CENTER_X - monsterSize / 2
  const monsterY = centerY - monsterSize / 2

  images.forEach(image => {
    ctx.drawImage(image, monsterX, monsterY, monsterSize, monsterSize)
  })

  ctx.fillStyle = 'rgba(148, 163, 184, 0.18)'
  ctx.beginPath()
  ctx.ellipse(CENTER_X, 408, 150, 16, 0, 0, Math.PI * 2)
  ctx.fill()
}

interface Pill {
  text: string
  color: string
  background: string
  border: string
}

function drawPills(ctx: CanvasRenderingContext2D, pills: Pill[], y: number): void {
  setFont(ctx, 12, 'bold')
  const gap = 16
  const padding = 32
  const widths = pills.map(pill => ctx.measureText(pill.text).width + padding)
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * (pills.length - 1)
  let x = CENTER_X - total / 2

  pills.forEach((pill, index) => {
    fillRoundedRect(ctx, x, y, widths[index], 38, 4, pill.background)
    strokeRoundedRect(ctx, x, y, widths[index], 38, 4, pill.border)
    ctx.fillStyle = pill.color
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.fillText(pill.text, x + padding / 2, y + 20)
    ctx.textBaseline = 'top'
    ctx.textAlign = 'center'
    x += widths[index] + gap
  })
}

function drawMetricColumn(
  ctx: CanvasRenderingContext2D,
  label: string,
  value: number,
  color: string,
  x: number,
  width: number,
): void {
  const y = 632
  const height = 110

  fillRoundedRect(ctx, x, y, width, height, 12, COLORS.surface)
  strokeRoundedRect(ctx, x, y, width, height, 12, 'rgba(47, 60, 102, 0.95)')

  ctx.textAlign = 'center'
  setFont(ctx, 42, 'bold')
  ctx.fillStyle = color
  ctx.fillText(String(value), x + width / 2, y + 40)

  setFont(ctx, 12, 'bold')
  ctx.fillStyle = COLORS.tech
  ctx.fillText(label, x + width / 2, y + 80)
}

/** Rejilla 2×4 con el expertise de cada uno de los 8 arquetipos. */
function drawArchetypeBreakdown(ctx: CanvasRenderingContext2D, model: ShareCardModel): void {
  const startY = 756
  const rowHeight = 34
  const columnWidth = (SHARE_CARD_WIDTH - MARGIN * 2 - 24) / 2
  const fontSize = 11

  for (let index = 0; index < ARCHETYPES.length; index++) {
    const archetype = ARCHETYPES[index]
    const column = Math.floor(index / 4)
    const row = index % 4
    const x = MARGIN + column * (columnWidth + 24)
    const y = startY + row * rowHeight
    const value = model.expertiseByArchetype[archetype.key] ?? 0

    setFont(ctx, fontSize)
    ctx.fillStyle = COLORS.tech
    ctx.textAlign = 'left'
    ctx.fillText(`${archetype.icon} ${archetype.name}`, x, y)

    setFont(ctx, fontSize, 'bold')
    ctx.fillStyle = COLORS.accent
    ctx.textAlign = 'right'
    ctx.fillText(String(value), x + columnWidth, y)
  }
  ctx.textAlign = 'center'
}

function drawContent(ctx: CanvasRenderingContext2D, model: ShareCardModel): void {
  ctx.textAlign = 'center'

  // Marca superior.
  setFont(ctx, 12, 'bold')
  ctx.fillStyle = COLORS.tech
  ctx.fillText('BILBOSTACK 2027', CENTER_X, 74)

  if (model.featured) {
    setFont(ctx, 56)
    ctx.fillStyle = COLORS.text
    ctx.fillText(model.featured.icon, CENTER_X, 470)

    const nameSize = fitFontSize(ctx, model.featured.name, SHARE_CARD_WIDTH - MARGIN * 2, 34, 16)
    setFont(ctx, nameSize, 'bold')
    ctx.fillStyle = COLORS.text
    ctx.fillText(model.featured.name, CENTER_X, 540)

    setFont(ctx, 14, 'bold')
    ctx.fillStyle = COLORS.tech
    ctx.fillText(`de ${model.userName} · Nv. ${model.level}`, CENTER_X, 586)
    return
  }

  const titleSize = fitFontSize(ctx, model.monsterName, SHARE_CARD_WIDTH - MARGIN * 2, 44, 20)
  setFont(ctx, titleSize, 'bold')
  ctx.fillStyle = COLORS.text
  ctx.fillText(model.monsterName, CENTER_X, 472)

  setFont(ctx, 15)
  ctx.fillStyle = COLORS.tech
  ctx.fillText(model.fullSpecies, CENTER_X, 512)

  setFont(ctx, 12)
  ctx.fillStyle = COLORS.muted
  ctx.fillText(`de ${model.userName}`, CENTER_X, 542)

  const pills: Pill[] = [
    {
      text: model.rarityName,
      color: model.rarityColor,
      background: model.rarityBgColor,
      border: model.rarityColor,
    },
  ]
  if (model.evolutionLabel) {
    pills.push({
      text: model.evolutionLabel,
      color: COLORS.tech,
      background: 'rgba(148, 163, 184, 0.10)',
      border: 'rgba(148, 163, 184, 0.45)',
    })
  }
  drawPills(ctx, pills, 578)

  const columnGap = 20
  const columnWidth = (SHARE_CARD_WIDTH - MARGIN * 2 - columnGap * 2) / 3
  drawMetricColumn(ctx, 'NIVEL', model.level, COLORS.text, MARGIN, columnWidth)
  drawMetricColumn(ctx, 'EXPERTISE', model.expertise, COLORS.accent, MARGIN + columnWidth + columnGap, columnWidth)
  drawMetricColumn(ctx, 'AURA TECH', model.auraTech, COLORS.secondary, MARGIN + (columnWidth + columnGap) * 2, columnWidth)
  drawArchetypeBreakdown(ctx, model)
}

function drawBranding(ctx: CanvasRenderingContext2D): void {
  const y = 950

  ctx.strokeStyle = 'rgba(47, 60, 102, 0.95)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(MARGIN, y)
  ctx.lineTo(SHARE_CARD_WIDTH - MARGIN, y)
  ctx.stroke()

  ctx.textAlign = 'left'
  setFont(ctx, 13, 'bold')
  ctx.fillStyle = COLORS.text
  ctx.fillText('👾 MONSTERS APP', MARGIN, y + 34)

  setFont(ctx, 11, 'bold')
  ctx.fillStyle = COLORS.accent
  ctx.textAlign = 'right'
  ctx.fillText('▸ powered by INETUM', SHARE_CARD_WIDTH - MARGIN, y + 34)
  ctx.textAlign = 'left'
}

export async function drawShareCard(
  canvas: HTMLCanvasElement,
  model: ShareCardModel,
): Promise<void> {
  canvas.width = SHARE_CARD_WIDTH
  canvas.height = SHARE_CARD_HEIGHT

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo inicializar el lienzo')

  await document.fonts?.ready

  const images = await Promise.all(
    SHARE_CARD_LAYERS.map(layer => loadImage(model.assets[layer])),
  )

  ctx.clearRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT)
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'

  drawBackground(ctx)
  drawMonster(ctx, images)
  drawContent(ctx, model)
  drawBranding(ctx)
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('No se pudo generar la imagen'))
    }, 'image/png')
  })
}

export async function downloadShareCard(
  canvas: HTMLCanvasElement,
  fileName: string,
): Promise<void> {
  const blob = await canvasToBlob(canvas)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
