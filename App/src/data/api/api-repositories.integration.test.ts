import { describe, expect, it, vi } from 'vitest'
import type { User } from '../../auth/types'
import { DataError } from '../errors'
import { HttpClient } from './http-client'
import { createApiRepositories } from './index'
import type { BattleResult } from '../../lib/battle'

const apiUrl = process.env.INTEGRATION_API_URL

interface SessionJar {
  cookie: string
}

const realFetch = globalThis.fetch

function bindSession(jar: SessionJar): void {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const headers = new Headers(init?.headers)
    if (jar.cookie !== '') headers.set('cookie', jar.cookie)
    const response = await realFetch(input, { ...init, headers })
    const getSetCookie = (response.headers as Headers & { getSetCookie?: () => string[] })
      .getSetCookie
    const setCookies = typeof getSetCookie === 'function' ? getSetCookie.call(response.headers) : []
    const session = setCookies.find(value => value.startsWith('bs_session='))
    if (session) jar.cookie = session.split(';')[0]
    return response
  })
}

const suffix = crypto.randomUUID()
const adminEmail = 'integ-admin@example.com'
const userEmail = 'integ-user@example.com'
const password = 'secreto123'

/**
 * Contra una BD vacía, el registro de `integ-admin@example.com` recibe rol
 * admin por ser el primer usuario. Contra una BD con usuarios reales NO, así
 * que hay que promocionarlo una vez tras el primer registro:
 * `deno task promote-admin integ-admin@example.com` (desde `server/`), y
 * relanzar la suite. Al terminar, `deno task purge-test-users --yes` limpia
 * las cuentas de test.
 */

const jarAdmin: SessionJar = { cookie: '' }
const jarUser: SessionJar = { cookie: '' }

