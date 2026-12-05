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
