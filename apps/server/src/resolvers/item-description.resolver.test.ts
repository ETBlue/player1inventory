import { ApolloServer } from '@apollo/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// The item description and its `note` mirror, notes plan PR 1, task 1.4
// (design docs/global/notes/2026-12-07-notes-design.md, D4 and D5, section
// 5.1a steps 2 and 3). Until notes PR 8 every item writer writes BOTH
// columns with the same cleaned text, through `itemDescriptionForWrite`
// (lib/longText.ts):
//
// - only `note` (an old web bundle) → both columns;
// - only `description` → both columns;
// - both → `description` wins, in both columns;
// - neither → both columns stay;
// - GraphQL `Item.note` answers the DESCRIPTION column, so the two fields
//   always agree;
// - D5: the 1000 limit is checked only when the cleaned text differs from
//   the stored description, so an old long note sent back unchanged saves.
//
// The fixture item starts with a DIFFERENT text in each column, so "wrote
// one column" and "wrote both" give different rows, and "note reads the note
// column" and "note reads the description column" give different answers.

vi.mock('../lib/prisma.js', async () => {
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { runInTransaction } = await import('../test/stockFake.js')

  const world = createHouseholdWorld()
  type Junction = Record<string, unknown>
  const empty = {
    findMany: async () => [] as Junction[],
    createMany: async ({ data }: { data: Junction[] }) => ({ count: data.length }),
    deleteMany: async () => ({ count: 0 }),
  }

  type Row = { id: string; householdId: string } & Record<string, unknown>
  const item = createOwnedRowFake<Row>({
    model: 'Item',
    scope: 'householdId',
    relations: () => ({ tags: [], vendors: [] }),
  })

  const client: Record<string, unknown> = {
    ...world.client,
    item: {
      ...item.client,
      // Prisma fills `createdAt` and `updatedAt`; the fake never invents a
      // timestamp, and `toGraphQL` reads both.
      create: (args: { data: Record<string, unknown> }) => {
        const now = new Date('2026-12-08T00:00:00.000Z')
        return item.client.create({ ...args, data: { createdAt: now, updatedAt: now, ...args.data } })
      },
    },
    itemTag: empty,
    itemVendor: empty,
    recipeItem: empty,
  }
  const stores = [world.users.state, world.households.state, world.stock.state, item.state] as unknown as Record<
    string,
    unknown
  >[]
  client.$transaction = (arg: unknown) => runInTransaction(stores, client, arg)

  return { prisma: { ...client, $world: world, $item: item } }
})

import { prisma } from '../lib/prisma.js'
import type { HouseholdWorld } from '../test/householdWorld.js'

type Row = Record<string, unknown> & { id: string }
const handles = prisma as unknown as {
  $world: HouseholdWorld
  $item: { state: { rows: Row[] }; reset: (rows?: Row[]) => void }
}
const world = handles.$world
const store = handles.$item

const T = new Date('2026-11-01T00:00:00.000Z')
const LONG_OLD = 'n'.repeat(1500)

function seed({ description = 'Desc column', note = 'Note column' } = {}) {
  world.reset()
  world.stock.reset([{ id: 'loc-kitchen', householdId: 'hh-1', name: 'Kitchen', order: 0 }], [])
  world.seedHouseholds({
    households: [
      { id: 'hh-1', name: 'Home', ownerId: 'caller', ownerGoneAt: null, stockFreshDays: 1, createdAt: T, updatedAt: T },
    ],
    householdMembers: [{ householdId: 'hh-1', userId: 'caller', role: 'owner', joinedAt: T }],
    locationMembers: [],
  })
  store.reset([
    {
      id: 'item-1',
      householdId: 'hh-1',
      name: 'Milk',
      names: { en: 'Milk' },
      description,
      note,
      consumeAmount: 1,
      targetUnit: 'package',
      expirationMode: 'disabled',
      consumable: true,
      packageUnitNames: {},
      measurementUnitNames: {},
      createdAt: T,
      updatedAt: T,
    },
  ])
}

let server: ApolloServer<Context>
beforeAll(async () => {
  server = new ApolloServer<Context>({ typeDefs, resolvers })
  await server.start()
})
afterAll(async () => {
  await server.stop()
})

async function exec(query: string, variables: Record<string, unknown> = {}) {
  const r = await server.executeOperation({ query, variables }, { contextValue: { userId: 'caller' } })
  if (r.body.kind !== 'single') throw new Error('expected a single result')
  return r.body.singleResult
}

type Result = Awaited<ReturnType<typeof exec>>
type Answer = { id: string; description: string | null; note: string | null }
const answer = (result: Result, field: string) => result.data?.[field] as Answer
const rowOf = (id: string) => {
  const row = store.state.rows.find((r) => r.id === id)
  if (!row) throw new Error(`no item row ${id}`)
  return row
}

