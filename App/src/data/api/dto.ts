import type { User, UserRole } from '../../auth/types'
import { isKnownRole } from '../../auth/roles'
import type { Archetype, Evolution } from '../../monster/types'
import { normalizeMetrics, type PlayerMetrics } from '../../lib/metrics'
import type { Contact } from '../../lib/contacts'
import type { BattleResult } from '../../lib/battle'
import type { CheckIn } from '../../lib/checkins'
import type {
  Achievement,
  AchievementConditionType,
  UnlockedAchievement,
} from '../../lib/achievements'
import type { Talk } from '../../lib/seed-talks'
import type { Ranking } from '../../lib/rankings'
import type { RankingCategory, RankingEntry } from '../../lib/rankings'
import { RANKING_CATEGORIES } from '../../lib/rankings'
import type {
  AdminDashboard,
  EventParticipant,
  PublicDashboard,
  RecentEvolution,
} from '../../lib/dashboard'
import type { MonsterParams, Rarity } from '../../monster/types'
import { resolveFeatureFlags, type FeatureFlagValues } from '../../lib/feature-flags'
import { resolveAppSettings, type AppSettings } from '../../lib/settings'
import type {
  Mission,
  MissionCheckResult,
  MissionObjectiveType,
  MissionProgress,
  MissionType,
} from '../../lib/missions'
import type {
  GameObject,
  ObjectBenefitType,
  ObjectDefinitionInput,
  ObjectRarity,
  ObjectSource,
  UserObject,
} from '../../lib/objects'
import type { AdminQr, AdminQrType, QRPayload } from '../../qr/types'

export interface UserDto {
  id: string
  email: string
  name: string
  archetype: Archetype
  role?: UserRole
  createdAt: string
  level?: number
}

export function toUser(dto: UserDto): User {
  return {
    id: dto.id,
    email: dto.email,
    name: dto.name,
    archetype: dto.archetype,
    role: dto.role && isKnownRole(dto.role) ? dto.role : 'participant',
    createdAt: dto.createdAt,
    ...(typeof dto.level === 'number' ? { level: dto.level } : {}),
  }
}

export interface MetricsEntryDto {
  action: PlayerMetrics['history'][number]['action']
  expertise: number
  archetype?: string | null
  auraTech: number
  timestamp: string
}

export interface MetricsDto {
  expertise: number
  auraTech: number
  expertiseByArchetype?: Record<string, number>
  history: MetricsEntryDto[]
}

export function toMetrics(dto: MetricsDto): PlayerMetrics {
  return normalizeMetrics(dto)
}

export interface ContactDto {
  userId: string
  name: string
  email: string
  archetype: Archetype
  connectedAt: string
  origin?: Contact['origin']
}

export function toContact(dto: ContactDto): Contact {
  return {
    userId: dto.userId,
    name: dto.name,
    email: dto.email,
    archetype: dto.archetype,
    connectedAt: dto.connectedAt,
    origin: dto.origin,
  }
}

export interface BattleDto {
  id: string
  opponentId: string
  opponentName: string
  opponentArchetype: Archetype
  rounds: BattleResult['rounds']
  outcome: BattleResult['outcome']
  timestamp: string
}

export function toBattle(dto: BattleDto): BattleResult {
  return {
    id: dto.id,
    opponentId: dto.opponentId,
    opponentName: dto.opponentName,
    opponentArchetype: dto.opponentArchetype,
    rounds: dto.rounds,
    outcome: dto.outcome,
    timestamp: dto.timestamp,
  }
}

export interface CheckInDto {
  talkId: string
  title: string
  speaker: string
  checkedInAt: string
}

export function toCheckIn(dto: CheckInDto): CheckIn {
  return {
    talkId: dto.talkId,
    title: dto.title,
    speaker: dto.speaker,
    checkedInAt: dto.checkedInAt,
  }
}

const ACHIEVEMENT_CONDITION_TYPES: AchievementConditionType[] = [
  'contacts',
  'battles',
  'battle_wins',
  'archetypes',
  'expertise',
  'aura',
  'total',
]

function toAchievementConditionType(
  value: string | undefined,
): AchievementConditionType | undefined {
  return ACHIEVEMENT_CONDITION_TYPES.includes(value as AchievementConditionType)
    ? value as AchievementConditionType
    : undefined
}

