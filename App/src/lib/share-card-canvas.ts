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

function drawMonsterAt(
  ctx: CanvasRenderingContext2D,
  images: HTMLImageElement[],
  centerX: number,
  centerY: number,
  monsterSize: number,
): void {
  const radius = monsterSize * 0.64

  const glow = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius)
  glow.addColorStop(0, 'rgba(226, 0, 116, 0.35)')
  glow.addColorStop(0.55, 'rgba(43, 24, 64, 0.4)')
  glow.addColorStop(1, 'rgba(27, 34, 59, 0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2)
  ctx.fill()

  const monsterX = centerX - monsterSize / 2
  const monsterY = centerY - monsterSize / 2

  images.forEach(image => {
    ctx.drawImage(image, monsterX, monsterY, monsterSize, monsterSize)
  })

  ctx.fillStyle = 'rgba(148, 163, 184, 0.18)'
  ctx.beginPath()
  ctx.ellipse(centerX, centerY + monsterSize / 2 - 18, monsterSize * 0.45, monsterSize * 0.048, 0, 0, Math.PI * 2)
  ctx.fill()
}

function drawPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  fillRoundedRect(ctx, x, y, width, height, 18, 'rgba(35, 45, 75, 0.82)')
  strokeRoundedRect(ctx, x, y, width, height, 18, 'rgba(47, 60, 102, 0.95)')
}

function drawMetricBox(
  ctx: CanvasRenderingContext2D,
  label: string,
  value: number,
  color: string,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  fillRoundedRect(ctx, x, y, width, height, 10, 'rgba(27, 34, 59, 0.55)')
  strokeRoundedRect(ctx, x, y, width, height, 10, 'rgba(47, 60, 102, 0.95)')

  ctx.textAlign = 'center'
  setFont(ctx, 12, 'bold')
  ctx.fillStyle = COLORS.tech
  ctx.fillText(label, x + width / 2, y + 34)

  setFont(ctx, 42, 'bold')
  ctx.fillStyle = color
  ctx.fillText(String(value), x + width / 2, y + 78)
}

function drawLevelBadge(
  ctx: CanvasRenderingContext2D,
  level: number,
  centerX: number,
  y: number,
): void {
  const text = `Nv. ${level}`
  setFont(ctx, 16, 'bold')
  const width = ctx.measureText(text).width + 44
  const height = 46
  const x = centerX - width / 2

  fillRoundedRect(ctx, x, y, width, height, 6, 'rgba(245, 243, 64, 0.12)')
  strokeRoundedRect(ctx, x, y, width, height, 6, COLORS.accent)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = COLORS.accent
  ctx.fillText(text, centerX, y + height / 2 + 1)
  ctx.textBaseline = 'top'
}

/** Rejilla 2×4 con el expertise de cada uno de los 8 arquetipos. */
function drawArchetypeBreakdown(
  ctx: CanvasRenderingContext2D,
  model: ShareCardModel,
  panelX: number,
  panelY: number,
  panelWidth: number,
  panelHeight: number,
): void {
  drawPanel(ctx, panelX, panelY, panelWidth, panelHeight)

  const paddingX = 36
  setFont(ctx, 13, 'bold')
  ctx.fillStyle = COLORS.tech
  ctx.textAlign = 'left'
  ctx.fillText('EXPERTISE POR ARQUETIPO', panelX + paddingX, panelY + 28)

  const columnGap = 56
  const columnWidth = (panelWidth - paddingX * 2 - columnGap) / 2
  const startY = panelY + 82
  const rowHeight = 42
  const rowGap = 12

  for (let index = 0; index < ARCHETYPES.length; index++) {
    const archetype = ARCHETYPES[index]
    const column = Math.floor(index / 4)
    const row = index % 4
    const x = panelX + paddingX + column * (columnWidth + columnGap)
    const y = startY + row * (rowHeight + rowGap)
    const value = model.expertiseByArchetype[archetype.key] ?? 0

    fillRoundedRect(ctx, x, y, columnWidth, rowHeight, 10, 'rgba(27, 34, 59, 0.55)')
    strokeRoundedRect(ctx, x, y, columnWidth, rowHeight, 10, 'rgba(47, 60, 102, 0.95)')

    const textY = y + rowHeight / 2 + 1
    ctx.textBaseline = 'middle'

    setFont(ctx, 13)
    ctx.fillStyle = COLORS.tech
    ctx.textAlign = 'left'
    ctx.fillText(`${archetype.icon} ${archetype.name}`, x + 16, textY)

    setFont(ctx, 15, 'bold')
    ctx.fillStyle = COLORS.accent
    ctx.textAlign = 'right'
    ctx.fillText(String(value), x + columnWidth - 16, textY)

    ctx.textBaseline = 'top'
  }
  ctx.textAlign = 'center'
}

