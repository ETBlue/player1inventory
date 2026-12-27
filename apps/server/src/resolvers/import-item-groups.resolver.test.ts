import { ApolloServer } from '@apollo/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { type ChangeEvent, liveEvents } from '../lib/liveEvents.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'
import { addGroupStock, addMember, MEM, MGR, seedItemGroupWorld } from '../test/itemGroupFixtures.js'
import type { ItemGroupWorld } from '../test/itemGroupWorld.js'

// The imports of interchangeable groups (plan PR G1b, task G1b.4; design
// 6.3): groups, then members, then group stock rows, and the group lines of
// a recipe. Every answer lists only the rows written, so the web counts a
// skipped row as "sent minus written".
//
// OWNER is the household owner and an organizer at House and Car, so the
// stock imports pass the location check. MGR is a household manager with NO
// location role anywhere.
const OWNER = 'user_owner'

vi.mock('../lib/prisma.js', async () => {
  const { createItemGroupWorld } = await import('../test/itemGroupWorld.js')
  const g = createItemGroupWorld()
  return { prisma: { ...g.world.client, $g: g } }
})

import { prisma } from '../lib/prisma.js'

const g = (prisma as unknown as { $g: ItemGroupWorld }).$g
const server = new ApolloServer<Context>({ typeDefs, resolvers })

type Result = { data?: Record<string, unknown> | null; errors?: readonly { extensions?: Record<string, unknown> }[] }

async function run(query: string, variables: Record<string, unknown> = {}, userId = MGR): Promise<Result> {
  const res = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult as Result
}

const GROUPS = (op: 'Create' | 'Upsert') => `mutation G($rows: [ItemGroupInput!]!) {
  bulk${op}ItemGroups(itemGroups: $rows) { id name names { lang value } unit members { itemId } }
}`
const MEMBERS = (op: 'Create' | 'Upsert') => `mutation M($rows: [ItemGroupMemberImportInput!]!) {
  bulk${op}ItemGroupMembers(members: $rows) { groupId itemId countsAs order }
}`
const STOCKS = (op: 'Create' | 'Upsert') => `mutation S($rows: [ItemGroupStockImportInput!]!) {
  bulk${op}ItemGroupStocks(itemGroupStocks: $rows) { id groupId locationId isActive targetQuantity refillThreshold }
}`
const RECIPES = (op: 'Create' | 'Upsert') => `mutation R($rows: [RecipeInput!]!) {
  bulk${op}Recipes(recipes: $rows) { id groupLines { groupId defaultAmount order } }
}`

const code = (res: Result) => res.errors?.[0]?.extensions?.code
const reason = (res: Result) => res.errors?.[0]?.extensions?.reason
const groupIds = () => g.groups.state.groups.map((x) => x.id).sort()
const members = () => g.groups.state.members.map((m) => `${m.groupId}:${m.itemId}:${m.countsAs}`).sort()
const stocks = () =>
  g.groups.state.stocks.map((s) => `${s.id}:${s.groupId}@${s.locationId}=${s.targetQuantity}/${s.refillThreshold}`).sort()
const lines = (recipeId: string) =>
  g.groups.state.lines
    .filter((l) => l.recipeId === recipeId)
    .map((l) => `${l.groupId}:${l.defaultAmount}:${l.order}`)
    .sort()

const herbs = { id: 'herbs', name: '香草', names: [{ lang: 'tw', value: '香草' }, { lang: 'en', value: 'herbs' }], unitNames: [{ lang: 'tw', value: '把' }] }

beforeEach(() => seedItemGroupWorld(g))

