/**
 * Resetea TODOS los usuarios a estado "nuevo": conserva cuentas y roles,
 * pone a 0 mǸtricas (8 arquetipos + aura), historial, contactos, combates,
 * logros, inventario, misiones, check-ins y sesiones. Idempotente.
 * Uso: deno task reset-all-users --yes
 */
import { db } from '../src/db.ts'

const confirmed = Deno.args.includes('--yes')
if (!confirmed) {
  console.log('Esto resetea TODOS los usuarios a estado inicial (conserva cuentas y roles).')
  console.log('Ejecuta con --yes para confirmar.')
  Deno.exit(1)
}

const sql = db()

const counts = await sql`
  SELECT
    (SELECT count(*)::int FROM users) AS users,
    (SELECT count(*)::int FROM metrics_history) AS history,
    (SELECT count(*)::int FROM contacts) AS contacts,
    (SELECT count(*)::int FROM battles) AS battles,
    (SELECT count(*)::int FROM battle_rooms) AS battle_rooms,
    (SELECT count(*)::int FROM user_achievements) AS achievements,
    (SELECT count(*)::int FROM user_inventory) AS inventory,
    (SELECT count(*)::int FROM user_missions) AS missions,
    (SELECT count(*)::int FROM checkins) AS checkins,
    (SELECT count(*)::int FROM sessions) AS sessions
` as Record<string, number>[]

console.log('Antes:', counts[0])

await sql`DELETE FROM metrics_history`
await sql`DELETE FROM contacts`
await sql`DELETE FROM battles`
await sql`DELETE FROM battle_rooms`
await sql`DELETE FROM user_achievements`
await sql`DELETE FROM user_inventory`
await sql`DELETE FROM user_missions`
await sql`DELETE FROM checkins`
await sql`DELETE FROM sessions`

await sql`
  INSERT INTO user_metrics (
    user_id,
    expertise_developer, expertise_ux, expertise_devops, expertise_qa,
    expertise_product, expertise_management, expertise_ia, expertise_multiclass,
    aura_tech, updated_at
  )
  SELECT
    id, 0, 0, 0, 0, 0, 0, 0, 0, 0, now()
  FROM users
  ON CONFLICT (user_id) DO UPDATE SET
    expertise_developer = 0, expertise_ux = 0, expertise_devops = 0, expertise_qa = 0,
    expertise_product = 0, expertise_management = 0, expertise_ia = 0, expertise_multiclass = 0,
    aura_tech = 0, updated_at = now()
`

const after = await sql`
  SELECT
    (SELECT count(*)::int FROM users) AS users,
    (SELECT count(*)::int FROM metrics_history) AS history,
    (SELECT count(*)::int FROM contacts) AS contacts,
    (SELECT count(*)::int FROM battles) AS battles,
    (SELECT count(*)::int FROM battle_rooms) AS battle_rooms,
    (SELECT count(*)::int FROM user_achievements) AS achievements,
    (SELECT count(*)::int FROM user_inventory) AS inventory,
    (SELECT count(*)::int FROM user_missions) AS missions,
    (SELECT count(*)::int FROM checkins) AS checkins,
    (SELECT count(*)::int FROM sessions) AS sessions,
    (SELECT COALESCE(sum(expertise), 0)::int FROM user_metrics) AS expertise,
    (SELECT COALESCE(sum(aura_tech), 0)::int FROM user_metrics) AS aura_tech
` as Record<string, number>[]

console.log('DespuǸs:', after[0])
