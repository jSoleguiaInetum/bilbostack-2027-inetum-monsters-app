import { beforeEach, describe, expect, it } from 'vitest'
import { localAchievementsRepository } from './achievements-repository'
import { localAuthRepository } from './auth-repository'
import { localBattlesRepository } from './battles-repository'
import { localCheckInsRepository } from './checkins-repository'
import { localContactsRepository } from './contacts-repository'
import { localDashboardRepository } from './dashboard-repository'
import { localFeatureFlagsRepository } from './feature-flags-repository'
import { localInventoryRepository } from './inventory-repository'
import { localMetricsRepository } from './metrics-repository'
import { localMissionsRepository } from './missions-repository'
import { localQrRepository } from './qr-repository'
import { localRankingsRepository } from './rankings-repository'
import { localSettingsRepository } from './settings-repository'
import { localTalksRepository } from './talks-repository'
import { localUserRepository } from './user-repository'
import type { AchievementContext } from '../types'
import type { BattleResult } from '../../lib/battle'
import type { User } from '../../auth/types'
import { encodeQRPayload } from '../../qr/qr-codec'
import { STORAGE_KEYS, userKey, writeJson } from './storage'
import { emptyExpertiseByArchetype, totalExpertise } from '../../lib/metrics'
import { defaultFeatureFlags } from '../../lib/feature-flags'
import { metricFixture } from '../../lib/metrics-test-helpers'

beforeEach(() => {
  localStorage.clear()
})

describe('local auth repository', () => {
  it('registers, normalizes the email and keeps the session', async () => {
    const user = await localAuthRepository.signUpWithEmail(
      '  Test@Example.com ',
      'secret',
      'Test',
      'developer',
    )

    expect(user.email).toBe('test@example.com')
    expect((await localAuthRepository.getSession())?.id).toBe(user.id)

    await localAuthRepository.signOut()
    expect(await localAuthRepository.getSession()).toBeNull()
  })

  it('rejects duplicate emails', async () => {
    await localAuthRepository.signUpWithEmail('duplicate@example.com', 'secret', 'First', 'ux')

    await expect(
      localAuthRepository.signUpWithEmail('DUPLICATE@example.com', 'secret', 'Second', 'qa'),
    ).rejects.toThrow('Email ya registrado')
  })

  it('bootstraps the first user as admin and the rest as participants', async () => {
    const first = await localAuthRepository.signUpWithEmail('first@example.com', 'secret', 'First', 'developer')
    const second = await localAuthRepository.signUpWithEmail('second@example.com', 'secret', 'Second', 'qa')

    expect(first.role).toBe('admin')
    expect(second.role).toBe('participant')
  })

  it('normalizes legacy users without a role to participant', async () => {
    writeJson(STORAGE_KEYS.users, [{
      id: 'legacy',
      email: 'legacy@example.com',
      name: 'Legacy',
      archetype: 'ux',
      createdAt: '2026-01-01T00:00:00.000Z',
    }])
    writeJson(STORAGE_KEYS.session, 'legacy')

    const session = await localAuthRepository.getSession()

    expect(session?.role).toBe('participant')
  })
})

describe('local user repository', () => {
  const users: User[] = [
    {
      id: 'alice',
      email: 'alice@example.com',
      name: 'Alice',
      archetype: 'developer',
      role: 'participant',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'bob',
      email: 'bob@example.com',
      name: 'Bob',
      archetype: 'ux',
      role: 'admin',
      createdAt: '2026-01-02T00:00:00.000Z',
    },
  ]

  it('updates the role of a user and the current session', async () => {
    writeJson(STORAGE_KEYS.users, users)
    writeJson(STORAGE_KEYS.session, users[0])

    const updated = await localUserRepository.updateRole('alice', 'admin')

    expect(updated.role).toBe('admin')
    expect((await localUserRepository.list()).find(user => user.id === 'alice')?.role).toBe('admin')
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.session) as string).role).toBe('admin')
  })

  it('throws NOT_FOUND for unknown users', async () => {
    writeJson(STORAGE_KEYS.users, users)

    await expect(localUserRepository.updateRole('missing', 'admin')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })
})

describe('local metrics repository', () => {
  it('initializes metrics with rarity bonus and appends rewards', async () => {
    const initial = await localMetricsRepository.initialize('user-1', 'Épico', 'developer')
    expect(initial).toMatchObject({ expertise: 1, auraTech: 5 })

    const updated = await localMetricsRepository.addReward('user-1', 'contact_add', 'ux', 'developer')
    expect(updated).toMatchObject({ expertise: 1, auraTech: 10 })
    expect(updated.history).toHaveLength(2)
  })

  it('returns empty metrics for unknown users', async () => {
    expect(await localMetricsRepository.get('missing')).toEqual(metricFixture(0, 0))
  })
})