describe('bulkCreateItemGroups / bulkUpsertItemGroups', () => {
  it('household manager imports a new group, with its names and unit', async () => {
    const res = await run(GROUPS('Create'), { rows: [herbs] })
    expect(res.errors).toBeUndefined()
    expect(res.data?.bulkCreateItemGroups).toEqual([
      { id: 'herbs', name: 'herbs', names: [{ lang: 'en', value: 'herbs' }, { lang: 'tw', value: '香草' }], unit: '把', members: [] },
    ])
    expect(g.groups.state.groups.find((x) => x.id === 'herbs')).toMatchObject({ householdId: 'hh_1', names: { tw: '香草', en: 'herbs' } })
  })

  it('household member is refused, and nothing is written', async () => {
    const res = await run(GROUPS('Create'), { rows: [herbs] }, MEM)
    expect(code(res)).toBe('FORBIDDEN')
    expect(groupIds()).toEqual(['leafy', 'roots', 'x_group'])
  })

  it("a group id another household holds is FORBIDDEN, and nothing of the batch is written", async () => {
    const res = await run(GROUPS('Upsert'), { rows: [herbs, { id: 'x_group', name: 'mine now', names: [{ lang: 'en', value: 'mine now' }] }] })
    expect(code(res)).toBe('FORBIDDEN')
    expect(groupIds()).toEqual(['leafy', 'roots', 'x_group'])
    expect(g.groups.state.groups.find((x) => x.id === 'x_group')?.name).toBe('stranger group')
  })

  it('create skips a group the household has; upsert replaces its names', async () => {
    const row = { id: 'roots', name: '根莖類', names: [{ lang: 'tw', value: '根莖類' }] }
    const created = await run(GROUPS('Create'), { rows: [row] })
    expect(created.data?.bulkCreateItemGroups).toEqual([])
    expect(g.groups.state.groups.find((x) => x.id === 'roots')?.names).toEqual({ en: 'roots' })

    const replaced = await run(GROUPS('Upsert'), { rows: [row] })
    expect(replaced.errors).toBeUndefined()
    expect(g.groups.state.groups.find((x) => x.id === 'roots')).toMatchObject({ name: '根莖類', names: { tw: '根莖類' }, householdId: 'hh_1' })
  })
})

describe('bulkCreateItemGroupMembers / bulkUpsertItemGroupMembers', () => {
  it('the order matters: members before their group are skipped; groups, then members, then stock rows land', async () => {
    const memberRows = [{ groupId: 'herbs', itemId: 'radish', countsAs: 1 }]
    // Members first: the group is not there yet, so the row is skipped.
    const early = await run(MEMBERS('Create'), { rows: memberRows })
    expect(early.data?.bulkCreateItemGroupMembers).toEqual([])

    await run(GROUPS('Create'), { rows: [herbs] })
    const res = await run(MEMBERS('Create'), { rows: memberRows })
    expect(res.data?.bulkCreateItemGroupMembers).toEqual([{ groupId: 'herbs', itemId: 'radish', countsAs: 1, order: 0 }])
    const stock = await run(
      STOCKS('Create'),
      { rows: [{ id: 'gs-herbs-house', groupId: 'herbs', locationId: 'house', targetQuantity: 2, refillThreshold: 1 }] },
      OWNER,
    )
    expect(stock.errors).toBeUndefined()
    expect(members()).toEqual(['herbs:radish:1'])
    expect(stocks()).toEqual(['gs-herbs-house:herbs@house=2/1'])
  })

  it('skips an item the household does not have, a non-consumable item, and an item in another group', async () => {
    addMember(g, 'roots', 'radish', 1)
    const res = await run(MEMBERS('Create'), {
      rows: [
        { groupId: 'leafy', itemId: 'napa', countsAs: 4 },
        { groupId: 'leafy', itemId: 'ghost', countsAs: 1 },
        { groupId: 'leafy', itemId: 'x_item', countsAs: 1 },
        { groupId: 'leafy', itemId: 'cup', countsAs: 1 },
        { groupId: 'leafy', itemId: 'radish', countsAs: 1 },
      ],
    })
    expect(res.errors).toBeUndefined()
    // 5 sent, 1 written: the web shows 4 skipped.
    expect(res.data?.bulkCreateItemGroupMembers).toEqual([{ groupId: 'leafy', itemId: 'napa', countsAs: 4, order: 0 }])
    expect(members()).toEqual(['leafy:napa:4', 'roots:radish:1'])
  })

  it('skips a member whose group is missing', async () => {
    const res = await run(MEMBERS('Create'), { rows: [{ groupId: 'ghost_group', itemId: 'napa', countsAs: 4 }] })
    expect(res.errors).toBeUndefined()
    expect(res.data?.bulkCreateItemGroupMembers).toEqual([])
  })

  it("a group id of another household is FORBIDDEN, and nothing is written", async () => {
    const res = await run(MEMBERS('Create'), {
      rows: [{ groupId: 'leafy', itemId: 'napa', countsAs: 4 }, { groupId: 'x_group', itemId: 'cabbage', countsAs: 1 }],
    })
    expect(code(res)).toBe('FORBIDDEN')
    expect(members()).toEqual([])
  })

  it('create keeps a member that is already in the group; upsert replaces its "counts as"', async () => {
    addMember(g, 'leafy', 'napa', 4)
    const kept = await run(MEMBERS('Create'), { rows: [{ groupId: 'leafy', itemId: 'napa', countsAs: 3 }] })
    expect(kept.data?.bulkCreateItemGroupMembers).toEqual([])
    expect(members()).toEqual(['leafy:napa:4'])

    const replaced = await run(MEMBERS('Upsert'), { rows: [{ groupId: 'leafy', itemId: 'napa', countsAs: 3 }] })
    expect(replaced.errors).toBeUndefined()
    expect(members()).toEqual(['leafy:napa:3'])
  })

  it('"counts as" of 0 refuses the whole batch', async () => {
    const res = await run(MEMBERS('Create'), {
      rows: [{ groupId: 'leafy', itemId: 'napa', countsAs: 4 }, { groupId: 'leafy', itemId: 'cabbage', countsAs: 0 }],
    })
    expect(reason(res)).toBe('COUNTS_AS_NOT_POSITIVE')
    expect(members()).toEqual([])
  })
})

