import { describe, expect, it } from 'vitest'
import {
  createReferenceFake,
  ReferenceCheckError,
  ReferenceFakeUnsupportedError,
  ReferenceUniqueError,
} from './referenceFake.js'
import { UnknownWhereKeyError } from './whereKeys.js'

// The fake must refuse what Postgres refuses (migration
// 20261215000000_add_reference_models). The same rules were run against the
// local E2E database by hand (PR N1b) and are in verify-migration.ts
// (`assertReferenceModels`).

const link = (over: Record<string, unknown> = {}) => ({
  householdId: 'hh-1',
  nutrientKey: 'vitamin-c',
  effectKey: 'inflammation',
  direction: 'lowers',
  ...over,
})

describe('referenceFake: NutrientEffect', () => {
  it('refuses a link with no nutrient end, or with two', async () => {
    const fake = createReferenceFake()
    await expect(
      fake.client.nutrientEffect.create({ data: link({ nutrientKey: undefined }) }),
    ).rejects.toBeInstanceOf(ReferenceCheckError)
    await expect(
      fake.client.nutrientEffect.create({ data: link({ nutrientId: 'nut-1' }) }),
    ).rejects.toThrow('NutrientEffect_one_nutrient')
    await expect(
      fake.client.nutrientEffect.create({ data: link({ effectId: 'eff-1' }) }),
    ).rejects.toThrow('NutrientEffect_one_effect')
    expect(fake.state.nutrientEffects.rows).toEqual([])
  })

  it('refuses a second link for the same nutrient and effect, in every end shape (P2002)', async () => {
    const fake = createReferenceFake()
    const shapes = [
      { nutrientKey: 'vitamin-c', effectKey: 'inflammation' },
      { nutrientKey: 'vitamin-c', effectKey: undefined, effectId: 'eff-1' },
      { nutrientKey: undefined, nutrientId: 'nut-1', effectKey: 'inflammation' },
      { nutrientKey: undefined, nutrientId: 'nut-1', effectKey: undefined, effectId: 'eff-1' },
    ]
    for (const shape of shapes) await fake.client.nutrientEffect.create({ data: link(shape) })
    for (const shape of shapes) {
      await expect(
        fake.client.nutrientEffect.create({ data: link({ ...shape, direction: 'raises' }) }),
      ).rejects.toBeInstanceOf(ReferenceUniqueError)
    }
    // Another household may have the same link
    await fake.client.nutrientEffect.create({ data: link({ householdId: 'hh-2' }) })
    expect(fake.state.nutrientEffects.rows).toHaveLength(5)
  })

  it('cascades from a household, an own nutrient and an own effect', async () => {
    const fake = createReferenceFake()
    await fake.client.nutrientEffect.create({ data: link({ id: 'a' }) })
    await fake.client.nutrientEffect.create({ data: link({ id: 'b', nutrientKey: undefined, nutrientId: 'nut-1' }) })
    await fake.client.nutrientEffect.create({ data: link({ id: 'c', effectKey: undefined, effectId: 'eff-1' }) })
    await fake.client.nutrientEffect.create({ data: link({ id: 'd', householdId: 'hh-2' }) })
    fake.forgetNutrients(['nut-1'])
    expect(fake.state.nutrientEffects.rows.map((r) => r.id)).toEqual(['a', 'c', 'd'])
    fake.forgetEffects(['eff-1'])
    expect(fake.state.nutrientEffects.rows.map((r) => r.id)).toEqual(['a', 'd'])
    fake.forgetHouseholds(['hh-1'])
    expect(fake.state.nutrientEffects.rows.map((r) => r.id)).toEqual(['d'])
  })
})

