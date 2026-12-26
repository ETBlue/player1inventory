import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { ReferenceWorld } from '../test/referenceWorld.js'

// Own nutrients, effects and links, and the nutrients of an item (catalog
// templates plan PR N1c-1, tasks N1c.2 and N1c.3; design 10.5 and 10.7).
//
// ── THE FIXTURE ──
//
// | Person   | Household role |
// |----------|----------------|
// | MGR      | hh_1 manager   |
// | MEM      | hh_1 member    |
// | STRANGER | hh_2 owner     |
//
// - hh_1: own nutrients `nut_parent` > `nut_child` > `nut_grand`, own effect
//   `eff_1`, item `item_1` with two nutrient rows, own link
//   `ne_1` (nut_child -> inflammation).
// - hh_2: own nutrient `nut_s`, own effect `eff_s`, item `item_s`, own link
//   `ne_s`. Every write of hh_1 that names one of these must be FORBIDDEN, and
//   a write that is not scoped to hh_1 would change them.

const hooks = vi.hoisted(() => ({ log: { calls: [] as string[], options: [] as unknown[] } }))

vi.mock('../lib/prisma.js', async () => {
  const { createReferenceWorld } = await import('../test/referenceWorld.js')
  const { countingTransaction } = await import('../test/countQueries.js')
  const r = createReferenceWorld()
  r.world.extend({ $transaction: countingTransaction(r.world.client.$transaction, hooks.log) })
  return { prisma: { ...r.world.client, $r: r } }
})

import { prisma } from '../lib/prisma.js'
import { LONG_TRANSACTION } from '../lib/transactionLimits.js'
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
const effect = (id: string, householdId: string) => ({ id, householdId, names: { en: id }, description: null, links: [] })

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
  r.items.state.rows = [item('item_1', 'hh_1'), item('item_s', 'hh_2')] as never
  r.nutrients.state.rows = [
    nutrient('nut_parent', 'hh_1'),
    nutrient('nut_child', 'hh_1', 'nut_parent'),
    nutrient('nut_grand', 'hh_1', 'nut_child'),
    nutrient('nut_s', 'hh_2'),
  ] as never
  r.effects.state.rows = [effect('eff_1', 'hh_1'), effect('eff_s', 'hh_2')] as never
  const c = reference.client
  await c.nutrientEffect.create({
    data: { id: 'ne_1', householdId: 'hh_1', nutrientId: 'nut_child', effectKey: 'inflammation', direction: 'raises' },
  })
  await c.nutrientEffect.create({
    data: { id: 'ne_s', householdId: 'hh_2', nutrientId: 'nut_s', effectId: 'eff_s', direction: 'lowers' },
  })
  await c.itemNutrient.create({ data: { id: 'in_1', itemId: 'item_1', nutrientKey: 'vitamin-c', level: 'high' } })
  await c.itemNutrient.create({ data: { id: 'in_2', itemId: 'item_1', nutrientId: 'nut_grand' } })
  await c.itemNutrient.create({ data: { id: 'in_s', itemId: 'item_s', nutrientKey: 'iron' } })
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

const nutrientRows = () => r.nutrients.state.rows as unknown as { id: string; householdId: string; parentId: string | null; parentKey: string | null; names: unknown }[]
const linkRows = () => reference.state.nutrientEffects.rows
const itemRows = (itemId: string) => reference.state.itemNutrients.rows.filter((row) => row.itemId === itemId)