describe('local contacts repository', () => {
  it('adds contacts once and preserves the battle origin', async () => {
    const contact = {
      userId: 'target-1',
      name: 'Target',
      email: 'target@example.com',
      archetype: 'ux' as const,
      origin: 'battle_win' as const,
    }

    expect(await localContactsRepository.add('user-1', contact)).toBe(true)
    expect(await localContactsRepository.add('user-1', contact)).toBe(false)
    expect(await localContactsRepository.isContact('user-1', 'target-1')).toBe(true)
    expect(await localContactsRepository.list('user-1')).toEqual([
      expect.objectContaining({ userId: 'target-1', origin: 'battle_win' }),
    ])
  })
})

describe('local battles repository', () => {
  it('saves battles and tracks fought opponents', async () => {
    const battle: BattleResult = {
      id: 'battle-1',
      opponentId: 'target-1',
      opponentName: 'Target',
      opponentArchetype: 'qa',
      rounds: [],
      outcome: 'win',
      timestamp: '2026-01-01T00:00:00.000Z',
    }

    await localBattlesRepository.save('user-1', battle)

    expect(await localBattlesRepository.list('user-1')).toEqual([battle])
    expect(await localBattlesRepository.hasFought('user-1', 'target-1')).toBe(true)
    expect(await localBattlesRepository.getFoughtOpponents('user-1')).toEqual(['target-1'])
  })
})

describe('local achievements repository', () => {
  it('unlocks achievements once', async () => {
    const context: AchievementContext = {
      userId: 'user-1',
      metrics: metricFixture(0, 0),
      contactCount: 1,
      battleCount: 0,
      battleWins: 0,
      uniqueArchetypesContacted: 1,
    }

    const first = await localAchievementsRepository.checkAndUnlock('user-1', context)
    const second = await localAchievementsRepository.checkAndUnlock('user-1', context)

    expect(first.map(achievement => achievement.id)).toEqual(['first-contact'])
    expect(second).toEqual([])
    expect(await localAchievementsRepository.listUnlocked('user-1')).toHaveLength(1)
  })
})

describe('local check-ins repository', () => {
  it('adds check-ins once', async () => {
    const checkIn = { talkId: 'talk-01', title: 'Talk', speaker: 'Speaker' }

    expect(await localCheckInsRepository.add('user-1', checkIn)).toBe(true)
    expect(await localCheckInsRepository.add('user-1', checkIn)).toBe(false)
    expect(await localCheckInsRepository.hasCheckedIn('user-1', 'talk-01')).toBe(true)
    expect(await localCheckInsRepository.list('user-1')).toHaveLength(1)
  })
})

describe('local inventory repository', () => {
  it('lists only active definitions from the seed catalog', async () => {
    const definitions = await localInventoryRepository.listDefinitions()

    expect(definitions.length).toBeGreaterThan(0)
    expect(definitions.every(object => object.isActive)).toBe(true)
    expect(definitions.map(object => object.id)).toContain('object-01')
  })

  it('returns an empty inventory for a new user', async () => {
    expect(await localInventoryRepository.listOwned('user-1')).toEqual([])
  })

  it('adds objects once and records source and timestamp', async () => {
    expect(await localInventoryRepository.add('user-1', {
      objectId: 'object-01',
      source: 'achievement',
    })).toBe(true)
    expect(await localInventoryRepository.add('user-1', {
      objectId: 'object-01',
      source: 'mission',
    })).toBe(false)

    const owned = await localInventoryRepository.listOwned('user-1')

    expect(owned).toHaveLength(1)
    expect(owned[0].objectId).toBe('object-01')
    expect(owned[0].source).toBe('achievement')
    expect(Number.isNaN(Date.parse(owned[0].obtainedAt))).toBe(false)
    expect(await localInventoryRepository.has('user-1', 'object-01')).toBe(true)
  })

  it('rejects objects that are not in the catalog', async () => {
    expect(await localInventoryRepository.add('user-1', {
      objectId: 'missing-object',
      source: 'qr',
    })).toBe(false)
    expect(await localInventoryRepository.listOwned('user-1')).toEqual([])
  })

  it('isolates inventories per user', async () => {
    await localInventoryRepository.add('user-1', { objectId: 'object-01', source: 'battle' })

    expect(await localInventoryRepository.listOwned('user-2')).toEqual([])
    expect(await localInventoryRepository.has('user-2', 'object-01')).toBe(false)
  })
})