describe('referenceFake: ItemNutrient', () => {
  it('refuses a row with no nutrient or with both, and a second row for one item and nutrient', async () => {
    const fake = createReferenceFake()
    await expect(fake.client.itemNutrient.create({ data: { itemId: 'i1' } })).rejects.toThrow(
      'ItemNutrient_one_nutrient',
    )
    await expect(
      fake.client.itemNutrient.create({ data: { itemId: 'i1', nutrientKey: 'vitamin-c', nutrientId: 'n1' } }),
    ).rejects.toBeInstanceOf(ReferenceCheckError)
    await fake.client.itemNutrient.create({ data: { itemId: 'i1', nutrientKey: 'vitamin-c' } })
    await fake.client.itemNutrient.create({ data: { itemId: 'i1', nutrientId: 'n1' } })
    await expect(
      fake.client.itemNutrient.create({ data: { itemId: 'i1', nutrientKey: 'vitamin-c', level: 'high' } }),
    ).rejects.toBeInstanceOf(ReferenceUniqueError)
    await expect(
      fake.client.itemNutrient.create({ data: { itemId: 'i1', nutrientId: 'n1' } }),
    ).rejects.toBeInstanceOf(ReferenceUniqueError)
    // The same nutrient on another item is fine; a new row defaults to `contains`
    const row = await fake.client.itemNutrient.create({ data: { itemId: 'i2', nutrientKey: 'vitamin-c' } })
    expect(row.level).toBe('contains')
  })

  it('filters by the item household, cascades from an item and an own nutrient', async () => {
    const items = [
      { id: 'i1', householdId: 'hh-1' },
      { id: 'i2', householdId: 'hh-2' },
    ]
    const fake = createReferenceFake({ items: () => items })
    await fake.client.itemNutrient.create({ data: { id: 'a', itemId: 'i1', nutrientKey: 'vitamin-c' } })
    await fake.client.itemNutrient.create({ data: { id: 'b', itemId: 'i1', nutrientId: 'n1' } })
    await fake.client.itemNutrient.create({ data: { id: 'c', itemId: 'i2', nutrientKey: 'vitamin-c' } })
    const own = await fake.client.itemNutrient.findMany({ where: { item: { householdId: 'hh-1' } } })
    expect(own.map((r) => r.id)).toEqual(['a', 'b'])
    fake.forgetNutrients(['n1'])
    fake.forgetItems(['i2'])
    expect(fake.state.itemNutrients.rows.map((r) => r.id)).toEqual(['a'])
  })

  it('the item filter throws without the items option', async () => {
    const fake = createReferenceFake()
    await expect(
      fake.client.itemNutrient.findMany({ where: { item: { householdId: 'hh-1' } } }),
    ).rejects.toBeInstanceOf(ReferenceFakeUnsupportedError)
  })
})

describe('referenceFake: ReferenceOverride', () => {
  const version = (over: Record<string, unknown> = {}) => ({
    householdId: 'hh-1',
    kind: 'nutrient',
    key: 'vitamin-c',
    baseRev: 1,
    updatedById: 'user-1',
    ...over,
  })

  it('refuses a second version of one row in one household (P2002), not in another kind or household', async () => {
    const fake = createReferenceFake()
    await fake.client.referenceOverride.create({ data: version() })
    await expect(fake.client.referenceOverride.create({ data: version() })).rejects.toBeInstanceOf(
      ReferenceUniqueError,
    )
    await fake.client.referenceOverride.create({ data: version({ kind: 'effect' }) })
    await fake.client.referenceOverride.create({ data: version({ householdId: 'hh-2' }) })
    expect(fake.state.referenceOverrides.rows).toHaveLength(3)
  })

  it('needs baseRev, honours data.id and refuses a taken id', async () => {
    const fake = createReferenceFake()
    await expect(
      fake.client.referenceOverride.create({ data: version({ baseRev: undefined }) }),
    ).rejects.toThrow('baseRev')
    await fake.client.referenceOverride.create({ data: version({ id: 'ro-1' }) })
    expect(fake.state.referenceOverrides.rows[0]?.id).toBe('ro-1')
    await expect(
      fake.client.referenceOverride.create({ data: version({ id: 'ro-1', key: 'iron' }) }),
    ).rejects.toBeInstanceOf(ReferenceUniqueError)
  })

  it('applies select, returns copies, and refuses an unknown where key', async () => {
    const fake = createReferenceFake()
    await fake.client.referenceOverride.create({ data: version({ data: { names: { en: 'C' } } }) })
    const [picked] = await fake.client.referenceOverride.findMany({
      where: { householdId: 'hh-1' },
      select: { key: true, baseRev: true },
    })
    expect(picked).toEqual({ key: 'vitamin-c', baseRev: 1 })
    const [whole] = await fake.client.referenceOverride.findMany({ where: { householdId: 'hh-1' } })
    ;(whole?.data as { names: { en: string } }).names.en = 'changed'
    expect(fake.state.referenceOverrides.rows[0]?.data).toEqual({ names: { en: 'C' } })
    await expect(
      fake.client.referenceOverride.findMany({ where: { userId: 'user-1' } }),
    ).rejects.toBeInstanceOf(UnknownWhereKeyError)
    await expect(
      fake.client.referenceOverride.findMany({ where: {}, orderBy: { key: 'asc' } } as never),
    ).rejects.toBeInstanceOf(ReferenceFakeUnsupportedError)
  })
})