export interface AchievementDto {
  id: string
  name: string
  description: string
  icon: string
  hidden: boolean
  objectId?: string | null
  isActive?: boolean
  conditionType?: string
  conditionTarget?: number
}

export function toAchievement(dto: AchievementDto): Achievement {
  return {
    id: dto.id,
    name: dto.name,
    description: dto.description,
    icon: dto.icon,
    hidden: dto.hidden,
    objectId: dto.objectId ?? undefined,
    isActive: dto.isActive ?? true,
    conditionType: toAchievementConditionType(dto.conditionType),
    conditionTarget: dto.conditionTarget,
  }
}

export interface UnlockedAchievementDto {
  id: string
  unlockedAt: string
  objectId?: string | null
}

export function toUnlockedAchievement(dto: UnlockedAchievementDto): UnlockedAchievement {
  return {
    id: dto.id,
    unlockedAt: dto.unlockedAt,
    objectId: dto.objectId ?? undefined,
  }
}

const OBJECT_RARITIES: ObjectRarity[] = ['Inusual', 'Singular', 'Único', 'Épico', 'Legendario']
const OBJECT_BENEFIT_TYPES: ObjectBenefitType[] = [
  'ExpertiseBoost',
  'AuraTechBoost',
  'Cosmetic',
  'Title',
  'Special',
]
const OBJECT_SOURCES: ObjectSource[] = ['achievement', 'qr', 'battle', 'mission']
const RARITY_ALIASES: Record<string, ObjectRarity> = {
  Unico: 'Único',
  Epico: 'Épico',
}

function toObjectRarity(value: string | undefined): ObjectRarity {
  if (!value) return 'Inusual'
  const normalized = RARITY_ALIASES[value] ?? value
  return OBJECT_RARITIES.includes(normalized as ObjectRarity)
    ? normalized as ObjectRarity
    : 'Inusual'
}

function toBenefitType(value: string | undefined): ObjectBenefitType {
  return OBJECT_BENEFIT_TYPES.includes(value as ObjectBenefitType)
    ? value as ObjectBenefitType
    : 'Special'
}

function toObjectSource(value: string | undefined): ObjectSource {
  return OBJECT_SOURCES.includes(value as ObjectSource)
    ? value as ObjectSource
    : 'achievement'
}

export interface GameObjectDto {
  id: string
  name: string
  description?: string
  rarity?: string
  benefit?: string
  benefit_type?: string
  benefit_value?: number
  icon_url: string
  origin?: string
  is_active?: boolean
}

export function toGameObject(dto: GameObjectDto): GameObject {
  return {
    id: dto.id,
    name: dto.name,
    description: dto.description ?? '',
    rarity: toObjectRarity(dto.rarity),
    benefit: dto.benefit ?? '',
    benefitType: toBenefitType(dto.benefit_type),
    benefitValue: dto.benefit_value ?? 0,
    iconUrl: dto.icon_url,
    origin: dto.origin ?? '',
    isActive: dto.is_active ?? true,
  }
}

export interface GameObjectBodyDto {
  name: string
  description: string
  rarity: string
  benefit: string
  benefit_type: string
  benefit_value: number
  icon_url: string
  origin: string
  is_active: boolean
}

export function toGameObjectBody(dto: ObjectDefinitionInput): GameObjectBodyDto {
  return {
    name: dto.name,
    description: dto.description,
    rarity: dto.rarity,
    benefit: dto.benefit,
    benefit_type: dto.benefitType,
    benefit_value: dto.benefitValue,
    icon_url: dto.iconUrl,
    origin: dto.origin,
    is_active: dto.isActive,
  }
}

export interface UserObjectDto {
  object_id: string
  obtained_at: string
  source?: string
}

export function toUserObject(dto: UserObjectDto): UserObject {
  return {
    objectId: dto.object_id,
    obtainedAt: dto.obtained_at,
    source: toObjectSource(dto.source),
  }
}

export type FeatureFlagsDto = Record<string, boolean>

export function toFeatureFlags(dto: FeatureFlagsDto | null | undefined): FeatureFlagValues {
  return resolveFeatureFlags(dto)
}

export type AppSettingsDto = {
  pageSize?: number
  shareImageText?: string
  shareClipboardText?: string
}

export function toAppSettings(dto: AppSettingsDto | null | undefined): AppSettings {
  return resolveAppSettings(dto)
}

