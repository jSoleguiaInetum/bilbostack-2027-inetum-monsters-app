import {
  RANKING_LABELS,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_LAYERS,
  SHARE_CARD_WIDTH,
  type ShareCardModel,
} from './share-card'

const FONT_FAMILY = '"Press Start 2P", monospace'
const COLORS = {
  background: '#0a0a14',
  surface: '#131325',
  primary: '#232D4B',
  secondary: '#E20074',
  accent: '#F5F340',
  tech: '#8BB9FE',
  text: '#FFFFFF',
  muted: '#6B7280',
}

/** Centro horizontal de la tarjeta vertical. */
const CENTER_X = SHARE_CARD_WIDTH / 2
const MARGIN = 90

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

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): number {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth || !line) {
      line = candidate
    } else {
      lines.push(line)
      line = word
      if (lines.length === maxLines) break
    }
  }

  if (lines.length < maxLines && line) lines.push(line)

  lines.forEach((value, index) => ctx.fillText(value, x, y + index * lineHeight))
  return y + lines.length * lineHeight
}

function drawBackground(ctx: CanvasRenderingContext2D): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, SHARE_CARD_HEIGHT)
  gradient.addColorStop(0, '#131325')
  gradient.addColorStop(0.55, COLORS.background)
  gradient.addColorStop(1, '#1a0a18')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT)

  ctx.strokeStyle = 'rgba(139, 185, 254, 0.07)'
  ctx.lineWidth = 1
  for (let x = 0; x <= SHARE_CARD_WIDTH; x += 40) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, SHARE_CARD_HEIGHT)
    ctx.stroke()
  }
  for (let y = 0; y <= SHARE_CARD_HEIGHT; y += 40) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(SHARE_CARD_WIDTH, y)
    ctx.stroke()
  }

  const glow = ctx.createRadialGradient(900, 110, 0, 900, 110, 400)
  glow.addColorStop(0, 'rgba(226, 0, 116, 0.28)')
  glow.addColorStop(1, 'rgba(226, 0, 116, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT)
}

