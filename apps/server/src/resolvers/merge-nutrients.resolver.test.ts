import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { ReferenceWorld } from '../test/referenceWorld.js'

// `mergeNutrients` (catalog templates plan PR N1c-2, task N1c.4; design 10.7).
//
// ── THE FIXTURE ──
//
// MGR is hh_1 manager, MEM hh_1 member, STRANGER hh_2 owner.
//
// hh_1 own nutrients: `n_a` > `n_child`, `n_b`, `n_into`; own effect `eff_1`.
//
// | Item | Nutrient rows | After merging n_a, n_b into n_into |
// |---|---|---|
// | i1 | n_a | n_into |
// | i2 | n_a, n_into (high) | n_into (high): its own row is kept |
// | i3 | n_b (high, 5 mg) | n_into (high, 5 mg) |
// | i4 | n_a, n_b | ONE n_into row (n_a's, first in `fromIds`) |
//
// Own links: `ne_a` n_a -> inflammation (lowers), `ne_into` n_into ->
// inflammation (raises), `ne_b` n_b -> eff_1. `ne_into` wins over `ne_a`.
// hh_2: own nutrient `n_s`.

const hooks = vi.hoisted(() => ({ log: { calls: [] as string[], options: [] as unknown[] } }))

vi.mock('../lib/prisma.js', async () => {
  const { createReferenceWorld } = await import('../test/referenceWorld.js')
  const { countingTransaction } = await import('../test/countQueries.js')
  const r = createReferenceWorld()
  r.world.extend({ $transaction: countingTransaction(r.world.client.$transaction, hooks.log) })
  return { prisma: { ...r.world.client, $r: r } }
})

import { prisma } from '../lib/prisma.js'
import { clearQueryLog } from '../test/countQueries.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'

const r = (prisma as unknown as { $r: ReferenceWorld }).$r
const { world, reference } = r

const MGR = 'user_mgr'
const MEM = 'user_mem'
const STRANGER = 'user_s'
const T = new Date('2026-12-01T00:00:00.000Z')

const item = (id: string, householdId: string) => ({
  id,
  householdId,
  name: id,
  names: { en: id },
  createdAt: T,
  updatedAt: T,
  expirationMode: 'disabled',
  targetUnit: 'package',
  consumeAmount: 1,
})
const nutrient = (id: string, householdId: string, parentId: string | null = null) => ({
  id,
  householdId,
  names: { en: id },
  description: null,
  parentKey: null,
  parentId,
  standardIds: {},
  limits: {},
  links: [],
})

async function seed() {
  world.reset()
  r.resetReference()
  world.seedHouseholds({
    households: [householdRow('hh_1', MGR), householdRow('hh_2', STRANGER)],
    householdMembers: [
      householdMemberRow('hh_1', MGR, 'manager'),
      householdMemberRow('hh_1', MEM, 'member'),
      householdMemberRow('hh_2', STRANGER, 'owner'),
    ],
    locationMembers: [],
  })
  r.items.state.rows = ['i1', 'i2', 'i3', 'i4'].map((id) => item(id, 'hh_1')) as never
  r.nutrients.state.rows = [
    nutrient('n_a', 'hh_1'),
    nutrient('n_child', 'hh_1', 'n_a'),
    nutrient('n_b', 'hh_1'),
    nutrient('n_into', 'hh_1'),
    nutrient('n_s', 'hh_2'),
  ] as never
  r.effects.state.rows = [{ id: 'eff_1', householdId: 'hh_1', names: { en: 'Calm' }, description: null, links: [] }] as never
  const c = reference.client
  for (const [itemId, nutrientId, extra] of [
    ['i1', 'n_a', {}],
    ['i2', 'n_a', {}],
    ['i2', 'n_into', { level: 'high' }],
    ['i3', 'n_b', { level: 'high', amount: 5, unit: 'mg', basis: '100g' }],
    ['i4', 'n_a', {}],
    ['i4', 'n_b', {}],
  ] as const) {
    await c.itemNutrient.create({ data: { itemId, nutrientId, ...extra } })
  }
  await c.nutrientEffect.create({
    data: { id: 'ne_a', householdId: 'hh_1', nutrientId: 'n_a', effectKey: 'inflammation', direction: 'lowers' },
  })
  await c.nutrientEffect.create({
    data: { id: 'ne_into', householdId: 'hh_1', nutrientId: 'n_into', effectKey: 'inflammation', direction: 'raises' },
  })
  await c.nutrientEffect.create({
    data: { id: 'ne_b', householdId: 'hh_1', nutrientId: 'n_b', effectId: 'eff_1', direction: 'lowers' },
  })
}

