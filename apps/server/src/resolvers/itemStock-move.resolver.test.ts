import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { InventoryLogFake } from '../test/inventoryLogFake.js'
import { clearQueryLog, type QueryLog, roundTripsInARow } from '../test/countQueries.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import { makeStock, type FakeLocation, type FakeStock } from '../test/stockFake.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// `moveStock` (move stock design docs/features/locations/2026-12-28-move-stock-design.md;
// plan PR M1). Its live event is in `stock-live-publish.resolver.test.ts`.
// The same SQL runs on real Postgres in e2e/tests/move-stock-api.spec.ts.
//
// ── THE FIXTURE ──
//
// | Location | Household | Parent | ann         | vic         | zed       |
// |----------|-----------|--------|-------------|-------------|-----------|
// | house    | hh-1      | -      | organizer   | participant | -         |
// | bag      | hh-1      | house  | (house's)   | (house's)   | -         |
// | car      | hh-1      | -      | participant | viewer      | -         |
// | office   | hh-1      | -      | organizer   | -           | -         |
// | other    | hh-2      | -      | participant | -           | organizer |
//
// ann and vic act in hh-1; ann is ALSO a member of hh-2 with a role at
// `other`, so only the household check can refuse a move from house to other.
//
// Items: water ("date"), bread ("days from purchase"), soap (no expiry),
// theirs (an item of hh-2). Every item is also stocked at OFFICE, which no
// test moves to or from: a write whose `where` lost the location would
// change the office row (root CLAUDE.md, *Proving a Test Works*).

type ItemRow = {
  id: string
  householdId: string
  name: string
  targetUnit: 'package' | 'measurement'
  measurementUnit: string | null
  amountPerPackage: number | null
  consumeAmount: number
  expirationMode: 'disabled' | 'date' | 'days_from_purchase'
  createdAt: Date
  updatedAt: Date
}

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createInventoryLogFake } = await import('../test/inventoryLogFake.js')
  const { countingClient, countingTransaction, queryLog } = await import('../test/countQueries.js')
  const world = createHouseholdWorld()
  const items = createOwnedRowFake<ItemRow>({
    model: 'Item',
    scope: 'householdId',
    relations: () => ({ tags: [], vendors: [] }),
  })
  const logs = createInventoryLogFake()
  world.extend({ item: items.client, inventoryLog: logs.client }, [
    items.state as unknown as Record<string, unknown>,
    logs.state as unknown as Record<string, unknown>,
  ])
  const log = queryLog()
  const plainTransaction = world.client.$transaction as (arg: unknown) => Promise<unknown>
  const counted = countingClient(world.client as unknown as Record<string, unknown>, log)
  return {
    prisma: {
      ...counted,
      $transaction: countingTransaction(plainTransaction, log),
      $world: world,
      $items: items,
      $logs: logs,
      $log: log,
    },
  }
})

import { prisma } from '../lib/prisma.js'

const handles = prisma as unknown as {
  $world: HouseholdWorld
  $items: { state: { rows: ItemRow[] } }
  $logs: InventoryLogFake
  $log: QueryLog
}
const world = handles.$world
const items = handles.$items
const logs = handles.$logs
const queries = handles.$log

const T0 = new Date('2026-01-01T00:00:00.000Z')
const T1 = new Date('2026-01-02T00:00:00.000Z')
const JAN10 = new Date('2027-01-10T00:00:00.000Z')
const JAN05 = new Date('2027-01-05T00:00:00.000Z')
const JAN20 = new Date('2027-01-20T00:00:00.000Z')

function loc(id: string, householdId: string, parentId: string | null = null, top = id): FakeLocation {
  return { id, householdId, parentId, topLocationId: top, name: id.toUpperCase() }
}

function item(id: string, householdId: string, expirationMode: ItemRow['expirationMode']): ItemRow {
  return {
    id,
    householdId,
    name: id,
    targetUnit: 'package',
    measurementUnit: null,
    amountPerPackage: id === 'water' ? 2 : null,
    consumeAmount: 1,
    expirationMode,
    createdAt: T0,
    updatedAt: T0,
  }
}

