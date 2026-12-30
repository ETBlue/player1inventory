import { beforeEach, describe, expect, it } from 'vitest'
import { MOVE_REASONS, MoveStockError } from '@/lib/moveStock'
import { MOVE_LOG_KEY } from '../types'
import { db } from './index'
import {
  addInventoryLog,
  createItem,
  createLocation,
  getItemLogs,
  getItemStock,
  getLastPurchaseDate,
  moveStock,
  upsertItemStock,
} from './operations'

// Move stock, local mode (plan `docs/features/locations/2026-12-29-move-stock-plan.md`,
// M2.1). The same rules as the server's `moveStock`; no roles.

function defined<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`expected ${what} to be defined`)
  return value
}

const JAN_5 = new Date('2027-01-05T00:00:00Z')
const MAR_1 = new Date('2027-03-01T00:00:00Z')

async function setup(
  options: { expirationMode?: 'date' | 'days from purchase' } = {},
) {
  const house = await createLocation('House')
  const bag = await createLocation('Go bag', { parentId: house.id })
  // A third place that holds the item too: no move may touch it
  const car = await createLocation('Car')
  const item = await createItem(
    {
      name: 'Water',
      tagIds: [],
      targetUnit: 'package',
      targetQuantity: 10,
      refillThreshold: 2,
      packedQuantity: 6,
      unpackedQuantity: 0.5,
      consumeAmount: 1,
      ...(options.expirationMode
        ? { expirationMode: options.expirationMode }
        : {}),
      ...(options.expirationMode === 'days from purchase'
        ? { estimatedDueDays: 30 }
        : {}),
    },
    house.id,
  )
  await upsertItemStock(item.id, car.id, {
    packedQuantity: 3,
    unpackedQuantity: 0,
    targetQuantity: 4,
    refillThreshold: 1,
  })
  const source = defined(await getItemStock(item.id, house.id), 'source')
  return { house, bag, car, item, source }
}

