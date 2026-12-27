import { GraphQLError } from 'graphql'
import { prisma } from './prisma.js'

// ── Only consumable items can be in a recipe (owner decision 2026-11-26) ──
//
// Cooking is only for consumable items, so a recipe must not hold a
// non-consumable one. The server enforces it:
//
// | Write | What happens to a non-consumable item |
// |---|---|
// | `createRecipe`, `updateRecipe`, `applyShelfFilterPicks`, the recipe lists of `applyUnitSwitch` | refused, `BAD_USER_INPUT` with `extensions.reason` `NOT_CONSUMABLE`, nothing written |
// | `consumeRecipes` | refused the same way |
// | `setItemRecipes` | an ADD is refused the same way; removing the item from a recipe is allowed |
// | `bulkCreateRecipes`, `bulkUpsertRecipes` (imports) | that recipe item is SKIPPED, the recipe still lands (the import rule: a row that does not resolve is skipped) |
// | `updateItem`, `applyUnitSwitch`, `bulkUpsertItems` that make an item non-consumable | the item's `RecipeItem` rows are deleted |
// | `applyShelfFilterPicks` with `consumable: false` (a "Not consumable" filter shelf) | the item's `RecipeItem` rows are deleted, in its transaction. With `consumable: false` AND a recipe pick, the pick is refused as above and nothing is written |
//
// ── An item in an interchangeable group stays consumable (design Q9; plan
// PR G1b, decision P7) ──
//
// A group member counts toward the group amount and can be cooked from a
// group line, so it must stay consumable:
//
// | Write | What happens when it would turn Consumable off for a group member |
// |---|---|
// | `updateItem`, `applyUnitSwitch`, `bulkUpdateItems`, `applyShelfFilterPicks` | refused, `BAD_USER_INPUT`, reason `NOT_CONSUMABLE`, with `extensions.itemIds` and `extensions.groupIds` (the web names the group); nothing written |
// | `bulkUpsertItems` (import) | the member row is dropped, and the answer names its group (`Item.removedFromItemGroupId`, so the web can count it); the item lands as not consumable (the import rule: an import never fails on one row) |
// | `addItemGroupMembers` | a non-consumable item is refused (G1a) |
//
// "Attach" means a NEW link. `updateRecipe` and `applyUnitSwitch` replace a
// recipe's whole item list, so a list that repeats a link the recipe already
// holds is not refused for it: only a link made before this rule can be one,
// and refusing it would stop every later edit of that recipe.

/** `extensions.reason` of every refusal above. */
export const NOT_CONSUMABLE = 'NOT_CONSUMABLE'

export function notConsumableError(itemIds: readonly string[]): GraphQLError {
  return new GraphQLError(
    `Only consumable items can be in a recipe or be cooked. Not consumable: ${itemIds.join(', ')}`,
    { extensions: { code: 'BAD_USER_INPUT', reason: NOT_CONSUMABLE, itemIds: [...itemIds] } },
  )
}

/** Any client that can read items: the global `prisma` or a transaction's `tx`. */
type ItemReader = {
  item: {
    findMany: (args: {
      where: { id: { in: string[] }; householdId: string }
      select: { id: true; consumable: true }
    }) => Promise<{ id: string; consumable: boolean }[]>
  }
}

/**
 * The ids among `itemIds` that name a non-consumable item of `householdId`.
 * An id of another household or of no row is not in the answer: the caller
 * checks those with `requireCatalogIds` first.
 *
 * `=== false`, not `!consumable`: the column is NOT NULL, so a real row always
 * holds a boolean.
 */
export async function nonConsumableItemIds(
  householdId: string,
  itemIds: readonly string[],
  db: ItemReader = prisma as unknown as ItemReader,
): Promise<Set<string>> {
  if (itemIds.length === 0) return new Set()
  const rows = await db.item.findMany({
    where: { id: { in: [...new Set(itemIds)] }, householdId },
    select: { id: true, consumable: true },
  })
  return new Set(rows.filter((r) => r.consumable === false).map((r) => r.id))
}

/**
 * Refuse when the write would attach a non-consumable item to a recipe.
 *
 * `alreadyLinked` is read only when some item is non-consumable, so the
 * common case costs one query. It answers the item ids the recipe holds
 * today; those are not "attached" by this write (see the table above).
 */
export async function requireConsumableAttachments(
  householdId: string,
  itemIds: readonly string[],
  alreadyLinked: () => Promise<ReadonlySet<string>>,
  db?: ItemReader,
): Promise<void> {
  const blocked = await nonConsumableItemIds(householdId, itemIds, db)
  if (blocked.size === 0) return
  const linked = await alreadyLinked()
  const attached = [...blocked].filter((id) => !linked.has(id))
  if (attached.length > 0) throw notConsumableError(attached)
}

/** The reader `requireNotInItemGroup` needs: the global `prisma` or a `tx`. */
type MemberReader = {
  itemGroupMember: {
    findMany: (args: {
      where: { itemId: { in: string[] }; group: { householdId: string } }
      select: { itemId: true; groupId: true }
    }) => Promise<{ itemId: string; groupId: string }[]>
  }
}

/**
 * Refuse a write that turns Consumable off for an item in an interchangeable
 * group (see the second table above). `itemIds` are the items the write turns
 * off; the caller checked they are the household's.
 */
export async function requireNotInItemGroup(
  householdId: string,
  itemIds: readonly string[],
  db: MemberReader = prisma as unknown as MemberReader,
): Promise<void> {
  if (itemIds.length === 0) return
  const rows = await db.itemGroupMember.findMany({
    where: { itemId: { in: [...new Set(itemIds)] }, group: { householdId } },
    select: { itemId: true, groupId: true },
  })
  if (rows.length === 0) return
  const memberIds = [...new Set(rows.map((r) => r.itemId))].sort()
  const groupIds = [...new Set(rows.map((r) => r.groupId))].sort()
  throw new GraphQLError(
    `An item in an interchangeable group must stay consumable. In a group: ${memberIds.join(', ')}`,
    { extensions: { code: 'BAD_USER_INPUT', reason: NOT_CONSUMABLE, itemIds: memberIds, groupIds } },
  )
}
