import { assert, assertEquals } from '@std/assert'
import { createApp } from '../app.ts'
import { db } from '../db.ts'

// El firmado de QRs exige QR_SECRET; los tests fijan uno si el .env no lo trae.
if (!Deno.env.get('QR_SECRET')) Deno.env.set('QR_SECRET', 'test-secret-qr')

const hasDatabase = Boolean(Deno.env.get('DATABASE_URL'))
const app = createApp()

async function request(
  path: string,
  init: RequestInit = {},
  cookie?: string,
): Promise<Response> {
  const headers = new Headers(init.headers)
  if (init.body !== undefined) headers.set('Content-Type', 'application/json')
  if (cookie) headers.set('Cookie', cookie)
  return await app.request(path, { ...init, headers })
}

async function postJson(path: string, body: unknown, cookie?: string): Promise<Response> {
  return await request(path, { method: 'POST', body: JSON.stringify(body) }, cookie)
}

async function json<T>(response: Response): Promise<T> {
  return await response.json() as T
}

function sessionCookie(response: Response): string {
  const header = response.headers.get('set-cookie')
  if (!header) throw new Error('La respuesta no incluye cookie de sesión')
  return header.split(';')[0]
}

Deno.test({
  name: 'flujo completo: métricas, contactos, combates, logros, misiones y rankings',
  ignore: !hasDatabase,
  async fn() {
    const suffix = crypto.randomUUID()
    const emailA = `flow-a-${suffix}@example.com`
    const emailB = `flow-b-${suffix}@example.com`
    const sql = db()

    let userA: { id: string } | undefined
    let userIdB: string | undefined

    try {
      const createdA = await postJson('/auth/register', {
        email: emailA,
        password: 'secreto123',
        name: 'Usuario A',
        archetype: 'developer',
      })
      assertEquals(createdA.status, 201)
      userA = await json<{ id: string }>(createdA)
      const cookieA = sessionCookie(createdA)

      const createdB = await postJson('/auth/register', {
        email: emailB,
        password: 'secreto123',
        name: 'Usuario B',
        archetype: 'ux',
      })
      assertEquals(createdB.status, 201)
      userIdB = (await json<{ id: string }>(createdB)).id
      const cookieB = sessionCookie(createdB)

      // Garantiza permisos de admin aunque la BD tenga usuarios reales.
      await sql`UPDATE users SET role = 'admin' WHERE id = ${userA.id}`

      const init = await postJson(`/users/${userA.id}/metrics`, { rarityName: 'Inusual' }, cookieA)
      assertEquals(init.status, 200)
      const initial = await json<{
        expertise: number
        auraTech: number
        expertiseByArchetype: Record<string, number>
      }>(init)
      assertEquals(initial.expertise, 1)
      assertEquals(initial.auraTech, 1)
      assertEquals(initial.expertiseByArchetype.developer, 1)
      assertEquals(initial.expertiseByArchetype.ux, 0)

      const reward = await postJson(`/users/${userA.id}/metrics/rewards`, {
        action: 'contact_add',
        contactArchetype: 'ux',
        userArchetype: 'developer',
      }, cookieA)
      assertEquals(reward.status, 200)
      const afterReward = await json<{ expertise: number; auraTech: number }>(reward)
      assertEquals(afterReward.expertise, 1)
      assertEquals(afterReward.auraTech, 6)

      const contact = await postJson(`/users/${userA.id}/contacts`, {
        userId: userIdB,
        origin: 'contact',
      }, cookieA)
      assertEquals(contact.status, 204)

      const duplicateContact = await postJson(`/users/${userA.id}/contacts`, {
        userId: userIdB,
        origin: 'contact',
      }, cookieA)
      assertEquals(duplicateContact.status, 409)

      const battleId = crypto.randomUUID()
      const battle = await postJson(`/users/${userA.id}/battles`, {
        id: battleId,
        opponentId: userIdB,
        opponentName: 'Usuario B',
        opponentArchetype: 'ux',
        rounds: [
          { questionId: 'dev-01', questionArchetype: 'developer', playerCorrect: true, playerTimeMs: 1200, opponentCorrect: true, opponentTimeMs: 1500, winner: 'player' },
          { questionId: 'dev-02', questionArchetype: 'developer', playerCorrect: true, playerTimeMs: 2300, opponentCorrect: false, opponentTimeMs: 4000, winner: 'player' },
          { questionId: 'ux-01', questionArchetype: 'ux', playerCorrect: false, playerTimeMs: 5000, opponentCorrect: true, opponentTimeMs: 3200, winner: 'opponent' },
        ],
        outcome: 'win',
        timestamp: new Date().toISOString(),
      }, cookieA)
      assertEquals(battle.status, 204)
      const battleTimes = await sql`
        SELECT player_total_time_ms, player_round_count FROM battles WHERE id = ${battleId}
      ` as { player_total_time_ms: number; player_round_count: number }[]
      assertEquals(battleTimes[0]?.player_total_time_ms, 8500)
      assertEquals(battleTimes[0]?.player_round_count, 3)

      const duplicateBattle = await postJson(`/users/${userA.id}/battles`, {
        id: crypto.randomUUID(),
        opponentId: userIdB,
        opponentName: 'Usuario B',
        opponentArchetype: 'ux',
        rounds: [],
        outcome: 'win',
      }, cookieA)
      assertEquals(duplicateBattle.status, 409)

      const checkin = await postJson(`/users/${userA.id}/checkins`, {
        talkId: 'test-talk',
        title: 'Charla de prueba',
        speaker: 'Tester',
      }, cookieA)
      assertEquals(checkin.status, 204)

      const duplicateCheckin = await postJson(`/users/${userA.id}/checkins`, {
        talkId: 'test-talk',
        title: 'Charla de prueba',
        speaker: 'Tester',
      }, cookieA)
      assertEquals(duplicateCheckin.status, 409)

      const unlocked = await request(
        `/users/${userA.id}/achievements/check`,
        { method: 'POST' },
        cookieA,
      )
      assertEquals(unlocked.status, 200)
      const unlockedIds = (await json<{ id: string }[]>(unlocked)).map((item) => item.id)
      assert(unlockedIds.includes('first-contact'))

      const achievementReward = await postJson(`/users/${userA.id}/metrics/rewards`, {
        action: 'achievement',
      }, cookieA)
      assertEquals(achievementReward.status, 200)

      const missions = await request(
        `/users/${userA.id}/missions/check`,
        { method: 'POST' },
        cookieA,
      )
      assertEquals(missions.status, 200)
      const missionResult = await json<{
        completed: { id: string }[]
        metrics: { expertise: number; auraTech: number; expertiseByArchetype: Record<string, number> }
        grantedObjectIds: string[]
      }>(missions)
      const completedIds = missionResult.completed.map((mission) => mission.id)
      for (
        const id of [
          'mission-first-contact',
          'mission-first-battle',
          'mission-first-talk',
          'mission-achiever-1',
        ]
      ) {
        assert(completedIds.includes(id), `Debe completarse ${id}`)
      }
      assertEquals(missionResult.metrics.expertise, 3)
      assertEquals(missionResult.metrics.expertiseByArchetype.developer, 3)
      assertEquals(missionResult.metrics.auraTech, 19)

      const ranking = await request(`/rankings?category=aura&userId=${userA.id}`)
      assertEquals(ranking.status, 200)
      const rankingBody = await json<{ currentUser: { score: number } | null }>(ranking)
      assertEquals(rankingBody.currentUser?.score, 19)

      // P1: acierto de pregunta acredita +1 al arquetipo de la pregunta (ux);
      // la victoria de combate solo suma +5 Aura Tech.
      const questionReward = await postJson(`/users/${userA.id}/metrics/rewards`, {
        action: 'question_correct',
        expertiseArchetype: 'ux',
      }, cookieA)
      assertEquals(questionReward.status, 200)
      const afterQuestion = await json<{
        expertise: number
        auraTech: number
        expertiseByArchetype: Record<string, number>
      }>(questionReward)
      assertEquals(afterQuestion.expertise, 4)
      assertEquals(afterQuestion.expertiseByArchetype.ux, 1)
      assertEquals(afterQuestion.expertiseByArchetype.developer, 3)
      assertEquals(afterQuestion.auraTech, 19)

      const battleReward = await postJson(`/users/${userA.id}/metrics/rewards`, {
        action: 'battle_win',
      }, cookieA)
      assertEquals(battleReward.status, 200)
      const afterBattle = await json<{ expertise: number; auraTech: number }>(battleReward)
      assertEquals(afterBattle.expertise, 4)
      assertEquals(afterBattle.auraTech, 24)

      const archetypeRanking = await request(`/rankings?category=expertise_ux&userId=${userA.id}`)
      assertEquals(archetypeRanking.status, 200)
      const archetypeBody = await json<{
        entries: { level: number }[]
        currentUser: { score: number; level: number } | null
      }>(archetypeRanking)
      assertEquals(archetypeBody.currentUser?.score, 1)
      assert((archetypeBody.entries[0]?.level ?? 0) >= 1)

      const publicProfile = await request(`/users/${userA.id}`)
      assertEquals(publicProfile.status, 200)
      const profileBody = await json<{ level?: number }>(publicProfile)
      assert((profileBody.level ?? 0) >= 1)

      const flags = await request('/feature-flags')
      assertEquals(flags.status, 200)
      assertEquals(await json<Record<string, boolean>>(flags), {
        inventory: false,
        missions: false,
        resultsMonsters: true,
        resultsRankingsExpertise: true,
        resultsRankingsExpertiseDeveloper: true,
        resultsRankingsExpertiseUx: true,
        resultsRankingsExpertiseDevops: true,
        resultsRankingsExpertiseQa: true,
        resultsRankingsExpertiseProduct: true,
        resultsRankingsExpertiseManagement: true,
        resultsRankingsExpertiseIa: true,
        resultsRankingsExpertiseMulticlass: true,
        resultsRankingsWins: true,
        resultsRankingsAura: true,
        resultsQr: true,
        syncBattles: false,
      })

      const updatedFlags = await request('/feature-flags/inventory', {
        method: 'PATCH',
        body: JSON.stringify({ enabled: true }),
      }, cookieA)
      assertEquals(updatedFlags.status, 200)
      assertEquals((await json<Record<string, boolean>>(updatedFlags)).inventory, true)

      const settings = await request('/settings')
      assertEquals(settings.status, 200)
      const initialSettings = await json<{ pageSize: number }>(settings)
      assert(Number.isInteger(initialSettings.pageSize) && initialSettings.pageSize >= 1)

      const forbiddenSettings = await request('/settings', {
        method: 'PATCH',
        body: JSON.stringify({ pageSize: 15 }),
      }, cookieB)
      assertEquals(forbiddenSettings.status, 401)

      const updatedSettings = await request('/settings', {
        method: 'PATCH',
        body: JSON.stringify({ pageSize: 15 }),
      }, cookieA)
      assertEquals(updatedSettings.status, 200)
      assertEquals((await json<{ pageSize: number }>(updatedSettings)).pageSize, 15)

      const invalidSettings = await request('/settings', {
        method: 'PATCH',
        body: JSON.stringify({ pageSize: 0 }),
      }, cookieA)
      assertEquals(invalidSettings.status, 400)

      const restoredSettings = await request('/settings', {
        method: 'PATCH',
        body: JSON.stringify({ pageSize: initialSettings.pageSize }),
      }, cookieA)
      assertEquals(restoredSettings.status, 200)
      assertEquals(
        (await json<{ pageSize: number }>(restoredSettings)).pageSize,
        initialSettings.pageSize,
      )

      const definitions = await request('/achievements/definitions')
      assertEquals(definitions.status, 200)
      assert((await json<unknown[]>(definitions)).length >= 12)

      const custom = await postJson('/achievements/definitions', {
        name: 'Logro de prueba',
        description: '',
        icon: '🧪',
        hidden: false,
        isActive: true,
        conditionType: 'contacts',
        conditionTarget: 1,
      }, cookieA)
      assertEquals(custom.status, 201)
      const customId = (await json<{ id: string }>(custom)).id

      const deleted = await request(`/achievements/definitions/${customId}`, {
        method: 'DELETE',
      }, cookieA)
      assertEquals(deleted.status, 204)

      const createdQr = await postJson('/admin/qrs', {
        type: 'talk',
        label: 'Charla de prueba',
        referenceId: 'test-talk',
        speaker: 'Tester',
      }, cookieA)
      assertEquals(createdQr.status, 201)
      const qr = await json<{
        id: string
        payload: { type: string; talkId: string; title: string; speaker: string }
        content: string
      }>(createdQr)
      assertEquals(qr.payload.type, 'talk')
      assertEquals(qr.payload.talkId, 'test-talk')
      assert(qr.content.length > 0)

      const resolved = await postJson('/qr/resolve', { content: qr.content }, cookieA)
      assertEquals(resolved.status, 200)
      const resolution = await json<{ payload: unknown; signed: boolean }>(resolved)
      assertEquals(resolution.signed, true)
      assertEquals(resolution.payload, qr.payload)

      const envelope = JSON.parse(atob(qr.content)) as { payload: { title: string } }
      envelope.payload.title = 'Charla falsificada'
      const tampered = btoa(JSON.stringify(envelope))
      const badResolve = await postJson('/qr/resolve', { content: tampered }, cookieA)
      assertEquals(badResolve.status, 400)

      const garbage = btoa('esto no es json')
      assertEquals((await postJson('/qr/resolve', { content: garbage }, cookieA)).status, 400)

      const personContent = btoa(JSON.stringify({
        type: 'person',
        userId: userA.id,
        name: 'Nombre viejo',
        email: 'viejo@example.com',
        archetype: 'qa',
      }))
      const personResolved = await postJson('/qr/resolve', { content: personContent }, cookieA)
      assertEquals(personResolved.status, 200)
      const person = await json<{ payload: { name: string }; signed: boolean }>(personResolved)
      assertEquals(person.signed, false)
      assertEquals(person.payload.name, 'Usuario A')

      const unknownPerson = btoa(JSON.stringify({
        type: 'person',
        userId: crypto.randomUUID(),
        name: 'Fantasma',
        email: 'fantasma@example.com',
        archetype: 'qa',
      }))
      assertEquals(
        (await postJson('/qr/resolve', { content: unknownPerson }, cookieA)).status,
        404,
      )

      assertEquals((await postJson('/qr/resolve', { content: qr.content })).status, 401)

      const qrList = await request('/admin/qrs', {}, cookieA)
      assertEquals(qrList.status, 200)
      assert((await json<{ id: string }[]>(qrList)).some((item) => item.id === qr.id))

      const deletedQr = await request(`/admin/qrs/${qr.id}`, { method: 'DELETE' }, cookieA)
      assertEquals(deletedQr.status, 204)

      const objects = await request('/objects')
      assertEquals(objects.status, 200)
      assert((await json<unknown[]>(objects)).length >= 16)

      const talks = await request('/talks')
      assertEquals(talks.status, 200)
      assert((await json<unknown[]>(talks)).length >= 10)

      const dashboard = await request('/dashboard/public')
      assertEquals(dashboard.status, 200)
      const dashboardBody = await json<{
        stats: { totalUsers: number }
        rankings: Record<string, unknown[]>
      }>(dashboard)
      assert(dashboardBody.stats.totalUsers >= 2)
      assertEquals(Object.keys(dashboardBody.rankings).sort(), [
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

      const adminDashboard = await request('/dashboard/admin', {}, cookieA)
      assertEquals(adminDashboard.status, 200)

      const users = await request('/users', {}, cookieA)
      assertEquals(users.status, 200)
      assert((await json<{ id: string }[]>(users)).some((user) => user.id === userIdB))
    } finally {
      await sql`UPDATE feature_flags SET enabled = false WHERE key = 'inventory'`
      await sql`
        DELETE FROM users
        WHERE email = ${emailA} OR email = ${emailB}
      `
    }
  },
})

Deno.test({
  name: 'contactos espejados: el receptor recibe contacto mirror y recompensa una sola vez',
  ignore: !hasDatabase,
  async fn() {
    const suffix = crypto.randomUUID()
    const emailC = `mirror-c-${suffix}@example.com`
    const emailD = `mirror-d-${suffix}@example.com`
    const emailE = `mirror-e-${suffix}@example.com`
    const emailF = `mirror-f-${suffix}@example.com`
    const sql = db()

    try {
      const register = async (email: string, name: string, archetype: string) => {
        const response = await postJson('/auth/register', {
          email,
          password: 'secreto123',
          name,
          archetype,
        })
        assertEquals(response.status, 201)
        return { id: (await json<{ id: string }>(response)).id, cookie: sessionCookie(response) }
      }

      const c = await register(emailC, 'Usuario C', 'developer')
      const d = await register(emailD, 'Usuario D', 'ux')
      const e = await register(emailE, 'Usuario E', 'qa')
      const f = await register(emailF, 'Usuario F', 'product')

      for (const person of [c, d, e, f]) {
        const init = await postJson(`/users/${person.id}/metrics`, { rarityName: 'Inusual' }, person.cookie)
        assertEquals(init.status, 200)
      }

      // Caso 1: C (developer) añade a D (ux) → D ve a C como mirror y cobra +2/+3.
      assertEquals(
        (await postJson(`/users/${c.id}/contacts`, { userId: d.id, origin: 'contact' }, c.cookie)).status,
        204,
      )

      const contactsD = await request(`/users/${d.id}/contacts`, {}, d.cookie)
      assertEquals(contactsD.status, 200)
      const listD = await json<{ userId: string; origin?: string }[]>(contactsD)
      const mirrored = listD.find((contact) => contact.userId === c.id)
      assert(mirrored, 'D debe tener a C como contacto espejado')
      assertEquals(mirrored.origin, 'mirror')

      const metricsAfter = await json<{ expertise: number; auraTech: number; history: { action: string }[] }>(
        await request(`/users/${d.id}/metrics`, {}, d.cookie),
      )
      assertEquals(metricsAfter.expertise, 1)
      assertEquals(metricsAfter.auraTech, 6)
      assert(metricsAfter.history.some((entry) => entry.action === 'contact_add'))

      // Repetir el POST de C falla y no duplica ni vuelve a pagar.
      assertEquals(
        (await postJson(`/users/${c.id}/contacts`, { userId: d.id, origin: 'contact' }, c.cookie)).status,
        409,
      )
      const metricsRepeat = await json<{ expertise: number; auraTech: number }>(
        await request(`/users/${d.id}/metrics`, {}, d.cookie),
      )
      assertEquals(metricsRepeat.expertise, 1)
      assertEquals(metricsRepeat.auraTech, 6)

      // Caso 2: F ya tenía a E de antes (fila previa directa en BD, sin espejo) →
      // cuando E añade a F no hay espejo nuevo ni recompensa para F.
      await sql`
        INSERT INTO contacts (user_id, contact_user_id, origin)
        VALUES (${f.id}, ${e.id}, 'contact')
      `
      const metricsFBefore = await json<{ expertise: number; auraTech: number }>(
        await request(`/users/${f.id}/metrics`, {}, f.cookie),
      )
      assertEquals(
        (await postJson(`/users/${e.id}/contacts`, { userId: f.id, origin: 'contact' }, e.cookie)).status,
        204,
      )
      const metricsFAfter = await json<{ expertise: number; auraTech: number }>(
        await request(`/users/${f.id}/metrics`, {}, f.cookie),
      )
      assertEquals(metricsFAfter, metricsFBefore)
      const listF = await json<{ userId: string; origin?: string }[]>(
        await request(`/users/${f.id}/contacts`, {}, f.cookie),
      )
      assertEquals(listF.filter((contact) => contact.userId === e.id).length, 1)
      assertEquals(listF.find((contact) => contact.userId === e.id)?.origin, 'contact')
    } finally {
      await sql`
        DELETE FROM users
        WHERE email IN (${emailC}, ${emailD}, ${emailE}, ${emailF})
      `
    }
  },
})
