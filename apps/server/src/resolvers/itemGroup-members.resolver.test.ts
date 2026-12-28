import { ApolloServer } from '@apollo/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'
import {
  addGroupStock,
  addMember,
  HOUSEP,
  MEM,
  MGR,
  seedItemGroupWorld,
  stockOf,
} from '../test/itemGroupFixtures.js'
import type { ItemGroupWorld } from '../test/itemGroupWorld.js'

// The member writes (plan PR G1a, task G1a.5): `addItemGroupMembers` (with
// "Move here" and "move the targets"), `removeItemGroupMember` (with "give
// back"), `updateItemGroupMember` and `reorderItemGroupMembers`.
//
// Every one is a catalog write: household `manager`, at every location, with
// no per-location role check (owner answer GQ1 C). MGR holds NO location
// role anywhere, so every "moves at House AND Car" test also proves that.

vi.mock('../lib/prisma.js', async () => {
  const { createItemGroupWorld } = await import('../test/itemGroupWorld.js')
  const g = createItemGroupWorld()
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

const ADD = `mutation A($groupId: ID!, $members: [ItemGroupMemberInput!]!, $move: Boolean) {
  addItemGroupMembers(groupId: $groupId, members: $members, moveTargets: $move) { id members { itemId countsAs order updatedAt } }
}`
const REMOVE = `mutation R($groupId: ID!, $itemId: ID!, $base: String!, $give: Boolean) {
  removeItemGroupMember(groupId: $groupId, itemId: $itemId, baseUpdatedAt: $base, giveBackTargets: $give) { id members { itemId } }
}`
const UPDATE = `mutation U($groupId: ID!, $itemId: ID!, $base: String!, $countsAs: Float!) {
  updateItemGroupMember(groupId: $groupId, itemId: $itemId, baseUpdatedAt: $base, countsAs: $countsAs) { id members { itemId countsAs } }
}`
const REORDER = `mutation O($groupId: ID!, $members: [ItemGroupMemberOrderInput!]!) {
  reorderItemGroupMembers(groupId: $groupId, members: $members) { id members { itemId order } }
}`

const members = () => g.groups.state.members.map((m) => `${m.groupId}:${m.itemId}:${m.countsAs}`).sort()
const groupStock = (locationId: string, groupId = 'leafy') =>
  g.groups.state.stocks.find((s) => s.groupId === groupId && s.locationId === locationId)
const reason = (res: { errors?: readonly { extensions?: Record<string, unknown> }[] }) => res.errors?.[0]?.extensions?.reason

beforeEach(() => seedItemGroupWorld(g))

describe('addItemGroupMembers', () => {
  it('household manager adds members, in order after the ones there', async () => {
    addMember(g, 'leafy', 'radish', 1, 3)
    const res = await run(ADD, {
      groupId: 'leafy',
      members: [{ itemId: 'napa', countsAs: 4 }, { itemId: 'spinach', countsAs: 0.004 }],
    })
    expect(res.errors).toBeUndefined()
    expect(members()).toEqual(['leafy:napa:4', 'leafy:radish:1', 'leafy:spinach:0.004'])
    const order = Object.fromEntries(g.groups.state.members.map((m) => [m.itemId, m.order]))
    expect(order).toEqual({ radish: 3, napa: 4, spinach: 5 })
  })

  it('household member is refused, and nothing is written', async () => {
    const res = await run(ADD, { groupId: 'leafy', members: [{ itemId: 'napa', countsAs: 4 }] }, MEM)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(members()).toEqual([])
  })

  it('counts as 0 or below is refused with COUNTS_AS_NOT_POSITIVE', async () => {
    for (const countsAs of [0, -1]) {
      const res = await run(ADD, { groupId: 'leafy', members: [{ itemId: 'napa', countsAs }] })
      expect(reason(res)).toBe('COUNTS_AS_NOT_POSITIVE')
    }
    expect(members()).toEqual([])
  })

  it('a non-consumable item is refused with NOT_CONSUMABLE (Q9)', async () => {
    const res = await run(ADD, { groupId: 'leafy', members: [{ itemId: 'napa', countsAs: 4 }, { itemId: 'cup', countsAs: 1 }] })
    expect(res.errors?.[0]?.extensions).toMatchObject({ reason: 'NOT_CONSUMABLE', itemIds: ['cup'] })
    expect(members()).toEqual([])
  })

  it("a stranger's item or group is refused", async () => {
    const item = await run(ADD, { groupId: 'leafy', members: [{ itemId: 'x_item', countsAs: 1 }] })
    expect(item.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    const group = await run(ADD, { groupId: 'x_group', members: [{ itemId: 'napa', countsAs: 1 }] })
    expect(group.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(members()).toEqual([])
  })

  it('an item already in this group: nothing is written for it, and nothing is published', async () => {
    const base = addMember(g, 'leafy', 'napa', 4)
    const res = await run(ADD, { groupId: 'leafy', members: [{ itemId: 'napa', countsAs: 9 }] })
    expect(res.errors).toBeUndefined()
    expect(members()).toEqual(['leafy:napa:4'])
    expect(g.groups.state.members[0]?.updatedAt.toISOString()).toBe(base)
  })

  it('an item in another group is refused with ITEM_IN_OTHER_GROUP, naming that group', async () => {
    addMember(g, 'roots', 'napa', 1)
    const res = await run(ADD, { groupId: 'leafy', members: [{ itemId: 'cabbage', countsAs: 4 }, { itemId: 'napa', countsAs: 4 }] })
    expect(res.errors?.[0]?.extensions).toMatchObject({ reason: 'ITEM_IN_OTHER_GROUP', groupId: 'roots' })
    expect(members()).toEqual(['roots:napa:1'])
  })

  it('"Move here": an item in another group moves when the person named that group', async () => {
    const base = addMember(g, 'roots', 'napa', 1)
    const res = await run(ADD, {
      groupId: 'leafy',
      members: [{ itemId: 'napa', countsAs: 4, fromGroupId: 'roots', fromBaseUpdatedAt: base }],
    })
    expect(res.errors).toBeUndefined()
    expect(members()).toEqual(['leafy:napa:4'])
  })

  it('"Move here" from a stale base is refused with ITEM_GROUP_CHANGED, and nothing moves', async () => {
    const base = addMember(g, 'roots', 'napa', 1)
    // Someone changed the row in the other group after the screen loaded it
    const row = g.groups.state.members[0]
    if (row) row.updatedAt = g.groups.tick()
    const res = await run(ADD, {
      groupId: 'leafy',
      members: [{ itemId: 'napa', countsAs: 4, fromGroupId: 'roots', fromBaseUpdatedAt: base }],
    })
    expect(reason(res)).toBe('ITEM_GROUP_CHANGED')
    expect(members()).toEqual(['roots:napa:1'])
  })

  it('a unique-index race the read did not see is ITEM_IN_OTHER_GROUP', async () => {
    // Given another write puts napa in roots between the read and the create
    const original = g.groups.client.itemGroupMember.createMany
    g.groups.client.itemGroupMember.createMany = async (args) => {
      addMember(g, 'roots', 'napa', 1)
      return original(args)
    }
    g.world.extend({ itemGroupMember: g.groups.client.itemGroupMember })
    try {
      const res = await run(ADD, { groupId: 'leafy', members: [{ itemId: 'napa', countsAs: 4 }] })
      expect(reason(res)).toBe('ITEM_IN_OTHER_GROUP')
    } finally {
      g.groups.client.itemGroupMember.createMany = original
      g.world.extend({ itemGroupMember: g.groups.client.itemGroupMember })
    }
  })

  it('two people adding DIFFERENT members both keep theirs', async () => {
    const [a, b] = await Promise.all([
      run(ADD, { groupId: 'leafy', members: [{ itemId: 'napa', countsAs: 4 }] }),
      run(ADD, { groupId: 'leafy', members: [{ itemId: 'cabbage', countsAs: 4 }] }, 'user_owner'),
    ])
    expect(a.errors).toBeUndefined()
    expect(b.errors).toBeUndefined()
    expect(members()).toEqual(['leafy:cabbage:4', 'leafy:napa:4'])
  })

  it('moveTargets moves member target × counts as into the group at House AND Car, for a manager with no location role', async () => {
    // Given leafy already has a target of 1 at Car
    addGroupStock(g, { id: 'gs-car', groupId: 'leafy', locationId: 'car', targetQuantity: 1, refillThreshold: 0 })

    const res = await run(ADD, {
      groupId: 'leafy',
      members: [{ itemId: 'napa', countsAs: 4 }, { itemId: 'cabbage', countsAs: 4 }, { itemId: 'spinach', countsAs: 0.004 }],
      move: true,
    })
    expect(res.errors).toBeUndefined()

    // House: napa 2×4 + cabbage 1×4 = 12, refill 1×4 + 1×4 = 8. Spinach is
    // not active at House, so its target stays and is not moved.
    expect(groupStock('house')).toMatchObject({ targetQuantity: 12, refillThreshold: 8, isActive: true })
    // Car: the existing 1 + cabbage 2×4 = 9, refill 0 + 1×4 = 4
    expect(groupStock('car')).toMatchObject({ targetQuantity: 9, refillThreshold: 4 })
    // The members' own targets are 0 now, at every location
    expect(stockOf(g, 'napa', 'house')).toMatchObject({ targetQuantity: 0, refillThreshold: 0, unpackedQuantity: 0.5 })
    expect(stockOf(g, 'cabbage', 'house')).toMatchObject({ targetQuantity: 0, refillThreshold: 0, packedQuantity: 1 })
    expect(stockOf(g, 'cabbage', 'car')).toMatchObject({ targetQuantity: 0, refillThreshold: 0, packedQuantity: 3 })
    expect(stockOf(g, 'spinach', 'house')).toMatchObject({ targetQuantity: 500, refillThreshold: 250 })
    // A target is not a count: lastCheckedAt is not set
    expect(stockOf(g, 'cabbage', 'car')?.lastCheckedAt ?? null).toBeNull()
  })

  it('without moveTargets the targets stay where they are', async () => {
    const res = await run(ADD, { groupId: 'leafy', members: [{ itemId: 'cabbage', countsAs: 4 }] })
    expect(res.errors).toBeUndefined()
    expect(g.groups.state.stocks).toEqual([])
    expect(stockOf(g, 'cabbage', 'car')).toMatchObject({ targetQuantity: 2 })
  })

  it('a refused add writes nothing: no member, no moved target', async () => {
    addMember(g, 'roots', 'napa', 1)
    const res = await run(ADD, {
      groupId: 'leafy',
      members: [{ itemId: 'cabbage', countsAs: 4 }, { itemId: 'napa', countsAs: 4 }],
      move: true,
    })
    expect(reason(res)).toBe('ITEM_IN_OTHER_GROUP')
    expect(g.groups.state.stocks).toEqual([])
    expect(stockOf(g, 'cabbage', 'car')).toMatchObject({ targetQuantity: 2 })
  })
})

describe('removeItemGroupMember', () => {
  it('household manager removes a member; the item stays', async () => {
    const base = addMember(g, 'leafy', 'napa', 4)
    const res = await run(REMOVE, { groupId: 'leafy', itemId: 'napa', base })
    expect(res.errors).toBeUndefined()
    expect(members()).toEqual([])
    expect(g.items.state.rows.some((r) => r.id === 'napa')).toBe(true)
  })

  it('a stale base is refused with ITEM_GROUP_CHANGED', async () => {
    const base = addMember(g, 'leafy', 'napa', 4)
    const row = g.groups.state.members[0]
    if (row) row.updatedAt = g.groups.tick()
    const res = await run(REMOVE, { groupId: 'leafy', itemId: 'napa', base })
    expect(reason(res)).toBe('ITEM_GROUP_CHANGED')
    expect(members()).toEqual(['leafy:napa:4'])
  })

  it('giveBackTargets gives the group target in the member unit where its own target is 0, at House AND Car', async () => {
    const base = addMember(g, 'leafy', 'cabbage', 4)
    addGroupStock(g, { id: 'gs-house', groupId: 'leafy', locationId: 'house', targetQuantity: 8, refillThreshold: 4 })
    addGroupStock(g, { id: 'gs-car', groupId: 'leafy', locationId: 'car', targetQuantity: 6, refillThreshold: 2 })
    // The member's own target is 0 at House and Car, and 0 in the bag (no group row there)
    for (const id of ['s-cab-house', 's-cab-car']) {
      const s = g.world.stock.state.itemStocks.find((x) => x.id === id)
      if (s) Object.assign(s, { targetQuantity: 0, refillThreshold: 0 })
    }

    const res = await run(REMOVE, { groupId: 'leafy', itemId: 'cabbage', base, give: true })
    expect(res.errors).toBeUndefined()
    expect(stockOf(g, 'cabbage', 'house')).toMatchObject({ targetQuantity: 2, refillThreshold: 1 })
    expect(stockOf(g, 'cabbage', 'car')).toMatchObject({ targetQuantity: 1.5, refillThreshold: 0.5 })
    expect(stockOf(g, 'cabbage', 'bag')).toMatchObject({ targetQuantity: 0, refillThreshold: 0 })
    // The group rows do not change
    expect(groupStock('house')).toMatchObject({ targetQuantity: 8 })
  })

  it('giveBackTargets rounds to 0.1, never rounds a value above 0 down to 0, and keeps 0 at 0 (owner, 2026-12-28)', async () => {
    const base = addMember(g, 'leafy', 'cabbage', 3)
    addGroupStock(g, { id: 'gs-house', groupId: 'leafy', locationId: 'house', targetQuantity: 8, refillThreshold: 4 })
    addGroupStock(g, { id: 'gs-car', groupId: 'leafy', locationId: 'car', targetQuantity: 0.1, refillThreshold: 0 })
    for (const id of ['s-cab-house', 's-cab-car']) {
      const s = g.world.stock.state.itemStocks.find((x) => x.id === id)
      if (s) Object.assign(s, { targetQuantity: 0, refillThreshold: 0 })
    }

    const res = await run(REMOVE, { groupId: 'leafy', itemId: 'cabbage', base, give: true })
    expect(res.errors).toBeUndefined()
    // 8 / 3 = 2.666… → 2.7; 4 / 3 = 1.333… → 1.3
    expect(stockOf(g, 'cabbage', 'house')).toMatchObject({ targetQuantity: 2.7, refillThreshold: 1.3 })
    // 0.1 / 3 = 0.033… would round to 0: it becomes 0.1. A refill of 0 stays 0.
    expect(stockOf(g, 'cabbage', 'car')).toMatchObject({ targetQuantity: 0.1, refillThreshold: 0 })
  })

  it('giveBackTargets keeps an own target that is not 0', async () => {
    const base = addMember(g, 'leafy', 'cabbage', 4)
    addGroupStock(g, { id: 'gs-car', groupId: 'leafy', locationId: 'car', targetQuantity: 6, refillThreshold: 2 })
    const res = await run(REMOVE, { groupId: 'leafy', itemId: 'cabbage', base, give: true })
    expect(res.errors).toBeUndefined()
    expect(stockOf(g, 'cabbage', 'car')).toMatchObject({ targetQuantity: 2, refillThreshold: 1 })
  })

  it('household member is refused', async () => {
    const base = addMember(g, 'leafy', 'napa', 4)
    const res = await run(REMOVE, { groupId: 'leafy', itemId: 'napa', base }, HOUSEP)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(members()).toEqual(['leafy:napa:4'])
  })
})

describe('updateItemGroupMember', () => {
  it('household manager changes counts as', async () => {
    const base = addMember(g, 'leafy', 'napa', 4)
    const res = await run(UPDATE, { groupId: 'leafy', itemId: 'napa', base, countsAs: 3 })
    expect(res.errors).toBeUndefined()
    expect(members()).toEqual(['leafy:napa:3'])
  })

  it('two saves from one base: the second is refused', async () => {
    const base = addMember(g, 'leafy', 'napa', 4)
    const first = await run(UPDATE, { groupId: 'leafy', itemId: 'napa', base, countsAs: 3 })
    const second = await run(UPDATE, { groupId: 'leafy', itemId: 'napa', base, countsAs: 5 })
    expect(first.errors).toBeUndefined()
    expect(reason(second)).toBe('ITEM_GROUP_CHANGED')
    expect(members()).toEqual(['leafy:napa:3'])
  })

  it('counts as 0 is refused', async () => {
    const base = addMember(g, 'leafy', 'napa', 4)
    const res = await run(UPDATE, { groupId: 'leafy', itemId: 'napa', base, countsAs: 0 })
    expect(reason(res)).toBe('COUNTS_AS_NOT_POSITIVE')
  })

  it('household member is refused', async () => {
    const base = addMember(g, 'leafy', 'napa', 4)
    const res = await run(UPDATE, { groupId: 'leafy', itemId: 'napa', base, countsAs: 3 }, MEM)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
  })
})

describe('reorderItemGroupMembers', () => {
  it('household manager reorders the members', async () => {
    const a = addMember(g, 'leafy', 'napa', 4, 0)
    const b = addMember(g, 'leafy', 'cabbage', 4, 1)
    const res = await run(REORDER, { groupId: 'leafy', members: [{ itemId: 'cabbage', baseUpdatedAt: b }, { itemId: 'napa', baseUpdatedAt: a }] })
    expect(res.errors).toBeUndefined()
    const list = (res.data as { reorderItemGroupMembers: { members: { itemId: string }[] } }).reorderItemGroupMembers.members
    expect(list.map((m) => m.itemId)).toEqual(['cabbage', 'napa'])
  })

  it('any stale base refuses the whole reorder, and nothing moves', async () => {
    const a = addMember(g, 'leafy', 'napa', 4, 0)
    const b = addMember(g, 'leafy', 'cabbage', 4, 1)
    const row = g.groups.state.members.find((m) => m.itemId === 'napa')
    if (row) row.updatedAt = g.groups.tick()
    const res = await run(REORDER, { groupId: 'leafy', members: [{ itemId: 'cabbage', baseUpdatedAt: b }, { itemId: 'napa', baseUpdatedAt: a }] })
    expect(reason(res)).toBe('ITEM_GROUP_CHANGED')
    const order = Object.fromEntries(g.groups.state.members.map((m) => [m.itemId, m.order]))
    expect(order).toEqual({ napa: 0, cabbage: 1 })
  })
})
