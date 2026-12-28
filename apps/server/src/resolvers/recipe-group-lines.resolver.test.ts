import { ApolloServer } from '@apollo/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'
import { MEM, MGR, seedItemGroupWorld } from '../test/itemGroupFixtures.js'
import type { ItemGroupWorld } from '../test/itemGroupWorld.js'

// `Recipe.groupLines` (plan PR G1b, task G1b.1): a recipe line that names an
// interchangeable group ("葉菜, 1 份", design 2.1 and Q8).
//
// - Absent `groupLines` = keep the lines as they are (an old web bundle never
//   sends it). A list replaces them.
// - A catalog write: household `manager`. Group ids go through
//   `requireCatalogIds`, before any write.
// - `defaultAmount` must be above 0.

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

const CREATE = `mutation C($lines: [RecipeGroupLineInput!]) {
  createRecipe(name: "salad", groupLines: $lines) { id groupLines { groupId defaultAmount order } }
}`
const UPDATE = `mutation U($id: ID!, $name: String, $lines: [RecipeGroupLineInput!]) {
  updateRecipe(id: $id, name: $name, groupLines: $lines) { id name groupLines { groupId defaultAmount order } }
}`
const READ = `query R { recipes { id groupLines { groupId defaultAmount order } } }`
const DELETE = `mutation D($id: ID!) { deleteRecipe(id: $id) }`

const lines = (recipeId = 'soup') =>
  g.groups.state.lines
    .filter((l) => l.recipeId === recipeId)
    .map((l) => `${l.groupId}:${l.defaultAmount}:${l.order}`)
    .sort()
const reason = (res: { errors?: readonly { extensions?: Record<string, unknown> }[] }) => res.errors?.[0]?.extensions?.reason
const code = (res: { errors?: readonly { extensions?: Record<string, unknown> }[] }) => res.errors?.[0]?.extensions?.code

beforeEach(() => seedItemGroupWorld(g))

describe('Recipe.groupLines', () => {
  it('household manager creates a recipe with group lines, in the order sent', async () => {
    const res = await run(CREATE, { lines: [{ groupId: 'roots', defaultAmount: 2 }, { groupId: 'leafy', defaultAmount: 1 }] })
    expect(res.errors).toBeUndefined()
    const created = res.data?.createRecipe as { id: string; groupLines: unknown[] }
    expect(created.groupLines).toEqual([
      { groupId: 'roots', defaultAmount: 2, order: 0 },
      { groupId: 'leafy', defaultAmount: 1, order: 1 },
    ])
    expect(lines(created.id)).toEqual(['leafy:1:1', 'roots:2:0'])
  })

  it('a list replaces the group lines', async () => {
    g.groups.addLine({ recipeId: 'soup', groupId: 'leafy', defaultAmount: 1 })
    const res = await run(UPDATE, { id: 'soup', lines: [{ groupId: 'roots', defaultAmount: 0.5 }] })
    expect(res.errors).toBeUndefined()
    expect(lines()).toEqual(['roots:0.5:0'])
  })

  it('an empty list removes every group line', async () => {
    g.groups.addLine({ recipeId: 'soup', groupId: 'leafy', defaultAmount: 1 })
    const res = await run(UPDATE, { id: 'soup', lines: [] })
    expect(res.errors).toBeUndefined()
    expect(lines()).toEqual([])
  })

  it('an update without groupLines keeps them (an old web bundle never sends it)', async () => {
    g.groups.addLine({ recipeId: 'soup', groupId: 'leafy', defaultAmount: 1 })
    const res = await run(UPDATE, { id: 'soup', name: 'miso soup' })
    expect(res.errors).toBeUndefined()
    expect(res.data?.updateRecipe).toMatchObject({ name: 'miso soup', groupLines: [{ groupId: 'leafy', defaultAmount: 1 }] })
    expect(lines()).toEqual(['leafy:1:0'])
  })

  it('the recipes query answers the group lines, sorted by order', async () => {
    g.groups.addLine({ recipeId: 'soup', groupId: 'leafy', defaultAmount: 1, order: 1 })
    g.groups.addLine({ recipeId: 'soup', groupId: 'roots', defaultAmount: 3, order: 0 })
    const res = await run(READ, {}, MEM)
    expect(res.errors).toBeUndefined()
    expect(res.data?.recipes).toEqual([
      {
        id: 'soup',
        groupLines: [
          { groupId: 'roots', defaultAmount: 3, order: 0 },
          { groupId: 'leafy', defaultAmount: 1, order: 1 },
        ],
      },
    ])
  })

  it("a stranger's group id is FORBIDDEN, and nothing is written", async () => {
    g.groups.addLine({ recipeId: 'soup', groupId: 'leafy', defaultAmount: 1 })
    const res = await run(UPDATE, { id: 'soup', name: 'changed', lines: [{ groupId: 'x_group', defaultAmount: 1 }] })
    expect(code(res)).toBe('FORBIDDEN')
    expect(lines()).toEqual(['leafy:1:0'])
    expect(g.recipes.state.rows.find((r) => r.id === 'soup')?.name).toBe('soup')
  })

  it('an amount of 0 or below is refused with AMOUNT_NOT_POSITIVE, and nothing is written', async () => {
    g.groups.addLine({ recipeId: 'soup', groupId: 'leafy', defaultAmount: 1 })
    for (const defaultAmount of [0, -1]) {
      const res = await run(UPDATE, { id: 'soup', lines: [{ groupId: 'roots', defaultAmount }] })
      expect(reason(res)).toBe('AMOUNT_NOT_POSITIVE')
    }
    expect(lines()).toEqual(['leafy:1:0'])
  })

  it('a group named twice is refused with ITEM_GROUP_REPEATED', async () => {
    const res = await run(UPDATE, {
      id: 'soup',
      lines: [{ groupId: 'leafy', defaultAmount: 1 }, { groupId: 'leafy', defaultAmount: 2 }],
    })
    expect(reason(res)).toBe('ITEM_GROUP_REPEATED')
    expect(lines()).toEqual([])
  })

  it('household member is refused', async () => {
    const res = await run(UPDATE, { id: 'soup', lines: [{ groupId: 'leafy', defaultAmount: 1 }] }, MEM)
    expect(code(res)).toBe('FORBIDDEN')
    expect(lines()).toEqual([])
  })

  it('a recipe delete removes its group lines', async () => {
    g.groups.addLine({ recipeId: 'soup', groupId: 'leafy', defaultAmount: 1 })
    const res = await run(DELETE, { id: 'soup' })
    expect(res.errors).toBeUndefined()
    expect(lines()).toEqual([])
  })
})