function stock(id: string, itemId: string, locationId: string, over: Partial<FakeStock> = {}): FakeStock {
  return makeStock({ id, itemId, locationId, isActive: true, lastCheckedAt: null, updatedAt: T0, ...over })
}

function seed() {
  world.reset()
  world.stock.reset(
    [
      loc('house', 'hh-1'),
      loc('bag', 'hh-1', 'house', 'house'),
      loc('car', 'hh-1'),
      loc('office', 'hh-1'),
      loc('other', 'hh-2'),
    ],
    [
      stock('s-water-house', 'water', 'house', { packedQuantity: 5, unpackedQuantity: 1, targetQuantity: 10, refillThreshold: 3, dueDate: JAN10 }),
      stock('s-water-car', 'water', 'car', { packedQuantity: 1, targetQuantity: 2, refillThreshold: 1, dueDate: JAN05 }),
      stock('s-water-office', 'water', 'office', { packedQuantity: 2, dueDate: JAN20 }),
      stock('s-bread-house', 'bread', 'house', { packedQuantity: 3 }),
      stock('s-bread-car', 'bread', 'car', { packedQuantity: 1 }),
      stock('s-bread-office', 'bread', 'office', { packedQuantity: 1 }),
      stock('s-soap-house', 'soap', 'house', { packedQuantity: 4 }),
      stock('s-soap-car', 'soap', 'car', { packedQuantity: 0, isActive: false, targetQuantity: 1 }),
      stock('s-soap-office', 'soap', 'office', { packedQuantity: 1 }),
      stock('s-theirs-other', 'theirs', 'other', { packedQuantity: 2 }),
    ],
  )
  world.seedHouseholds({
    households: [householdRow('hh-1', 'ann'), householdRow('hh-2', 'zed')],
    householdMembers: [
      householdMemberRow('hh-1', 'ann', 'owner'),
      householdMemberRow('hh-1', 'vic', 'member'),
      householdMemberRow('hh-2', 'zed', 'owner'),
      householdMemberRow('hh-2', 'ann', 'member'),
    ],
    locationMembers: [
      locationMemberRow('house', 'ann', 'organizer'),
      locationMemberRow('car', 'ann', 'participant'),
      locationMemberRow('office', 'ann', 'organizer'),
      locationMemberRow('other', 'ann', 'participant'),
      locationMemberRow('house', 'vic', 'participant'),
      locationMemberRow('car', 'vic', 'viewer'),
      locationMemberRow('other', 'zed', 'organizer'),
    ],
  })
  world.setActiveHousehold('ann', 'hh-1')
  world.setActiveHousehold('vic', 'hh-1')
  items.state.rows = [
    item('water', 'hh-1', 'date'),
    item('bread', 'hh-1', 'days_from_purchase'),
    item('soap', 'hh-1', 'disabled'),
    item('theirs', 'hh-2', 'disabled'),
  ]
  logs.reset([])
  clearQueryLog(queries)
}

beforeEach(seed)

const server = new ApolloServer<Context>({ typeDefs, resolvers })

const MOVE = `mutation M($input: MoveStockInput!) {
  moveStock(input: $input) {
    from { id itemId locationId packedQuantity unpackedQuantity dueDate isActive lastCheckedAt }
    to { id itemId locationId packedQuantity unpackedQuantity targetQuantity refillThreshold dueDate isActive lastCheckedAt }
  }
}`

type Input = {
  itemId: string
  fromLocationId: string
  toLocationId: string
  packedQuantity: number
  unpackedQuantity: number
  fromBaseUpdatedAt: string
  toBaseUpdatedAt?: string | null
  dateChoice?: 'EARLIEST' | 'TARGET' | 'MOVED'
  newTargetQuantity?: number
  newRefillThreshold?: number
  makeActive?: boolean
}

