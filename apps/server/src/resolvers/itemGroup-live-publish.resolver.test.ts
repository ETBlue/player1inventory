import { ApolloServer } from '@apollo/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { type ChangeEvent, liveEvents } from '../lib/liveEvents.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'
import { addGroupStock, addMember, HOUSEP, MGR, seedItemGroupWorld } from '../test/itemGroupFixtures.js'
import type { ItemGroupWorld } from '../test/itemGroupWorld.js'

// The live events of the interchangeable group writes (plan PR G1a, task
// G1a.8; design 6.1). Each write publishes AFTER its transaction resolved
// (never inside the callback), only when something changed: `CATALOG` for a
// group or member write, plus `STOCK` at each location whose stock or group
// stock rows changed; `setItemGroupStock` publishes `STOCK` (and `LOG` when
// it wrote a stock count log).

const hooks = vi.hoisted(() => ({ transactionDepth: 0 }))

vi.mock('../lib/prisma.js', async () => {
  const { createItemGroupWorld } = await import('../test/itemGroupWorld.js')
  const g = createItemGroupWorld()
  const inner = g.world.client.$transaction
  g.world.extend({
    $transaction: async (arg: unknown, options?: unknown) => {
      hooks.transactionDepth += 1
      try {
        return await (inner as (a: unknown, o?: unknown) => Promise<unknown>)(arg, options)
      } finally {
        hooks.transactionDepth -= 1
      }
    },
  })
  return { prisma: { ...g.world.client, $g: g } }
})

import { prisma } from '../lib/prisma.js'

const g = (prisma as unknown as { $g: ItemGroupWorld }).$g
const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown> = {}, userId = MGR) {
  const res = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

let seen: { event: ChangeEvent; inTransaction: boolean }[] = []
let unsubscribe: () => void = () => undefined

beforeEach(() => {
  hooks.transactionDepth = 0
  seedItemGroupWorld(g)
  seen = []
  unsubscribe = liveEvents.subscribe((event) => {
    seen.push({ event, inTransaction: hooks.transactionDepth > 0 })
  })
})

afterEach(() => unsubscribe())

const kinds = () => seen.map((s) => `${s.event.kind}@${s.event.locationId ?? 'household'}`).sort()

const ADD = `mutation A($groupId: ID!, $members: [ItemGroupMemberInput!]!, $move: Boolean) {
  addItemGroupMembers(groupId: $groupId, members: $members, moveTargets: $move) { id }
}`
const UPDATE = `mutation U($id: ID!, $base: String!, $names: [LocalizedNameInput!]) {
  updateItemGroup(id: $id, baseUpdatedAt: $base, names: $names) { id }
}`
const CREATE = `mutation { createItemGroup(names: [{ lang: "en", value: "New" }]) { id } }`
const DELETE = `mutation D($id: ID!) { deleteItemGroup(id: $id) }`
const REMOVE = `mutation R($groupId: ID!, $itemId: ID!, $base: String!, $give: Boolean) {
  removeItemGroupMember(groupId: $groupId, itemId: $itemId, baseUpdatedAt: $base, giveBackTargets: $give) { id }
}`
const SET = `mutation S($base: String, $target: Float, $memberStocks: [ItemGroupMemberStockInput!]) {
  setItemGroupStock(groupId: "leafy", locationId: "house", baseUpdatedAt: $base, targetQuantity: $target, memberStocks: $memberStocks) { id }
}`

describe('interchangeable group live events', () => {
  it('createItemGroup, updateItemGroup and deleteItemGroup publish CATALOG after the commit', async () => {
    expect((await run(CREATE)).errors).toBeUndefined()
    const base = g.groups.state.groups.find((x) => x.id === 'leafy')?.updatedAt.toISOString()
    expect((await run(UPDATE, { id: 'leafy', base, names: [{ lang: 'en', value: 'Greens' }] })).errors).toBeUndefined()
    expect((await run(DELETE, { id: 'leafy' })).errors).toBeUndefined()
    expect(kinds()).toEqual(['CATALOG@household', 'CATALOG@household', 'CATALOG@household'])
    expect(seen.every((s) => !s.inTransaction)).toBe(true)
  })

  it('adding members with moveTargets publishes CATALOG and STOCK at House and Car, after the commit', async () => {
    const res = await run(ADD, { groupId: 'leafy', members: [{ itemId: 'cabbage', countsAs: 4 }], move: true })
    expect(res.errors).toBeUndefined()
    expect(kinds()).toEqual(['CATALOG@household', 'STOCK@car', 'STOCK@house'])
    expect(seen.every((s) => !s.inTransaction)).toBe(true)
  })

  it('adding a member that is already in the group publishes nothing', async () => {
    addMember(g, 'leafy', 'napa', 4)
    const res = await run(ADD, { groupId: 'leafy', members: [{ itemId: 'napa', countsAs: 4 }] })
    expect(res.errors).toBeUndefined()
    expect(seen).toEqual([])
  })

  it('an update that changes nothing publishes nothing; a refused one neither', async () => {
    const base = g.groups.state.groups.find((x) => x.id === 'leafy')?.updatedAt.toISOString()
    expect((await run(UPDATE, { id: 'leafy', base })).errors).toBeUndefined()
    const stale = await run(UPDATE, { id: 'leafy', base: '2020-01-01T00:00:00.000Z', names: [{ lang: 'en', value: 'x' }] })
    expect(stale.errors?.[0]?.extensions?.reason).toBe('ITEM_GROUP_CHANGED')
    expect(seen).toEqual([])
  })

  it('removing a member with giveBackTargets publishes CATALOG and STOCK where a target came back', async () => {
    const base = addMember(g, 'leafy', 'cabbage', 4)
    addGroupStock(g, { id: 'gs-car', groupId: 'leafy', locationId: 'car', targetQuantity: 8, refillThreshold: 4 })
    const s = g.world.stock.state.itemStocks.find((x) => x.id === 's-cab-car')
    if (s) Object.assign(s, { targetQuantity: 0, refillThreshold: 0 })
    const res = await run(REMOVE, { groupId: 'leafy', itemId: 'cabbage', base, give: true })
    expect(res.errors).toBeUndefined()
    expect(kinds()).toEqual(['CATALOG@household', 'STOCK@car'])
  })

  it('setItemGroupStock publishes STOCK at its location, and LOG with a stock count', async () => {
    expect((await run(SET, { base: null, target: 8 }, HOUSEP)).errors).toBeUndefined()
    expect(kinds()).toEqual(['STOCK@house'])
    seen = []
    const base = g.groups.state.stocks[0]?.updatedAt.toISOString()
    const res = await run(SET, { base, memberStocks: [{ itemId: 'cabbage', stock: { packedQuantity: 4 } }] }, HOUSEP)
    expect(res.errors).toBeUndefined()
    expect(kinds()).toEqual(['LOG@house', 'STOCK@house'])
    expect(seen.every((x) => !x.inTransaction)).toBe(true)
  })
})