function drawMonster(
  ctx: CanvasRenderingContext2D,
  images: HTMLImageElement[],
): void {
  const centerY = 320
  const radius = 265

  const glow = ctx.createRadialGradient(CENTER_X, centerY, 0, CENTER_X, centerY, radius)
  glow.addColorStop(0, 'rgba(226, 0, 116, 0.32)')
  glow.addColorStop(0.55, 'rgba(43, 24, 64, 0.35)')
  glow.addColorStop(1, 'rgba(10, 10, 20, 0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(CENTER_X, centerY, radius, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = 'rgba(245, 243, 64, 0.22)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(CENTER_X, centerY, radius - 12, 0, Math.PI * 2)
  ctx.stroke()

  const monsterSize = 470
  const monsterX = CENTER_X - monsterSize / 2
  const monsterY = centerY - monsterSize / 2

  images.forEach(image => {
    ctx.drawImage(image, monsterX, monsterY, monsterSize, monsterSize)
  })

  ctx.fillStyle = 'rgba(139, 185, 254, 0.16)'
  ctx.beginPath()
  ctx.ellipse(CENTER_X, 540, 190, 20, 0, 0, Math.PI * 2)
  ctx.fill()
}

interface Pill {
  text: string
  color: string
  background: string
  border: string
}

function drawPills(ctx: CanvasRenderingContext2D, pills: Pill[], y: number): void {
  setFont(ctx, 11, 'bold')
  const gap = 14
  const padding = 32
  const widths = pills.map(pill => ctx.measureText(pill.text).width + padding)
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * (pills.length - 1)
  let x = CENTER_X - total / 2

  pills.forEach((pill, index) => {
    fillRoundedRect(ctx, x, y, widths[index], 34, 9, pill.background)
    strokeRoundedRect(ctx, x, y, widths[index], 34, 9, pill.border)
    ctx.fillStyle = pill.color
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.fillText(pill.text, x + padding / 2, y + 18)
    ctx.textBaseline = 'top'
    ctx.textAlign = 'center'
    x += widths[index] + gap
  })
}

function drawMetricCard(
  ctx: CanvasRenderingContext2D,
  icon: string,
  label: string,
  value: number,
  x: number,
  y: number,
): void {
  const width = 380
  const height = 112

  fillRoundedRect(ctx, x, y, width, height, 12, COLORS.surface)
  strokeRoundedRect(ctx, x, y, width, height, 12, 'rgba(35, 45, 75, 0.95)')

  ctx.textAlign = 'left'
  setFont(ctx, 18)
  ctx.fillStyle = COLORS.accent
  ctx.fillText(icon, x + 22, y + 16)

  setFont(ctx, 11, 'bold')
  ctx.fillStyle = COLORS.muted
  ctx.fillText(label, x + 54, y + 24)

  setFont(ctx, 34, 'bold')
  ctx.fillStyle = COLORS.text
  ctx.fillText(String(value), x + 22, y + 58)
  ctx.textAlign = 'center'
}

function drawRankings(
  ctx: CanvasRenderingContext2D,
  model: ShareCardModel,
  y: number,
): number {
  if (model.topRankings.length === 0) return y

  setFont(ctx, 10, 'bold')
  ctx.fillStyle = COLORS.muted
  ctx.fillText('MEJORES POSICIONES', CENTER_X, y)

  const gap = 16
  const cardWidth = 300
  const cardHeight = 76
  const total = model.topRankings.length * cardWidth + (model.topRankings.length - 1) * gap
  let x = CENTER_X - total / 2

  model.topRankings.forEach(ranking => {
    fillRoundedRect(ctx, x, y + 24, cardWidth, cardHeight, 12, COLORS.surface)
    strokeRoundedRect(ctx, x, y + 24, cardWidth, cardHeight, 12, 'rgba(35, 45, 75, 0.95)')

    ctx.textAlign = 'left'
    setFont(ctx, 22, 'bold')
    ctx.fillStyle = COLORS.accent
    ctx.fillText(`#${ranking.rank}`, x + 18, y + 36)

    setFont(ctx, 10, 'bold')
    ctx.fillStyle = COLORS.tech
    ctx.fillText(RANKING_LABELS[ranking.category].toUpperCase(), x + 18, y + 72)
    ctx.textAlign = 'center'

    x += cardWidth + gap
  })

  return y + 24 + cardHeight
}

function drawAchievementDetail(
  ctx: CanvasRenderingContext2D,
  model: ShareCardModel,
  y: number,
): void {
  const featured = model.featured
  if (!featured) return

  setFont(ctx, 44)
  ctx.fillStyle = COLORS.text
  ctx.fillText(featured.icon, CENTER_X, y)

  setFont(ctx, 15, 'bold')
  ctx.fillStyle = COLORS.text
  const nameEnd = drawWrappedText(
    ctx,
    featured.name,
    CENTER_X,
    y + 58,
    SHARE_CARD_WIDTH - MARGIN * 2,
    24,
    2,
  )

  setFont(ctx, 11)
  ctx.fillStyle = COLORS.muted
  drawWrappedText(
    ctx,
    featured.description,
    CENTER_X,
    nameEnd + 12,
    SHARE_CARD_WIDTH - MARGIN * 2,
    20,
    2,
  )
}

function drawContent(ctx: CanvasRenderingContext2D, model: ShareCardModel): void {
  const featured = model.featured

  ctx.textAlign = 'center'

  setFont(ctx, 12, 'bold')
  ctx.fillStyle = COLORS.tech
  ctx.fillText(featured ? 'LOGRO DESBLOQUEADO' : 'MI CRIATURA', CENTER_X, 588)

  const title = featured ? featured.name : model.userName
  const titleSize = fitFontSize(ctx, title, SHARE_CARD_WIDTH - MARGIN * 2, 34, 16)
  setFont(ctx, titleSize, 'bold')
  ctx.fillStyle = COLORS.text
  ctx.fillText(title, CENTER_X, 620)

  setFont(ctx, 14, 'bold')
  ctx.fillStyle = COLORS.tech
  ctx.fillText(
    featured ? `${model.userName} · ${model.archetypeName}` : model.archetypeName,
    CENTER_X,
    682,
  )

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
      background: 'rgba(139, 185, 254, 0.10)',
      border: 'rgba(139, 185, 254, 0.45)',
    })
  }
  drawPills(ctx, pills, 718)

  drawMetricCard(ctx, '⚡', 'EXPERTISE', model.expertise, 145, 782)
  drawMetricCard(ctx, '✨', 'AURA TECH', model.auraTech, 555, 782)

  let cursor = drawRankings(ctx, model, 926)
  if (featured) {
    drawAchievementDetail(ctx, model, cursor + 32)
  }
}

function drawBranding(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = 'rgba(35, 45, 75, 0.95)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(MARGIN, 1236)
  ctx.lineTo(SHARE_CARD_WIDTH - MARGIN, 1236)
  ctx.stroke()

  ctx.textAlign = 'left'
  setFont(ctx, 13, 'bold')
  ctx.fillStyle = COLORS.accent
  ctx.fillText('BILBOSTACK 2027', MARGIN, 1258)

  setFont(ctx, 9, 'bold')
  ctx.fillStyle = COLORS.muted
  ctx.fillText('MONSTERS APP', MARGIN, 1288)

  setFont(ctx, 11, 'bold')
  ctx.fillStyle = COLORS.secondary
  ctx.textAlign = 'right'
  ctx.fillText('powered by INETUM', SHARE_CARD_WIDTH - MARGIN, 1258)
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
