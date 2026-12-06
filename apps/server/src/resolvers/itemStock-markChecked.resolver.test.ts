import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'

// `markStockChecked` (MCP plan PR 1c, task 1c.1; design 2026-12-06, 6.1):
// "the stock status of these items at this location was checked now". It
// writes `ItemStock.lastCheckedAt` and nothing else. Its live event is
// tested in `stock-live-publish.resolver.test.ts` (task 1c.2).
//
// ── THE FIXTURE ──
//
// | Person   | Household         | Location roles                           |
// |----------|-------------------|------------------------------------------|
// | ALICE    | hh_home owner     | LOC_HOME, LOC_GARAGE organizer           |
// | BOB      | hh_home member    | LOC_HOME participant                     |
// | VERA     | hh_home member    | LOC_HOME viewer                          |
// | STRANGER | hh_other owner    | LOC_STRANGER organizer                   |
//
// | Row            | Item  | Location     | lastCheckedAt |
// |----------------|-------|--------------|---------------|
// | st_milk_home   | milk  | HOME         | OLD           |
// | st_milk_garage | milk  | GARAGE       | OLD           |
// | st_bread_home  | bread | HOME         | null          |
// | st_theirs      | theirs| LOC_STRANGER | OLD           |
//
// Eggs is an item of hh_home with NO stock row at HOME: it must be skipped,
// not created. Milk is ALSO stocked at GARAGE with an OLD value: a write
// whose `where` forgot the location would change that row too (root
// CLAUDE.md, *Proving a Test Works*: a fixture stocked at another location).
// Every "left alone" row holds OLD, not null, so "left alone" and "written
// as null" look different.

type ItemRow = {
  id: string
  householdId: string
  name: string
  targetUnit: 'package' | 'measurement'
  measurementUnit: string | null
  amountPerPackage: number | null
  consumeAmount: number
  createdAt: Date
  updatedAt: Date
}

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const world = createHouseholdWorld()
  const items = createOwnedRowFake<ItemRow>({
    model: 'Item',
    scope: 'householdId',
    relations: () => ({ tags: [], vendors: [] }),
  })
  world.extend({ item: items.client }, [items.state as unknown as Record<string, unknown>])
  return { prisma: { ...world.client, $world: world, $items: items } }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import { makeStock } from '../test/stockFake.js'

const handles = prisma as unknown as {
  $world: HouseholdWorld
  $items: { state: { rows: ItemRow[] } }
}
const world = handles.$world
const items = handles.$items

const ALICE = 'user_alice'
const BOB = 'user_bob'
const VERA = 'user_vera'
const STRANGER = 'user_stranger'

const LOC_HOME = 'loc_home'
const LOC_GARAGE = 'loc_garage'
const LOC_STRANGER = 'loc_stranger'

const T0 = new Date('2026-01-01T00:00:00.000Z')
const OLD = new Date('2026-01-01T00:00:00.000Z')

function item(id: string, householdId: string): ItemRow {
  return {
    id,
    householdId,
    name: id,
    targetUnit: 'package',
    measurementUnit: null,
    amountPerPackage: null,
    consumeAmount: 1,
    createdAt: T0,
    updatedAt: T0,
  }
}

function seed(extraItems: ItemRow[] = []) {
  world.reset()
  world.stock.reset(
    [
      { id: LOC_HOME, householdId: 'hh_home' },
      { id: LOC_GARAGE, householdId: 'hh_home' },
      { id: LOC_STRANGER, householdId: 'hh_other' },
    ],
    [
      makeStock({
        id: 'st_milk_home',
        itemId: 'item_milk',
        locationId: LOC_HOME,
        packedQuantity: 3,
        lastCheckedAt: OLD,
      }),
      makeStock({
        id: 'st_milk_garage',
        itemId: 'item_milk',
        locationId: LOC_GARAGE,
        packedQuantity: 1,
        lastCheckedAt: OLD,
      }),
      makeStock({
        id: 'st_bread_home',
        itemId: 'item_bread',
        locationId: LOC_HOME,
        packedQuantity: 2,
        lastCheckedAt: null,
      }),
      makeStock({
        id: 'st_theirs',
        itemId: 'item_theirs',
        locationId: LOC_STRANGER,
        packedQuantity: 4,
        lastCheckedAt: OLD,
      }),
    ],
  )
  world.seedHouseholds({
    households: [householdRow('hh_home', ALICE), householdRow('hh_other', STRANGER)],
    householdMembers: [
      householdMemberRow('hh_home', ALICE, 'owner'),
      householdMemberRow('hh_home', BOB, 'member'),
      householdMemberRow('hh_home', VERA, 'member'),
      householdMemberRow('hh_other', STRANGER, 'owner'),
    ],
    locationMembers: [
      locationMemberRow(LOC_HOME, ALICE, 'organizer'),
      locationMemberRow(LOC_GARAGE, ALICE, 'organizer'),
      locationMemberRow(LOC_HOME, BOB, 'participant'),
      locationMemberRow(LOC_HOME, VERA, 'viewer'),
      locationMemberRow(LOC_STRANGER, STRANGER, 'organizer'),
    ],
  })
  items.state.rows = [
    item('item_milk', 'hh_home'),
    item('item_bread', 'hh_home'),
    item('item_eggs', 'hh_home'),
    item('item_theirs', 'hh_other'),
    ...extraItems,
  ]
}

beforeEach(() => {
  seed()
})

const server = new ApolloServer<Context>({ typeDefs, resolvers })

const MARK = `mutation M($l: ID!, $ids: [ID!]!) {
  markStockChecked(locationId: $l, itemIds: $ids) { id itemId locationId packedQuantity lastCheckedAt }
}`