describe('bulkCreateItemGroupStocks / bulkUpsertItemGroupStocks', () => {
  it('a row whose location is missing is skipped; the others land', async () => {
    const res = await run(
      STOCKS('Create'),
      {
        rows: [
          { id: 'gs-1', groupId: 'leafy', locationId: 'house', targetQuantity: 8, refillThreshold: 4 },
          { id: 'gs-2', groupId: 'leafy', locationId: 'ghost_location', targetQuantity: 1, refillThreshold: 0 },
        ],
      },
      OWNER,
    )
    expect(res.errors).toBeUndefined()
    expect(stocks()).toEqual(['gs-1:leafy@house=8/4'])
  })

  it('a manager with no role at the location is FORBIDDEN, and nothing is written', async () => {
    const res = await run(STOCKS('Create'), {
      rows: [{ id: 'gs-1', groupId: 'leafy', locationId: 'house', targetQuantity: 8, refillThreshold: 4 }],
    })
    expect(code(res)).toBe('FORBIDDEN')
    expect(stocks()).toEqual([])
  })

  it("a location of another household is FORBIDDEN", async () => {
    const res = await run(
      STOCKS('Create'),
      { rows: [{ id: 'gs-1', groupId: 'leafy', locationId: 'other', targetQuantity: 8, refillThreshold: 4 }] },
      OWNER,
    )
    expect(code(res)).toBe('FORBIDDEN')
    expect(stocks()).toEqual([])
  })

  it("a row id another household's row holds is FORBIDDEN, so the import cannot take it over", async () => {
    addGroupStock(g, { id: 'gs-x', groupId: 'x_group', locationId: 'other', targetQuantity: 5, refillThreshold: 1 })
    const res = await run(
      STOCKS('Upsert'),
      { rows: [{ id: 'gs-x', groupId: 'leafy', locationId: 'house', targetQuantity: 8, refillThreshold: 4 }] },
      OWNER,
    )
    expect(code(res)).toBe('FORBIDDEN')
    expect(stocks()).toEqual(['gs-x:x_group@other=5/1'])
  })

  it('create skips a group and location that has a row; upsert replaces its numbers', async () => {
    addGroupStock(g, { id: 'gs-house', groupId: 'leafy', locationId: 'house', targetQuantity: 8, refillThreshold: 4 })
    const row = { id: 'gs-file', groupId: 'leafy', locationId: 'house', targetQuantity: 6, refillThreshold: 2 }
    const kept = await run(STOCKS('Create'), { rows: [row] }, OWNER)
    expect(kept.data?.bulkCreateItemGroupStocks).toEqual([])
    expect(stocks()).toEqual(['gs-house:leafy@house=8/4'])

    const replaced = await run(STOCKS('Upsert'), { rows: [row] }, OWNER)
    expect(replaced.errors).toBeUndefined()
    expect(stocks()).toEqual(['gs-house:leafy@house=6/2'])
  })

  it('a negative target refuses the whole batch', async () => {
    const res = await run(
      STOCKS('Create'),
      { rows: [{ id: 'gs-1', groupId: 'leafy', locationId: 'house', targetQuantity: -1, refillThreshold: 0 }] },
      OWNER,
    )
    expect(reason(res)).toBe('ITEM_GROUP_AMOUNT_NEGATIVE')
    expect(stocks()).toEqual([])
  })
})