describe('local missions repository', () => {
  function contact(id: string, archetype: 'developer' | 'ux' | 'qa') {
    return {
      userId: id,
      name: `Contact ${id}`,
      email: `${id}@example.com`,
      archetype,
    }
  }

  it('lists the active missions with their current progress', async () => {
    const progress = await localMissionsRepository.list('user-1')

    expect(progress.length).toBeGreaterThan(0)
    expect(progress.every(entry => entry.status === 'active')).toBe(true)
    expect(progress.find(entry => entry.mission.id === 'mission-first-contact')).toMatchObject({
      current: 0,
      target: 1,
    })
  })

  it('completes missions once and applies their metric rewards', async () => {
    await localContactsRepository.add('user-1', contact('contact-1', 'ux'))

    const first = await localMissionsRepository.checkAndComplete('user-1')

    expect(first.completed.map(mission => mission.id)).toEqual(['mission-first-contact'])
    expect(first.metrics).toMatchObject({ expertise: 0, auraTech: 3 })

    const second = await localMissionsRepository.checkAndComplete('user-1')

    expect(second.completed).toEqual([])
    expect(await localMetricsRepository.get('user-1')).toMatchObject({
      expertise: 0,
      auraTech: 3,
    })
    expect(await localMissionsRepository.list('user-1'))
      .toContainEqual(expect.objectContaining({
        mission: expect.objectContaining({ id: 'mission-first-contact' }),
        status: 'completed',
      }))
  })

  it('grants the configured objects with the mission source', async () => {
    await localContactsRepository.add('user-1', contact('contact-1', 'developer'))
    await localContactsRepository.add('user-1', contact('contact-2', 'ux'))
    await localContactsRepository.add('user-1', contact('contact-3', 'qa'))

    const result = await localMissionsRepository.checkAndComplete('user-1')

    expect(result.completed.map(mission => mission.id)).toEqual([
      'mission-first-contact',
      'mission-network-3',
      'mission-diverse-3',
    ])
    expect(result.grantedObjectIds).toEqual(['object-09', 'object-16'])
    expect(result.metrics).toMatchObject({ expertise: 3, auraTech: 11 })

    const owned = await localInventoryRepository.listOwned('user-1')
    expect(owned.map(object => object.objectId)).toEqual(['object-09', 'object-16'])
    expect(owned.every(object => object.source === 'mission')).toBe(true)
  })

  it('evaluates talk check-ins', async () => {
    await localCheckInsRepository.add('user-1', {
      talkId: 'talk-01',
      title: 'Talk',
      speaker: 'Speaker',
    })

    const result = await localMissionsRepository.checkAndComplete('user-1')

    expect(result.completed.map(mission => mission.id)).toEqual(['mission-first-talk'])
    expect(result.metrics).toMatchObject({ expertise: 0, auraTech: 5 })
  })
})

describe('local feature flags repository', () => {
  it('returns the defaults with inventory and missions disabled', async () => {
    expect(await localFeatureFlagsRepository.list()).toEqual({
      ...defaultFeatureFlags(),
      inventory: false,
      missions: false,
    })
  })

  it('persists enabled flags globally', async () => {
    const updated = await localFeatureFlagsRepository.set('inventory', true)

    expect(updated).toEqual({
      ...defaultFeatureFlags(),
      inventory: true,
    })
    expect(await localFeatureFlagsRepository.list()).toEqual({
      ...defaultFeatureFlags(),
      inventory: true,
    })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.featureFlags) as string)).toEqual({
      ...defaultFeatureFlags(),
      inventory: true,
    })
  })

  it('merges stored overrides with the defaults and ignores unknown flags', async () => {
    writeJson(STORAGE_KEYS.featureFlags, { inventory: true, unknown: true })

    expect(await localFeatureFlagsRepository.list()).toEqual({
      ...defaultFeatureFlags(),
      inventory: true,
    })
  })
})

describe('local talks repository', () => {
  it('returns the seed talks', async () => {
    const talks = await localTalksRepository.list()

    expect(talks).toHaveLength(10)
    expect(talks[0]).toMatchObject({
      talkId: 'reconstruyendo-equipo-plataforma-ted-lasso',
      speaker: 'Anastasia Kondratieva',
    })
  })
})