const MISSION_TYPES: MissionType[] = ['base', 'contextual', 'qr']
const MISSION_OBJECTIVE_TYPES: MissionObjectiveType[] = [
  'contacts',
  'battles',
  'battle_wins',
  'talks',
  'archetypes',
  'achievements',
  'expertise',
  'aura',
]

function toMissionType(value: string | undefined): MissionType {
  return MISSION_TYPES.includes(value as MissionType) ? value as MissionType : 'base'
}

function toMissionObjectiveType(value: string | undefined): MissionObjectiveType {
  return MISSION_OBJECTIVE_TYPES.includes(value as MissionObjectiveType)
    ? value as MissionObjectiveType
    : 'contacts'
}

function toWholeNumber(value: unknown, fallback: number, minimum: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.max(minimum, Math.floor(value))
}

export interface MissionDto {
  id: string
  name: string
  description?: string
  type?: string
  objective?: {
    type?: string
    target?: number
  }
  reward?: {
    expertise?: number
    auraTech?: number
    objectId?: string | null
  }
  isActive?: boolean
}

export function toMission(dto: MissionDto): Mission {
  return {
    id: dto.id,
    name: dto.name,
    description: dto.description ?? '',
    type: toMissionType(dto.type),
    objective: {
      type: toMissionObjectiveType(dto.objective?.type),
      target: toWholeNumber(dto.objective?.target, 1, 1),
    },
    reward: {
      expertise: toWholeNumber(dto.reward?.expertise, 0, 0),
      auraTech: toWholeNumber(dto.reward?.auraTech, 0, 0),
      objectId: dto.reward?.objectId ?? undefined,
    },
    isActive: dto.isActive ?? true,
  }
}

export interface MissionProgressDto {
  mission: MissionDto
  status?: string
  current?: number
  target?: number
  completedAt?: string | null
}

export function toMissionProgress(dto: MissionProgressDto): MissionProgress {
  const mission = toMission(dto.mission)

  return {
    mission,
    status: dto.status === 'completed' ? 'completed' : 'active',
    current: toWholeNumber(dto.current, 0, 0),
    target: toWholeNumber(dto.target, mission.objective.target, 1),
    completedAt: dto.completedAt ?? undefined,
  }
}

export interface MissionCheckDto {
  completed?: MissionDto[]
  metrics?: MetricsDto
  grantedObjectIds?: string[]
}

export function toMissionCheckResult(dto: MissionCheckDto): MissionCheckResult {
  return {
    completed: (dto.completed ?? []).map(toMission),
    metrics: toMetrics(dto.metrics ?? { expertise: 0, auraTech: 0, history: [] }),
    grantedObjectIds: (dto.grantedObjectIds ?? []).filter(
      (objectId): objectId is string => typeof objectId === 'string',
    ),
  }
}

export interface TalkDto {
  talkId: string
  title: string
  speaker: string
}

export function toTalk(dto: TalkDto): Talk {
  return { talkId: dto.talkId, title: dto.title, speaker: dto.speaker }
}

const ADMIN_QR_TYPES: AdminQrType[] = ['talk', 'npc', 'mission', 'object', 'event']

function toAdminQrType(value: string | undefined): AdminQrType {
  return ADMIN_QR_TYPES.includes(value as AdminQrType) ? value as AdminQrType : 'event'
}

export interface AdminQrDto {
  id: string
  type: string
  label: string
  payload: QRPayload
  content?: string
  createdAt: string
}

export function toAdminQr(dto: AdminQrDto): AdminQr {
  return {
    id: dto.id,
    type: toAdminQrType(dto.type),
    label: dto.label,
    payload: dto.payload,
    content: dto.content,
    createdAt: dto.createdAt,
  }
}

export interface QrResolutionDto {
  payload: QRPayload
  signed: boolean
}

export interface RankingEntryDto {
  rank: number
  userId: string
  name: string
  email: string
  archetype: Archetype
  score: number
  level?: number
}

export interface RankingDto {
  category: RankingCategory
  entries: RankingEntryDto[]
  currentUser?: RankingEntryDto | null
}

function toRankingEntry(dto: RankingEntryDto): RankingEntry {
  return {
    rank: dto.rank,
    userId: dto.userId,
    name: dto.name,
    email: dto.email,
    archetype: dto.archetype,
    score: dto.score,
    level: dto.level ?? 1,
  }
}

