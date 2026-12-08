import { prisma } from './prisma.js'
import type { ChangedLocation } from './publishChange.js'

/**
 * The locations that hold a note of one vendor, shelf or recipe (notes plan
 * PR 2, review fix 1).
 *
 * Deleting a vendor, shelf or recipe removes its notes at EVERY location by
 * ON DELETE CASCADE (`LocationNote`). The delete must publish `NOTE` at those
 * locations (root CLAUDE.md, *Live updates*: side effects included), so the
 * resolver calls this BEFORE the delete: after it, the rows are gone and
 * nothing says where they were.
 *
 * `householdId` is the deleted row's household. Every note of the row is at a
 * location of that household, because `setLocationNote` checks the target
 * with `requireCatalogIds` against the location's household. One entry per
 * location.
 */
export async function locationsWithNotesOf(
  target: { vendorId: string } | { shelfId: string } | { recipeId: string },
  householdId: string,
): Promise<ChangedLocation[]> {
  const rows = await prisma.locationNote.findMany({ where: target, select: { locationId: true } })
  return [...new Set(rows.map((r) => r.locationId))].map((locationId) => ({ locationId, householdId }))
}