const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown> = {}, userId = MGR) {
  const res = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

const errorOf = (res: { errors?: readonly { extensions?: Record<string, unknown> }[] }) => ({
  code: res.errors?.[0]?.extensions?.code,
  reason: res.errors?.[0]?.extensions?.reason,
})

const MERGE = `mutation M($from: [ID!]!, $into: ID!) {
  mergeNutrients(fromIds: $from, intoRef: $into) { nutrient { ref } keptLinks { ref direction } }
}`

const rowsOf = (itemId: string) =>
  reference.state.itemNutrients.rows
    .filter((row) => row.itemId === itemId)
    .map((row) => ({ n: row.nutrientKey ?? row.nutrientId, level: row.level, amount: row.amount }))
const nutrientIds = () => (r.nutrients.state.rows as unknown as { id: string }[]).map((n) => n.id).sort()
const link = (id: string) => reference.state.nutrientEffects.rows.find((l) => l.id === id)
const child = () =>
  (r.nutrients.state.rows as unknown as { id: string; parentId: string | null; parentKey: string | null }[]).find(
    (n) => n.id === 'n_child',
  )

beforeEach(seed)

describe('mergeNutrients', () => {
  it('user can merge own nutrients into an own nutrient', async () => {
    const res = await run(MERGE, { from: ['n_a', 'n_b'], into: 'h:n_into' })

    expect(res.errors).toBeUndefined()
    expect(res.data).toEqual({
      mergeNutrients: { nutrient: { ref: 'h:n_into' }, keptLinks: [{ ref: 'h:ne_into', direction: 'raises' }] },
    })
    // Item links: the union, one row per item
    expect(rowsOf('i1')).toEqual([{ n: 'n_into', level: 'contains', amount: null }])
    expect(rowsOf('i2')).toEqual([{ n: 'n_into', level: 'high', amount: null }])
    expect(rowsOf('i3')).toEqual([{ n: 'n_into', level: 'high', amount: 5 }])
    expect(rowsOf('i4')).toEqual([{ n: 'n_into', level: 'contains', amount: null }])
    // Own links: n_into's own link to inflammation wins; n_b's link moves
    expect(link('ne_a')).toBeUndefined()
    expect(link('ne_into')).toMatchObject({ nutrientId: 'n_into', direction: 'raises' })
    expect(link('ne_b')).toMatchObject({ nutrientId: 'n_into', effectId: 'eff_1' })
    // The child moved, the merged rows are gone
    expect(child()).toMatchObject({ parentId: 'n_into', parentKey: null })
    expect(nutrientIds()).toEqual(['n_child', 'n_into', 'n_s'])
  })

  it('moves every item link and own effect link with one write each, whatever their number', async () => {
    // Given 20 more items with n_a, and 3 more own effect links on n_b
    // (production: each query is one slow round trip to the database)
    for (let i = 0; i < 20; i++) {
      r.items.state.rows.push(item(`x${i}`, 'hh_1') as never)
      await reference.client.itemNutrient.create({ data: { itemId: `x${i}`, nutrientId: 'n_a' } })
    }
    for (const key of ['sleep', 'mood', 'focus']) {
      await reference.client.nutrientEffect.create({
        data: { id: `ne_${key}`, householdId: 'hh_1', nutrientId: 'n_b', effectKey: key, direction: 'raises' },
      })
    }
    clearQueryLog(hooks.log)
    // When the manager merges n_a and n_b into n_into
    const res = await run(MERGE, { from: ['n_a', 'n_b'], into: 'h:n_into' })
    // Then every item has one row on n_into, and the effect links moved
    expect(res.errors).toBeUndefined()
    expect(rowsOf('x7')).toEqual([{ n: 'n_into', level: 'contains', amount: null }])
    expect(link('ne_mood')).toMatchObject({ nutrientId: 'n_into' })
    // And the moves were ONE write per table, not one per row
    const count = (call: string) => hooks.log.calls.filter((c) => c === call).length
    expect(count('itemNutrient.updateMany')).toBe(1)
    expect(count('nutrientEffect.updateMany')).toBe(1)
    expect(hooks.log.options).toEqual([{ timeout: 20_000 }])
  })

  it('user can merge an own nutrient into a built-in one, and the built-in link wins', async () => {
    const res = await run(MERGE, { from: ['n_a'], into: 'b:epa-dha' })

    expect(res.errors).toBeUndefined()
    expect(res.data).toEqual({
      mergeNutrients: {
        nutrient: { ref: 'b:epa-dha' },
        keptLinks: [{ ref: 'b:epa-dha>inflammation', direction: 'lowers' }],
      },
    })
    expect(rowsOf('i1')).toEqual([{ n: 'epa-dha', level: 'contains', amount: null }])
    expect(link('ne_a')).toBeUndefined()
    expect(child()).toMatchObject({ parentId: null, parentKey: 'epa-dha' })
  })

  it("refuses another household's id, a member, a merge into a child, and too many ids", async () => {
    expect(errorOf(await run(MERGE, { from: ['n_a', 'n_s'], into: 'h:n_into' })).code).toBe('FORBIDDEN')
    expect(errorOf(await run(MERGE, { from: ['n_a'], into: 'h:n_s' })).code).toBe('FORBIDDEN')
    expect(errorOf(await run(MERGE, { from: ['n_a'], into: 'h:n_into' }, MEM)).code).toBe('FORBIDDEN')
    expect(errorOf(await run(MERGE, { from: ['n_a'], into: 'h:n_child' }))).toEqual({
      code: 'BAD_USER_INPUT',
      reason: 'PARENT_CYCLE',
    })
    expect(errorOf(await run(MERGE, { from: ['n_a'], into: 'b:no-such' })).reason).toBe('REFERENCE_KEY_UNKNOWN')
    const many = Array.from({ length: 201 }, (_, i) => `n_${i}`)
    expect(errorOf(await run(MERGE, { from: many, into: 'h:n_into' })).reason).toBe('TOO_MANY_IDS')
    expect(nutrientIds()).toEqual(['n_a', 'n_b', 'n_child', 'n_into', 'n_s'])
    expect(rowsOf('i1')).toEqual([{ n: 'n_a', level: 'contains', amount: null }])
  })
})