describe('local rankings repository', () => {
  const users: User[] = [
    {
      id: 'alice',
      email: 'alice@example.com',
      name: 'Alice',
      archetype: 'developer',
      role: 'participant',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'bob',
      email: 'bob@example.com',
      name: 'Bob',
      archetype: 'ux',
      role: 'participant',
      createdAt: '2026-01-02T00:00:00.000Z',
    },
    {
      id: 'carla',
      email: 'carla@example.com',
      name: 'Carla',
      archetype: 'qa',
      role: 'participant',
      createdAt: '2026-01-03T00:00:00.000Z',
    },
  ]

  function battle(id: string, opponentId: string, outcome: BattleResult['outcome']): BattleResult {
    return {
      id,
      opponentId,
      opponentName: opponentId,
      opponentArchetype: 'multiclass',
      rounds: [],
      outcome,
      timestamp: '2026-01-01T00:00:00.000Z',
    }
  }

  async function seedRankings() {
    writeJson(STORAGE_KEYS.users, users)

    await localMetricsRepository.initialize('alice', 'Inusual', 'developer')
    await localMetricsRepository.addReward('alice', 'question_correct', undefined, 'developer', 'developer')
    await localMetricsRepository.addReward('alice', 'question_correct', undefined, 'developer', 'developer')
    for (let index = 0; index < 8; index++) {
      await localMetricsRepository.addReward('alice', 'question_correct', undefined, 'developer', 'qa')
    }
    await localMetricsRepository.addReward('alice', 'battle_win')
    await localMetricsRepository.addReward('alice', 'battle_win')

    await localMetricsRepository.initialize('bob', 'Inusual', 'ux')
    await localMetricsRepository.addReward('bob', 'talk_checkin')
    await localMetricsRepository.addReward('bob', 'talk_checkin')
    await localMetricsRepository.addReward('bob', 'talk_checkin')

    await localMetricsRepository.initialize('carla', 'Inusual', 'qa')
    for (let index = 0; index < 9; index++) {
      await localMetricsRepository.addReward('carla', 'question_correct', undefined, 'qa', 'developer')
    }
    await localMetricsRepository.addReward('carla', 'battle_win')
    await localMetricsRepository.addReward('carla', 'battle_loss')
    await localMetricsRepository.addReward('carla', 'battle_loss')

    await localContactsRepository.add('alice', {
      userId: 'bob',
      name: 'Bob',
      email: 'bob@example.com',
      archetype: 'ux',
    })
    await localContactsRepository.add('bob', {
      userId: 'alice',
      name: 'Alice',
      email: 'alice@example.com',
      archetype: 'developer',
    })
    await localContactsRepository.add('bob', {
      userId: 'carla',
      name: 'Carla',
      email: 'carla@example.com',
      archetype: 'qa',
    })

    await localBattlesRepository.save('alice', battle('battle-1', 'bob', 'win'))
    await localBattlesRepository.save('alice', battle('battle-2', 'carla', 'win'))
    await localBattlesRepository.save('carla', battle('battle-3', 'bob', 'win'))
    await localBattlesRepository.save('carla', battle('battle-4', 'alice', 'loss'))
    await localBattlesRepository.save('carla', battle('battle-5', 'bob', 'loss'))
  }

  it('ranks users in the 11 categories (total, 8 archetypes, wins, aura)', async () => {
    await seedRankings()

    const expertise = await localRankingsRepository.getByCategory('expertise')
    expect(expertise.entries.map(entry => [entry.rank, entry.userId, entry.score])).toEqual([
      [1, 'alice', 11],
      [2, 'carla', 10],
      [3, 'bob', 1],
    ])

    const aura = await localRankingsRepository.getByCategory('aura')
    expect(aura.entries.map(entry => [entry.rank, entry.userId, entry.score])).toEqual([
      [1, 'bob', 16],
      [2, 'alice', 11],
      [3, 'carla', 8],
    ])

    const developer = await localRankingsRepository.getByCategory('expertise_developer')
    expect(developer.entries.map(entry => [entry.rank, entry.userId, entry.score])).toEqual([
      [1, 'carla', 9],
      [2, 'alice', 3],
      [3, 'bob', 0],
    ])

    const qa = await localRankingsRepository.getByCategory('expertise_qa')
    expect(qa.entries.map(entry => [entry.rank, entry.userId, entry.score])).toEqual([
      [1, 'alice', 8],
      [2, 'carla', 1],
      [3, 'bob', 0],
    ])

    const ux = await localRankingsRepository.getByCategory('expertise_ux')
    expect(ux.entries.map(entry => [entry.rank, entry.userId, entry.score])).toEqual([
      [1, 'bob', 1],
      [2, 'alice', 0],
      [3, 'carla', 0],
    ])

    const wins = await localRankingsRepository.getByCategory('wins')
    expect(wins.entries.map(entry => [entry.rank, entry.userId, entry.score])).toEqual([
      [1, 'alice', 2],
      [2, 'carla', 1],
      [3, 'bob', 0],
    ])

    // Nivel: 1 + floor((expertise + 2·wins + 3·logros) / 10)
    const bob = expertise.entries.find(entry => entry.userId === 'bob')
    expect(bob?.level).toBe(1)
    const alice = expertise.entries.find(entry => entry.userId === 'alice')
    expect(alice?.level).toBe(2)
  })

  it('breaks ties by total time, mean time and concrete response times', async () => {
    const tiedUsers: User[] = [
      {
        id: 'fast',
        email: 'fast@example.com',
        name: 'Fast',
        archetype: 'developer',
        role: 'participant',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'slow',
        email: 'slow@example.com',
        name: 'Slow',
        archetype: 'developer',
        role: 'participant',
        createdAt: '2026-01-02T00:00:00.000Z',
      },
      {
        id: 'none',
        email: 'none@example.com',
        name: 'None',
        archetype: 'developer',
        role: 'participant',
        createdAt: '2026-01-03T00:00:00.000Z',
      },
    ]
    writeJson(STORAGE_KEYS.users, tiedUsers)
    for (const userId of ['fast', 'slow', 'none']) {
      await localMetricsRepository.initialize(userId, 'Inusual', 'developer')
    }

    function timedBattle(id: string, opponentId: string, times: number[]): BattleResult {
      return {
        id,
        opponentId,
        opponentName: opponentId,
        opponentArchetype: 'developer',
        rounds: times.map((playerTimeMs) => ({
          playerCorrect: true,
          playerTimeMs,
          opponentCorrect: true,
          opponentTimeMs: playerTimeMs + 100,
          winner: 'player' as const,
        })),
        outcome: 'win',
        timestamp: '2026-01-01T00:00:00.000Z',
      }
    }

    await localBattlesRepository.save('fast', timedBattle('b1', 'slow', [1000, 2000, 3000]))
    await localBattlesRepository.save('slow', timedBattle('b2', 'fast', [2000, 2000, 2000]))
    await localBattlesRepository.save('slow', timedBattle('b3', 'none', [3000, 3000, 3000]))

    const ranking = await localRankingsRepository.getByCategory('expertise')

    // fast y slow empatan a puntos (todos 1): fast 6000 ms total gana a slow 12000 ms
    // (aunque slow tiene 6 respuestas: 12000/6 = 2000 > 6000/3 = 2000 → mismo medio,
    //  pero el total ya decide). none no tiene tiempos y queda último.
    expect(ranking.entries.map(entry => entry.userId)).toEqual(['fast', 'slow', 'none'])
  })

  it('keeps the current user position outside the returned top', async () => {
    await seedRankings()

    const ranking = await localRankingsRepository.getByCategory('expertise', {
      limit: 1,
      currentUserId: 'bob',
    })

    expect(ranking.entries).toHaveLength(1)
    expect(ranking.currentUser).toEqual({
      rank: 3,
      userId: 'bob',
      name: 'Bob',
      email: 'bob@example.com',
      archetype: 'ux',
      score: 1,
      level: 1,
    })
  })
})

