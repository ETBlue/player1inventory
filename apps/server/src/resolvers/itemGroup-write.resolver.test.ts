import { ApolloServer } from '@apollo/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'
import { addGroupStock, addMember, MEM, MGR, OTTO, seedItemGroupWorld } from '../test/itemGroupFixtures.js'
import type { ItemGroupWorld } from '../test/itemGroupWorld.js'

// The group writes (plan PR G1a, task G1a.4): `createItemGroup`,
// `updateItemGroup` with the `ITEM_GROUP_CHANGED` guard, `deleteItemGroup`.
// Every one asks household `manager` (the catalog rule, GQ1 C).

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

const CREATE = `mutation C($names: [LocalizedNameInput!]!, $description: String, $unitNames: [LocalizedNameInput!]) {
  createItemGroup(names: $names, description: $description, unitNames: $unitNames) { id name unit updatedAt }
}`
const UPDATE = `mutation U($id: ID!, $base: String!, $names: [LocalizedNameInput!], $description: String, $unitNames: [LocalizedNameInput!]) {
  updateItemGroup(id: $id, baseUpdatedAt: $base, names: $names, description: $description, unitNames: $unitNames) { id name description unit updatedAt }
}`
const UPDATE_NO_BASE = `mutation U($id: ID!) { updateItemGroup(id: $id, names: [{ lang: "en", value: "x" }]) { id } }`
const DELETE = `mutation D($id: ID!) { deleteItemGroup(id: $id) }`

const stored = (id: string) => g.groups.state.groups.find((x) => x.id === id)
const baseOf = (id: string) => stored(id)?.updatedAt.toISOString()

beforeEach(() => seedItemGroupWorld(g))

describe('createItemGroup', () => {
  it('household manager with no location role creates a group, with its name mirror and unit', async () => {
    const res = await run(CREATE, {
      names: [{ lang: 'tw', value: '葉菜' }, { lang: 'en', value: 'Leafy greens' }],
      description: '  Any leafy vegetable  ',
      unitNames: [{ lang: 'tw', value: '份' }],
    })
    expect(res.errors).toBeUndefined()
    const id = (res.data as { createItemGroup: { id: string } }).createItemGroup.id
    // The mirror `name` is always written with `names`, the unit with its map
    expect(stored(id)).toMatchObject({
      householdId: 'hh_1',
      names: { tw: '葉菜', en: 'Leafy greens' },
      unit: '份',
      unitNames: { tw: '份' },
      description: 'Any leafy vegetable',
    })
    expect(typeof stored(id)?.name).toBe('string')
    expect(stored(id)?.name.length).toBeGreaterThan(0)
  })

  it('household member is refused', async () => {
    const res = await run(CREATE, { names: [{ lang: 'en', value: 'x' }] }, MEM)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(g.groups.state.groups).toHaveLength(3)
  })

  it('a name with no value is refused', async () => {
    const res = await run(CREATE, { names: [{ lang: 'en', value: '  ' }] })
    expect(res.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'NAME_REQUIRED' })
  })
})

describe('updateItemGroup', () => {
  it('household manager renames a group: names and the mirror change together', async () => {
    const res = await run(UPDATE, { id: 'leafy', base: baseOf('leafy'), names: [{ lang: 'en', value: 'Greens' }] })
    expect(res.errors).toBeUndefined()
    expect(stored('leafy')).toMatchObject({ names: { en: 'Greens' }, name: 'Greens' })
  })

  it('only the fields sent change', async () => {
    const res = await run(UPDATE, { id: 'leafy', base: baseOf('leafy'), description: 'Soft leaves' })
    expect(res.errors).toBeUndefined()
    expect(stored('leafy')).toMatchObject({ names: { tw: '葉菜', en: 'leafy greens' }, unit: '份', description: 'Soft leaves' })
  })

  it('unitNames [] clears the unit', async () => {
    const res = await run(UPDATE, { id: 'leafy', base: baseOf('leafy'), unitNames: [] })
    expect(res.errors).toBeUndefined()
    expect(stored('leafy')).toMatchObject({ unit: null, unitNames: {} })
  })

  it('two saves from one baseUpdatedAt: the second is refused and changes nothing', async () => {
    // Given two people opened the group at the same time
    const base = baseOf('leafy')

    // When the first saves a name, then the second saves another
    const first = await run(UPDATE, { id: 'leafy', base, names: [{ lang: 'en', value: 'First' }] })
    const second = await run(UPDATE, { id: 'leafy', base, names: [{ lang: 'en', value: 'Second' }] }, 'user_owner')

    // Then the first is kept and the second is refused with ITEM_GROUP_CHANGED
    expect(first.errors).toBeUndefined()
    expect(second.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'ITEM_GROUP_CHANGED' })
    expect(stored('leafy')?.names).toEqual({ en: 'First' })
  })

  it('a missing baseUpdatedAt is refused (never "last save wins")', async () => {
    const res = await run(UPDATE_NO_BASE, { id: 'leafy' })
    expect(res.errors?.length).toBeGreaterThan(0)
    expect(stored('leafy')?.names).toEqual({ tw: '葉菜', en: 'leafy greens' })
  })

  it('household member is refused', async () => {
    const res = await run(UPDATE, { id: 'leafy', base: baseOf('leafy'), names: [{ lang: 'en', value: 'x' }] }, MEM)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
  })

  it("a stranger's group is refused", async () => {
    const res = await run(UPDATE, { id: 'x_group', base: baseOf('x_group'), names: [{ lang: 'en', value: 'x' }] })
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(stored('x_group')?.names).toEqual({ en: 'stranger group' })
  })
})

describe('deleteItemGroup', () => {
  it('household manager deletes a group: members, targets and recipe lines go, the items stay', async () => {
    addMember(g, 'leafy', 'napa', 4)
    addGroupStock(g, { id: 'gs-house', groupId: 'leafy', locationId: 'house', targetQuantity: 8, refillThreshold: 4 })
    g.groups.addLine({ recipeId: 'soup', groupId: 'leafy', defaultAmount: 1 })

    const res = await run(DELETE, { id: 'leafy' })
    expect(res.errors).toBeUndefined()
    expect(res.data).toEqual({ deleteItemGroup: true })
    expect(stored('leafy')).toBeUndefined()
    expect(g.groups.state.members).toEqual([])
    expect(g.groups.state.stocks).toEqual([])
    expect(g.groups.state.lines).toEqual([])
    expect(g.items.state.rows.some((r) => r.id === 'napa')).toBe(true)
  })

  it("a stranger's group is not deleted", async () => {
    const res = await run(DELETE, { id: 'x_group' })
    expect(res.data).toEqual({ deleteItemGroup: false })
    expect(stored('x_group')).toBeDefined()
  })

  it('household member is refused', async () => {
    const res = await run(DELETE, { id: 'leafy' }, MEM)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(stored('leafy')).toBeDefined()
  })

  it("a stranger's owner cannot delete hh_1's group", async () => {
    const res = await run(DELETE, { id: 'leafy' }, OTTO)
    expect(res.data).toEqual({ deleteItemGroup: false })
    expect(stored('leafy')).toBeDefined()
  })
})