const CREATE_N = `mutation C($input: NutrientInput!) { createNutrient(input: $input) { ref origin names { lang value } parentRef links { url kind } } }`
const UPDATE_N = `mutation U($id: ID!, $input: NutrientInput!) { updateNutrient(id: $id, input: $input) { ref parentRef names { lang value } } }`
const DELETE_N = `mutation D($id: ID!, $all: Boolean) { deleteNutrient(id: $id, deleteChildren: $all) }`
const CREATE_E = `mutation C($input: EffectInput!) { createEffect(input: $input) { ref origin names { lang value } } }`
const UPDATE_E = `mutation U($id: ID!, $input: EffectInput!) { updateEffect(id: $id, input: $input) { ref description { lang value } } }`
const DELETE_E = `mutation D($id: ID!) { deleteEffect(id: $id) }`
const SET_LINK = `mutation S($input: NutrientEffectInput!) { setNutrientEffect(input: $input) { ref origin nutrientRef effectRef direction evidence } }`
const REMOVE_LINK = `mutation R($id: ID!) { removeNutrientEffect(id: $id) }`
const SET_ITEM = `mutation S($itemId: ID!, $nutrients: [ItemNutrientInput!]!) {
  setItemNutrients(itemId: $itemId, nutrients: $nutrients) { id nutrients { nutrientRef level amount unit basis links { url } } }
}`

beforeEach(seed)

describe('own nutrients', () => {
  it('user can create an own nutrient under a built-in one', async () => {
    const res = await run(CREATE_N, {
      input: {
        names: [{ lang: 'en', value: 'Low FODMAP fibre' }],
        parentRef: 'b:dietary-fibre',
        links: [{ url: 'https://example.org/fodmap' }],
      },
    })
    expect(res.errors).toBeUndefined()
    const made = (res.data as { createNutrient: { ref: string } }).createNutrient
    expect(made).toMatchObject({
      origin: 'own',
      names: [{ lang: 'en', value: 'Low FODMAP fibre' }],
      parentRef: 'b:dietary-fibre',
      links: [{ url: 'https://example.org/fodmap', kind: null }],
    })
    const id = made.ref.slice(2)
    expect(nutrientRows().find((n) => n.id === id)).toMatchObject({ householdId: 'hh_1', parentKey: 'dietary-fibre', parentId: null })
  })

  it('refuses no name, an unknown built-in parent, a bad ref and another household parent', async () => {
    expect(errorOf(await run(CREATE_N, { input: {} })).reason).toBe('NAME_REQUIRED')
    const names = [{ lang: 'en', value: 'X' }]
    expect(errorOf(await run(CREATE_N, { input: { names, parentRef: 'b:nope' } })).reason).toBe('REFERENCE_KEY_UNKNOWN')
    expect(errorOf(await run(CREATE_N, { input: { names, parentRef: 'nut_parent' } })).reason).toBe('REFERENCE_REF_INVALID')
    expect(errorOf(await run(CREATE_N, { input: { names, parentRef: 'h:nut_s' } })).code).toBe('FORBIDDEN')
    expect(errorOf(await run(CREATE_N, { input: { names } }, MEM)).code).toBe('FORBIDDEN')
    expect(nutrientRows()).toHaveLength(4)
  })

  it('user can rename and move an own nutrient; a cycle is refused', async () => {
    const res = await run(UPDATE_N, { id: 'nut_child', input: { names: [{ lang: 'tw', value: '子' }], parentRef: null } })
    expect(res.errors).toBeUndefined()
    expect(nutrientRows().find((n) => n.id === 'nut_child')).toMatchObject({ parentId: null, names: { tw: '子' } })

    // nut_parent under its own grandchild is a cycle
    await run(UPDATE_N, { id: 'nut_child', input: { parentRef: 'h:nut_parent' } })
    const cycle = await run(UPDATE_N, { id: 'nut_parent', input: { parentRef: 'h:nut_grand' } })
    expect(errorOf(cycle).reason).toBe('PARENT_CYCLE')
    const self = await run(UPDATE_N, { id: 'nut_parent', input: { parentRef: 'h:nut_parent' } })
    expect(errorOf(self).reason).toBe('PARENT_CYCLE')
    expect(nutrientRows().find((n) => n.id === 'nut_parent')?.parentId).toBeNull()
  })

  it('refuses an update of another household nutrient (FORBIDDEN) and of an unknown id (NOT_FOUND)', async () => {
    const theirs = await run(UPDATE_N, { id: 'nut_s', input: { names: [{ lang: 'en', value: 'Mine' }] } })
    expect(errorOf(theirs).code).toBe('FORBIDDEN')
    expect(nutrientRows().find((n) => n.id === 'nut_s')?.names).toEqual({ en: 'nut_s' })
    expect(errorOf(await run(UPDATE_N, { id: 'nope', input: {} })).code).toBe('NOT_FOUND')
  })

  it('user can delete an own nutrient: its children move up, its links and item links go', async () => {
    const res = await run(DELETE_N, { id: 'nut_child' })
    expect(res.data).toEqual({ deleteNutrient: true })
    expect(nutrientRows().map((n) => n.id).sort()).toEqual(['nut_grand', 'nut_parent', 'nut_s'])
    expect(nutrientRows().find((n) => n.id === 'nut_grand')?.parentId).toBeNull()
    // The own link of nut_child went by cascade; nut_grand's item link stays
    expect(linkRows().map((l) => l.id)).toEqual(['ne_s'])
    expect(itemRows('item_1').map((row) => row.id)).toEqual(['in_1', 'in_2'])
  })

  it('user can delete an own nutrient with its children', async () => {
    const res = await run(DELETE_N, { id: 'nut_parent', all: true })
    expect(res.data).toEqual({ deleteNutrient: true })
    expect(nutrientRows().map((n) => n.id)).toEqual(['nut_s'])
    expect(linkRows().map((l) => l.id)).toEqual(['ne_s'])
    expect(itemRows('item_1').map((row) => row.id)).toEqual(['in_1'])
    expect(itemRows('item_s')).toHaveLength(1)
  })

  it('refuses a delete of another household nutrient, and answers false for an unknown id', async () => {
    expect(errorOf(await run(DELETE_N, { id: 'nut_s', all: true })).code).toBe('FORBIDDEN')
    expect(nutrientRows()).toHaveLength(4)
    expect((await run(DELETE_N, { id: 'nope' })).data).toEqual({ deleteNutrient: false })
  })
})

