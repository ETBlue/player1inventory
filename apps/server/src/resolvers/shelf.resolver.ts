import { GraphQLError } from 'graphql'
import type { Prisma } from '@prisma/client'
import { consumableRuleOf } from '@p1i/types'
import { requireCatalogIds, requireCatalogRole } from '../lib/authz.js'
import { notConsumableError, requireNotInItemGroup } from '../lib/consumable.js'
import { namePairsOf, namesForWrite } from '../lib/catalogNames.js'
import { descriptionForWrite } from '../lib/longText.js'
import { prisma } from '../lib/prisma.js'
import { locationsWithNotesOf } from '../lib/noteLocations.js'
import { publishChange, publishHouseholdChange } from '../lib/publishChange.js'
import {
  checkStockConversions,
  requireStockConversions,
  writeStockConversions,
} from '../lib/stockConversions.js'
import { requireAuth, type Context } from '../context.js'
import type { FilterConfigInput, Resolvers, Shelf } from '../generated/graphql.js'
import { toGraphQL as itemToGraphQL } from './item.resolver.js'

// ── Household scope (households H3a, task 3.7) ──
//
// Reading shelves needs household role `member`; every write needs `manager`
// (design, *Household roles*), through `requireCatalogRole` (lib/authz.ts).
// Every read and every `updateMany` is filtered by the household.
//
// Live events (households H3c-2 task D.4): every write sends one
// household-level `CATALOG` event AFTER it has saved, for the household
// `requireCatalogRole` returned. A refused call, or one that finds nothing,
// sends nothing.

/**
 * A shelf's `itemIds` and the ids inside its `filterConfig` must be the
 * household's. Another household's id is refused with FORBIDDEN
 * (`requireCatalogIds`). Found by `fix/catalog-write-scope`; issue #273 did
 * not list it.
 *
 * An id NO row holds is let through (`missing: 'allow'`). These are plain
 * arrays, not foreign keys, and nothing removes an id from them when its row
 * is deleted. So a shelf the client saves may still name a deleted item, and
 * refusing it would refuse the user's own edit. That is also what the shelf
 * did before.
 */
async function requireShelfIds(
  ctx: Context,
  householdId: string,
  itemIds: readonly string[] | null | undefined,
  filterConfig: FilterConfigInput | null | undefined,
): Promise<void> {
  const allow = { missing: 'allow' } as const
  await requireCatalogIds(ctx, householdId, 'item', itemIds ?? [], allow)
  await requireCatalogIds(ctx, householdId, 'tag', filterConfig?.tagIds ?? [], allow)
  await requireCatalogIds(ctx, householdId, 'vendor', filterConfig?.vendorIds ?? [], allow)
  await requireCatalogIds(ctx, householdId, 'recipe', filterConfig?.recipeIds ?? [], allow)
}

/**
 * The `filterConfig` JSON to write (design decisions C6 and C7).
 *
 * The `consumable` key has three cases, and graphql-js lets us tell them
 * apart: an input field that was not sent is left out of the args object, and
 * one sent as `null` is present with `null`.
 *
 * - key absent: the STORED rule is kept (when it is a rule). Old web bundles,
 *   and today's web until it knows the rule, send `filterConfig` without the
 *   key on every filter edit. Without this, each such save would erase it.
 * - `null`: no rule. The key is left out. The stored JSON never holds
 *   `consumable: null`; "Any" is a missing key.
 * - a value: that value.
 *
 * A create passes no `stored`, so an absent key there means no rule.
 */
function filterConfigForWrite(
  input: FilterConfigInput,
  stored?: unknown,
): Prisma.InputJsonObject {
  const { consumable, ...rest } = input
  const out: Record<string, unknown> = { ...rest }
  if (!('consumable' in input)) {
    const kept = consumableRuleOf((stored as { consumable?: unknown } | null | undefined)?.consumable)
    if (kept) out.consumable = kept
  } else if (consumable != null) {
    out.consumable = consumable
  }
  return out as Prisma.InputJsonObject
}