/**
 * Tarjeta general en 3 contenedores:
 * 1) monstruo (50%) + ficha con nombre, tipo, nivel, Expertise y Aura Tech,
 * 2) expertise por arquetipo,
 * 3) pie con branding (se dibuja aparte).
 */
function drawMonsterCard(
  ctx: CanvasRenderingContext2D,
  model: ShareCardModel,
  images: HTMLImageElement[],
): void {
  const panelX = 56
  const panelWidth = SHARE_CARD_WIDTH - panelX * 2
  const heroY = 56
  const heroHeight = 526

  // Contenedor 1: monstruo a la izquierda (50%) e información a la derecha.
  drawPanel(ctx, panelX, heroY, panelWidth, heroHeight)

  const halfWidth = panelWidth / 2
  const monsterCenterX = panelX + halfWidth / 2
  const monsterCenterY = heroY + heroHeight / 2
  drawMonsterAt(ctx, images, monsterCenterX, monsterCenterY, 380)

  const infoCenterX = panelX + halfWidth + halfWidth / 2
  const infoWidth = halfWidth - 44

  ctx.textAlign = 'center'

  const titleSize = fitFontSize(ctx, model.monsterName, infoWidth, 36, 16)
  setFont(ctx, titleSize, 'bold')
  ctx.fillStyle = COLORS.text
  ctx.fillText(model.monsterName, infoCenterX, 122)

  const speciesSize = fitFontSize(ctx, model.fullSpecies, infoWidth, 14, 10)
  setFont(ctx, speciesSize)
  ctx.fillStyle = COLORS.tech
  ctx.fillText(model.fullSpecies, infoCenterX, 182)

  drawLevelBadge(ctx, model.level, infoCenterX, 232)

  const boxGap = 20
  const boxWidth = (infoWidth - boxGap) / 2
  const boxY = 340
  const boxHeight = 150
  const boxesX = infoCenterX - infoWidth / 2
  drawMetricBox(ctx, 'Expertise', model.expertise, COLORS.accent, boxesX, boxY, boxWidth, boxHeight)
  drawMetricBox(ctx, 'Aura Tech', model.auraTech, COLORS.secondary, boxesX + boxWidth + boxGap, boxY, boxWidth, boxHeight)

  // Contenedor 2: expertise por arquetipo.
  const breakdownY = 600
  const breakdownHeight = 322
  drawArchetypeBreakdown(ctx, model, panelX, breakdownY, panelWidth, breakdownHeight)
}

/**
 * Tarjeta de logro en 3 contenedores:
 * 1) monstruo (50%) + nombre, tipo y nivel,
 * 2) detalle del logro en 3 sub-paneles (intro, icono + nombre, recompensa),
 * 3) pie con branding (se dibuja aparte, igual que en la tarjeta de usuario).
 */
