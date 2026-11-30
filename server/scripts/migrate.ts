import { neon } from '@neondatabase/serverless'
import { env } from '../src/env.ts'

const sql = neon(env.databaseUrl)
const migrationsDir = new URL('../migrations/', import.meta.url)

/**
 * El driver HTTP de Neon envía una sola sentencia por petición, así que las
 * migraciones se dividen por `;`. Las migraciones propias no usan `;` dentro
 * de literales ni bloques `$$ ... $$`.
 */
function splitStatements(source: string): string[] {
  return source
    .split('\n')
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n')
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0)
}

await sql`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )
`

const appliedRows = await sql`SELECT version FROM schema_migrations` as { version: string }[]
const applied = new Set(appliedRows.map((row) => row.version))

const files: string[] = []
for await (const entry of Deno.readDir(migrationsDir)) {
  if (entry.isFile && entry.name.endsWith('.sql')) files.push(entry.name)
}
files.sort()

let appliedCount = 0

for (const file of files) {
  if (applied.has(file)) continue

  const source = await Deno.readTextFile(new URL(file, migrationsDir))
  const statements = splitStatements(source)
  if (statements.length === 0) continue

  console.log(`→ ${file} (${statements.length} sentencias)`)

  const queries = statements.map((statement) => sql.query(statement))
  queries.push(
    sql.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]),
  )
  await sql.transaction(queries)

  appliedCount++
}

console.log(
  appliedCount === 0 ? 'Base de datos al día.' : `${appliedCount} migración(es) aplicada(s).`,
)
