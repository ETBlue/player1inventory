import { GraphQLError } from 'graphql'
import { MAX_SET_ITEMS, setItemsProblem } from '@p1i/types'
import type { Context } from '../context.js'
import { requireCatalogIds, requireCatalogRole } from './authz.js'
import { prisma } from './prisma.js'
import { publishHouseholdChange } from './publishChange.js'
import { toGraphQL as itemToGraphQL } from '../resolvers/item.resolver.js'
import type { Item } from '../generated/graphql.js'
import type { Prisma } from '@prisma/client'

/**
 * `setTagItems` and `setVendorItems` (location Items tab design 2026-12-18,
 * section 6; plan PR L1): give one tag or vendor to `addIds` and take it from
 * `removeIds`, in ONE transaction. The tag and vendor Items tabs' Save.
 *
 * Only the named items change, and only the one link to this tag or vendor:
 * an item's other tags and vendors stay. The lists carry the person's own
 * ticks, never the whole list (design guide *Patterns › Editing together*,
 * rule 5). An item already in the asked state is skipped.
 *
 * Every check runs before the transaction: the lists (`setItemsProblem`,
 * BAD_USER_INPUT), household role `manager`, the tag or vendor and every item
 * through `requireCatalogIds`. An added id that no row holds is BAD_USER_INPUT
 * (the link needs the row). A removed id that no row holds is allowed: the
 * item was deleted in another tab, so it has no link left to remove. Another
 * household's id is FORBIDDEN in both lists.
 *
 * One `CATALOG` event after the commit, only when a link really changed.
 * Returns the named items that exist.
 */
export async function setCatalogItems(
  ctx: Context,
  model: 'tag' | 'vendor',
  ownerId: string,
  addIds: readonly string[],
  removeIds: readonly string[],
): Promise<Item[]> {
  const problem = setItemsProblem(addIds, removeIds)
  if (problem) {
    throw new GraphQLError(`Pick 1 to ${MAX_SET_ITEMS} items in each list, each once.`, {
      extensions: { code: 'BAD_USER_INPUT', reason: problem },
    })
  }
  const householdId = await requireCatalogRole(ctx, 'manager')
  await requireCatalogIds(ctx, householdId, model, [ownerId])
  await requireCatalogIds(ctx, householdId, 'item', addIds)
  await requireCatalogIds(ctx, householdId, 'item', removeIds, { missing: 'allow' })

  const changed = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const remove = { itemId: { in: [...removeIds] } }
    // The removal first: a failing add then rolls it back too.
    if (model === 'tag') {
      const removed = await tx.itemTag.deleteMany({ where: { ...remove, tagId: ownerId } })
      const added = await tx.itemTag.createMany({
        data: addIds.map((itemId) => ({ itemId, tagId: ownerId })),
        skipDuplicates: true,
      })
      return removed.count + added.count
    }
    const removed = await tx.itemVendor.deleteMany({ where: { ...remove, vendorId: ownerId } })
    const added = await tx.itemVendor.createMany({
      data: addIds.map((itemId) => ({ itemId, vendorId: ownerId })),
      skipDuplicates: true,
    })
    return removed.count + added.count
  })

  if (changed > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
  const items = await prisma.item.findMany({
    where: { id: { in: [...addIds, ...removeIds] }, householdId },
    include: { tags: true, vendors: true },
  })
  return items.map(itemToGraphQL)
}
