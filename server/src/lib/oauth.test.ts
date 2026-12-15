import { env } from '../env.ts'
import { createOAuthState, isOAuthProvider, sanitizeReturnTo, verifyOAuthState } from './oauth.ts'

Deno.test('oauth: provider validation', () => {
  if (!isOAuthProvider('linkedin')) throw new Error('linkedin debería ser válido')
  if (isOAuthProvider('google')) throw new Error('google no debería ser válido')
  if (isOAuthProvider('github')) throw new Error('github no debería ser válido')
})

Deno.test('oauth: env getters do not throw when unset', () => {
  const _l = env.linkedinClientSecret
  void _l
})

Deno.test('oauth: state roundtrip and tamper detection', async () => {
  Deno.env.set('QR_SECRET', Deno.env.get('QR_SECRET') ?? 'test-secret')
  const state = await createOAuthState('linkedin', env.publicAppUrl)
  const payload = await verifyOAuthState(state, 'linkedin')
  if (payload.p !== 'linkedin') throw new Error('provider mismatch')
  if (!payload.r.startsWith('http')) throw new Error('returnTo inválido')

  let threw = false
  try {
    await verifyOAuthState(state + 'x', 'linkedin')
  } catch {
    threw = true
  }
  if (!threw) throw new Error('estado manipulado debería fallar')
})

Deno.test('oauth: sanitizeReturnTo falls back to publicAppUrl', () => {
  const safe = sanitizeReturnTo('https://evil.example.com/phish')
  if (safe !== env.publicAppUrl) throw new Error('debería usar publicAppUrl')
})
