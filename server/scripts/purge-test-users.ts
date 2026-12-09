/**
 * Limpieza de usuarios de prueba (emails @example.com) de la BD apuntada por
 * DATABASE_URL. Útil antes del evento y tras deploys con datos sintéticos:
 * borra usuarios, y las FK (sesiones, métricas, contactos, etc.) en cascada.
 * Requiere confirmación por línea de comandos: `--yes`.
 */
import { db } from '../src/db.ts'

const confirmed = Deno.args.includes('--yes')
if (!confirmed) {
  console.log('Esto borra TODOS los usuarios con email LIKE %example.com.')
  console.log('Ejecuta con --yes para confirmar.')
  Deno.exit(1)
}

const sql = db()
const deleted = await sql`
  WITH removed AS (
    DELETE FROM users WHERE email LIKE '%@example.com' RETURNING id
  )
  SELECT count(*)::int AS count FROM removed
` as { count: number }[]

console.log(`Usuarios de prueba eliminados: ${deleted[0]?.count ?? 0}`)