describe('own effects', () => {
  it('user can create, update and delete an own effect; its links go with it', async () => {
    const made = await run(CREATE_E, { input: { names: [{ lang: 'en', value: 'Gut comfort' }] } })
    expect(made.errors).toBeUndefined()
    const ref = (made.data as { createEffect: { ref: string; origin: string } }).createEffect
    expect(ref.origin).toBe('own')

    const updated = await run(UPDATE_E, { id: 'eff_1', input: { description: 'From our dietitian' } })
    expect((updated.data as { updateEffect: unknown }).updateEffect).toEqual({
      ref: 'h:eff_1',
      description: [{ lang: null, value: 'From our dietitian' }],
    })

    await reference.client.nutrientEffect.create({
      data: { id: 'ne_e', householdId: 'hh_1', nutrientKey: 'iron', effectId: 'eff_1', direction: 'lowers' },
    })
    expect((await run(DELETE_E, { id: 'eff_1' })).data).toEqual({ deleteEffect: true })
    expect(linkRows().map((l) => l.id).sort()).toEqual(['ne_1', 'ne_s'])
  })

  it('user can give an own effect a good direction, keep it on an update that leaves it out, and remove it with null', async () => {
    // Given a new own effect with a good direction
    const GD_CREATE = `mutation C($input: EffectInput!) { createEffect(input: $input) { ref goodDirection } }`
    const GD_UPDATE = `mutation U($id: ID!, $input: EffectInput!) { updateEffect(id: $id, input: $input) { goodDirection } }`
    const made = await run(GD_CREATE, { input: { names: [{ lang: 'en', value: 'Mood' }], goodDirection: 'raises' } })
    expect(made.errors).toBeUndefined()
    const { ref, goodDirection } = (made.data as { createEffect: { ref: string; goodDirection: string } }).createEffect
    expect(goodDirection).toBe('raises')
    const id = ref.slice(2)

    // When an update leaves it out, it stays
    const kept = await run(GD_UPDATE, { id, input: { description: 'Feeling good' } })
    expect(kept.data).toEqual({ updateEffect: { goodDirection: 'raises' } })

    // When an update sends another value, it changes
    const turned = await run(GD_UPDATE, { id, input: { goodDirection: 'lowers' } })
    expect(turned.data).toEqual({ updateEffect: { goodDirection: 'lowers' } })

    // When an update sends null, it is removed
    const cleared = await run(GD_UPDATE, { id, input: { goodDirection: null } })
    expect(cleared.data).toEqual({ updateEffect: { goodDirection: null } })
  })

  it('refuses another household effect', async () => {
    expect(errorOf(await run(UPDATE_E, { id: 'eff_s', input: { description: 'x' } })).code).toBe('FORBIDDEN')
    expect(errorOf(await run(DELETE_E, { id: 'eff_s' })).code).toBe('FORBIDDEN')
    expect(linkRows().map((l) => l.id)).toContain('ne_s')
  })
})