describe('recipe group lines in an import', () => {
  it('bulkCreateRecipes keeps a line of a household group and skips a missing or another household\'s group', async () => {
    const res = await run(RECIPES('Create'), {
      rows: [
        {
          id: 'stew',
          name: 'stew',
          items: [],
          groupLines: [
            { groupId: 'x_group', defaultAmount: 1 },
            { groupId: 'leafy', defaultAmount: 2 },
            { groupId: 'ghost_group', defaultAmount: 1 },
          ],
        },
      ],
    })
    expect(res.errors).toBeUndefined()
    expect(res.data?.bulkCreateRecipes).toEqual([{ id: 'stew', groupLines: [{ groupId: 'leafy', defaultAmount: 2, order: 0 }] }])
    expect(lines('stew')).toEqual(['leafy:2:0'])
  })

  it('bulkUpsertRecipes without groupLines keeps them (an old backup); with a list replaces them', async () => {
    g.groups.addLine({ recipeId: 'soup', groupId: 'leafy', defaultAmount: 1 })
    const old = await run(RECIPES('Upsert'), { rows: [{ id: 'soup', name: 'soup', items: [] }] })
    expect(old.errors).toBeUndefined()
    expect(lines('soup')).toEqual(['leafy:1:0'])

    const replaced = await run(RECIPES('Upsert'), { rows: [{ id: 'soup', name: 'soup', items: [], groupLines: [{ groupId: 'roots', defaultAmount: 3 }] }] })
    expect(replaced.errors).toBeUndefined()
    expect(lines('soup')).toEqual(['roots:3:0'])
  })
})

describe('the live events of the group imports', () => {
  let seen: ChangeEvent[] = []
  let unsubscribe: () => void = () => undefined
  beforeEach(() => {
    seen = []
    unsubscribe = liveEvents.subscribe((event) => {
      seen.push(event)
    })
  })
  afterEach(() => unsubscribe())
  const kinds = () => seen.map((e) => `${e.kind}@${e.locationId ?? 'household'}`).sort()

  it('groups and members publish CATALOG once each; stock rows publish STOCK where written', async () => {
    await run(GROUPS('Create'), { rows: [herbs] })
    await run(MEMBERS('Create'), { rows: [{ groupId: 'herbs', itemId: 'radish', countsAs: 1 }] })
    await run(
      STOCKS('Create'),
      {
        rows: [
          { id: 'gs-h', groupId: 'herbs', locationId: 'house', targetQuantity: 1, refillThreshold: 0 },
          { id: 'gs-c', groupId: 'herbs', locationId: 'car', targetQuantity: 1, refillThreshold: 0 },
        ],
      },
      OWNER,
    )
    expect(kinds()).toEqual(['CATALOG@household', 'CATALOG@household', 'STOCK@car', 'STOCK@house'])
  })

  it('an import that writes nothing publishes nothing', async () => {
    await run(GROUPS('Create'), { rows: [{ id: 'roots', name: 'roots', names: [{ lang: 'en', value: 'roots' }] }] })
    await run(MEMBERS('Create'), { rows: [{ groupId: 'ghost_group', itemId: 'napa', countsAs: 1 }] })
    expect(seen).toEqual([])
  })
})

describe('the role gate of the group imports (households H4 task E.3, decision T8)', () => {
  const cases = [
    { field: 'bulkCreateItemGroups', query: GROUPS('Create'), rows: [herbs] },
    { field: 'bulkUpsertItemGroups', query: GROUPS('Upsert'), rows: [herbs] },
    { field: 'bulkCreateItemGroupMembers', query: MEMBERS('Create'), rows: [{ groupId: 'leafy', itemId: 'napa', countsAs: 4 }] },
    { field: 'bulkUpsertItemGroupMembers', query: MEMBERS('Upsert'), rows: [{ groupId: 'leafy', itemId: 'napa', countsAs: 4 }] },
    {
      field: 'bulkCreateItemGroupStocks',
      query: STOCKS('Create'),
      rows: [{ id: 'gs-1', groupId: 'leafy', locationId: 'house', targetQuantity: 1, refillThreshold: 0 }],
    },
    {
      field: 'bulkUpsertItemGroupStocks',
      query: STOCKS('Upsert'),
      rows: [{ id: 'gs-1', groupId: 'leafy', locationId: 'house', targetQuantity: 1, refillThreshold: 0 }],
    },
  ]
  const snapshot = () => JSON.stringify(g.groups.state)

  for (const { field, query, rows } of cases) {
    it(`${field}: a household member is refused, for a full and an empty batch, and nothing is written`, async () => {
      const before = snapshot()
      expect(code(await run(query, { rows }, MEM))).toBe('FORBIDDEN')
      expect(code(await run(query, { rows: [] }, MEM))).toBe('FORBIDDEN')
      expect(snapshot()).toBe(before)
    })

    it(`${field}: a household manager's empty batch returns an empty list`, async () => {
      const res = await run(query, { rows: [] }, OWNER)
      expect(res.errors).toBeUndefined()
      expect(res.data?.[field]).toEqual([])
    })
  }
})
