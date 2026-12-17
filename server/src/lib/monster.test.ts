import { assert, assertEquals } from '@std/assert'
import {
  extractParams,
  generateMonsterParams,
  getAssetPaths,
  getEvolutionStage,
} from './monster.ts'

Deno.test('extractParams replica los rangos del generador del frontend', () => {
  const hash = 'a3f0' + // body: 0xa3f0 % 16 = 0 → 1
    'b274c1d2' + // posiciones 4..11 sin uso
    '0305' + // eyes 0x03 → 4, mouth 0x05 → 6
    '07' + // accessory 0x07 → 8
    '09' + // pattern 0x09 → 10
    '0b' + // aura 0x0b → 12
    '00' + // posiciones 22..23 sin uso
    '0001' + // rareza: 0x0001/0xFFFF ≈ 0 → Inusual
    '0'.repeat(36)

  const params = extractParams(hash)
  assertEquals(params.bodyShape, 1)
  assertEquals(params.eyesType, 4)
  assertEquals(params.mouthType, 6)
  assertEquals(params.accessory, 8)
  assertEquals(params.pattern, 10)
  assertEquals(params.auraEffect, 12)
  assertEquals(params.rarity.name, 'Inusual')
})

Deno.test('extractParams genera la identidad textual del monstruo', () => {
  const hash = 'a3f0' + 'b274c1d2' + '0305' + '07' + '09' + '0b' + '00' + '0001' + '0'.repeat(36)

  const params = extractParams(hash)
  assertEquals(params.monsterName, 'ByteDrake')
  assertEquals(params.species, 'Dragón Digital')
  assertEquals(params.epithet, 'con mal genio')
  assertEquals(params.fullSpecies, 'Dragón Digital con mal genio')
})

Deno.test('extractParams mapea el umbral de rareza', () => {
  const base = '0'.repeat(24)
  assertEquals(extractParams(`${base}ffff`).rarity.name, 'Legendario')
  assertEquals(extractParams(`${base}f000`).rarity.name, 'Épico')
  assertEquals(extractParams(`${base}d800`).rarity.name, 'Único')
  assertEquals(extractParams(`${base}d000`).rarity.name, 'Singular')
  assertEquals(extractParams(`${base}9999`).rarity.name, 'Inusual')
})

Deno.test('generateMonsterParams es determinista y respeta los rangos', async () => {
  for (const email of ['ada@example.com', 'Guardian@Example.COM ', 'test@example.com']) {
    const first = await generateMonsterParams(email)
    const second = await generateMonsterParams(email)
    assertEquals(first, second)

    for (const value of [
      first.bodyShape,
      first.eyesType,
      first.mouthType,
      first.accessory,
      first.pattern,
      first.auraEffect,
    ]) {
      assert(value >= 1 && value <= 16, `Valor fuera de rango: ${value}`)
    }
  }
})

Deno.test('getAssetPaths genera los nombres de asset con evolución', () => {
  const params = extractParams('0'.repeat(24) + '9999')
  const assets = getAssetPaths(params, 'developer', 2)

  assert(assets.body.includes('-evo-2.svg'))
  assert(assets.badge.endsWith('arch-developer.svg'))
  assert(assets.aura.startsWith('/monster-assets/aura-'))
  assertEquals(assets.pattern, `/monster-assets/pattern-${String(params.pattern).padStart(2, '0')}.svg`)

  const base = getAssetPaths(params, 'ux', 0)
  assert(!base.body.includes('-evo-'))
})

Deno.test('getEvolutionStage aplica los umbrales 0/20/60/120', () => {
  assertEquals(getEvolutionStage(0), { stage: 0, label: 'Base' })
  assertEquals(getEvolutionStage(19).stage, 0)
  assertEquals(getEvolutionStage(20), { stage: 1, label: 'Evolución I' })
  assertEquals(getEvolutionStage(59).stage, 1)
  assertEquals(getEvolutionStage(60), { stage: 2, label: 'Evolución II' })
  assertEquals(getEvolutionStage(119).stage, 2)
  assertEquals(getEvolutionStage(120), { stage: 3, label: 'Evolución III' })
  assertEquals(getEvolutionStage(9999).stage, 3)
})