describe('local dashboard repository', () => {
  const dashboardUsers: User[] = [
    {
      id: 'alice',
      email: 'alice@example.com',
      name: 'Alice',
      archetype: 'developer',
      role: 'participant',
      createdAt: '2026-01-01T09:00:00.000Z',
    },
    {
      id: 'bob',
      email: 'bob@example.com',
      name: 'Bob',
      archetype: 'ux',
      role: 'participant',
      createdAt: '2026-01-01T09:10:00.000Z',
    },
    {
      id: 'carla',
      email: 'carla@example.com',
      name: 'Carla',
      archetype: 'qa',
      role: 'participant',
      createdAt: '2026-01-01T09:20:00.000Z',
    },
  ]

  function writeMetrics(
    userId: string,
    history: Array<{
      action: Parameters<typeof localMetricsRepository.addReward>[1]
      expertise: number
      auraTech: number
      timestamp: string
    }>,
  ) {
    const archetype = dashboardUsers.find(user => user.id === userId)?.archetype ?? 'multiclass'
    const expertiseByArchetype = emptyExpertiseByArchetype()
    expertiseByArchetype[archetype] = history.reduce((total, entry) => total + entry.expertise, 0)
    writeJson(userKey(STORAGE_KEYS.metrics, userId), {
      expertise: totalExpertise(expertiseByArchetype),
      auraTech: history.reduce((total, entry) => total + entry.auraTech, 0),
      expertiseByArchetype,
      history,
    })
  }

  async function seedDashboard() {
    writeJson(STORAGE_KEYS.users, dashboardUsers)

    writeMetrics('alice', [
      { action: 'register', expertise: 1, auraTech: 1, timestamp: '2026-01-01T10:00:00.000Z' },
      { action: 'battle_win', expertise: 5, auraTech: 3, timestamp: '2026-01-01T10:05:00.000Z' },
      { action: 'talk_checkin', expertise: 0, auraTech: 5, timestamp: '2026-01-01T10:08:00.000Z' },
      { action: 'battle_win', expertise: 5, auraTech: 3, timestamp: '2026-01-01T10:10:00.000Z' },
      { action: 'contact_diverse', expertise: 0, auraTech: 3, timestamp: '2026-01-01T10:12:00.000Z' },
    ])

    writeMetrics('bob', [
      { action: 'register', expertise: 1, auraTech: 1, timestamp: '2026-01-01T11:00:00.000Z' },
      { action: 'talk_checkin', expertise: 0, auraTech: 5, timestamp: '2026-01-01T11:05:00.000Z' },
      { action: 'talk_checkin', expertise: 0, auraTech: 5, timestamp: '2026-01-01T11:10:00.000Z' },
      { action: 'talk_checkin', expertise: 0, auraTech: 5, timestamp: '2026-01-01T11:20:00.000Z' },
      { action: 'battle_win', expertise: 5, auraTech: 3, timestamp: '2026-01-01T11:30:00.000Z' },
      { action: 'battle_win', expertise: 5, auraTech: 3, timestamp: '2026-01-01T11:40:00.000Z' },
      { action: 'battle_win', expertise: 5, auraTech: 3, timestamp: '2026-01-01T11:50:00.000Z' },
      { action: 'battle_win', expertise: 5, auraTech: 3, timestamp: '2026-01-01T12:00:00.000Z' },
      { action: 'battle_win', expertise: 5, auraTech: 3, timestamp: '2026-01-01T12:10:00.000Z' },
      { action: 'battle_win', expertise: 5, auraTech: 3, timestamp: '2026-01-01T12:20:00.000Z' },
      { action: 'battle_win', expertise: 5, auraTech: 3, timestamp: '2026-01-01T12:30:00.000Z' },
      { action: 'battle_win', expertise: 5, auraTech: 3, timestamp: '2026-01-01T12:40:00.000Z' },
    ])

    writeMetrics('carla', [
      { action: 'register', expertise: 1, auraTech: 1, timestamp: '2026-01-01T09:30:00.000Z' },
      { action: 'contact_add', expertise: 0, auraTech: 2, timestamp: '2026-01-01T09:35:00.000Z' },
    ])

    await localContactsRepository.add('alice', {
      userId: 'bob',
      name: 'Bob',
      email: 'bob@example.com',
      archetype: 'ux',
    })
    await localContactsRepository.add('bob', {
      userId: 'alice',
      name: 'Alice',
      email: 'alice@example.com',
      archetype: 'developer',
    })

    await localBattlesRepository.save('alice', {
      id: 'battle-1',
      opponentId: 'bob',
      opponentName: 'Bob',
      opponentArchetype: 'ux',
      rounds: [],
      outcome: 'win',
      timestamp: '2026-01-01T10:20:00.000Z',
    })
    await localBattlesRepository.save('bob', {
      id: 'battle-2',
      opponentId: 'carla',
      opponentName: 'Carla',
      opponentArchetype: 'qa',
      rounds: [],
      outcome: 'loss',
      timestamp: '2026-01-01T11:55:00.000Z',
    })

    writeJson(userKey(STORAGE_KEYS.achievements, 'alice'), [
      { id: 'first-contact', unlockedAt: '2026-01-01T10:21:00.000Z' },
    ])
    writeJson(userKey(STORAGE_KEYS.achievements, 'bob'), [
      { id: 'first-contact', unlockedAt: '2026-01-01T11:56:00.000Z' },
    ])
  }

  it('aggregates global stats, rankings and recent evolutions', async () => {
    await seedDashboard()

    const dashboard = await localDashboardRepository.getOverview()

    expect(dashboard.stats).toEqual({
      totalUsers: 3,
      totalBattles: 2,
      totalContacts: 2,
      totalAchievements: 2,
    })
    expect(dashboard.rankings.aura).toHaveLength(3)
    expect(dashboard.rankings.aura[0].userId).toBe('bob')
    expect(dashboard.recentEvolutions.map(evolution => evolution.userId)).toEqual(['bob', 'alice'])
    expect(dashboard.recentEvolutions[0]).toMatchObject({
      name: 'Bob',
      stage: 2,
      totalPoints: 65,
      evolvedAt: '2026-01-01T12:20:00.000Z',
    })
    expect(dashboard.recentEvolutions[1]).toMatchObject({
      name: 'Alice',
      stage: 1,
      evolvedAt: '2026-01-01T10:10:00.000Z',
    })
  })

  it('respects the ranking and evolution limits', async () => {
    await seedDashboard()

    const dashboard = await localDashboardRepository.getOverview({
      rankingsLimit: 1,
      evolutionsLimit: 1,
    })

    expect(dashboard.rankings.aura).toHaveLength(1)
    expect(dashboard.rankings.expertise).toHaveLength(1)
    expect(dashboard.rankings.expertise_developer).toHaveLength(1)
    expect(dashboard.rankings.wins).toHaveLength(1)
    expect(dashboard.recentEvolutions).toHaveLength(1)
    expect(dashboard.recentEvolutions[0].userId).toBe('bob')
  })

  it('aggregates admin stats with average metrics', async () => {
    await seedDashboard()

    const dashboard = await localDashboardRepository.getAdminOverview()

    expect(dashboard.stats).toMatchObject({
      totalUsers: 3,
      totalBattles: 2,
      totalContacts: 2,
      totalAchievements: 2,
    })
    expect(dashboard.stats.averageExpertise).toBeCloseTo(53 / 3)
    expect(dashboard.stats.averageAuraTech).toBeCloseTo(58 / 3)
  })

  it('returns event participants sorted by points with resolved monsters', async () => {
    await seedDashboard()

    const participants = await localDashboardRepository.getEventParticipants()

    expect(participants.map(participant => participant.userId)).toEqual(['bob', 'alice', 'carla'])
    expect(participants[0]).toMatchObject({
      name: 'Bob',
      archetype: 'ux',
      stage: 2,
      totalPoints: 81,
    })
    expect(participants[0].monster.monsterName).toBeTruthy()
    expect(participants[0].monster.bodyShape).toBeGreaterThanOrEqual(1)
    expect(participants[0].monster.bodyShape).toBeLessThanOrEqual(16)
  })

  it('respects the event participants limit', async () => {
    await seedDashboard()

    const participants = await localDashboardRepository.getEventParticipants(1)

    expect(participants).toHaveLength(1)
    expect(participants[0].userId).toBe('bob')
  })
})

