import { assertEquals, assertThrows } from '@std/assert'
import { AppError } from '../errors.ts'
import { normalizeEmail, validateLogin, validateRegister } from './validation.ts'

Deno.test('validateRegister normaliza el email y recorta el nombre', () => {
  const input = validateRegister({
    email: '  Ada@Example.COM ',
    password: 'secreto123',
    name: '  Ada Lovelace  ',
    archetype: 'developer',
  })

  assertEquals(input.email, 'ada@example.com')
  assertEquals(input.name, 'Ada Lovelace')
  assertEquals(input.archetype, 'developer')
})

Deno.test('validateRegister rechaza email inválido', () => {
  assertThrows(
    () =>
      validateRegister({
        email: 'no-es-un-email',
        password: 'secreto123',
        name: 'Ada',
        archetype: 'developer',
      }),
    AppError,
    'Email inválido',
  )
})

Deno.test('validateRegister exige contraseña de 6 caracteres', () => {
  assertThrows(
    () =>
      validateRegister({
        email: 'ada@example.com',
        password: '12345',
        name: 'Ada',
        archetype: 'developer',
      }),
    AppError,
    'al menos 6 caracteres',
  )
})

Deno.test('validateRegister rechaza arquetipos desconocidos', () => {
  assertThrows(
    () =>
      validateRegister({
        email: 'ada@example.com',
        password: 'secreto123',
        name: 'Ada',
        archetype: 'astronauta',
      }),
    AppError,
    'Arquetipo inválido',
  )
})

Deno.test('validateRegister rechaza cuerpos no-objeto', () => {
  assertThrows(() => validateRegister(null), AppError, 'Cuerpo')
  assertThrows(() => validateRegister('texto'), AppError, 'Cuerpo')
})

Deno.test('validateLogin normaliza el email y exige contraseña', () => {
  const input = validateLogin({ email: 'ADA@example.com', password: 'x' })
  assertEquals(input.email, 'ada@example.com')

  assertThrows(
    () => validateLogin({ email: 'ada@example.com', password: '' }),
    AppError,
    'contraseña',
  )
})

Deno.test('normalizeEmail recorta y pasa a minúsculas', () => {
  assertEquals(normalizeEmail('  MiXeD@Example.COM '), 'mixed@example.com')
})
