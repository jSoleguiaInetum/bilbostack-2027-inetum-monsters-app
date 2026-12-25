/**
 * Resetea un usuario a estado "nuevo": conserva cuenta y rol, borra mǸtricas,
 * historial, contactos, combates, logros, inventario, misiones, check-ins y
 * sesiones. Idempotente.
 * Uso: deno task reset-user <email> [--yes]
 */
import { db } from '../src/db.ts'

const email = Deno.args.find((arg) => arg.includes('@'))?.trim().toLowerCase()
const confirmed = Deno.args.includes('--yes')
if (!email) {
  console.log('Uso: deno task reset-user <email> --yes')
  Deno.exit(1)
}
if (!confirmed) {
  console.log(`Esto resetea a estado inicial al usuario ${email} (conserva cuenta y rol).`)
  console.log('Ejecuta con --yes para confirmar.')
  Deno.exit(1)
}

const sql = db()
const found = await sql`
  SELECT id, email, name, role FROM users WHERE email = ${email}
` as { id: string; email: string; name: string; role: string }[]

const user = found[0]
if (!user) {
  console.log(`No hay ningǧn usuario registrado con email ${email}.`)
  Deno.exit(1)
}

await sql`DELETE FROM metrics_history WHERE user_id = ${user.id}`
await sql`DELETE FROM contacts WHERE user_id = ${user.id} OR contact_user_id = ${user.id}`
await sql`DELETE FROM battles WHERE user_id = ${user.id} OR opponent_id = ${user.id}`
await sql`DELETE FROM battle_rooms WHERE challenger_id = ${user.id} OR opponent_id = ${user.id}`
await sql`DELETE FROM user_achievements WHERE user_id = ${user.id}`
await sql`DELETE FROM user_inventory WHERE user_id = ${user.id}`
await sql`DELETE FROM user_missions WHERE user_id = ${user.id}`
await sql`DELETE FROM checkins WHERE user_id = ${user.id}`
await sql`DELETE FROM sessions WHERE user_id = ${user.id}`
await sql`
  INSERT INTO user_metrics (
    user_id,
    expertise_developer, expertise_ux, expertise_devops, expertise_qa,
    expertise_product, expertise_management, expertise_ia, expertise_multiclass,
    aura_tech, updated_at
  )
  VALUES (${user.id}, 0, 0, 0, 0, 0, 0, 0, 0, 0, now())
  ON CONFLICT (user_id) DO UPDATE SET
    expertise_developer = 0, expertise_ux = 0, expertise_devops = 0, expertise_qa = 0,
    expertise_product = 0, expertise_management = 0, expertise_ia = 0, expertise_multiclass = 0,
    aura_tech = 0, updated_at = now()
`

console.log(`OK: ${user.email} (${user.name}, role=${user.role}) reseteado a estado inicial.`)
