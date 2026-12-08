import { ApolloServer } from '@apollo/server'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── The `Item.note` use log (notes plan PR 1, task 1.6) ─────────────────────
//
// Release 3 (notes PR 8) drops the GraphQL `Item.note` field and input. It is
// safe only when no deployed web bundle uses them any more (design 5.1a, "When
// release 3 is safe"). So the server prints ONE line per request that selects
// `Item.note` or sends `note` in an item input:
//
//   item-note-use how=<select|input> op=<operation name>
//
// No values and no ids. The main session reads the Railway log; release 3
// waits until it has been silent for 7 days after release 2.

vi.mock('../lib/prisma.js', async () => {
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { runInTransaction } = await import('../test/stockFake.js')

  const world = createHouseholdWorld()
  type Row = { id: string; householdId: string } & Record<string, unknown>
  const item = createOwnedRowFake<Row>({
    model: 'Item',
    scope: 'householdId',
    relations: () => ({ tags: [], vendors: [] }),
  })
  const empty = {
    findMany: async () => [],
    createMany: async ({ data }: { data: unknown[] }) => ({ count: data.length }),
    deleteMany: async () => ({ count: 0 }),
  }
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
  $item: { reset: (rows?: Row[]) => void }
}

const T = new Date('2026-11-01T00:00:00.000Z')

function seed() {
  const world = handles.$world
  world.reset()
  world.seedHouseholds({
    households: [
      { id: 'hh-1', name: 'Home', ownerId: 'caller', ownerGoneAt: null, stockFreshDays: 1, createdAt: T, updatedAt: T },
    ],
    householdMembers: [{ householdId: 'hh-1', userId: 'caller', role: 'owner', joinedAt: T }],
    locationMembers: [],
  })
  const item = (id: string) => ({
    id,
    householdId: 'hh-1',
    name: id,
    names: { en: id },
    description: `Secret text of ${id}`,
    note: `Secret text of ${id}`,
    consumeAmount: 1,
    targetUnit: 'package',
    expirationMode: 'disabled',
    consumable: true,
    packageUnitNames: {},
    measurementUnitNames: {},
    createdAt: T,
    updatedAt: T,
  })
  handles.$item.reset([item('item-1'), item('item-2'), item('item-3')])
}

let server: ApolloServer<Context>
beforeAll(async () => {
  server = new ApolloServer<Context>({ typeDefs, resolvers })
  await server.start()
})
afterAll(async () => {
  await server.stop()
})

let log: { mock: { calls: unknown[][] }; mockRestore: () => void }
beforeEach(() => {
  seed()
  // The log is silent under Vitest unless this is set (lib/itemNoteUse.ts).
  vi.stubEnv('P1I_ITEM_NOTE_USE_LOG', '1')
  log = vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  log.mockRestore()
  vi.unstubAllEnvs()
})

async function exec(query: string, variables: Record<string, unknown> = {}) {
  // A fresh `requestCache` per request, as `graphqlContext` makes one.
  const r = await server.executeOperation(
    { query, variables },
    { contextValue: { userId: 'caller', requestCache: {} } },
  )
  if (r.body.kind !== 'single') throw new Error('expected a single result')
  expect(r.body.singleResult.errors).toBeUndefined()
  return r.body.singleResult
}

const noteLines = () =>
  log.mock.calls.map((call: unknown[]) => String(call[0])).filter((line: string) => line.startsWith('item-note-use'))

// `ownedRowFake` has no `item.findMany` with `include` for a list query here,
// so the reads go through `updateItem`, which answers one item, three times
// in one request with aliases.
const SELECT_NOTE_THREE = `mutation ReadThree {
  a: updateItem(id: "item-1", input: { name: "item-1" }) { id note }
  b: updateItem(id: "item-2", input: { name: "item-2" }) { id note }
  c: updateItem(id: "item-3", input: { name: "item-3" }) { id note }
}`

describe('logItemNoteUse', () => {
  it('a request that selects note on 3 items logs one line, with no value', async () => {
    await exec(SELECT_NOTE_THREE)

    expect(noteLines()).toEqual(['item-note-use how=select op=ReadThree'])
    expect(log.mock.calls.flat().join(' ')).not.toContain('Secret text')
  })

  it('a request that selects only description logs nothing', async () => {
    // Something PRESENT first: the request ran and answered the description.
    const result = await exec(
      'mutation OnlyDescription { updateItem(id: "item-1", input: { name: "x" }) { id description } }',
    )
    expect(result.data?.updateItem).toMatchObject({ description: 'Secret text of item-1' })

    expect(noteLines()).toEqual([])
  })

  it('an updateItem with a note input logs how=input', async () => {
    await exec('mutation SaveNote { updateItem(id: "item-1", input: { note: "new" }) { id } }')

    expect(noteLines()).toEqual(['item-note-use how=input op=SaveNote'])
  })

  it('a createItem with a note input logs how=input', async () => {
    await exec('mutation NewItem { createItem(input: { name: "Eggs", note: "brown" }) { id } }')

    expect(noteLines()).toEqual(['item-note-use how=input op=NewItem'])
  })

  it('an updateItem with only a description input logs nothing', async () => {
    const result = await exec(
      'mutation SaveDescription { updateItem(id: "item-1", input: { description: "new" }) { id description } }',
    )
    expect(result.data?.updateItem).toMatchObject({ description: 'new' })

    expect(noteLines()).toEqual([])
  })

  it('a request with no operation name logs op=anonymous', async () => {
    await exec('mutation { updateItem(id: "item-1", input: { name: "x" }) { id note } }')

    expect(noteLines()).toEqual(['item-note-use how=select op=anonymous'])
  })
})

describe('logItemNoteUse under Vitest', () => {
  it('prints nothing unless a test turns the log on', async () => {
    // Given the switch is off, as in every other resolver test
    vi.stubEnv('P1I_ITEM_NOTE_USE_LOG', '')

    // When a request selects note (something PRESENT first: the answer)
    const result = await exec('mutation Quiet { updateItem(id: "item-1", input: { name: "x" }) { id note } }')
    expect(result.data?.updateItem).toMatchObject({ note: 'Secret text of item-1' })

    // Then no line is printed
    expect(noteLines()).toEqual([])
  })
})
