import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import { type ChangeEvent, liveEvents } from '../lib/liveEvents.js'
import type { ReferenceWorld } from '../test/referenceWorld.js'

// The live events of the 12 nutrient and effect writes (catalog templates
// plan PR N1c-1, task N1c.6). `live-publish.guard.test.ts` lists them in
// `publishes`, but it cannot see a resolver call `publishHouseholdChange`.
// This file does, for each field:
//
// | Check | Why |
// |---|---|
// | ONE household-level `CATALOG` event for hh_1, `locationId: null` | the web refetches the catalog queries |
// | sent when no `$transaction` callback is running | an event inside the callback can reach a tab before the commit (root CLAUDE.md, *Live updates*) |
// | nothing for a refused call (a household `member`) | nothing changed |
// | nothing for a call that changed nothing (keep, restore, a delete that found no row) | "A write that changes nothing publishes nothing" |

const hooks = vi.hoisted(() => ({ depth: 0 }))

vi.mock('../lib/prisma.js', async () => {
  const { createReferenceWorld } = await import('../test/referenceWorld.js')
  const r = createReferenceWorld({
    onTransaction: async (run) => {
      hooks.depth += 1
      try {
        return await run()
      } finally {
        hooks.depth -= 1
      }
    },
  })
  return { prisma: { ...r.world.client, $r: r } }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'

const r = (prisma as unknown as { $r: ReferenceWorld }).$r
const { world, reference } = r

const MGR = 'user_mgr'
const MEM = 'user_mem'
const T = new Date('2026-12-01T00:00:00.000Z')

async function seed() {
  hooks.depth = 0
  world.reset()
  r.resetReference()
  world.seedHouseholds({
    households: [householdRow('hh_1', MGR)],
    householdMembers: [householdMemberRow('hh_1', MGR, 'manager'), householdMemberRow('hh_1', MEM, 'member')],
    locationMembers: [],
  })
  r.items.state.rows = [
    {
      id: 'item_1',
      householdId: 'hh_1',
      name: 'Rice',
      names: { en: 'Rice' },
      createdAt: T,
      updatedAt: T,
      expirationMode: 'disabled',
      targetUnit: 'package',
      consumeAmount: 1,
    },
  ] as never
  r.nutrients.state.rows = [
    { id: 'nut_1', householdId: 'hh_1', names: { en: 'Mine' }, description: null, parentKey: null, parentId: null, limits: {}, links: [] },
  ] as never
  r.effects.state.rows = [{ id: 'eff_1', householdId: 'hh_1', names: { en: 'Calm' }, description: null, links: [] }] as never
  await reference.client.referenceOverride.create({
    data: { householdId: 'hh_1', kind: 'effect', key: 'sleep', data: {}, baseRev: 0, updatedById: MGR },
  })
  await reference.client.nutrientEffect.create({
    data: { id: 'ne_1', householdId: 'hh_1', nutrientId: 'nut_1', effectId: 'eff_1', direction: 'lowers' },
  })
}

const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown>, userId = MGR) {
  const res = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

type Seen = { event: ChangeEvent; inTransaction: boolean }
let seen: Seen[] = []
let unsubscribe: () => void = () => undefined

beforeEach(async () => {
  await seed()
  seen = []
  unsubscribe = liveEvents.subscribe((event) => {
    seen.push({ event, inTransaction: hooks.depth > 0 })
  })
})

afterEach(() => unsubscribe())

const names = [{ lang: 'en', value: 'New' }]

/** Each field, a call that changes something, and (when there is one) a call that changes nothing. */
const CASES: { field: string; query: string; vars: Record<string, unknown>; noChange?: Record<string, unknown> }[] = [
  {
    field: 'setReferenceOverride',
    query: `mutation M($input: ReferenceOverrideInput!) { setReferenceOverride(input: $input) { key } }`,
    vars: { input: { kind: 'nutrient', key: 'iron', names } },
  },
  {
    field: 'keepReferenceOverride',
    query: `mutation M($kind: ReferenceKind!, $key: String!) { keepReferenceOverride(kind: $kind, key: $key) }`,
    vars: { kind: 'effect', key: 'sleep' },
    noChange: { kind: 'effect', key: 'bones' },
  },
  {
    field: 'restoreReference',
    query: `mutation M($kind: ReferenceKind!, $key: String!) { restoreReference(kind: $kind, key: $key) }`,
    vars: { kind: 'effect', key: 'sleep' },
    noChange: { kind: 'effect', key: 'bones' },
  },
  {
    field: 'createNutrient',
    query: `mutation M($input: NutrientInput!) { createNutrient(input: $input) { ref } }`,
    vars: { input: { names } },
  },
  {
    field: 'updateNutrient',
    query: `mutation M($id: ID!, $input: NutrientInput!) { updateNutrient(id: $id, input: $input) { ref } }`,
    vars: { id: 'nut_1', input: { names } },
  },
  {
    field: 'deleteNutrient',
    query: `mutation M($id: ID!) { deleteNutrient(id: $id) }`,
    vars: { id: 'nut_1' },
    noChange: { id: 'nope' },
  },
  {
    field: 'createEffect',
    query: `mutation M($input: EffectInput!) { createEffect(input: $input) { ref } }`,
    vars: { input: { names } },
  },
  {
    field: 'updateEffect',
    query: `mutation M($id: ID!, $input: EffectInput!) { updateEffect(id: $id, input: $input) { ref } }`,
    vars: { id: 'eff_1', input: { names } },
  },
  {
    field: 'deleteEffect',
    query: `mutation M($id: ID!) { deleteEffect(id: $id) }`,
    vars: { id: 'eff_1' },
    noChange: { id: 'nope' },
  },
  {
    field: 'setNutrientEffect',
    query: `mutation M($input: NutrientEffectInput!) { setNutrientEffect(input: $input) { ref } }`,
    vars: { input: { nutrientRef: 'b:iron', effectRef: 'h:eff_1', direction: 'raises' } },
  },
  {
    field: 'removeNutrientEffect',
    query: `mutation M($id: ID!) { removeNutrientEffect(id: $id) }`,
    vars: { id: 'ne_1' },
    noChange: { id: 'nope' },
  },
  {
    field: 'setItemNutrients',
    query: `mutation M($itemId: ID!, $nutrients: [ItemNutrientInput!]!) { setItemNutrients(itemId: $itemId, nutrients: $nutrients) { id } }`,
    vars: { itemId: 'item_1', nutrients: [{ nutrientRef: 'b:iron' }] },
  },
]

describe('nutrient and effect writes publish CATALOG after the commit', () => {
  it('covers the 12 fields of plan PR N1c-1', () => {
    expect(CASES).toHaveLength(12)
  })

  for (const c of CASES) {
    it(`${c.field}: one CATALOG event after the commit`, async () => {
      const res = await run(c.query, c.vars)
      expect(res.errors).toBeUndefined()
      expect(seen).toEqual([
        {
          event: expect.objectContaining({ kind: 'CATALOG', householdId: 'hh_1', locationId: null }),
          inTransaction: false,
        },
      ])
    })

    it(`${c.field}: nothing for a household member (refused)`, async () => {
      const res = await run(c.query, c.vars, MEM)
      expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
      expect(seen).toEqual([])
    })

    const noChange = c.noChange
    if (noChange) {
      it(`${c.field}: nothing when it changed nothing`, async () => {
        const res = await run(c.query, noChange)
        expect(res.errors).toBeUndefined()
        expect(Object.values(res.data ?? {})).toEqual([false])
        expect(seen).toEqual([])
      })
    }
  }
})