export function toRanking(dto: RankingDto): Ranking {
  return {
    category: dto.category,
    entries: (dto.entries ?? []).map(toRankingEntry),
    currentUser: dto.currentUser ? toRankingEntry(dto.currentUser) : null,
  }
}

export interface DashboardStatsDto {
  totalUsers: number
  totalBattles: number
  totalContacts: number
  totalAchievements: number
}

export interface RecentEvolutionDto {
  userId: string
  name: string
  archetype: Archetype
  stage: Evolution
  totalPoints: number
  evolvedAt: string
}

export interface DashboardDto {
  stats: DashboardStatsDto
  rankings?: Partial<Record<RankingCategory, RankingEntryDto[]>>
  recentEvolutions?: RecentEvolutionDto[]
}

export interface AdminDashboardStatsDto extends DashboardStatsDto {
  averageExpertise?: number
  averageAuraTech?: number
}

export interface AdminDashboardDto {
  stats: AdminDashboardStatsDto
}

export function toAdminDashboard(dto: AdminDashboardDto): AdminDashboard {
  return {
    stats: {
      totalUsers: dto.stats?.totalUsers ?? 0,
      totalBattles: dto.stats?.totalBattles ?? 0,
      totalContacts: dto.stats?.totalContacts ?? 0,
      totalAchievements: dto.stats?.totalAchievements ?? 0,
      averageExpertise: dto.stats?.averageExpertise ?? 0,
      averageAuraTech: dto.stats?.averageAuraTech ?? 0,
    },
  }
}

const DASHBOARD_CATEGORIES: readonly RankingCategory[] = RANKING_CATEGORIES

function toRecentEvolution(dto: RecentEvolutionDto): RecentEvolution {
  return {
    userId: dto.userId,
    name: dto.name,
    archetype: dto.archetype,
    stage: dto.stage,
    totalPoints: dto.totalPoints,
    evolvedAt: dto.evolvedAt,
  }
}

export function toDashboard(dto: DashboardDto): PublicDashboard {
  const rankings = {} as PublicDashboard['rankings']
  for (const category of DASHBOARD_CATEGORIES) {
    rankings[category] = (dto.rankings?.[category] ?? []).map(toRankingEntry)
  }

  return {
    stats: {
      totalUsers: dto.stats?.totalUsers ?? 0,
      totalBattles: dto.stats?.totalBattles ?? 0,
      totalContacts: dto.stats?.totalContacts ?? 0,
      totalAchievements: dto.stats?.totalAchievements ?? 0,
    },
    rankings,
    recentEvolutions: (dto.recentEvolutions ?? []).map(toRecentEvolution),
  }
}

export interface MonsterParamsDto {
  bodyShape?: number
  eyesType?: number
  mouthType?: number
  accessory?: number
  pattern?: number
  auraEffect?: number
  rarity?: { name?: string; color?: string; bgColor?: string }
  monsterName?: string
  species?: string
  epithet?: string
  fullSpecies?: string
}

export interface EventParticipantDto {
  userId: string
  name: string
  archetype: Archetype
  stage: Evolution
  totalPoints: number
  monster: MonsterParamsDto
}

const FALLBACK_RARITY: Rarity = {
  name: 'Inusual',
  color: '#8BB9FE',
  bgColor: '#232D4B',
}

function toMonsterParams(dto: MonsterParamsDto): MonsterParams {
  return {
    bodyShape: dto.bodyShape ?? 1,
    eyesType: dto.eyesType ?? 1,
    mouthType: dto.mouthType ?? 1,
    accessory: dto.accessory ?? 1,
    pattern: dto.pattern ?? 1,
    auraEffect: dto.auraEffect ?? 1,
    rarity: dto.rarity?.name ? {
      name: dto.rarity.name,
      color: dto.rarity.color ?? FALLBACK_RARITY.color,
      bgColor: dto.rarity.bgColor ?? FALLBACK_RARITY.bgColor,
    } : FALLBACK_RARITY,
    monsterName: dto.monsterName ?? '',
    species: dto.species ?? '',
    epithet: dto.epithet ?? '',
    fullSpecies: dto.fullSpecies ?? '',
  }
}

export function toEventParticipants(dto: EventParticipantDto[]): EventParticipant[] {
  return dto.map(participant => ({
    userId: participant.userId,
    name: participant.name,
    archetype: participant.archetype,
    stage: participant.stage,
    totalPoints: participant.totalPoints,
    monster: toMonsterParams(participant.monster ?? {}),
  }))
}
