import { describe, expect, it } from 'vitest'
import { createInventoryLogFake } from './inventoryLogFake.js'
import { runInTransaction } from './stockFake.js'

// `inventoryLog.createMany` (bulk edit polish, plan task A.1). `bulkUpdateItems`
// writes one stock count row per changed item in ONE `createMany`, inside its
// transaction. So the fake must store EVERY row it is given, the same way
// `create` does, and a rollback must remove them.

const T = new Date('2026-03-01T00:00:00.000Z')

function row(itemId: string, delta: number) {
  return { itemId, locationId: 'loc_a', userId: 'user_1', delta, quantity: 2, occurredAt: T, logKey: 'stockCount' }
}

describe('inventoryLogFake createMany', () => {
  it('stores every row and returns the count', async () => {
    // Given an empty log store
    const fake = createInventoryLogFake()

    // When two rows are written in one call
    const result = await fake.client.createMany({ data: [row('item_1', 1), row('item_2', -3)] })

    // Then both are stored, each with its own id, and the count is 2
    expect(result).toEqual({ count: 2 })
    const rows = await fake.client.findMany({ where: { locationId: 'loc_a' } })
    expect(rows.map((r) => [r.itemId, r.delta, r.logKey])).toEqual([
      ['item_1', 1, 'stockCount'],
      ['item_2', -3, 'stockCount'],
    ])
    expect(new Set(rows.map((r) => r.id)).size).toBe(2)
    // The columns `create` defaults are the same here
    expect(rows[0]).toMatchObject({ note: null, logParams: null })
  })

  it('a rollback removes the rows', async () => {
    // Given one stored row, and the fake registered with runInTransaction
    const fake = createInventoryLogFake()
    await fake.client.create({ data: row('item_0', 5) })

    // When a transaction writes two rows and then throws
    const failed = runInTransaction(
      [fake.state as unknown as Record<string, unknown>],
      fake.client,
      async (tx: typeof fake.client) => {
        await tx.createMany({ data: [row('item_1', 1), row('item_2', -3)] })
        throw new Error('later step failed')
      },
    )

    // Then the call fails and only the row from before is left
    await expect(failed).rejects.toThrow('later step failed')
    expect(fake.state.logs.map((l) => l.itemId)).toEqual(['item_0'])
  })
})

// `inventoryLog.groupBy` (sub-locations plan PR S2): `locationWarnings` reads
// the newest purchase of each item at each location in one call. The fake
// models ONLY that shape: `by: ['itemId', 'locationId']`, a `where`, and
// `_max: { occurredAt: true }`.
describe('inventoryLogFake groupBy', () => {
  const at = (iso: string) => new Date(iso)

  it('gives the newest occurredAt per item and location, after the where', async () => {
    // Given purchases and a use of one item at two locations
    const fake = createInventoryLogFake()
    const base = { userId: 'user_1', quantity: 1, logKey: null }
    await fake.client.createMany({
      data: [
        { ...base, itemId: 'rice', locationId: 'loc_a', delta: 2, occurredAt: at('2026-03-01T00:00:00Z') },
        { ...base, itemId: 'rice', locationId: 'loc_a', delta: 1, occurredAt: at('2026-03-05T00:00:00Z') },
        { ...base, itemId: 'rice', locationId: 'loc_a', delta: -1, occurredAt: at('2026-03-09T00:00:00Z') },
        { ...base, itemId: 'rice', locationId: 'loc_b', delta: 3, occurredAt: at('2026-03-02T00:00:00Z') },
      ],
    })

    // When the newest purchase is asked for
    const groups = await fake.client.groupBy({
      by: ['itemId', 'locationId'],
      where: { locationId: { in: ['loc_a', 'loc_b'] }, delta: { gt: 0 } },
      _max: { occurredAt: true },
    })

    // Then the use (delta below 0) is not counted, and each place has its own
    expect(
      groups
        .map((g) => [g.itemId, g.locationId, g._max.occurredAt?.toISOString()])
        .sort(),
    ).toEqual([
      ['rice', 'loc_a', '2026-03-05T00:00:00.000Z'],
      ['rice', 'loc_b', '2026-03-02T00:00:00.000Z'],
    ])
  })

  it('refuses any other shape', async () => {
    const fake = createInventoryLogFake()
    await expect(
      fake.client.groupBy({ by: ['itemId'], where: {}, _max: { occurredAt: true } } as never),
    ).rejects.toThrow(/groupBy/)
  })
})
