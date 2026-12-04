import { Hono } from 'hono'
import { db } from '../db.ts'
import { env } from '../env.ts'
import { badRequest, notFound } from '../errors.ts'
import { isUuid } from '../lib/authz.ts'
import { asRecord, readJson, requireString } from '../lib/http.ts'
import { requireUser } from '../lib/session.ts'
import { verifyQrContent } from '../lib/qr-sign.ts'

interface PersonRow {
  id: string
  email: string
  name: string
  archetype: string
}

export const qrRoutes = new Hono()

/**
 * Punto de verificación del contenido escaneado: valida formato y firma HMAC
 * (v2) y, para QR de persona v1, comprueba que el usuario existe y devuelve sus
 * datos frescos en lugar de los codificados en el QR.
 */
qrRoutes.post('/resolve', async (c) => {
  await requireUser(c)

  const body = asRecord(await readJson(c))
  const content = requireString(body.content, 'content', { max: 4096 })

  const verification = await verifyQrContent(content, env.qrSecret)
  if (!verification.ok) {
    if (verification.reason === 'signature') throw badRequest('Firma del QR no válida')
    throw badRequest('QR no reconocido')
  }

  if (verification.signed) {
    return c.json({ payload: verification.payload, signed: true })
  }

  const payload = verification.payload
  if (payload.type === 'person') {
    const userId = typeof payload.userId === 'string' ? payload.userId : ''
    if (!isUuid(userId)) throw badRequest('QR no reconocido')

    const sql = db()
    const rows = await sql`
      SELECT id, email, name, archetype
      FROM users
      WHERE id = ${userId}
    ` as PersonRow[]

    if (rows.length === 0) throw notFound('El usuario del QR no existe')
    const user = rows[0]
    return c.json({
      payload: {
        type: 'person',
        userId: user.id,
        name: user.name,
        email: user.email,
        archetype: user.archetype,
      },
      signed: false,
    })
  }

  return c.json({ payload, signed: false })
})
