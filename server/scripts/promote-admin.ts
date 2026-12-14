/**
 * Promociona a administrador un usuario ya registrado, por email, en la BD
 * apuntada por DATABASE_URL. Idempotente: si ya es admin, no hace nada.
 * Uso: deno task promote-admin <email>
 */
import { db } from '../src/db.ts'

const email = Deno.args[0]?.trim().toLowerCase()
if (!email || !email.includes('@')) {
  console.log('Uso: deno task promote-admin <email>')
  Deno.exit(1)
}

const sql = db()
const found = await sql`
  SELECT id, email, name, role FROM users WHERE email = ${email}
` as { id: string; email: string; name: string; role: string }[]

const user = found[0]
if (!user) {
  console.log(`No hay ningún usuario registrado con email ${email}.`)
  console.log('Debe registrarse primero en la app; después vuelve a ejecutar este script.')
  Deno.exit(1)
}

if (user.role === 'admin') {
  console.log(`${user.email} (${user.name}) ya es administrador. Nada que cambiar.`)
  Deno.exit(0)
}

const updated = await sql`
  UPDATE users SET role = 'admin', updated_at = now()
  WHERE id = ${user.id}
  RETURNING id, email, name, role
` as { id: string; email: string; name: string; role: string }[]

const row = updated[0]
console.log(`OK: ${row?.email} (${row?.name}) ahora tiene rol "${row?.role}".`)
