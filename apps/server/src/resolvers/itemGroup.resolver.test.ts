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
  MEM,
  MGR,
  OTTO,
  seedItemGroupWorld,
  VIEW,
} from '../test/itemGroupFixtures.js'
import type { ItemGroupWorld } from '../test/itemGroupWorld.js'

// The interchangeable group reads (plan PR G1a, task G1a.3): `itemGroups`,
// `itemGroupStocks` and `itemGroupDeleteImpact`. The fixture is in
// test/itemGroupFixtures.ts.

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

const GROUPS = `query { itemGroups { id name names { lang value } unit unitNames { lang value } members { itemId countsAs order } } }`
const STOCKS = `query S($locationId: ID!, $sub: Boolean) {
  itemGroupStocks(locationId: $locationId, includeSubLocations: $sub) { id groupId locationId targetQuantity }
}`
const IMPACT = `query I($id: ID!) { itemGroupDeleteImpact(id: $id) { locationIds recipeIds } }`

beforeEach(() => {
  seedItemGroupWorld(g)
  addMember(g, 'leafy', 'cabbage', 4, 1)
  addMember(g, 'leafy', 'napa', 4, 0)
  addMember(g, 'x_group', 'x_item', 1)
  addGroupStock(g, { id: 'gs-house', groupId: 'leafy', locationId: 'house', targetQuantity: 8, refillThreshold: 4 })
  addGroupStock(g, { id: 'gs-car', groupId: 'leafy', locationId: 'car', targetQuantity: 2, refillThreshold: 1 })
  addGroupStock(g, { id: 'gs-bag', groupId: 'leafy', locationId: 'bag', targetQuantity: 1, refillThreshold: 0 })
  addGroupStock(g, { id: 'gs-other', groupId: 'x_group', locationId: 'other', targetQuantity: 3, refillThreshold: 1 })
})

describe('itemGroups', () => {
  it('household member reads the groups of their household, members in their order', async () => {
    // Given a member (the lowest household role) of hh_1
    const res = await run(GROUPS, {}, MEM)

    // Then they read hh_1's two groups, never the stranger's
    expect(res.errors).toBeUndefined()
    const groups = (res.data as { itemGroups: { id: string; members: { itemId: string }[] }[] }).itemGroups
    expect(groups.map((x) => x.id).sort()).toEqual(['leafy', 'roots'])
    const leafy = groups.find((x) => x.id === 'leafy')
    expect(leafy?.members.map((m) => m.itemId)).toEqual(['napa', 'cabbage'])
    expect(leafy).toMatchObject({ name: '葉菜', unit: '份' })
  })

  it("a stranger's household is never read", async () => {
    const res = await run(GROUPS, {}, OTTO)
    expect(res.errors).toBeUndefined()
    const groups = (res.data as { itemGroups: { id: string; members: { itemId: string }[] }[] }).itemGroups
    expect(groups.map((x) => x.id)).toEqual(['x_group'])
    expect(groups[0]?.members.map((m) => m.itemId)).toEqual(['x_item'])
  })
})

describe('itemGroupStocks', () => {
  it('location viewer reads the group rows at that location only, never Car', async () => {
    const res = await run(STOCKS, { locationId: 'house' }, VIEW)
    expect(res.errors).toBeUndefined()
    const rows = (res.data as { itemGroupStocks: { id: string }[] }).itemGroupStocks
    expect(rows.map((r) => r.id)).toEqual(['gs-house'])
  })

  it('with includeSubLocations it also returns the bag rows, each with its own location', async () => {
    const res = await run(STOCKS, { locationId: 'house', sub: true }, VIEW)
    expect(res.errors).toBeUndefined()
    const rows = (res.data as { itemGroupStocks: { id: string; locationId: string }[] }).itemGroupStocks
    expect(rows.map((r) => `${r.id}@${r.locationId}`).sort()).toEqual(['gs-bag@bag', 'gs-house@house'])
  })

  it('a person with no role at the location is refused', async () => {
    // Given CARP holds a role at Car only, and MGR holds no location role
    for (const userId of [CARP, MGR]) {
      const res = await run(STOCKS, { locationId: 'house' }, userId)
      expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    }
  })

  it("a stranger's location is refused", async () => {
    const res = await run(STOCKS, { locationId: 'other' }, HOUSEP)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
  })
})

describe('itemGroupDeleteImpact', () => {
  it('names the locations with a target and the recipes with a group line', async () => {
    // Given a recipe line for the group, and an inactive row at Car
    g.groups.addLine({ recipeId: 'soup', groupId: 'leafy', defaultAmount: 1 })
    const car = g.groups.state.stocks.find((s) => s.id === 'gs-car')
    if (car) car.isActive = false

    const res = await run(IMPACT, { id: 'leafy' }, MEM)
    expect(res.errors).toBeUndefined()
    expect(res.data).toEqual({ itemGroupDeleteImpact: { locationIds: ['bag', 'house'], recipeIds: ['soup'] } })
  })

  it("a stranger's group is refused", async () => {
    const res = await run(IMPACT, { id: 'x_group' }, MEM)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
  })
})