describe.skipIf(apiUrl === undefined)('api repositories contra servidor real', () => {
  const repositories = createApiRepositories(new HttpClient(apiUrl as string))

  let admin: User
  let participant: User
  let keptObjectId: string

  async function ensureUser(
    jar: SessionJar,
    email: string,
    name: string,
    archetype: 'developer' | 'ux',
  ): Promise<User> {
    bindSession(jar)
    try {
      return await repositories.auth.signUpWithEmail(email, password, name, archetype)
    } catch (error) {
      if (error instanceof DataError && error.code === 'CONFLICT') {
        return await repositories.auth.signInWithEmail(email, password)
      }
      throw error
    }
  }

  it('registra a los usuarios y mantiene la sesión por cookie', async () => {
    admin = await ensureUser(jarAdmin, adminEmail, 'Admin Integración', 'developer')
    expect(admin.email).toBe(adminEmail)
    expect(admin.archetype).toBe('developer')
    expect(admin.role).toBe('admin')

    const session = await repositories.auth.getSession()
    expect(session?.id).toBe(admin.id)

    participant = await ensureUser(jarUser, userEmail, 'Usuario Integración', 'ux')
    expect(participant.email).toBe(userEmail)
    expect(participant.role).toBe('participant')
  })

  it('expone los endpoints públicos', async () => {
    bindSession(jarAdmin)

    const talks = await repositories.talks.list()
    expect(talks.length).toBeGreaterThanOrEqual(9)
    expect(talks[0].talkId).toBeTruthy()
    expect(talks[0].title).toBeTruthy()
    expect(talks[0].speaker).toBeTruthy()

    const flags = await repositories.featureFlags.list()
    expect(flags.inventory).toBe(false)
    expect(flags.missions).toBe(false)

    const settings = await repositories.settings.get()
    expect(Number.isInteger(settings.pageSize)).toBe(true)
    expect(settings.pageSize).toBeGreaterThanOrEqual(1)

    const achievements = await repositories.achievements.listDefinitions()
    expect(achievements.length).toBeGreaterThanOrEqual(11)
    expect(achievements.every(achievement => achievement.id !== '' && achievement.name !== '')).toBe(true)

    const objects = await repositories.inventory.listDefinitions()
    expect(objects.length).toBeGreaterThanOrEqual(15)

    const found = await repositories.users.getUserById(participant.id)
    expect(found?.email).toBe(userEmail)

    expect(await repositories.auth.getUserById('00000000-0000-0000-0000-000000000000')).toBeNull()
  })

  it('inicializa métricas y aplica recompensas con arquetipo distinto', async () => {
    bindSession(jarAdmin)

    const metrics = await repositories.metrics.initialize(admin.id, 'Inusual', admin.archetype)
    expect(metrics.expertise).toBeGreaterThanOrEqual(1)
    expect(metrics.auraTech).toBeGreaterThanOrEqual(1)
    expect(metrics.expertiseByArchetype[admin.archetype]).toBeGreaterThanOrEqual(1)
    expect(metrics.expertise).toBe(Object.values(metrics.expertiseByArchetype).reduce((a, b) => a + b, 0))
    expect(metrics.history.length).toBeGreaterThan(0)

    const before = await repositories.metrics.get(admin.id)
    const after = await repositories.metrics.addReward(
      admin.id,
      'contact_add',
      'ux',
      'developer',
    )
    expect(after.auraTech - before.auraTech).toBe(5)
    expect(after.expertise - before.expertise).toBe(0)
    const lastEntry = after.history[after.history.length - 1]
    expect(lastEntry.action).toBe('contact_add')
    expect(lastEntry.auraTech).toBe(5)
    expect(lastEntry.expertise).toBe(0)

    // P1: el acierto de pregunta acredita +1 al arquetipo de la pregunta y la
    // victoria de combate solo suma +5 Aura Tech.
    const beforeQuestion = await repositories.metrics.get(admin.id)
    const afterQuestion = await repositories.metrics.addReward(
      admin.id,
      'question_correct',
      undefined,
      admin.archetype,
      'ux',
    )
    expect(afterQuestion.expertise - beforeQuestion.expertise).toBe(1)
    expect(afterQuestion.expertiseByArchetype.ux).toBe((beforeQuestion.expertiseByArchetype.ux ?? 0) + 1)
    expect(afterQuestion.auraTech).toBe(beforeQuestion.auraTech)

    const afterBattle = await repositories.metrics.addReward(admin.id, 'battle_win', undefined, admin.archetype)
    expect(afterBattle.auraTech - afterQuestion.auraTech).toBe(5)
    expect(afterBattle.expertise).toBe(afterQuestion.expertise)
  })

  it('gestiona contactos con idempotencia', async () => {
    bindSession(jarAdmin)

    const alreadyContact = await repositories.contacts.isContact(admin.id, participant.id)
    const added = await repositories.contacts.add(admin.id, {
      userId: participant.id,
      name: participant.name,
      email: participant.email,
      archetype: 'ux',
    })
    expect(added).toBe(!alreadyContact)

    const duplicate = await repositories.contacts.add(admin.id, {
      userId: participant.id,
      name: participant.name,
      email: participant.email,
      archetype: 'ux',
    })
    expect(duplicate).toBe(false)

    const contacts = await repositories.contacts.list(admin.id)
    const contact = contacts.find(item => item.userId === participant.id)
    expect(contact?.origin).toBe('contact')
    expect(await repositories.contacts.isContact(admin.id, participant.id)).toBe(true)
  })

  it('guarda combates únicos por pareja', async () => {
    bindSession(jarAdmin)

    const battle: BattleResult = {
      id: crypto.randomUUID(),
      opponentId: participant.id,
      opponentName: participant.name,
      opponentArchetype: 'ux',
      rounds: [{
        playerCorrect: true,
        playerTimeMs: 2000,
        opponentCorrect: false,
        opponentTimeMs: 9000,
        winner: 'player',
      }],
      outcome: 'win',
      timestamp: new Date().toISOString(),
    }

    const alreadyFought = await repositories.battles.hasFought(admin.id, participant.id)
    if (!alreadyFought) {
      await repositories.battles.save(admin.id, battle)
      await expect(repositories.battles.save(admin.id, battle)).rejects.toMatchObject({
        code: 'CONFLICT',
      })
    } else {
      await expect(repositories.battles.save(admin.id, battle)).rejects.toMatchObject({
        code: 'CONFLICT',
      })
    }

    const battles = await repositories.battles.list(admin.id)
    expect(battles.some(item => item.opponentId === participant.id)).toBe(true)
    expect(await repositories.battles.hasFought(admin.id, participant.id)).toBe(true)
    expect(await repositories.battles.getFoughtOpponents(admin.id)).toContain(participant.id)
  })

  it('registra check-ins de charla', async () => {
    bindSession(jarAdmin)

    const talkId = `integ-talk-${suffix}`
    const checkIn = { talkId, title: 'Charla de integración', speaker: 'Tester' }

    expect(await repositories.checkins.add(admin.id, checkIn)).toBe(true)
    expect(await repositories.checkins.add(admin.id, checkIn)).toBe(false)

    const checkIns = await repositories.checkins.list(admin.id)
    expect(checkIns.some(item => item.talkId === talkId)).toBe(true)
    expect(await repositories.checkins.hasCheckedIn(admin.id, talkId)).toBe(true)
  })

  it('desbloquea logros y aplica la recompensa del cliente', async () => {
    bindSession(jarAdmin)

    const current = await repositories.metrics.get(admin.id)
    const unlockedNow = await repositories.achievements.checkAndUnlock(admin.id, {
      userId: admin.id,
      metrics: current,
      contactCount: 1,
      battleCount: 1,
      battleWins: 1,
      uniqueArchetypesContacted: 1,
    })
    expect(unlockedNow.every(item => typeof item.unlockedAt === 'string')).toBe(true)

    const unlocked = await repositories.achievements.listUnlocked(admin.id)
    expect(unlocked.map(item => item.id)).toContain('first-contact')

    await repositories.metrics.addReward(admin.id, 'achievement')
    const afterReward = await repositories.metrics.get(admin.id)
    expect(afterReward.history.map(entry => entry.action)).toContain('achievement')
  })

  it('completa misiones y entrega recompensas', async () => {
    bindSession(jarAdmin)

    const progress = await repositories.missions.list(admin.id)
    expect(progress.length).toBeGreaterThanOrEqual(6)
    expect(progress.every(item => typeof item.current === 'number' && typeof item.target === 'number'))
      .toBe(true)

    const result = await repositories.missions.checkAndComplete(admin.id)
    expect(typeof result.metrics.expertise).toBe('number')
    expect(Array.isArray(result.grantedObjectIds)).toBe(true)

    const afterCheck = await repositories.missions.list(admin.id)
    const firstContact = afterCheck.find(item => item.mission.id === 'mission-first-contact')
    expect(firstContact?.status).toBe('completed')
  })

  it('consulta rankings y dashboards', async () => {
    bindSession(jarAdmin)

    const ranking = await repositories.rankings.getByCategory('aura', {
      limit: 20,
      currentUserId: admin.id,
    })
    expect(ranking.entries.length).toBeGreaterThanOrEqual(1)
    expect(ranking.currentUser?.userId).toBe(admin.id)

    const overview = await repositories.dashboard.getOverview({
      rankingsLimit: 5,
      evolutionsLimit: 10,
    })
    expect(overview.stats.totalUsers).toBeGreaterThanOrEqual(2)
    // P1: 11 categorías (total, 8 arquetipos, victorias y aura; sin contactos).
    expect(Object.keys(overview.rankings).sort()).toEqual([
      'aura',
      'expertise',
      'expertise_developer',
      'expertise_devops',
      'expertise_ia',
      'expertise_management',
      'expertise_multiclass',
      'expertise_product',
      'expertise_qa',
      'expertise_ux',
      'wins',
    ])
    expect(Array.isArray(overview.recentEvolutions)).toBe(true)

    const archetypeRanking = await repositories.rankings.getByCategory('expertise_qa', {
      limit: 20,
      currentUserId: admin.id,
    })
    expect(archetypeRanking.category).toBe('expertise_qa')
    expect(archetypeRanking.entries.every(entry => typeof entry.level === 'number')).toBe(true)
    expect(archetypeRanking.currentUser?.userId).toBe(admin.id)

    const adminOverview = await repositories.dashboard.getAdminOverview()
    expect(adminOverview.stats.totalUsers).toBeGreaterThanOrEqual(2)
    expect(typeof adminOverview.stats.averageExpertise).toBe('number')
  })

  it('consulta los participantes de la pantalla de evento', async () => {
    bindSession(jarAdmin)

    const participants = await repositories.dashboard.getEventParticipants(10)
    expect(participants.length).toBeGreaterThanOrEqual(1)
    expect(participants[0].userId).toBeTruthy()
    expect(participants[0].name).toBeTruthy()
    expect(participants[0].monster.bodyShape).toBeGreaterThanOrEqual(1)
    expect(participants[0].monster.bodyShape).toBeLessThanOrEqual(16)
    expect([0, 1, 2, 3]).toContain(participants[0].stage)
    // El email nunca viaja en el DTO de la pantalla pública.
    expect(JSON.stringify(participants[0])).not.toContain('@')
  })

  it('ejerce el CRUD de admin', async () => {
    bindSession(jarAdmin)
    const users = await repositories.users.list()
    expect(users.map(user => user.id)).toEqual(
      expect.arrayContaining([admin.id, participant.id]),
    )

    const promoted = await repositories.users.updateRole(participant.id, 'admin')
    expect(promoted.role).toBe('admin')
    const demoted = await repositories.users.updateRole(participant.id, 'participant')
    expect(demoted.role).toBe('participant')

    const flagsOn = await repositories.featureFlags.set('inventory', true)
    expect(flagsOn.inventory).toBe(true)
    const flagsOff = await repositories.featureFlags.set('inventory', false)
    expect(flagsOff.inventory).toBe(false)
    expect((await repositories.featureFlags.list()).inventory).toBe(false)

    const qr = await repositories.qrs.create({
      type: 'npc',
      label: `NPC Integración ${suffix}`,
      referenceId: 'npc-integration',
    })
    expect(qr.id).toMatch(/^qr-/)
    expect(qr.content).toBeTruthy()
    expect((await repositories.qrs.list()).some(item => item.id === qr.id)).toBe(true)

    const resolution = await repositories.qrs.resolve(qr.content as string)
    expect(resolution.signed).toBe(true)
    expect(resolution.payload).toEqual(qr.payload)

    const tamperedEnvelope = JSON.parse(atob(qr.content as string)) as Record<string, unknown>
    const tamperedPayload = tamperedEnvelope.payload as Record<string, unknown>
    tamperedPayload.name = `NPC Falsificado ${suffix}`
    const tampered = btoa(JSON.stringify(tamperedEnvelope))
    await expect(repositories.qrs.resolve(tampered)).rejects.toMatchObject({ code: 'VALIDATION' })

    const personContent = btoa(JSON.stringify({
      type: 'person',
      userId: participant.id,
      name: 'Nombre viejo',
      email: 'viejo@example.com',
      archetype: 'qa',
    }))
    const personResolution = await repositories.qrs.resolve(personContent)
    expect(personResolution.signed).toBe(false)
    expect(personResolution.payload.type).toBe('person')
    expect(personResolution.payload).toMatchObject({ userId: participant.id, name: 'Usuario Integración' })

    const unknownPerson = btoa(JSON.stringify({
      type: 'person',
      userId: '00000000-0000-4000-8000-000000000000',
      name: 'Fantasma',
      email: 'fantasma@example.com',
      archetype: 'qa',
    }))
    await expect(repositories.qrs.resolve(unknownPerson)).rejects.toMatchObject({ code: 'NOT_FOUND' })

    await repositories.qrs.delete(qr.id)
    expect((await repositories.qrs.list()).some(item => item.id === qr.id)).toBe(false)

    const achievementInput = {
      name: `Logro Integración ${suffix}`,
      description: 'Logro creado por la suite de integración',
      icon: '🏅',
      hidden: false,
      isActive: true,
      conditionType: 'contacts' as const,
      conditionTarget: 99,
    }
    const createdAchievement = await repositories.achievements.createDefinition(achievementInput)
    expect(createdAchievement.conditionTarget).toBe(99)
    const updatedAchievement = await repositories.achievements.updateDefinition(
      createdAchievement.id,
      { ...achievementInput, conditionTarget: 98, isActive: false },
    )
    expect(updatedAchievement.conditionTarget).toBe(98)
    expect(
      (await repositories.achievements.listAllDefinitions())
        .some(item => item.id === createdAchievement.id),
    ).toBe(true)
    await repositories.achievements.deleteDefinition(createdAchievement.id)
    expect(
      (await repositories.achievements.listAllDefinitions())
        .some(item => item.id === createdAchievement.id),
    ).toBe(false)

    const objectInput = {
      name: `Objeto Integración ${suffix}`,
      description: 'Objeto creado por la suite de integración',
      rarity: 'Inusual' as const,
      benefit: 'Sin beneficio',
      benefitType: 'Cosmetic' as const,
      benefitValue: 0,
      iconUrl: '/monster-assets/objects/object-01.svg',
      origin: 'integration',
      isActive: true,
    }
    const createdObject = await repositories.inventory.createDefinition(objectInput)
    expect(createdObject.name).toBe(objectInput.name)
    const updatedObject = await repositories.inventory.updateDefinition(createdObject.id, {
      ...objectInput,
      isActive: false,
    })
    expect(updatedObject.isActive).toBe(false)
    expect(
      (await repositories.inventory.listAllDefinitions())
        .some(item => item.id === createdObject.id),
    ).toBe(true)
    await repositories.inventory.deleteDefinition(createdObject.id)
    expect(
      (await repositories.inventory.listAllDefinitions())
        .some(item => item.id === createdObject.id),
    ).toBe(false)

    keptObjectId = (
      await repositories.inventory.createDefinition({
        ...objectInput,
        name: `Objeto Inventario ${suffix}`,
        isActive: true,
      })
    ).id
  }, 20_000)

  it('añade objetos al inventario del usuario', async () => {
    bindSession(jarAdmin)

    expect(await repositories.inventory.add(admin.id, {
      objectId: keptObjectId,
      source: 'qr',
    })).toBe(true)
    expect(await repositories.inventory.add(admin.id, {
      objectId: keptObjectId,
      source: 'qr',
    })).toBe(false)

    const owned = await repositories.inventory.listOwned(admin.id)
    const object = owned.find(item => item.objectId === keptObjectId)
    expect(object?.source).toBe('qr')
    expect(await repositories.inventory.has(admin.id, keptObjectId)).toBe(true)
  })

  it('normaliza los errores del backend', async () => {
    bindSession(jarUser)

    await expect(repositories.metrics.get(admin.id)).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    })
    await expect(repositories.users.list()).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(
      repositories.auth.signInWithEmail(userEmail, 'contrasena-equivocada'),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('cierra y reabre la sesión', async () => {
    bindSession(jarAdmin)

    await repositories.auth.signOut()
    expect(await repositories.auth.getSession()).toBeNull()

    const signedIn = await repositories.auth.signInWithEmail(adminEmail, password)
    expect(signedIn.id).toBe(admin.id)

    await repositories.auth.signOut()
    expect(await repositories.auth.getSession()).toBeNull()
  })
})