describe('own nutrient -> effect links', () => {
  it('user can add an own link, and a second call for the same ends replaces it', async () => {
    const first = await run(SET_LINK, {
      input: { nutrientRef: 'h:nut_parent', effectRef: 'h:eff_1', direction: 'lowers' },
    })
    expect(first.errors).toBeUndefined()
    const link = (first.data as { setNutrientEffect: { ref: string } }).setNutrientEffect
    expect(link).toMatchObject({ origin: 'own', nutrientRef: 'h:nut_parent', effectRef: 'h:eff_1', evidence: 'household' })

    const again = await run(SET_LINK, {
      input: { nutrientRef: 'h:nut_parent', effectRef: 'h:eff_1', direction: 'raises', description: 'Changed' },
    })
    expect((again.data as { setNutrientEffect: { ref: string } }).setNutrientEffect.ref).toBe(link.ref)
    const mine = linkRows().filter((l) => l.nutrientId === 'nut_parent')
    expect(mine).toHaveLength(1)
    expect(mine[0]).toMatchObject({ direction: 'raises', description: 'Changed' })
  })

  it('user can link two built-in rows the app does not link', async () => {
    const res = await run(SET_LINK, { input: { nutrientRef: 'b:iron', effectRef: 'b:sleep', direction: 'raises' } })
    expect(res.errors).toBeUndefined()
    expect(linkRows().find((l) => l.nutrientKey === 'iron')).toMatchObject({ householdId: 'hh_1', effectKey: 'sleep' })
  })

  it('refuses a built-in pair the app already links, and an own id of another household', async () => {
    const builtIn = await run(SET_LINK, { input: { nutrientRef: 'b:caffeine', effectRef: 'b:sleep', direction: 'raises' } })
    expect(errorOf(builtIn).reason).toBe('BUILT_IN_LINK_EXISTS')
    const theirNutrient = await run(SET_LINK, {
      input: { nutrientRef: 'h:nut_s', effectRef: 'b:sleep', direction: 'raises' },
    })
    expect(errorOf(theirNutrient).code).toBe('FORBIDDEN')
    const theirEffect = await run(SET_LINK, {
      input: { nutrientRef: 'b:iron', effectRef: 'h:eff_s', direction: 'raises' },
    })
    expect(errorOf(theirEffect).code).toBe('FORBIDDEN')
    expect(linkRows().map((l) => l.id)).toEqual(['ne_1', 'ne_s'])
  })

  it('user can remove an own link; another household link is FORBIDDEN', async () => {
    expect((await run(REMOVE_LINK, { id: 'ne_1' })).data).toEqual({ removeNutrientEffect: true })
    expect(errorOf(await run(REMOVE_LINK, { id: 'ne_s' })).code).toBe('FORBIDDEN')
    expect((await run(REMOVE_LINK, { id: 'nope' })).data).toEqual({ removeNutrientEffect: false })
    expect(linkRows().map((l) => l.id)).toEqual(['ne_s'])
  })
})