const BASE = T0.toISOString()

function input(over: Partial<Input> = {}): Input {
  return {
    itemId: 'water',
    fromLocationId: 'house',
    toLocationId: 'car',
    packedQuantity: 2,
    unpackedQuantity: 1,
    fromBaseUpdatedAt: BASE,
    toBaseUpdatedAt: BASE,
    ...over,
  }
}

async function move(userId: string, over: Partial<Input> = {}) {
  const res = await server.executeOperation(
    { query: MOVE, variables: { input: input(over) } },
    { contextValue: { userId, clientId: 'tab-1', requestCache: {} } as Context },
  )
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

function row(itemId: string, locationId: string): FakeStock | undefined {
  return world.stock.state.itemStocks.find((s) => s.itemId === itemId && s.locationId === locationId)
}

function must(itemId: string, locationId: string): FakeStock {
  const found = row(itemId, locationId)
  if (!found) throw new Error(`no stock row of ${itemId} at ${locationId}`)
  return found
}

const reason = (res: Awaited<ReturnType<typeof move>>) => res.errors?.[0]?.extensions?.reason
const code = (res: Awaited<ReturnType<typeof move>>) => res.errors?.[0]?.extensions?.code

/** Every stock row and log, to prove a refusal wrote nothing. */
function snapshot() {
  return structuredClone({ stocks: world.stock.state.itemStocks, logs: logs.state.logs })
}

describe('moveStock: the amounts and the logs', () => {
  it('user can move packed and unpacked stock from one top location to another', async () => {
    // Given water at house (5 packed, 1 unpacked of 2 per package) and car (1)
    const officeBefore = structuredClone(must('water', 'office'))

    // When ann moves 2 packed and 1 unpacked from house to car
    const res = await move('ann')

    // Then both rows changed by that amount, and nothing else moved
    expect(res.errors).toBeUndefined()
    expect(must('water', 'house')).toMatchObject({ packedQuantity: 3, unpackedQuantity: 0, targetQuantity: 10, refillThreshold: 3 })
    expect(must('water', 'car')).toMatchObject({ packedQuantity: 3, unpackedQuantity: 1, targetQuantity: 2, refillThreshold: 1 })
    expect(must('water', 'office')).toEqual(officeBefore)
    // And the answer is the two rows
    const data = res.data?.moveStock as { from: { locationId: string }; to: { locationId: string } }
    expect(data.from.locationId).toBe('house')
    expect(data.to.locationId).toBe('car')
  })

  it('user sees one move log at each place, in packages, with the other place named', async () => {
    await move('ann')

    // 2 packed + 1 unpacked of 2 per package = 2.5 packages
    const byPlace = Object.fromEntries(logs.state.logs.map((l) => [l.locationId, l]))
    expect(logs.state.logs).toHaveLength(2)
    expect(byPlace.house).toMatchObject({
      itemId: 'water',
      userId: 'ann',
      delta: -2.5,
      quantity: 3,
      logKey: 'move',
      logParams: { toLocationId: 'car', toLocationName: 'CAR' },
    })
    expect(byPlace.car).toMatchObject({
      itemId: 'water',
      userId: 'ann',
      delta: 2.5,
      quantity: 3.5,
      logKey: 'move',
      logParams: { fromLocationId: 'house', fromLocationName: 'HOUSE' },
    })
    // A "date" item carries no purchase date in the log
    expect(byPlace.car?.logParams).not.toHaveProperty('purchasedAt')
  })

  it('user sees the move counted as checked at both places, and nowhere else', async () => {
    const before = Date.now()
    await move('ann')
    for (const place of ['house', 'car']) {
      expect(must('water', place).lastCheckedAt?.getTime()).toBeGreaterThanOrEqual(before)
    }
    expect(must('water', 'office').lastCheckedAt).toBeNull()
  })

  it('user can move everything: the source row stays at 0 with its settings', async () => {
    const res = await move('ann', { packedQuantity: 5, unpackedQuantity: 1 })
    expect(res.errors).toBeUndefined()
    expect(must('water', 'house')).toMatchObject({ packedQuantity: 0, unpackedQuantity: 0, targetQuantity: 10, isActive: true, dueDate: JAN10 })
  })
})

describe('moveStock: refusals write nothing', () => {
  it.each([
    ['nothing to move', { packedQuantity: 0, unpackedQuantity: 0 }, 'NOTHING_TO_MOVE'],
    ['a negative amount', { packedQuantity: -1 }, 'INVALID_AMOUNT'],
    ['a negative new target', { newTargetQuantity: -1 }, 'INVALID_AMOUNT'],
    ['the same place', { toLocationId: 'house' }, 'SAME_LOCATION'],
    ['more than the source has', { packedQuantity: 6 }, 'NOT_ENOUGH_STOCK'],
    ['more unpacked than the source has', { packedQuantity: 0, unpackedQuantity: 2 }, 'NOT_ENOUGH_STOCK'],
    ['a source that changed after the dialog read it', { fromBaseUpdatedAt: T1.toISOString() }, 'STOCK_CHANGED'],
    ['a target that changed after the dialog read it', { toBaseUpdatedAt: T1.toISOString() }, 'STOCK_CHANGED'],
    ['a target row that appeared after the dialog read it', { toBaseUpdatedAt: null }, 'STOCK_CHANGED'],
    ['a target row that went away', { toLocationId: 'bag' }, 'STOCK_CHANGED'],
    ['no source row', { itemId: 'soap', fromLocationId: 'bag', toLocationId: 'house' }, 'STOCK_CHANGED'],
  ] as const)('refuses %s', async (_, over, expected) => {
    const before = snapshot()
    const res = await move('ann', over as Partial<Input>)
    expect(code(res)).toBe('BAD_USER_INPUT')
    expect(reason(res)).toBe(expected)
    expect(snapshot()).toEqual(before)
  })

  it('a viewer at the target is refused, and nothing moves', async () => {
    const before = snapshot()
    const res = await move('vic')
    expect(code(res)).toBe('FORBIDDEN')
    expect(snapshot()).toEqual(before)
  })

  it('a viewer at the source is refused, and nothing moves', async () => {
    const before = snapshot()
    const res = await move('vic', { fromLocationId: 'car', toLocationId: 'house', packedQuantity: 1, unpackedQuantity: 0 })
    expect(code(res)).toBe('FORBIDDEN')
    expect(snapshot()).toEqual(before)
  })

  it('a move into another household is refused even with a role at both', async () => {
    const before = snapshot()
    const res = await move('ann', { toLocationId: 'other' })
    expect(code(res)).toBe('BAD_USER_INPUT')
    expect(reason(res)).toBe('OTHER_HOUSEHOLD')
    expect(snapshot()).toEqual(before)
  })

  it('an item of another household is refused', async () => {
    const before = snapshot()
    const res = await move('ann', { itemId: 'theirs' })
    expect(code(res)).toBe('FORBIDDEN')
    expect(snapshot()).toEqual(before)
  })

  it('when the second row write fails, the first one is rolled back', async () => {
    // Given the target row changes AFTER the read: the source (house < car)
    // is written first, then the guarded target write matches no row.
    const realFindMany = world.stock.client.itemStock.findMany
    world.stock.client.itemStock.findMany = async (args) => {
      const rows = await realFindMany(args)
      const car = row('water', 'car')
      if (car) car.updatedAt = T1
      return rows
    }
    try {
      const houseBefore = structuredClone(must('water', 'house'))
      const res = await move('ann')
      expect(reason(res)).toBe('STOCK_CHANGED')
      expect(must('water', 'house')).toEqual(houseBefore)
      expect(logs.state.logs).toHaveLength(0)
    } finally {
      world.stock.client.itemStock.findMany = realFindMany
    }
  })
})

describe('moveStock: sub-locations', () => {
  it('user can move into a bag the item was never in, with its own target and refill level', async () => {
    // Given vic is a participant at house, so also at house › bag
    const res = await move('vic', {
      toLocationId: 'bag',
      toBaseUpdatedAt: null,
      newTargetQuantity: 2,
      newRefillThreshold: 1,
    })

    // Then the bag has a new, active row with the moved amount and date
    expect(res.errors).toBeUndefined()
    expect(must('water', 'bag')).toMatchObject({
      packedQuantity: 2,
      unpackedQuantity: 1,
      targetQuantity: 2,
      refillThreshold: 1,
      isActive: true,
      dueDate: JAN10,
    })
  })

  it('a new row gets no target when the dialog sends none', async () => {
    await move('ann', { toLocationId: 'bag', toBaseUpdatedAt: null })
    expect(must('water', 'bag')).toMatchObject({ targetQuantity: 0, refillThreshold: 0 })
  })
})

describe('moveStock: the date the target gets ("date" mode)', () => {
  it('keeps the earliest by default', async () => {
    // house JAN10 → car JAN05: car keeps JAN05
    await move('ann')
    expect(must('water', 'car').dueDate).toEqual(JAN05)
    // And the source keeps its own date
    expect(must('water', 'house').dueDate).toEqual(JAN10)
  })

  it("keeps the target's date when asked", async () => {
    // car JAN05 → house JAN10
    await move('ann', { fromLocationId: 'car', toLocationId: 'house', packedQuantity: 1, unpackedQuantity: 0, dateChoice: 'TARGET' })
    expect(must('water', 'house').dueDate).toEqual(JAN10)
  })

  it("uses the moved stock's date when asked", async () => {
    await move('ann', { dateChoice: 'MOVED' })
    expect(must('water', 'car').dueDate).toEqual(JAN10)
  })

  it('uses the moved date when the target holds 0, whatever the choice', async () => {
    must('water', 'car').packedQuantity = 0
    await move('ann', { dateChoice: 'TARGET' })
    expect(must('water', 'car').dueDate).toEqual(JAN10)
  })

  it('an item with no expiry keeps the target date as it was', async () => {
    const res = await move('ann', { itemId: 'soap', packedQuantity: 1, unpackedQuantity: 0, dateChoice: 'MOVED' })
    expect(res.errors).toBeUndefined()
    expect(must('soap', 'car').dueDate).toBeNull()
  })
})

describe('moveStock: "days from purchase" carries the purchase date', () => {
  const MAR01 = new Date('2026-03-01T00:00:00.000Z')
  const MAR09 = new Date('2026-03-09T00:00:00.000Z')

  function purchase(id: string, locationId: string, occurredAt: Date) {
    logs.state.logs.push({ id, itemId: 'bread', userId: 'ann', locationId, delta: 1, quantity: 1, occurredAt, note: null, logKey: 'purchase', logParams: null })
  }

  it('the target log carries the earliest purchase date, and the last purchase date reads it', async () => {
    // Given bread bought at house on Mar 1 and at car on Mar 9
    purchase('p-house', 'house', MAR01)
    purchase('p-car', 'car', MAR09)

    // When ann moves bread from house to car (keep the earliest)
    const res = await move('ann', { itemId: 'bread', packedQuantity: 1, unpackedQuantity: 0 })

    // Then the car log carries Mar 1
    expect(res.errors).toBeUndefined()
    const carLog = logs.state.logs.find((l) => l.logKey === 'move' && l.locationId === 'car')
    expect(carLog?.logParams).toMatchObject({ purchasedAt: MAR01.toISOString() })
    // And car's last purchase date is Mar 1, not the move time
    const read = await server.executeOperation(
      { query: `query { lastPurchaseDates(itemIds: ["bread"], locationId: "car") { itemId date } }` },
      { contextValue: { userId: 'ann', requestCache: {} } as Context },
    )
    if (read.body.kind !== 'single') throw new Error('expected a single result')
    expect(read.body.singleResult.data?.lastPurchaseDates).toEqual([{ itemId: 'bread', date: MAR01.toISOString() }])
  })

  it("keeps the target's purchase date when asked", async () => {
    purchase('p-house', 'house', MAR01)
    purchase('p-car', 'car', MAR09)
    await move('ann', { itemId: 'bread', packedQuantity: 1, unpackedQuantity: 0, dateChoice: 'TARGET' })
    const carLog = logs.state.logs.find((l) => l.logKey === 'move' && l.locationId === 'car')
    expect(carLog?.logParams).toMatchObject({ purchasedAt: MAR09.toISOString() })
  })

  it('a move with no known purchase date carries none', async () => {
    await move('ann', { itemId: 'bread', packedQuantity: 1, unpackedQuantity: 0 })
    const carLog = logs.state.logs.find((l) => l.logKey === 'move' && l.locationId === 'car')
    expect(carLog?.logParams).not.toHaveProperty('purchasedAt')
  })
})

describe('moveStock: "Active here" at the target', () => {
  it('an inactive target stays inactive, and still gets the stock', async () => {
    const res = await move('ann', { itemId: 'soap', packedQuantity: 1, unpackedQuantity: 0 })
    expect(res.errors).toBeUndefined()
    expect(must('soap', 'car')).toMatchObject({ isActive: false, packedQuantity: 1, targetQuantity: 1 })
  })

  it('user can make the target active in the same move', async () => {
    await move('ann', { itemId: 'soap', packedQuantity: 1, unpackedQuantity: 0, makeActive: true })
    expect(must('soap', 'car').isActive).toBe(true)
  })

  it('the source keeps its own value', async () => {
    must('soap', 'house').isActive = false
    await move('ann', { itemId: 'soap', packedQuantity: 1, unpackedQuantity: 0, makeActive: true })
    expect(must('soap', 'house').isActive).toBe(false)
  })
})

describe('moveStock: lock order and round trips', () => {
  it('writes the two rows in order of location id, whichever is the source', async () => {
    // car < house. Moving car → house writes the SOURCE first; moving
    // house → car writes the TARGET first. Both start with car.
    const writes: string[] = []
    const realUpdate = world.stock.client.itemStock.update
    world.stock.client.itemStock.update = async (args) => {
      writes.push((args.where.itemId_locationId as { locationId: string }).locationId)
      return realUpdate(args)
    }
    try {
      const res = await move('ann', { fromLocationId: 'car', toLocationId: 'house', packedQuantity: 1, unpackedQuantity: 0 })
      expect(res.errors).toBeUndefined()
      expect(writes).toEqual(['car', 'house'])
      writes.length = 0
      seed()
      await move('ann')
      expect(writes).toEqual(['car', 'house'])
    } finally {
      world.stock.client.itemStock.update = realUpdate
    }
  })

  it('user waits for 5 model queries in a row for the move, and 2 more for the live event', async () => {
    const res = await move('ann')
    expect(res.errors).toBeUndefined()
    // 1: the roles and the households. 2: the item check, the rows, the item,
    // the names, the purchase dates. 3 and 4: the two rows. 5: the logs.
    // The fake does not count BEGIN and COMMIT, which are 2 more in
    // production (design section 6 said "about 7": that is this 5 + 2).
    const roundOf = (call: string) => queries.rounds?.[queries.calls.lastIndexOf(call)]
    expect(roundOf('inventoryLog.createMany')).toBe(5)
    // Then `publishChange`, as after every write: the places' household
    // read and the `dataUpdatedAt` write.
    expect(roundTripsInARow(queries)).toBe(7)
    expect(queries.calls.filter((c) => c.startsWith('itemStock.')).sort()).toEqual([
      'itemStock.findMany',
      'itemStock.update',
      'itemStock.update',
    ])
  })
})
