import { MOVE_LOG_KEY, newestPurchaseDate, type PurchaseLogFields } from '@p1i/types'
import { prisma } from './prisma.js'

/** The key of one item at one location in the map `lastPurchaseDatesAt` returns. */
export function purchaseKey(itemId: string, locationId: string): string {
  return `${itemId}\u0000${locationId}`
}

/**
 * The "last purchase" date of each item at each location: the one rule of
 * `newestPurchaseDate` (`@p1i/types`; move stock design 2026-12-28, 3.2).
 * Every server reader of that date uses this: `lastPurchaseDates`,
 * `locationWarningsOf` and `moveStock`.
 *
 * Two queries, sent together (one round trip):
 *
 * 1. the newest `occurredAt` per item and location of the rows that added
 *    stock and are NOT moves. The `OR` keeps the old rows with a NULL
 *    `logKey`: in SQL `logKey <> 'move'` is not true for NULL;
 * 2. every move INTO those places (`delta > 0`). A move gives the purchase
 *    date it carries (`purchasedAt`), not its own time, and a move with none
 *    gives nothing. Moves are rare, so this list stays short.
 *
 * Then `newestPurchaseDate` picks, per item and location, the newest row that
 * gives a date. The map holds only the pairs that have one. Read it with
 * `purchaseKey`.
 *
 * Until move stock M1, `lastPurchaseDates` made one `findFirst` per item, and
 * `locationWarningsOf` had its own `groupBy` with the same rule.
 */
export async function lastPurchaseDatesAt(
  itemIds: readonly string[],
  locationIds: readonly string[],
): Promise<Map<string, Date>> {
  const result = new Map<string, Date>()
  if (itemIds.length === 0 || locationIds.length === 0) return result
  const scope = { itemId: { in: [...itemIds] }, locationId: { in: [...locationIds] } }
  const [newest, moves] = await Promise.all([
    prisma.inventoryLog.groupBy({
      by: ['itemId', 'locationId'],
      where: {
        ...scope,
        delta: { gt: 0 },
        OR: [{ logKey: null }, { logKey: { not: MOVE_LOG_KEY } }],
      },
      _max: { occurredAt: true },
    }),
    prisma.inventoryLog.findMany({
      where: { ...scope, delta: { gt: 0 }, logKey: MOVE_LOG_KEY },
      select: { itemId: true, locationId: true, delta: true, occurredAt: true, logKey: true, logParams: true },
    }),
  ])
  const logsOf = new Map<string, PurchaseLogFields[]>()
  const add = (key: string, log: PurchaseLogFields) => {
    const list = logsOf.get(key) ?? []
    list.push(log)
    logsOf.set(key, list)
  }
  for (const row of newest) {
    if (!row._max.occurredAt) continue
    // A stand-in for the newest plain row: it gives its own time.
    add(purchaseKey(row.itemId, row.locationId), { delta: 1, occurredAt: row._max.occurredAt })
  }
  for (const row of moves) add(purchaseKey(row.itemId, row.locationId), row)
  for (const [key, logs] of logsOf) {
    const date = newestPurchaseDate(logs)
    if (date) result.set(key, date)
  }
  return result
}