describe('moveStock (local)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.locations.clear()
  })

  it('user can move stock into a sub-location that never held the item', async () => {
    // Given 6 packs and half a pack at House, and no row at Go bag
    const { house, bag, car, item, source } = await setup()
    const carBefore = await getItemStock(item.id, car.id)

    // When the user moves 2 packs and the half pack, with a target of 3
    await moveStock({
      itemId: item.id,
      fromLocationId: house.id,
      toLocationId: bag.id,
      packedQuantity: 2,
      unpackedQuantity: 0.5,
      fromBaseUpdatedAt: source.updatedAt,
      toBaseUpdatedAt: null,
      newTargetQuantity: 3,
      newRefillThreshold: 1,
    })

    // Then House keeps 4 packs, with its own target and refill
    const from = defined(await getItemStock(item.id, house.id), 'House row')
    expect(from.packedQuantity).toBe(4)
    expect(from.unpackedQuantity).toBe(0)
    expect(from.targetQuantity).toBe(10)
    // And Go bag has a new active row with the moved amount and its own target
    const to = defined(await getItemStock(item.id, bag.id), 'Go bag row')
    expect(to.packedQuantity).toBe(2)
    expect(to.unpackedQuantity).toBe(0.5)
    expect(to.targetQuantity).toBe(3)
    expect(to.refillThreshold).toBe(1)
    expect(to.isActive).toBe(true)
    // And both rows count as checked (MQ7; sub-locations plan PR W3)
    expect(from.lastCheckedAt).toBeInstanceOf(Date)
    expect(to.lastCheckedAt).toBeInstanceOf(Date)
    // And the third place did not change
    expect(await getItemStock(item.id, car.id)).toEqual(carBefore)
  })

  it('user sees a move log at both places', async () => {
    // Given 6.5 packs at House
    const { house, bag, car, item, source } = await setup()

    // When the user moves 2 packs to Go bag
    await moveStock({
      itemId: item.id,
      fromLocationId: house.id,
      toLocationId: bag.id,
      packedQuantity: 2,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: source.updatedAt,
      toBaseUpdatedAt: null,
    })

    // Then House has a `move` row out, with the name of Go bag
    const out = await getItemLogs(item.id, house.id)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({
      logKey: MOVE_LOG_KEY,
      delta: -2,
      quantity: 4.5,
      logParams: { toLocationId: bag.id, toLocationName: 'Go bag' },
    })
    // And Go bag has a `move` row in, with the name of House
    const into = await getItemLogs(item.id, bag.id)
    expect(into).toHaveLength(1)
    expect(into[0]).toMatchObject({
      logKey: MOVE_LOG_KEY,
      delta: 2,
      quantity: 2,
      logParams: { fromLocationId: house.id, fromLocationName: 'House' },
    })
    // And the third place has no log
    expect(await getItemLogs(item.id, car.id)).toHaveLength(0)
  })

  it('user can keep the earliest date when the target holds another date', async () => {
    // Given House expires on Jan 5 and Car (holding 3) on Mar 1
    const { house, car, item } = await setup({ expirationMode: 'date' })
    await upsertItemStock(item.id, house.id, { dueDate: JAN_5 })
    await upsertItemStock(item.id, car.id, { dueDate: MAR_1 })
    const source = defined(await getItemStock(item.id, house.id), 'source')
    const target = defined(await getItemStock(item.id, car.id), 'target')

    // When the user moves 1 pack with "Keep the earliest" (left out)
    await moveStock({
      itemId: item.id,
      fromLocationId: house.id,
      toLocationId: car.id,
      packedQuantity: 1,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: source.updatedAt,
      toBaseUpdatedAt: target.updatedAt,
    })

    // Then Car expires on Jan 5, and House keeps its own date
    expect((await getItemStock(item.id, car.id))?.dueDate).toEqual(JAN_5)
    expect((await getItemStock(item.id, house.id))?.dueDate).toEqual(JAN_5)
  })

  it("user can keep the target's date", async () => {
    // Given House expires on Jan 5 and Car (holding 3) on Mar 1
    const { house, car, item } = await setup({ expirationMode: 'date' })
    await upsertItemStock(item.id, house.id, { dueDate: JAN_5 })
    await upsertItemStock(item.id, car.id, { dueDate: MAR_1 })
    const source = defined(await getItemStock(item.id, house.id), 'source')
    const target = defined(await getItemStock(item.id, car.id), 'target')

    // When the user picks "Keep Car's date"
    await moveStock({
      itemId: item.id,
      fromLocationId: house.id,
      toLocationId: car.id,
      packedQuantity: 1,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: source.updatedAt,
      toBaseUpdatedAt: target.updatedAt,
      dateChoice: 'TARGET',
    })

    // Then Car keeps Mar 1
    expect((await getItemStock(item.id, car.id))?.dueDate).toEqual(MAR_1)
  })

  it('user can use the moved stock date', async () => {
    // Given House expires on Mar 1 and Car (holding 3) on Jan 5
    const { house, car, item } = await setup({ expirationMode: 'date' })
    await upsertItemStock(item.id, house.id, { dueDate: MAR_1 })
    await upsertItemStock(item.id, car.id, { dueDate: JAN_5 })
    const source = defined(await getItemStock(item.id, house.id), 'source')
    const target = defined(await getItemStock(item.id, car.id), 'target')

    // When the user picks "Use the moved stock's date"
    await moveStock({
      itemId: item.id,
      fromLocationId: house.id,
      toLocationId: car.id,
      packedQuantity: 1,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: source.updatedAt,
      toBaseUpdatedAt: target.updatedAt,
      dateChoice: 'MOVED',
    })

    // Then Car gets Mar 1
    expect((await getItemStock(item.id, car.id))?.dueDate).toEqual(MAR_1)
  })

  it('user sees the moved date at a target that holds 0, whatever the choice', async () => {
    // Given House expires on Mar 1, and Car holds 0 with an old Jan 5 date
    const { house, car, item } = await setup({ expirationMode: 'date' })
    await upsertItemStock(item.id, house.id, { dueDate: MAR_1 })
    await upsertItemStock(item.id, car.id, {
      dueDate: JAN_5,
      packedQuantity: 0,
    })
    const source = defined(await getItemStock(item.id, house.id), 'source')
    const target = defined(await getItemStock(item.id, car.id), 'target')

    // When the user moves with "Keep the earliest"
    await moveStock({
      itemId: item.id,
      fromLocationId: house.id,
      toLocationId: car.id,
      packedQuantity: 1,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: source.updatedAt,
      toBaseUpdatedAt: target.updatedAt,
      dateChoice: 'EARLIEST',
    })

    // Then the old date means nothing: Car gets Mar 1
    expect((await getItemStock(item.id, car.id))?.dueDate).toEqual(MAR_1)
  })

  it('user sees days from purchase count from the real purchase after a move', async () => {
    // Given water bought at House on Jan 5, and none ever at Go bag
    const { house, bag, item } = await setup({
      expirationMode: 'days from purchase',
    })
    await addInventoryLog({
      itemId: item.id,
      locationId: house.id,
      delta: 6,
      quantity: 6.5,
      occurredAt: JAN_5,
      logKey: 'purchase',
    })
    const source = defined(await getItemStock(item.id, house.id), 'source')

    // When the user moves 2 packs to Go bag today
    await moveStock({
      itemId: item.id,
      fromLocationId: house.id,
      toLocationId: bag.id,
      packedQuantity: 2,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: source.updatedAt,
      toBaseUpdatedAt: null,
    })

    // Then Go bag's last purchase is Jan 5, not the time of the move
    expect(await getLastPurchaseDate(item.id, bag.id)).toEqual(JAN_5)
    // And the move out of House does not count as a purchase there
    expect(await getLastPurchaseDate(item.id, house.id)).toEqual(JAN_5)
    const into = await getItemLogs(item.id, bag.id)
    expect(into[0]?.logParams).toMatchObject({
      purchasedAt: JAN_5.toISOString(),
    })
  })

  it('user can make the item active at an inactive target', async () => {
    // Given Car holds the item but it is not active there
    const { house, car, item, source } = await setup()
    await upsertItemStock(item.id, car.id, { isActive: false })
    const target = defined(await getItemStock(item.id, car.id), 'target')

    // When the user moves and ticks "Make Water active at Car"
    await moveStock({
      itemId: item.id,
      fromLocationId: house.id,
      toLocationId: car.id,
      packedQuantity: 1,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: source.updatedAt,
      toBaseUpdatedAt: target.updatedAt,
      makeActive: true,
    })

    // Then Car is active and holds 4
    const to = defined(await getItemStock(item.id, car.id), 'Car row')
    expect(to.isActive).toBe(true)
    expect(to.packedQuantity).toBe(4)
  })

  it('an inactive target stays inactive when the box is not ticked', async () => {
    // Given Car holds the item but it is not active there
    const { house, car, item, source } = await setup()
    await upsertItemStock(item.id, car.id, { isActive: false })
    const target = defined(await getItemStock(item.id, car.id), 'target')

    // When the user moves without ticking the box
    await moveStock({
      itemId: item.id,
      fromLocationId: house.id,
      toLocationId: car.id,
      packedQuantity: 1,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: source.updatedAt,
      toBaseUpdatedAt: target.updatedAt,
    })

    // Then Car still is not active, and holds 4
    const to = defined(await getItemStock(item.id, car.id), 'Car row')
    expect(to.isActive).toBe(false)
    expect(to.packedQuantity).toBe(4)
  })

  it('a move refused because the source changed writes nothing', async () => {
    // Given the dialog read House, and then someone changed it
    const { house, bag, item, source } = await setup()
    await upsertItemStock(item.id, house.id, { packedQuantity: 5 })

    // When the user moves with the old time
    const move = moveStock({
      itemId: item.id,
      fromLocationId: house.id,
      toLocationId: bag.id,
      packedQuantity: 1,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: new Date(source.updatedAt.getTime() - 1000),
      toBaseUpdatedAt: null,
    })

    // Then it is refused with STOCK_CHANGED, and nothing is written
    await expect(move).rejects.toMatchObject({
      reason: MOVE_REASONS.STOCK_CHANGED,
    })
    expect((await getItemStock(item.id, house.id))?.packedQuantity).toBe(5)
    expect(await getItemStock(item.id, bag.id)).toBeUndefined()
    expect(await getItemLogs(item.id, house.id)).toHaveLength(0)
  })

  it('a move refused because the target row appeared writes nothing', async () => {
    // Given the dialog saw no row at Go bag, and then one was made
    const { house, bag, item, source } = await setup()
    await upsertItemStock(item.id, bag.id, { packedQuantity: 1 })

    // When the user moves as if Go bag had no row
    const move = moveStock({
      itemId: item.id,
      fromLocationId: house.id,
      toLocationId: bag.id,
      packedQuantity: 1,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: source.updatedAt,
      toBaseUpdatedAt: null,
    })

    // Then it is refused and House keeps 6 packs
    await expect(move).rejects.toMatchObject({
      reason: MOVE_REASONS.STOCK_CHANGED,
    })
    expect((await getItemStock(item.id, house.id))?.packedQuantity).toBe(6)
    expect((await getItemStock(item.id, bag.id))?.packedQuantity).toBe(1)
  })

  it('refuses more than the source holds, nothing, and the same place', async () => {
    // Given 6.5 packs at House
    const { house, bag, item, source } = await setup()
    const base = {
      itemId: item.id,
      fromLocationId: house.id,
      toLocationId: bag.id,
      fromBaseUpdatedAt: source.updatedAt,
      toBaseUpdatedAt: null,
    }

    // Then each refusal has its reason
    await expect(
      moveStock({ ...base, packedQuantity: 7, unpackedQuantity: 0 }),
    ).rejects.toMatchObject({ reason: MOVE_REASONS.NOT_ENOUGH_STOCK })
    await expect(
      moveStock({ ...base, packedQuantity: 0, unpackedQuantity: 0 }),
    ).rejects.toMatchObject({ reason: MOVE_REASONS.NOTHING_TO_MOVE })
    await expect(
      moveStock({ ...base, packedQuantity: -1, unpackedQuantity: 0 }),
    ).rejects.toBeInstanceOf(MoveStockError)
    await expect(
      moveStock({
        ...base,
        toLocationId: house.id,
        packedQuantity: 1,
        unpackedQuantity: 0,
      }),
    ).rejects.toMatchObject({ reason: MOVE_REASONS.SAME_LOCATION })
    // And nothing was written
    expect((await getItemStock(item.id, house.id))?.packedQuantity).toBe(6)
    expect(await getItemLogs(item.id, house.id)).toHaveLength(0)
  })
})