type Marked = {
  id: string
  itemId: string
  locationId: string
  packedQuantity: number
  lastCheckedAt: string | null
}

async function mark(userId: string, locationId: string, itemIds: string[]) {
  const contextValue: Context = { userId, clientId: 'tab-1' }
  const res = await server.executeOperation({ query: MARK, variables: { l: locationId, ids: itemIds } }, { contextValue })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  const result = res.body.singleResult
  return {
    errors: result.errors,
    rows: (result.data?.markStockChecked ?? null) as Marked[] | null,
  }
}

function stored(id: string) {
  const row = world.stock.state.itemStocks.find((s) => s.id === id)
  if (!row) throw new Error(`no stock row ${id}`)
  return row
}

function code(errors: ReadonlyArray<{ extensions?: Record<string, unknown> }> | undefined) {
  return errors?.[0]?.extensions?.code
}

function reason(errors: ReadonlyArray<{ extensions?: Record<string, unknown> }> | undefined) {
  return errors?.[0]?.extensions?.reason
}

/** Every row of the fixture still holds the value it was seeded with. */
function expectNothingWritten() {
  expect(stored('st_milk_home').lastCheckedAt).toEqual(OLD)
  expect(stored('st_milk_garage').lastCheckedAt).toEqual(OLD)
  expect(stored('st_bread_home').lastCheckedAt).toBeNull()
  expect(stored('st_theirs').lastCheckedAt).toEqual(OLD)
}

describe('markStockChecked', () => {
  it('location participant can mark items as checked at this location', async () => {
    // Given BOB, a participant at HOME, and milk (OLD) and bread (never) there
    const before = Date.now()

    // When BOB marks both
    const res = await mark(BOB, LOC_HOME, ['item_milk', 'item_bread'])

    // Then both HOME rows hold a new time, and the answer lists them
    expect(res.errors).toBeUndefined()
    for (const id of ['st_milk_home', 'st_bread_home']) {
      const at = stored(id).lastCheckedAt
      expect(at).toBeInstanceOf(Date)
      expect((at as Date).getTime()).toBeGreaterThanOrEqual(before)
    }
    const answered = [...(res.rows ?? [])].sort((a, b) => a.id.localeCompare(b.id))
    expect(answered.map((r) => r.id)).toEqual(['st_bread_home', 'st_milk_home'])
    expect(answered.map((r) => r.lastCheckedAt)).toEqual([
      stored('st_bread_home').lastCheckedAt?.toISOString(),
      stored('st_milk_home').lastCheckedAt?.toISOString(),
    ])
    // And no number moved
    expect(stored('st_milk_home').packedQuantity).toBe(3)
    expect(stored('st_bread_home').packedQuantity).toBe(2)
  })

  it('the same item at another location keeps its old check time', async () => {
    // Given milk is stocked at HOME and at GARAGE, both checked at OLD
    // When ALICE marks milk at HOME
    const res = await mark(ALICE, LOC_HOME, ['item_milk'])

    // Then only the HOME row moves
    expect(res.errors).toBeUndefined()
    expect(stored('st_milk_home').lastCheckedAt).not.toEqual(OLD)
    expect(stored('st_milk_garage').lastCheckedAt).toEqual(OLD)
    expect(res.rows?.map((r) => r.id)).toEqual(['st_milk_home'])
  })

  it('location viewer cannot mark items as checked', async () => {
    const res = await mark(VERA, LOC_HOME, ['item_milk'])

    expect(code(res.errors)).toBe('FORBIDDEN')
    expectNothingWritten()
  })

  it('refuses an item of another household before any write', async () => {
    // Milk is ALICE's own item, listed first: a resolver that wrote before
    // checking every id would already have marked it.
    const res = await mark(ALICE, LOC_HOME, ['item_milk', 'item_theirs'])

    expect(code(res.errors)).toBe('FORBIDDEN')
    expectNothingWritten()
  })

  it('refuses an empty list', async () => {
    const res = await mark(ALICE, LOC_HOME, [])

    expect(code(res.errors)).toBe('BAD_USER_INPUT')
    expect(reason(res.errors)).toBe('BULK_LIMIT')
    expectNothingWritten()
  })

  it('refuses 201 ids, and takes 200', async () => {
    // 201 real items of hh_home, so only the count can refuse the call.
    const many = Array.from({ length: 201 }, (_, n) => item(`item_many_${n}`, 'hh_home'))
    seed(many)

    const tooMany = await mark(ALICE, LOC_HOME, ['item_milk', ...many.slice(0, 200).map((i) => i.id)])
    expect(code(tooMany.errors)).toBe('BAD_USER_INPUT')
    expect(reason(tooMany.errors)).toBe('BULK_LIMIT')
    expectNothingWritten()

    const atLimit = await mark(ALICE, LOC_HOME, ['item_milk', ...many.slice(0, 199).map((i) => i.id)])
    expect(atLimit.errors).toBeUndefined()
    expect(atLimit.rows?.map((r) => r.id)).toEqual(['st_milk_home'])
  })

  it('skips an item with no stock row here, and does not create one', async () => {
    // Eggs is an item of the household, but not stocked at HOME
    const rowsBefore = world.stock.state.itemStocks.length

    const res = await mark(ALICE, LOC_HOME, ['item_eggs', 'item_milk'])

    expect(res.errors).toBeUndefined()
    expect(res.rows?.map((r) => r.itemId)).toEqual(['item_milk'])
    expect(world.stock.state.itemStocks).toHaveLength(rowsBefore)
    expect(world.stock.state.itemStocks.some((s) => s.itemId === 'item_eggs')).toBe(false)
  })
})