describe('setItemNutrients', () => {
  it('user can set the nutrients of an item: the list is replaced, declined rows included', async () => {
    const res = await run(SET_ITEM, {
      itemId: 'item_1',
      nutrients: [
        { nutrientRef: 'b:iron', amount: 2.5, unit: 'mg', basis: '100g', links: [{ url: 'https://example.org/iron' }] },
        { nutrientRef: 'b:vitamin-c', level: 'declined' },
        { nutrientRef: 'h:nut_parent' },
      ],
    })
    expect(res.errors).toBeUndefined()
    // The old rows (vitamin C at `high`, nut_grand) are gone
    const rows = itemRows('item_1')
    expect(rows).toHaveLength(3)
    expect(rows.find((row) => row.nutrientId === 'nut_grand')).toBeUndefined()
    expect(rows.find((row) => row.nutrientKey === 'vitamin-c')?.level).toBe('declined')
    const answer = (res.data as { setItemNutrients: { nutrients: unknown[] } }).setItemNutrients.nutrients
    expect(answer).toContainEqual({
      nutrientRef: 'b:iron',
      level: 'contains',
      amount: 2.5,
      unit: 'mg',
      basis: '100g',
      links: [{ url: 'https://example.org/iron' }],
    })
    // The other household's item is untouched
    expect(itemRows('item_s')).toHaveLength(1)
  })

  it('writes the new list in one statement, whatever its length', async () => {
    // Given a list of three nutrients (production: one slow round trip per query)
    clearQueryLog(hooks.log)
    const res = await run(SET_ITEM, {
      itemId: 'item_1',
      nutrients: [{ nutrientRef: 'b:iron' }, { nutrientRef: 'b:vitamin-c' }, { nutrientRef: 'h:nut_parent' }],
    })
    // Then the transaction deleted the old rows and created the new ones in
    // one write each, with a longer time limit
    expect(res.errors).toBeUndefined()
    expect(itemRows('item_1')).toHaveLength(3)
    expect(hooks.log.calls).toEqual(['itemNutrient.deleteMany', 'itemNutrient.createMany'])
    expect(hooks.log.options).toEqual([LONG_TRANSACTION])
  })

  it('an empty list removes every nutrient of the item', async () => {
    expect((await run(SET_ITEM, { itemId: 'item_1', nutrients: [] })).errors).toBeUndefined()
    expect(itemRows('item_1')).toEqual([])
  })

  it('refuses another household item or nutrient, a repeat, a bad unit and a member', async () => {
    expect(errorOf(await run(SET_ITEM, { itemId: 'item_s', nutrients: [] })).code).toBe('FORBIDDEN')
    expect(errorOf(await run(SET_ITEM, { itemId: 'item_1', nutrients: [{ nutrientRef: 'h:nut_s' }] })).code).toBe(
      'FORBIDDEN',
    )
    const twice = [{ nutrientRef: 'b:iron' }, { nutrientRef: 'b:iron', level: 'high' }]
    expect(errorOf(await run(SET_ITEM, { itemId: 'item_1', nutrients: twice })).reason).toBe('DUPLICATE_NUTRIENT')
    const badUnit = [{ nutrientRef: 'b:iron', amount: 1, unit: 'kg' }]
    expect(errorOf(await run(SET_ITEM, { itemId: 'item_1', nutrients: badUnit })).reason).toBe('NUTRIENT_AMOUNT_INVALID')
    expect(errorOf(await run(SET_ITEM, { itemId: 'item_1', nutrients: [{ nutrientRef: 'b:nope' }] })).reason).toBe(
      'REFERENCE_KEY_UNKNOWN',
    )
    expect(errorOf(await run(SET_ITEM, { itemId: 'item_1', nutrients: [] }, MEM)).code).toBe('FORBIDDEN')
    expect(itemRows('item_1').map((row) => row.id)).toEqual(['in_1', 'in_2'])
    expect(itemRows('item_s')).toHaveLength(1)
  })
})
