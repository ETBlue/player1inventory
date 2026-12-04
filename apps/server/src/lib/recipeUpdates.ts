import { GraphQLError } from 'graphql'
import type { Prisma } from '@prisma/client'
import { nonConsumableItemIds, notConsumableError } from './consumable.js'
import { prisma } from './prisma.js'

/**
 * ══════════════════════════════════════════════════════════════════════════
 * RECIPE UPDATES: full item lists of recipes, sent with an item change.
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Two mutations send a list of `UnitSwitchRecipeUpdateInput` (a recipe id and
 * its FULL new item list):
 *
 * | Mutation | Why it sends recipe lists |
 * |---|---|
 * | `applyUnitSwitch` (resolvers/itemStock.resolver.ts) | a unit switch or a new consume amount re-snaps the item's recipe amounts |
 * | `bulkUpdateItems` (resolvers/itemBulk.resolver.ts) | the same, for many items at once (design 2026-12-05 bulk edit items, B17) |
 *
 * Both use the helpers here, so the check and the write cannot drift apart.
 * They moved out of `applyUnitSwitch` with no change of behaviour; its tests
 * are the proof.
 */

/** One recipe's full new item list (GraphQL `UnitSwitchRecipeUpdateInput`). */
export type RecipeUpdate = {
  recipeId: string
  items: readonly { itemId: string; defaultAmount: number }[]
}

/**
 * Refuse, BEFORE any write, a recipe list the caller may not write:
 *
 * 1. Every recipe must be the household's. A query SCOPE
 *    (`where: { id, householdId }`), the same shape `updateRecipe` uses — not
 *    a `row.householdId === …` comparison, which plan H3a rule 9 forbids as
 *    an authorization check. A missing recipe or another household's recipe:
 *    `NOT_FOUND`.
 * 2. A list may not ATTACH a non-consumable item (lib/consumable.ts). The
 *    items in `changed.itemIds` count as they will be AFTER the write
 *    (`changed.consumable`); every other item as it is stored. A link the
 *    recipe already holds is not "attached", so a write that turns an item
 *    off may still name its own old links: the caller deletes them in its
 *    transaction, AFTER `writeRecipeUpdates`.
 *
 * The item ids must already be checked with `requireCatalogIds`.
 */
export async function requireRecipeUpdates(
  householdId: string,
  recipeUpdates: readonly RecipeUpdate[],
  changed: { itemIds: readonly string[]; consumable: boolean | null | undefined },
): Promise<void> {
  for (const update of recipeUpdates) {
    const recipe = await prisma.recipe.findFirst({
      where: { id: update.recipeId, householdId },
    })
    if (!recipe) {
      throw new GraphQLError('Recipe not found', { extensions: { code: 'NOT_FOUND' } })
    }
  }

  const blocked = await nonConsumableItemIds(
    householdId,
    recipeUpdates.flatMap((update) => update.items.map((i) => i.itemId)),
  )
  for (const id of changed.itemIds) {
    if (changed.consumable === true) blocked.delete(id)
    if (changed.consumable === false) blocked.add(id)
  }
  for (const update of recipeUpdates) {
    const named = update.items.map((i) => i.itemId).filter((id) => blocked.has(id))
    if (named.length === 0) continue
    const linked = new Set(
      (
        await prisma.recipeItem.findMany({
          where: { recipeId: update.recipeId },
          select: { itemId: true },
        })
      ).map((r) => r.itemId),
    )
    const attached = named.filter((id) => !linked.has(id))
    if (attached.length > 0) throw notConsumableError(attached)
  }
}

/**
 * Replace each recipe's item list wholesale — the shape `updateRecipe(items:)`
 * already takes, and the same full replacement local mode writes to
 * `Recipe.items`. Through `tx`, so a later failure rolls it back.
 */
export async function writeRecipeUpdates(
  tx: Prisma.TransactionClient,
  recipeUpdates: readonly RecipeUpdate[],
): Promise<void> {
  for (const update of recipeUpdates) {
    await tx.recipeItem.deleteMany({ where: { recipeId: update.recipeId } })
    if (update.items.length) {
      await tx.recipeItem.createMany({
        data: update.items.map((i) => ({
          recipeId: update.recipeId,
          itemId: i.itemId,
          defaultAmount: i.defaultAmount,
        })),
      })
    }
  }
}