const FIELDS = '{ id description note }'
const CREATE = `mutation ($input: CreateItemInput!) { createItem(input: $input) ${FIELDS} }`
const UPDATE = `mutation ($input: UpdateItemInput!) { updateItem(id: "item-1", input: $input) ${FIELDS} }`

describe('item description: createItem', () => {
  beforeEach(() => seed())

  it('user on an old bundle creates an item with a note, and both columns hold it', async () => {
    const result = await exec(CREATE, { input: { name: 'Eggs', note: ' Free range \r\n' } })

    expect(result.errors).toBeUndefined()
    const created = answer(result, 'createItem')
    expect(created).toMatchObject({ description: 'Free range', note: 'Free range' })
    expect(rowOf(created.id)).toMatchObject({ description: 'Free range', note: 'Free range' })
  })

  it('user can create an item with a description, and both columns hold it', async () => {
    const result = await exec(CREATE, { input: { name: 'Eggs', description: 'Brown' } })

    expect(result.errors).toBeUndefined()
    const created = answer(result, 'createItem')
    expect(rowOf(created.id)).toMatchObject({ description: 'Brown', note: 'Brown' })
  })

  it('a create with both keeps the description in both columns', async () => {
    const result = await exec(CREATE, { input: { name: 'Eggs', description: 'Brown', note: 'White' } })

    expect(result.errors).toBeUndefined()
    expect(rowOf(answer(result, 'createItem').id)).toMatchObject({ description: 'Brown', note: 'Brown' })
  })

  it('a create with neither stores no text in either column', async () => {
    const result = await exec(CREATE, { input: { name: 'Eggs' } })

    expect(result.errors).toBeUndefined()
    const row = rowOf(answer(result, 'createItem').id)
    expect(row.description ?? null).toBeNull()
    expect(row.note ?? null).toBeNull()
  })

  it('a new description over 1000 characters is refused, and nothing is written', async () => {
    const result = await exec(CREATE, { input: { name: 'Eggs', description: 'd'.repeat(1001) } })

    expect(result.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'TEXT_TOO_LONG' })
    expect(store.state.rows).toHaveLength(1)
  })
})

describe('item description: updateItem', () => {
  beforeEach(() => seed())

  it('user on an old bundle saves a note, and both columns hold it', async () => {
    const result = await exec(UPDATE, { input: { note: 'Organic' } })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ description: 'Organic', note: 'Organic' })
    expect(answer(result, 'updateItem')).toMatchObject({ description: 'Organic', note: 'Organic' })
  })

  it('user can save a description, and both columns hold it', async () => {
    const result = await exec(UPDATE, { input: { description: 'Organic' } })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ description: 'Organic', note: 'Organic' })
  })

  it('an update with both keeps the description in both columns', async () => {
    const result = await exec(UPDATE, { input: { description: 'Organic', note: 'Old text' } })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ description: 'Organic', note: 'Organic' })
  })

  it('an update with neither leaves both columns alone', async () => {
    const result = await exec(UPDATE, { input: { name: 'Oat milk' } })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ description: 'Desc column', note: 'Note column' })
  })

  it('a blank note clears both columns', async () => {
    const result = await exec(UPDATE, { input: { note: '  ' } })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ description: null, note: null })
  })

  it('a new description over 1000 characters is refused, and nothing is written', async () => {
    const before = structuredClone(store.state.rows)

    const result = await exec(UPDATE, { input: { description: 'd'.repeat(1001) } })

    expect(result.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'TEXT_TOO_LONG' })
    expect(store.state.rows).toEqual(before)
  })

  it('user on an old bundle can save an item whose old note is over 1000 characters (D5)', async () => {
    // Given an item whose note was written before the limit
    seed({ description: LONG_OLD, note: LONG_OLD })

    // When an old bundle sends the same long note back with a rename
    const result = await exec(UPDATE, { input: { note: LONG_OLD, name: 'x' } })

    // Then the save goes through, and the text is kept
    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ name: 'x', description: LONG_OLD, note: LONG_OLD })
  })

  it('a CHANGED long text is still refused, even when the stored one is long (D5)', async () => {
    seed({ description: LONG_OLD, note: LONG_OLD })

    const result = await exec(UPDATE, { input: { note: `${LONG_OLD}!` } })

    expect(result.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'TEXT_TOO_LONG' })
    expect(rowOf('item-1').note).toBe(LONG_OLD)
  })
})

describe('item description: the GraphQL note field', () => {
  beforeEach(() => seed())

  it('Item.note answers the description, so both fields read the same text', async () => {
    // The fixture holds a different text in each column. Only a resolver that
    // reads `description` for `note` answers the same text twice.
    const result = await exec(UPDATE, { input: { name: 'Milk' } })

    expect(result.errors).toBeUndefined()
    expect(answer(result, 'updateItem')).toMatchObject({ description: 'Desc column', note: 'Desc column' })
  })
})
