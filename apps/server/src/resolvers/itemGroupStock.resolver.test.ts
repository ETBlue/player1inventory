import { ApolloServer } from '@apollo/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'
import {
  addGroupStock,
  addMember,
  CARP,
  HOUSEP,
  MGR,
  seedItemGroupWorld,
  stockOf,
  VIEW,
} from '../test/itemGroupFixtures.js'
import type { ItemGroupWorld } from '../test/itemGroupWorld.js'

// `setItemGroupStock` (plan PR G1a, task G1a.6): the group's own target,
// refill level and "Active at" at ONE location. The LOCATION rule, like an
// item target (owner answer GQ3 A): `participant` at that location. The
// optional `memberStocks` saves the members' stock at the same location in
// the same transaction (design 4.3), as a stock count.

vi.mock('../lib/prisma.js', async () => {
  const { createItemGroupWorld } = await import('../test/itemGroupWorld.js')
  const g = createItemGroupWorld()
  return { prisma: { ...g.world.client, $g: g } }
})

import { prisma } from '../lib/prisma.js'

const g = (prisma as unknown as { $g: ItemGroupWorld }).$g
const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown> = {}, userId = HOUSEP) {
  const res = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

const SET = `mutation S($groupId: ID!, $locationId: ID!, $base: String, $isActive: Boolean, $target: Float, $refill: Float, $memberStocks: [ItemGroupMemberStockInput!]) {
  setItemGroupStock(groupId: $groupId, locationId: $locationId, baseUpdatedAt: $base, isActive: $isActive,
    targetQuantity: $target, refillThreshold: $refill, memberStocks: $memberStocks) {
    id groupId locationId isActive targetQuantity refillThreshold updatedAt
  }
}`

const groupStock = (locationId: string) => g.groups.state.stocks.find((s) => s.groupId === 'leafy' && s.locationId === locationId)
const reason = (res: { errors?: readonly { extensions?: Record<string, unknown> }[] }) => res.errors?.[0]?.extensions?.reason

beforeEach(() => {
  seedItemGroupWorld(g)
  addMember(g, 'leafy', 'napa', 4)
  addMember(g, 'leafy', 'cabbage', 4)
})

describe('setItemGroupStock', () => {
  it('location participant creates the group row at House (base null = no row)', async () => {
    const res = await run(SET, { groupId: 'leafy', locationId: 'house', base: null, target: 8, refill: 4 })
    expect(res.errors).toBeUndefined()
    expect(groupStock('house')).toMatchObject({ targetQuantity: 8, refillThreshold: 4, isActive: true })
    expect(groupStock('car')).toBeUndefined()
  })

  it('location participant updates the row from its base; absent fields stay', async () => {
    const base = addGroupStock(g, { id: 'gs-house', groupId: 'leafy', locationId: 'house', targetQuantity: 8, refillThreshold: 4 })
    const res = await run(SET, { groupId: 'leafy', locationId: 'house', base, isActive: false })
    expect(res.errors).toBeUndefined()
    expect(groupStock('house')).toMatchObject({ targetQuantity: 8, refillThreshold: 4, isActive: false })
  })

  it('location viewer is refused', async () => {
    const res = await run(SET, { groupId: 'leafy', locationId: 'house', base: null, target: 8 }, VIEW)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(groupStock('house')).toBeUndefined()
  })

  it('a participant at Car only is refused at House', async () => {
    const res = await run(SET, { groupId: 'leafy', locationId: 'house', base: null, target: 8 }, CARP)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(groupStock('house')).toBeUndefined()
  })

  it('a household manager with no role at House is refused (the location rule, GQ3 A)', async () => {
    const res = await run(SET, { groupId: 'leafy', locationId: 'house', base: null, target: 8 }, MGR)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
  })

  it('a bag inside House works with the role of its top', async () => {
    const res = await run(SET, { groupId: 'leafy', locationId: 'bag', base: null, target: 1 })
    expect(res.errors).toBeUndefined()
    expect(groupStock('bag')).toMatchObject({ targetQuantity: 1 })
  })

  it("a stranger's group is refused", async () => {
    const res = await run(SET, { groupId: 'x_group', locationId: 'house', base: null, target: 1 })
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
  })

  it('a negative target is refused', async () => {
    const res = await run(SET, { groupId: 'leafy', locationId: 'house', base: null, target: -1 })
    expect(reason(res)).toBe('ITEM_GROUP_AMOUNT_NEGATIVE')
  })

  it('two creates from base null: the second is refused', async () => {
    const first = await run(SET, { groupId: 'leafy', locationId: 'house', base: null, target: 8 })
    const second = await run(SET, { groupId: 'leafy', locationId: 'house', base: null, target: 3 }, 'user_owner')
    expect(first.errors).toBeUndefined()
    expect(reason(second)).toBe('ITEM_GROUP_CHANGED')
    expect(groupStock('house')).toMatchObject({ targetQuantity: 8 })
  })

  it('two saves from one base: the second is refused, and neither its target nor its member rows are written', async () => {
    const base = addGroupStock(g, { id: 'gs-house', groupId: 'leafy', locationId: 'house', targetQuantity: 8, refillThreshold: 4 })

    const first = await run(SET, { groupId: 'leafy', locationId: 'house', base, target: 10 })
    const second = await run(
      SET,
      {
        groupId: 'leafy',
        locationId: 'house',
        base,
        target: 3,
        memberStocks: [{ itemId: 'cabbage', stock: { packedQuantity: 7, unpackedQuantity: 0 } }],
      },
      'user_owner',
    )
    expect(first.errors).toBeUndefined()
    expect(reason(second)).toBe('ITEM_GROUP_CHANGED')
    expect(groupStock('house')).toMatchObject({ targetQuantity: 10 })
    expect(stockOf(g, 'cabbage', 'house')).toMatchObject({ packedQuantity: 1 })
    expect(g.logs.state.logs).toEqual([])
  })

  it('memberStocks saves the members at the same location in one save, as a stock count', async () => {
    const res = await run(SET, {
      groupId: 'leafy',
      locationId: 'house',
      base: null,
      target: 8,
      memberStocks: [
        { itemId: 'cabbage', stock: { packedQuantity: 2, unpackedQuantity: 0 } },
        { itemId: 'napa', stock: { targetQuantity: 3 } },
      ],
    })
    expect(res.errors).toBeUndefined()
    // An amount sets lastCheckedAt and writes one stockCount log; a target does not
    expect(stockOf(g, 'cabbage', 'house')).toMatchObject({ packedQuantity: 2 })
    expect(stockOf(g, 'cabbage', 'house')?.lastCheckedAt).toBeInstanceOf(Date)
    expect(stockOf(g, 'napa', 'house')).toMatchObject({ targetQuantity: 3, unpackedQuantity: 0.5 })
    expect(stockOf(g, 'napa', 'house')?.lastCheckedAt ?? null).toBeNull()
    expect(g.logs.state.logs.map((l) => `${l.itemId}@${l.locationId}:${l.delta}:${l.logKey}`)).toEqual([
      'cabbage@house:1:stockCount',
    ])
    // Car is untouched
    expect(stockOf(g, 'cabbage', 'car')).toMatchObject({ packedQuantity: 3 })
  })

  it("a member item of a stranger's household is refused, and nothing is written", async () => {
    const res = await run(SET, {
      groupId: 'leafy',
      locationId: 'house',
      base: null,
      target: 8,
      memberStocks: [{ itemId: 'x_item', stock: { packedQuantity: 1 } }],
    })
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(groupStock('house')).toBeUndefined()
  })
})