describe('admin achievement definitions', () => {
  const input = {
    name: 'Conector',
    description: 'Consigue 2 contactos',
    icon: '🔗',
    hidden: false,
    objectId: 'object-01',
    isActive: true,
    conditionType: 'contacts' as const,
    conditionTarget: 2,
  }

  it('creates, updates and deletes custom achievements', async () => {
    const created = await localAchievementsRepository.createDefinition(input)

    expect(created.id).toMatch(/^achievement-/)
    expect(await localAchievementsRepository.listAllDefinitions())
      .toContainEqual(expect.objectContaining({ id: created.id, name: 'Conector' }))

    const updated = await localAchievementsRepository.updateDefinition(created.id, {
      ...input,
      name: 'Súper conector',
      isActive: false,
    })

    expect(updated.name).toBe('Súper conector')
    expect(await localAchievementsRepository.listDefinitions())
      .not.toContainEqual(expect.objectContaining({ id: created.id }))

    await localAchievementsRepository.deleteDefinition(created.id)

    expect(await localAchievementsRepository.listAllDefinitions())
      .not.toContainEqual(expect.objectContaining({ id: created.id }))
  })

  it('overrides and deletes seed achievements', async () => {
    await localAchievementsRepository.updateDefinition('first-contact', {
      ...input,
      name: 'Primer lazo',
      conditionTarget: 1,
    })

    expect(await localAchievementsRepository.listDefinitions())
      .toContainEqual(expect.objectContaining({ id: 'first-contact', name: 'Primer lazo' }))

    await localAchievementsRepository.deleteDefinition('first-contact')

    expect(await localAchievementsRepository.listDefinitions())
      .not.toContainEqual(expect.objectContaining({ id: 'first-contact' }))
  })

  it('unlocks custom achievements using their declarative condition', async () => {
    const created = await localAchievementsRepository.createDefinition(input)

    const unlocked = await localAchievementsRepository.checkAndUnlock('user-1', {
      userId: 'user-1',
      metrics: metricFixture(0, 0),
      contactCount: 2,
      battleCount: 0,
      battleWins: 0,
      uniqueArchetypesContacted: 0,
    })

    expect(unlocked).toContainEqual(expect.objectContaining({
      id: created.id,
      objectId: 'object-01',
    }))
  })
})