describe('referenceFake: upsert and updateMany (plan PR N1c-1)', () => {
  const version = (over: Record<string, unknown> = {}) => ({
    householdId: 'hh-1',
    kind: 'nutrient',
    key: 'vitamin-c',
    baseRev: 1,
    updatedById: 'user-1',
    ...over,
  })
  const byKey = { householdId_kind_key: { householdId: 'hh-1', kind: 'nutrient', key: 'vitamin-c' } }

  it('upsert creates once, then applies only `update` to the row it found', async () => {
    const fake = createReferenceFake()
    const c = fake.client.referenceOverride
    await c.upsert({ where: byKey, create: version({ data: { a: 1 } }), update: { data: { a: 2 } } })
    expect(fake.state.referenceOverrides.rows).toHaveLength(1)
    expect(fake.state.referenceOverrides.rows[0]?.data).toEqual({ a: 1 })
    await c.upsert({
      where: byKey,
      create: version({ data: { a: 9 }, baseRev: 7 }),
      update: { data: { a: 2 }, baseRev: undefined },
    })
    // The found row got `update`, not `create`: baseRev stays 1.
    expect(fake.state.referenceOverrides.rows).toHaveLength(1)
    expect(fake.state.referenceOverrides.rows[0]).toMatchObject({ data: { a: 2 }, baseRev: 1 })
  })

  it('upsert refuses a where that is not id or one whole compound key', async () => {
    const fake = createReferenceFake()
    const c = fake.client.referenceOverride
    await expect(
      c.upsert({ where: { householdId: 'hh-1' }, create: version(), update: {} }),
    ).rejects.toBeInstanceOf(ReferenceFakeUnsupportedError)
    await expect(
      c.upsert({
        where: { householdId_kind_key: { householdId: 'hh-1', kind: 'nutrient' } },
        create: version(),
        update: {},
      }),
    ).rejects.toBeInstanceOf(ReferenceFakeUnsupportedError)
    await expect(
      fake.client.itemNutrient.upsert({ where: { id: 'x' }, create: {}, update: {} } as never),
    ).rejects.toBeInstanceOf(ReferenceFakeUnsupportedError)
  })

  it('upsert finds an own link by the compound key of its end shape', async () => {
    const fake = createReferenceFake()
    const c = fake.client.nutrientEffect
    const where = {
      householdId_nutrientId_effectKey: { householdId: 'hh-1', nutrientId: 'nut-1', effectKey: 'inflammation' },
    }
    const create = { householdId: 'hh-1', nutrientId: 'nut-1', effectKey: 'inflammation', direction: 'raises' }
    await c.upsert({ where, create, update: { direction: 'lowers' } })
    await c.upsert({ where, create, update: { direction: 'lowers' } })
    expect(fake.state.nutrientEffects.rows).toHaveLength(1)
    expect(fake.state.nutrientEffects.rows[0]?.direction).toBe('lowers')
  })

  it('updateMany counts, runs the CHECKs and the unique keys, and sets updatedAt', async () => {
    const fake = createReferenceFake()
    const c = fake.client.nutrientEffect
    const old = new Date('2026-01-01T00:00:00.000Z')
    await c.create({ data: link({ id: 'ne-1', updatedAt: old }) })
    await c.create({ data: link({ id: 'ne-2', effectKey: 'blood-pressure' }) })
    expect(await c.updateMany({ where: { id: 'ne-1' }, data: { direction: 'raises' } })).toEqual({ count: 1 })
    expect(fake.state.nutrientEffects.rows[0]?.updatedAt.getTime()).toBeGreaterThan(old.getTime())
    await expect(
      c.updateMany({ where: { id: 'ne-2' }, data: { effectKey: 'inflammation' } }),
    ).rejects.toBeInstanceOf(ReferenceUniqueError)
    await expect(
      c.updateMany({ where: { id: 'ne-2' }, data: { effectId: 'eff-1' } }),
    ).rejects.toBeInstanceOf(ReferenceCheckError)
    expect(fake.state.nutrientEffects.rows[1]?.effectKey).toBe('blood-pressure')
    expect(await c.updateMany({ where: { id: 'none' }, data: { direction: 'raises' } })).toEqual({ count: 0 })
  })
})