function drawAchievementCard(
  ctx: CanvasRenderingContext2D,
  model: ShareCardModel,
  images: HTMLImageElement[],
): void {
  if (!model.featured) return

  const panelX = 56
  const panelWidth = SHARE_CARD_WIDTH - panelX * 2
  const heroY = 56
  const heroHeight = 420

  // Contenedor 1: monstruo a la izquierda (50%) e información a la derecha.
  drawPanel(ctx, panelX, heroY, panelWidth, heroHeight)

  const halfWidth = panelWidth / 2
  drawMonsterAt(ctx, images, panelX + halfWidth / 2, heroY + heroHeight / 2, 380)

  const infoCenterX = panelX + halfWidth + halfWidth / 2
  const infoWidth = halfWidth - 44

  ctx.textAlign = 'center'
  const titleSize = fitFontSize(ctx, model.monsterName, infoWidth, 36, 16)
  setFont(ctx, titleSize, 'bold')
  ctx.fillStyle = COLORS.text
  ctx.fillText(model.monsterName, infoCenterX, 176)

  const speciesSize = fitFontSize(ctx, model.fullSpecies, infoWidth, 14, 10)
  setFont(ctx, speciesSize)
  ctx.fillStyle = COLORS.tech
  ctx.fillText(model.fullSpecies, infoCenterX, 236)

  drawLevelBadge(ctx, model.level, infoCenterX, 288)

  // Contenedor 2: detalle del logro con 3 sub-paneles en columna.
  const detailY = 496
  const detailHeight = 424
  drawPanel(ctx, panelX, detailY, panelWidth, detailHeight)

  const innerWidth = panelWidth - 48

  const introY = 520
  const introHeight = 88
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  setFont(ctx, 16, 'bold')
  ctx.fillStyle = COLORS.tech
  ctx.fillText('consiguió el logro:', CENTER_X, introY + introHeight / 2 + 1)

  const achievementY = 632
  const achievementHeight = 148
  const achievementCenterY = achievementY + achievementHeight / 2
  setFont(ctx, 44)
  const iconWidth = ctx.measureText(model.featured.icon).width
  const nameMaxWidth = innerWidth - 80 - iconWidth - 24
  const achievementNameSize = fitFontSize(ctx, model.featured.name, nameMaxWidth, 30, 14)
  setFont(ctx, achievementNameSize, 'bold')
  const achievementNameWidth = ctx.measureText(model.featured.name).width
  const achievementGap = 24
  const achievementTotal = iconWidth + achievementGap + achievementNameWidth
  const achievementStartX = CENTER_X - achievementTotal / 2

  ctx.textAlign = 'left'
  setFont(ctx, 44)
  ctx.fillStyle = COLORS.text
  ctx.fillText(model.featured.icon, achievementStartX, achievementCenterY + 1)
  setFont(ctx, achievementNameSize, 'bold')
  ctx.fillStyle = COLORS.text
  ctx.fillText(model.featured.name, achievementStartX + iconWidth + achievementGap, achievementCenterY + 2)

  const rewardY = 804
  const rewardHeight = 92

  const rewardLabel = 'y su recompensa: '
  const rewardValue = model.featuredReward ?? '+2 Aura Tech'
  setFont(ctx, 14)
  const rewardLabelWidth = ctx.measureText(rewardLabel).width
  setFont(ctx, 16, 'bold')
  const rewardValueWidth = ctx.measureText(rewardValue).width
  const rewardStartX = CENTER_X - (rewardLabelWidth + rewardValueWidth) / 2
  const rewardCenterY = rewardY + rewardHeight / 2 + 1

  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  setFont(ctx, 14)
  ctx.fillStyle = COLORS.tech
  ctx.fillText(rewardLabel, rewardStartX, rewardCenterY)
  setFont(ctx, 16, 'bold')
  ctx.fillStyle = COLORS.accent
  ctx.fillText(rewardValue, rewardStartX + rewardLabelWidth, rewardCenterY)

  ctx.textBaseline = 'top'
  ctx.textAlign = 'center'
}

/**
 * Mensaje que se incrusta en la imagen porque LinkedIn no permite pre-rellenar
 * el texto de una publicación al compartir una imagen (lo descarta).
 */
export function shareFooterMessage(model: ShareCardModel): string {
  if (model.featured) {
    return '¡Desbloqueé este logro en BilboStack 2027! #BilboStack2027 #Inetum'
  }
  return '¡Esta es mi criatura en BilboStack 2027! #BilboStack2027 #Inetum'
}

function drawBranding(ctx: CanvasRenderingContext2D, model: ShareCardModel): void {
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
  ctx.fillText('BilboStack 2027 Monsters App', MARGIN, y + 34)

  setFont(ctx, 11, 'bold')
  ctx.fillStyle = COLORS.accent
  ctx.textAlign = 'right'
  ctx.fillText('▸ powered by INETUM', SHARE_CARD_WIDTH - MARGIN, y + 34)

  // Mensaje y hashtags incrustados en la propia imagen: viajan con ella aunque
  // el destino (LinkedIn) descarte el texto del share.
  const message = shareFooterMessage(model)
  const messageMaxWidth = SHARE_CARD_WIDTH - MARGIN * 2
  const messageSize = fitFontSize(ctx, message, messageMaxWidth, 12, 9)
  setFont(ctx, messageSize, 'bold')
  ctx.fillStyle = COLORS.accent
  ctx.textAlign = 'center'
  ctx.fillText(message, CENTER_X, y + 70)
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
  if (model.featured) {
    drawAchievementCard(ctx, model, images)
  } else {
    drawMonsterCard(ctx, model, images)
  }
  drawBranding(ctx, model)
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
