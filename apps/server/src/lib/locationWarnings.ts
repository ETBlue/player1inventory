import {
  locationWarningCounts,
  type LocationWarningCounts,
  type WarningItem,
  type WarningItemGroup,
} from '@p1i/types'
import type { Context } from '../context.js'
import { locationIdsWithRole, requireHousehold } from './authz.js'
import { prisma } from './prisma.js'

/** One row of the `locationWarnings` query: one location's OWN counts. */
export type LocationWarningRow = LocationWarningCounts & { locationId: string }

/**
 * The `locationWarnings` query (sub-locations plan PR S2, task S2.6, design
 * 4.7). One row per location of the caller's household where the caller
 * holds a role (`locationIdsWithRole`; sub-locations get the top's role).
 * Each row has the location's OWN counts of the switches that are on
 * (`locationWarningCounts`, the rule the item card uses). A sub-location's
 * counts are never added to its parent here: the web adds them by the
 * person's view choice (Q56), because it knows the tree.
 *
 * Reads, at most: the role rows, the location rows (switches), the stock
 * rows of the locations with a switch on, their items, and one `groupBy` of
 * the newest purchase per item and location (for "days from purchase" items,
 * the same rule as `lastPurchaseDates`: a log row that added stock).
 *
 * Interchangeable groups (plan PR G2, task G2.3; design 2026-12-26, 2.4): at
 * a location with the low-stock switch on, a group below its refill level
 * there adds one to `low`. Two more reads, one query each and only when a
 * location has that switch on: the group rows of those locations, and the
 * member rows of the household's groups that have one. A bag's group counts
 * at the bag only; the web adds it to the parent, as for items.
 */
export async function locationWarningsOf(ctx: Context): Promise<LocationWarningRow[]> {
  const householdId = await requireHousehold(ctx)
  const ids = await locationIdsWithRole(ctx, 'viewer', { householdId })
  if (ids.length === 0) return []
  const locations = await prisma.location.findMany({
    where: { id: { in: ids } },
    select: { id: true, warnExpiring: true, warnNotChecked: true, notCheckedDays: true, warnLowStock: true },
  })
  const watched = locations
    .filter((l) => l.warnExpiring || l.warnNotChecked || l.warnLowStock)
    .map((l) => l.id)
  const stocks =
    watched.length === 0 ? [] : await prisma.itemStock.findMany({ where: { locationId: { in: watched } } })
  const itemIds = [...new Set(stocks.map((s) => s.itemId))]
  const itemRows =
    itemIds.length === 0
      ? []
      : await prisma.item.findMany({
          where: { id: { in: itemIds }, householdId },
          select: {
            id: true,
            targetUnit: true,
            measurementUnit: true,
            amountPerPackage: true,
            consumable: true,
            expirationMode: true,
            estimatedDueDays: true,
            expirationThreshold: true,
          },
        })
  const items: WarningItem[] = itemRows.map((i) => ({
    ...i,
    // The Prisma enum spells it with underscores; the shared rule takes the
    // web's spelling (`item.resolver.ts` maps it the same way).
    expirationMode: i.expirationMode === 'days_from_purchase' ? 'days from purchase' : i.expirationMode,
  }))

  // The newest purchase, only for "days from purchase" items at a location
  // that counts "Expiring".
  const fromPurchase = items.filter((i) => i.expirationMode === 'days from purchase').map((i) => i.id)
  const expiringAt = locations.filter((l) => l.warnExpiring).map((l) => l.id)
  const purchases =
    fromPurchase.length === 0 || expiringAt.length === 0
      ? []
      : await prisma.inventoryLog.groupBy({
          by: ['itemId', 'locationId'],
          where: { itemId: { in: fromPurchase }, locationId: { in: expiringAt }, delta: { gt: 0 } },
          _max: { occurredAt: true },
        })
  const purchasesAt = new Map<string, Map<string, Date>>()
  for (const p of purchases) {
    const date = p._max.occurredAt
    if (!date) continue
    const byItem = purchasesAt.get(p.locationId) ?? new Map<string, Date>()
    byItem.set(p.itemId, date)
    purchasesAt.set(p.locationId, byItem)
  }

  // The groups with a row at a location that counts "Low stock".
  const lowAt = locations.filter((l) => l.warnLowStock).map((l) => l.id)
  const groupStocks =
    lowAt.length === 0
      ? []
      : await prisma.itemGroupStock.findMany({ where: { locationId: { in: lowAt }, group: { householdId } } })
  const groupIds = [...new Set(groupStocks.map((r) => r.groupId))]
  const members =
    groupIds.length === 0
      ? []
      : await prisma.itemGroupMember.findMany({ where: { groupId: { in: groupIds }, group: { householdId } } })
  const groupsAt = (locationId: string): WarningItemGroup[] =>
    groupStocks
      .filter((r) => r.locationId === locationId)
      .map((r) => ({ members: members.filter((m) => m.groupId === r.groupId), groupStock: r }))

  const now = new Date()
  return locations.map((location) => ({
    locationId: location.id,
    ...locationWarningCounts(
      stocks.filter((s) => s.locationId === location.id),
      items,
      location,
      now,
      purchasesAt.get(location.id),
      groupsAt(location.id),
    ),
  }))
}