describe('admin object definitions', () => {
  const input = {
    name: 'Teclado custom',
    description: 'Un objeto de prueba',
    rarity: 'Único' as const,
    benefit: '+2 Expertise',
    benefitType: 'ExpertiseBoost' as const,
    benefitValue: 2,
    iconUrl: '/monster-assets/objects/object-01.svg',
    origin: 'Test',
    isActive: true,
  }

  it('creates, updates and deletes custom objects', async () => {
    const created = await localInventoryRepository.createDefinition(input)

    expect(created.id).toMatch(/^object-/)
    expect(await localInventoryRepository.listDefinitions())
      .toContainEqual(expect.objectContaining({ id: created.id, name: 'Teclado custom' }))

    await localInventoryRepository.updateDefinition(created.id, {
      ...input,
      name: 'Teclado pro',
      isActive: false,
    })

    expect(await localInventoryRepository.listDefinitions())
      .not.toContainEqual(expect.objectContaining({ id: created.id }))
    expect(await localInventoryRepository.listAllDefinitions())
      .toContainEqual(expect.objectContaining({ id: created.id, name: 'Teclado pro' }))

    await localInventoryRepository.deleteDefinition(created.id)

    expect(await localInventoryRepository.listAllDefinitions())
      .not.toContainEqual(expect.objectContaining({ id: created.id }))
  })

  it('grants custom objects to users', async () => {
    const created = await localInventoryRepository.createDefinition(input)

    expect(await localInventoryRepository.add('user-1', {
      objectId: created.id,
      source: 'qr',
    })).toBe(true)
    expect(await localInventoryRepository.has('user-1', created.id)).toBe(true)
  })
})

