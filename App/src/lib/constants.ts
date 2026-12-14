export const ARCHETYPES = [
  { key: 'developer', name: 'Developer', icon: '⌨️', description: 'Código, algoritmos y sistemas' },
  { key: 'ux', name: 'UX / Design', icon: '🎨', description: 'Experiencia de usuario y diseño visual' },
  { key: 'devops', name: 'DevOps / Platform', icon: '⚙️', description: 'Infraestructura, CI/CD y cloud' },
  { key: 'qa', name: 'QA', icon: '🔍', description: 'Calidad, testing y automatización' },
  { key: 'product', name: 'Product', icon: '🧭', description: 'Producto, estrategia y roadmap' },
  { key: 'management', name: 'Management', icon: '👑', description: 'Gestión, liderazgo y organización' },
  { key: 'ia', name: 'IA Engineer', icon: '🧠', description: 'Inteligencia artificial y machine learning' },
  { key: 'multiclass', name: 'Multiclass', icon: '🔀', description: 'Perfil híbrido multidisciplinar' },
] as const

export const RARITIES = [
  { name: 'Inusual', threshold: 0.60, color: '#8BB9FE', bgColor: '#232D4B' },
  { name: 'Singular', threshold: 0.82, color: '#D76CFF', bgColor: '#2B1840' },
  { name: 'Único', threshold: 0.93, color: '#4DBF61', bgColor: '#1a3a1a' },
  { name: 'Épico', threshold: 0.98, color: '#F5F340', bgColor: '#3a2800' },
  { name: 'Legendario', threshold: 1.00, color: '#E20074', bgColor: '#3a0020' },
] as const

export const ASSET_COUNTS = {
  bodies: 16,
  eyes: 16,
  mouths: 16,
  accessories: 16,
  patterns: 16,
  auras: 16,
} as const

export const ASSETS_BASE_PATH = '/monster-assets'
export const OBJECTS_BASE_PATH = '/monster-assets/objects'

/**
 * Identidad textual determinista de la criatura (nombre, especie y epíteto).
 * Se derivan del hash del email igual que las 7 capas SVG y la rareza, así que
 * mismo email = mismo nombre/especie/epíteto, siempre.
 *
 * Los tres arrays se indexan con segmentos de 16 bits del SHA-256, salvo los
 * epítetos, que usan un entero de 32 bits con `% length`: así la lista de
 * epítetos se puede ampliar o recortar a posteriori sin sesgo de distribución
 * y sin alterar nunca las capas, la rareza ni el nombre de la criatura.
 */
export const MONSTER_PREFIXES = [
  'Byte', 'Octo', 'Pixel', 'Cyber', 'Nano', 'Cloud', 'Data', 'Hyper',
  'Logic', 'Quantum', 'Bit', 'Core', 'Net', 'Proto', 'Hexa', 'Astro',
] as const

export const MONSTER_SUFFIXES = [
  'Drake', 'Code', 'Wolf', 'Fox', 'Wyrm', 'Golem', 'Kraken', 'Bot',
  'Rex', 'Sprite', 'Lynx', 'Hydra', 'Phantom', 'Claw', 'Spark', 'Toad',
] as const

export const MONSTER_SPECIES = [
  'Dragón Digital', 'Cefalópodo Cuántico', 'Lobo Binario', 'Zorro Cibernético',
  'Golem de Datos', 'Kraken del Kernel', 'Rex Recursivo', 'Sprite de Píxeles',
  'Lince de Redes', 'Hidra Hex', 'Fantasma de la Nube', 'Garra de Código',
  'Chispa de Silicio', 'Sapo de Terminal', 'Wyrm de Algoritmos', 'Titán de RAM',
] as const

export const MONSTER_EPITHETS = [
  'con mal genio', 'con buen fondo', 'venerable', 'munchkin',
  'del infierno', 'de peluche', 'de carreras', 'de alquiler',
  'de élite', 'de sangre azul', 'del Jurásico', 'estrella de Bollywood',
  'del espacio exterior', 'de las profundidades', 'de los mitos',
  "de R'lyeh", 'de los siete mares', 'del mar Caribe',
  'de la alta sociedad', 'de ultratumba', 'de leyenda', 'de verdad',
] as const
