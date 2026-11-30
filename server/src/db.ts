import { neon, type NeonQueryFunction } from '@neondatabase/serverless'
import { env } from './env.ts'

type QueryFunction = NeonQueryFunction<false, false>

let client: QueryFunction | undefined

/**
 * Cliente de consultas one-shot sobre el driver HTTP de Neon.
 * Se crea en la primera consulta para no exigir DATABASE_URL al importar.
 */
export function db(): QueryFunction {
  client ??= neon(env.databaseUrl)
  return client
}

/** Tipa las filas de una consulta cuando se usa dentro de Promise.all. */
export async function queryRows<T>(query: PromiseLike<unknown>): Promise<T[]> {
  return await query as T[]
}