describe('admin qr repository', () => {
  it('creates talk and object QR payloads, lists and deletes them', async () => {
    const talk = await localQrRepository.create({
      type: 'talk',
      label: 'Charla de prueba',
      referenceId: 'talk-01',
      speaker: 'Ada Lovelace',
    })
    const object = await localQrRepository.create({
      type: 'object',
      label: 'Teclado',
      referenceId: 'object-01',
      description: 'Objeto de prueba',
    })

    expect(talk.payload).toEqual({
      type: 'talk',
      talkId: 'talk-01',
      title: 'Charla de prueba',
      speaker: 'Ada Lovelace',
    })
    expect(object.payload).toEqual({
      type: 'object',
      objectId: 'object-01',
      name: 'Teclado',
      description: 'Objeto de prueba',
    })
    expect((await localQrRepository.list()).map(qr => qr.id)).toEqual([object.id, talk.id])

    await localQrRepository.delete(talk.id)

    expect((await localQrRepository.list()).map(qr => qr.id)).toEqual([object.id])
  })

  it('rejects empty labels or references', async () => {
    await expect(localQrRepository.create({
      type: 'event',
      label: '',
      referenceId: 'event-01',
    })).rejects.toMatchObject({ code: 'VALIDATION' })
  })

  it('resolves QR content of any version and rejects garbage', async () => {
    const talk = await localQrRepository.create({
      type: 'talk',
      label: 'Charla de prueba',
      referenceId: 'talk-01',
      speaker: 'Ada Lovelace',
    })

    expect(await localQrRepository.resolve(encodeQRPayload(talk.payload)))
      .toEqual({ payload: talk.payload, signed: false })

    const envelope = {
      v: 2,
      iat: 1_733_000_000,
      payload: { type: 'npc', npcId: 'npc-01', name: 'Guardián' },
      sig: 'a'.repeat(64),
    }
    const bytes = new TextEncoder().encode(JSON.stringify(envelope))
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    const signedContent = btoa(binary)

    expect(await localQrRepository.resolve(signedContent)).toEqual({
      payload: { type: 'npc', npcId: 'npc-01', name: 'Guardián' },
      signed: true,
    })

    await expect(localQrRepository.resolve('basura'))
      .rejects.toMatchObject({ code: 'VALIDATION' })
  })
})

describe('local settings repository', () => {
  it('devuelve los ajustes por defecto', async () => {
    expect(await localSettingsRepository.get()).toEqual({
      pageSize: 20,
      shareImageText: '¡Esta es mi criatura en BilboStack 2027!',
      shareClipboardText: expect.stringContaining('{monsterName}'),
    })
  })

  it('persiste el paginado configurado y limita valores extremos', async () => {
    const updated = await localSettingsRepository.update({ pageSize: 35 })
    expect(updated).toMatchObject({ pageSize: 35 })
    expect(await localSettingsRepository.get()).toMatchObject({ pageSize: 35 })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.settings) as string)).toMatchObject({ pageSize: 35 })

    expect(await localSettingsRepository.update({ pageSize: 0 })).toMatchObject({ pageSize: 1 })
    expect(await localSettingsRepository.update({ pageSize: 999 })).toMatchObject({ pageSize: 100 })
  })

  it('persiste los textos configurables de las tarjetas', async () => {
    const updated = await localSettingsRepository.update({
      shareImageText: 'Mi frase',
      shareClipboardText: 'Texto {monsterName}',
    })
    expect(updated.shareImageText).toBe('Mi frase')
    expect(updated.shareClipboardText).toBe('Texto {monsterName}')
    expect(await localSettingsRepository.get()).toMatchObject({
      shareImageText: 'Mi frase',
      shareClipboardText: 'Texto {monsterName}',
    })
  })
})