export const shelfResolvers: Pick<Resolvers, 'Query' | 'Mutation' | 'Shelf' | 'FilterConfig'> = {
  // The column is JSON with no schema, so a hand-edited row can hold any
  // value here. Without this, the enum serializer would throw for it, and one
  // bad row would fail the whole `shelves` query (design decision C8).
  FilterConfig: {
    consumable: (fc) => consumableRuleOf((fc as { consumable?: unknown }).consumable) ?? null,
  },
  // `names` is stored as a `Json` object and answered as a list of pairs
  // (catalog names in two languages, lib/catalogNames.ts).
  Shelf: {
    names: (row) => namePairsOf((row as unknown as { names: unknown }).names),
  },
  Query: {
    shelves: async (_, __, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      return prisma.shelf.findMany({
        where: { householdId },
        orderBy: { order: 'asc' },
      }) as unknown as Promise<Shelf[]>
    },
    shelf: async (_, { id }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      const shelf = await prisma.shelf.findFirst({ where: { id, householdId } })
      return shelf as unknown as Shelf | null
    },
  },
  Mutation: {
    createShelf: async (_, { name, names, type, filterConfig, itemIds, description }, ctx) => {
      requireAuth(ctx)
      const householdId = await requireCatalogRole(ctx, 'manager')
      // Before the id reads: a refused `names` writes nothing.
      const nameData = { ...namesForWrite({ names, name }), ...descriptionForWrite({ description }) }
      await requireShelfIds(ctx, householdId, itemIds, filterConfig)
      const count = await prisma.shelf.count({ where: { householdId } })
      const created = await prisma.shelf.create({
        data: {
          ...nameData,
          type,
          order: count + 1,
          filterConfig: filterConfig ? filterConfigForWrite(filterConfig) : undefined,
          itemIds: itemIds ?? [],
          householdId,
        },
      })
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return created as unknown as Shelf
    },
    updateShelf: async (_, { id, name, names, type, order, filterConfig, itemIds, description }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const existing = await prisma.shelf.findFirst({ where: { id, householdId } })
      if (!existing) throw new GraphQLError('Shelf not found', { extensions: { code: 'NOT_FOUND' } })
      // Checked BEFORE the write, so a refused call changes nothing.
      await requireShelfIds(ctx, householdId, itemIds, filterConfig)
      // `existing` is the scoped read above, so an old-style `name` keeps
      // the other languages of its stored map.
      const data: Record<string, unknown> = {
        ...namesForWrite({ names, name, stored: existing.names }),
        ...descriptionForWrite({ description }),
      }
      if (type != null) data.type = type
      if (order != null) data.order = order
      // `existing` is the scoped read above: an input with no `consumable` key
      // keeps its stored rule.
      if (filterConfig != null) {
        data.filterConfig = filterConfigForWrite(filterConfig, existing.filterConfig)
      }
      if (itemIds != null) data.itemIds = itemIds
      const saved = await prisma.shelf.update({ where: { id }, data })
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return saved as unknown as Shelf
    },
    deleteShelf: async (_, { id }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const existing = await prisma.shelf.findFirst({ where: { id, householdId } })
      if (!existing) return false
      // Where the shelf's notes are, read BEFORE the delete: they go by
      // ON DELETE CASCADE with it (notes plan PR 2). `NOTE` is location-level
      // and `CATALOG` household-level, so two calls.
      const notesDeletedAt = await locationsWithNotesOf({ shelfId: id }, householdId)
      await prisma.shelf.delete({ where: { id } })
      await publishChange(ctx, ['NOTE'], notesDeletedAt)
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return true
    },
    reorderShelves: async (_, { orderedIds }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      // `allSettled`, so the event below knows how many rows really moved,
      // even when one write fails. An empty list, or ids that are not the
      // household's, move nothing and send nothing.
      const results = await Promise.allSettled(
        orderedIds.map((shelfId, index) =>
          prisma.shelf.updateMany({
            where: { id: shelfId, householdId },
            data: { order: index },
          })
        )
      )
      const moved = results.reduce((n, r) => n + (r.status === 'fulfilled' ? r.value.count : 0), 0)
      if (moved > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
      if (failed) throw failed.reason
      return true
    },
    reorderShelfItems: async (_, { shelfId, orderedItemIds }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const existing = await prisma.shelf.findFirst({ where: { id: shelfId, householdId } })
      if (!existing) throw new GraphQLError('Shelf not found', { extensions: { code: 'NOT_FOUND' } })
      // The same check as `itemIds` in `updateShelf`: this writes that column.
      await requireShelfIds(ctx, householdId, orderedItemIds, null)
      await prisma.shelf.update({
        where: { id: shelfId },
        data: { itemIds: orderedItemIds },
      })
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return true
    },
    // Joins an item to a filter shelf's picks: adds tag/vendor ids onto the
    // Item and (optionally) membership onto a Recipe, in one DB transaction —
    // the cloud counterpart to local mode's applyShelfFilterPicksBatch
    // (apps/web/src/db/operations.ts). Wrapped in prisma.$transaction so a
    // failing recipe write rolls back the tag/vendor writes rather than
    // leaving the item half-updated.
    //
    // Since shelf PR A (task A.4, design decisions C10, C23, C25 and C27) it
    // can also set the item's Consumable flag, for a shelf with a Consumable
    // rule. `consumable: false` does what turning Consumable off does
    // everywhere else: the item leaves every recipe, and `stockConversions`
    // carry each location's numbers after the change (opened stock to 0,
    // whole packs). The order inside the ONE transaction: the flag, the
    // stock, the recipe link delete, the tags, the vendor, the recipe pick.
    // So a refused recipe pick rolls back the flag and the stock too.
    applyShelfFilterPicks: async (_, { input }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const { itemId, addTagIds, addVendorIds, addRecipeId } = input
      const consumableInput = input.consumable
      const stockConversions = input.stockConversions ?? []

      // C27: only "mark as not consumable" moves stock. The shelf write must
      // not become a second, general stock writer, and turning an item
      // consumable changes no stock. Checked before any other read.
      if (stockConversions.length > 0 && consumableInput !== false) {
        throw new GraphQLError('stockConversions need consumable: false', {
          extensions: { code: 'BAD_USER_INPUT', reason: 'STOCK_CONVERSIONS_NEED_NOT_CONSUMABLE' },
        })
      }
      // C32: the numbers. Here the write always leaves the item not
      // consumable when there are conversions (the check above).
      checkStockConversions(stockConversions, { leavesNonConsumable: consumableInput === false })

      // Issue #273: every tag, vendor and recipe this adds must be the
      // household's. Checked BEFORE the transaction, so a refused call writes
      // nothing. Tags and vendors are foreign keys, so an id no row holds is
      // refused too (BAD_USER_INPUT) instead of failing inside the
      // transaction. A recipe no row holds is let through here, so it keeps
      // the NOT_FOUND the transaction below has always given it.
      await requireCatalogIds(ctx, householdId, 'tag', addTagIds)
      await requireCatalogIds(ctx, householdId, 'vendor', addVendorIds)
      if (addRecipeId) {
        await requireCatalogIds(ctx, householdId, 'recipe', [addRecipeId], { missing: 'allow' })
      }
      // `participant` on every location the conversions name, and each
      // location in the item's household. The applyUnitSwitch rule: one
      // location below `participant` refuses the whole write, before it
      // starts (lib/stockConversions.ts).
      await requireStockConversions(ctx, itemId, stockConversions)
      // An item in an interchangeable group stays consumable (lib/consumable.ts).
      if (consumableInput === false) await requireNotInItemGroup(householdId, [itemId])

      const updated = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const item = await tx.item.findFirst({
          where: { id: itemId, householdId },
          include: { tags: true, vendors: true },
        })
        if (!item) {
          throw new GraphQLError('Item not found', { extensions: { code: 'NOT_FOUND' } })
        }

        // (1) The flag, only when it changes. The recipe check below reads
        // this NEW value, so `consumable: true` lets a non-consumable item
        // join a recipe, and `consumable: false` with a recipe pick is
        // refused (and rolls this write back).
        const consumable = consumableInput ?? item.consumable
        if (consumableInput != null && consumableInput !== item.consumable) {
          await tx.item.update({ where: { id: itemId }, data: { consumable: consumableInput } })
        }
        // (2) Each location's numbers after the change. Through `tx`.
        await writeStockConversions(tx, itemId, stockConversions)
        // (3) A non-consumable item is in no recipe (lib/consumable.ts): the
        // same delete as `updateItem` and `applyUnitSwitch`.
        if (consumableInput === false) {
          await tx.recipeItem.deleteMany({ where: { itemId } })
        }

        // Read-then-union, not client-supplied merge — mirrors
        // applyShelfFilterPicksBatch's idempotency so a duplicate call
        // (e.g. two quick presses) cannot duplicate an id.
        const tagIds = [...new Set([...item.tags.map((t) => t.tagId), ...addTagIds])]
        const vendorIds = [...new Set([...item.vendors.map((v) => v.vendorId), ...addVendorIds])]

        // Guard each axis on its OWN `addXIds.length`, not on whether the
        // union changed anything — a recipe-only pick (both arrays empty)
        // must issue no itemTag/itemVendor writes at all. Rewriting every row
        // unconditionally would race a concurrent plain `updateItem` on the
        // same item under Postgres READ COMMITTED: two writers deleting then
        // recreating the same composite-key rows can deadlock into a
        // duplicate-key abort, or silently drop whichever writer's rows lose
        // the race. The read-then-union above is unchanged — this only skips
        // the delete+recreate when this axis added nothing.
        if (addTagIds.length) {
          await tx.itemTag.deleteMany({ where: { itemId } })
          if (tagIds.length) {
            await tx.itemTag.createMany({ data: tagIds.map((tagId) => ({ itemId, tagId })) })
          }
        }

        if (addVendorIds.length) {
          await tx.itemVendor.deleteMany({ where: { itemId } })
          if (vendorIds.length) {
            await tx.itemVendor.createMany({ data: vendorIds.map((vendorId) => ({ itemId, vendorId })) })
          }
        }

        if (addRecipeId) {
          // Only consumable items can be in a recipe (lib/consumable.ts).
          // Refused, not skipped: the person asked for this recipe link, so
          // dropping it quietly would add the tags and not the recipe. It
          // throws inside the transaction, so every write above (the flag,
          // the stock, the link delete, the tags, the vendor) rolls back
          // with it. It reads the value AFTER step (1), not the stored one.
          // `=== false`: the column is NOT NULL.
          if (consumable === false) throw notConsumableError([itemId])
          const recipe = await tx.recipe.findFirst({
            where: { id: addRecipeId, householdId },
            include: { items: true },
          })
          if (!recipe) {
            throw new GraphQLError('Recipe not found', { extensions: { code: 'NOT_FOUND' } })
          }
          const alreadyHasItem = recipe.items.some((ri) => ri.itemId === itemId)
          if (!alreadyHasItem) {
            await tx.recipeItem.create({
              data: {
                recipeId: addRecipeId,
                itemId,
                // `|| 1`, NOT `?? 1`: consumeAmount 0 is legitimate, and
                // defaultAmount 0 means "optional, unchecked" in cooking —
                // same operator and rationale as applyShelfFilterPicksBatch.
                defaultAmount: item.consumeAmount || 1,
              },
            })
          }
        }

        return tx.item.findUniqueOrThrow({
          where: { id: itemId },
          include: { tags: true, vendors: true },
        })
      })

      // After the transaction has committed, never inside it. A transaction
      // that throws (for example a recipe not found) sends nothing. `STOCK`
      // at every converted location, so other tabs refetch the pantry and the
      // Stock tab (an empty list sends nothing), then `CATALOG` for the item
      // flag, the tags and the recipe links.
      await publishChange(
        ctx,
        ['STOCK'],
        stockConversions.map((c) => ({ locationId: c.locationId })),
      )
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return itemToGraphQL(updated)
    },
  },
}
