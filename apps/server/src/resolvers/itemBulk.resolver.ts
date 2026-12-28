import { GraphQLError } from 'graphql'
import { type LocalizedNames, sameTrackingUnit, STOCK_COUNT_LOG_KEY, stockCountChange } from '@p1i/types'
import { Prisma } from '@prisma/client'
import {
  requireCatalogIds,
  requireCatalogRole,
  requireLocationInHousehold,
  requireLocationItems,
  requireLocationRole,
} from '../lib/authz.js'
import { BULK_LIMIT, MAX_BULK_ITEMS } from '../lib/bulkLimits.js'
import { unitNamesForWrite } from '../lib/catalogNames.js'
import { nonConsumableItemIds, requireNotInItemGroup } from '../lib/consumable.js'
import { prisma } from '../lib/prisma.js'
import { publishChange, publishHouseholdChange } from '../lib/publishChange.js'
import { requireRecipeUpdates, writeRecipeUpdates } from '../lib/recipeUpdates.js'
import {
  checkStockConversions,
  INVALID_STOCK_CONVERSION,
  requireStockConversions,
  type StockConversion,
  toStockData,
  writeStockConversions,
} from '../lib/stockConversions.js'
import type { BulkUpdateItemsInput, Resolvers, UpdateItemInput } from '../generated/graphql.js'
import { type Context, requireAuth } from '../context.js'
import { buildItemUpdateData, toExpirationMode, toGraphQL } from './item.resolver.js'

// ══════════════════════════════════════════════════════════════════════════
// `bulkUpdateItems`: many items, one change, one transaction.
// ══════════════════════════════════════════════════════════════════════════
//
// Design: docs/features/items/2026-12-05-bulk-edit-items-design.md, section 6.
// Plan: docs/features/items/2026-12-05-bulk-edit-items-plan.md, tasks A.4 to
// A.6. The amounts and their stock count logs: docs/features/items/
// 2026-12-05-bulk-edit-polish-design.md, section 4 (plan tasks A.3, A.4).
//
// Every check runs BEFORE the transaction, in the design's order, so a
// refused call writes nothing even if a rollback were broken. The numbers in
// the comments below are the design's check numbers.

// The item limit of check 2, `MAX_BULK_ITEMS`, and its refusal reason
// `BULK_LIMIT` live in lib/bulkLimits.ts since MCP plan PR 1c: shared with
// `markStockChecked`.
/** At most this many stock conversions in one call (check 2). */
export const MAX_BULK_CONVERSIONS = 1000
/** At most this many recipe lists in one call (check 2). */
export const MAX_BULK_RECIPES = 200
/** At most this many ids in each tag or vendor list (check 2, issue #715). */
export const MAX_BULK_LINK_IDS = 100

/** `extensions.reason` of each refusal this file adds. */
export const NOTHING_TO_CHANGE = 'NOTHING_TO_CHANGE'
export const NOT_STOCKED_HERE = 'NOT_STOCKED_HERE'
export const UNITS_DIFFER = 'UNITS_DIFFER'
/** One tag or vendor id in both the `add…` and the `remove…` list (issue #715). */
export const ADD_AND_REMOVE = 'ADD_AND_REMOVE'

function badInput(message: string, extensions: Record<string, unknown> = {}): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT', ...extensions } })
}

type Settings = NonNullable<BulkUpdateItemsInput['settings']>
type Stock = NonNullable<BulkUpdateItemsInput['stock']>

/**
 * The settings keys that WRITE something.
 *
 * | Key | Writes when |
 * |---|---|
 * | `estimatedDueDays`, `expirationThreshold` | the key is present: a number sets it, `null` CLEARS it (nullable columns) |
 * | `packageUnitNames` | not `null`: a list sets the map, `[]` clears the unit |
 * | `consumable`, `consumeAmount`, `expirationMode` | not `null`: NOT NULL columns, so `null` means "not changed" |
 *
 * The same rule as `updateItem`'s `buildItemUpdateData`
 * (docs/features/items/2026-12-05-bug-update-item-null-does-not-clear.md).
 */
export function settingsKeysThatWrite(settings: Settings | null | undefined): (keyof Settings)[] {
  if (!settings) return []
  const keys: (keyof Settings)[] = []
  for (const key of ['estimatedDueDays', 'expirationThreshold'] as const) {
    if (settings[key] !== undefined) keys.push(key)
  }
  for (const key of ['packageUnitNames', 'consumable', 'consumeAmount', 'expirationMode'] as const) {
    if (settings[key] != null) keys.push(key)
  }
  return keys
}

/**
 * The stock keys that write something. All five columns are NOT NULL. The two
 * amounts are location fields, like the target (bulk edit polish, BP17), so a
 * call with only these keys still asks household `member` (check 1).
 */
function stockKeysThatWrite(stock: Stock | null | undefined): (keyof Stock)[] {
  if (!stock) return []
  return (['targetQuantity', 'refillThreshold', 'isActive', 'packedQuantity', 'unpackedQuantity'] as const).filter(
    (key) => stock[key] != null,
  )
}

/** `stock` sets an on-hand amount (bulk edit polish): logs may be written. */
export function writesAmounts(stock: Stock | null | undefined): boolean {
  return stock?.packedQuantity != null || stock?.unpackedQuantity != null
}

/**
 * The tag and vendor links to add and remove (issue #715), each list without
 * repeats. Empty lists: no change.
 */
export type BulkLinkChanges = {
  addTagIds: string[]
  removeTagIds: string[]
  addVendorIds: string[]
  removeVendorIds: string[]
}

/** The four link lists of the input, each without repeats; absent or null is `[]`. */
export function linkChangesOf(input: BulkUpdateItemsInput): BulkLinkChanges {
  const unique = (ids: readonly string[] | null | undefined) => [...new Set(ids ?? [])]
  return {
    addTagIds: unique(input.addTagIds),
    removeTagIds: unique(input.removeTagIds),
    addVendorIds: unique(input.addVendorIds),
    removeVendorIds: unique(input.removeVendorIds),
  }
}

function hasLinkChanges(links: BulkLinkChanges): boolean {
  return Object.values(links).some((ids) => ids.length > 0)
}

/** What the checks found, for the write. */
export type CheckedBulkUpdate = {
  householdId: string
  itemIds: string[]
  links: BulkLinkChanges
  /** `locationId` when `stock` writes something there, else `null`. */
  stockLocationId: string | null
  /**
   * The items the `stock` `updateMany` writes: every picked item, minus the
   * items whose conversion at `locationId` carries the `stock` keys instead
   * (check 9). Empty when `stock` writes nothing.
   */
  stockItemIds: string[]
  conversionsByItem: Map<string, StockConversion[]>
}

/**
 * Checks 1 to 11 of the design (section 6, *Checks*). Throws on the first
 * refusal. Reads only; writes nothing.
 */
export async function checkBulkUpdate(ctx: Context, input: BulkUpdateItemsInput): Promise<CheckedBulkUpdate> {
  const settings = input.settings ?? null
  const stock = input.stock ?? null
  const perItem = input.perItem ?? []
  const conversions = input.stockConversions ?? []
  const recipeUpdates = input.recipeUpdates ?? []
  const itemIds = [...input.itemIds]
  const links = linkChangesOf(input)

  // ── 1. The role (owner answer O4) ──
  //
  // Catalog fields need household `manager`. A call with ONLY location
  // fields (`stock`) needs only `member`, which finds the household the
  // items must be in. Location rights are check 5. A settings key sent as
  // `null` still counts as a catalog field here: the caller asked for one.
  // Tags and vendors are catalog data too (issue #715). A tag or vendor list
  // counts only when it names an id: an empty list asks for nothing, so a
  // web that always sends `[]` does not lock out a household `member`.
  const settingsGiven = settings != null && Object.values(settings).some((v) => v !== undefined)
  const catalogFields =
    settingsGiven ||
    perItem.length > 0 ||
    conversions.length > 0 ||
    recipeUpdates.length > 0 ||
    hasLinkChanges(links)
  const householdId = await requireCatalogRole(ctx, catalogFields ? 'manager' : 'member')

  // ── 2. The limits ──
  if (itemIds.length === 0 || itemIds.length > MAX_BULK_ITEMS) {
    throw badInput(`Pick 1 to ${MAX_BULK_ITEMS} items.`, { reason: BULK_LIMIT })
  }
  if (new Set(itemIds).size !== itemIds.length) {
    throw badInput('An item is picked twice.', { reason: BULK_LIMIT })
  }
  if (conversions.length > MAX_BULK_CONVERSIONS) {
    throw badInput(`At most ${MAX_BULK_CONVERSIONS} stock conversions.`, { reason: BULK_LIMIT })
  }
  if (recipeUpdates.length > MAX_BULK_RECIPES) {
    throw badInput(`At most ${MAX_BULK_RECIPES} recipe updates.`, { reason: BULK_LIMIT })
  }
  if (Object.values(links).some((ids) => ids.length > MAX_BULK_LINK_IDS)) {
    throw badInput(`At most ${MAX_BULK_LINK_IDS} ids in each tag or vendor list.`, { reason: BULK_LIMIT })
  }

  // ── 2b. A tag or vendor is added OR removed, never both (issue #715) ──
  for (const [add, remove] of [
    [links.addTagIds, links.removeTagIds],
    [links.addVendorIds, links.removeVendorIds],
  ] as const) {
    const removed = new Set(remove)
    const both = add.filter((id) => removed.has(id))
    if (both.length > 0) {
      throw badInput(`Added and removed in one call: ${both.join(', ')}`, { reason: ADD_AND_REMOVE, ids: both })
    }
  }

  // ── 3. Something to write ──
  const settingsWrites = settingsKeysThatWrite(settings)
  const stockWrites = stockKeysThatWrite(stock)
  if (
    settingsWrites.length === 0 &&
    stockWrites.length === 0 &&
    conversions.length === 0 &&
    recipeUpdates.length === 0 &&
    !hasLinkChanges(links)
  ) {
    throw badInput('Nothing to change.', { reason: NOTHING_TO_CHANGE })
  }

  // ── 4. Every item, and every item a recipe list names, is the household's ──
  //
  // Another household's id: FORBIDDEN. An id no row holds: BAD_USER_INPUT.
  const recipeItemIds = recipeUpdates.flatMap((update) => update.items.map((i) => i.itemId))
  await requireCatalogIds(ctx, householdId, 'item', [...new Set([...itemIds, ...recipeItemIds])])

  // ── 4b. Every tag and vendor is the household's (issue #715) ──
  //
  // An id to ADD must name a row of this household: it is attached. An id to
  // REMOVE that no row holds is allowed (another tab may have just deleted
  // the tag; removing it again is no harm). Another household's id is
  // FORBIDDEN in both lists.
  await requireCatalogIds(ctx, householdId, 'tag', links.addTagIds)
  await requireCatalogIds(ctx, householdId, 'tag', links.removeTagIds, { missing: 'allow' })
  await requireCatalogIds(ctx, householdId, 'vendor', links.addVendorIds)
  await requireCatalogIds(ctx, householdId, 'vendor', links.removeVendorIds, { missing: 'allow' })

  // ── 5. The location of `stock` ──
  //
  // `stock` and `locationId` come together. `participant` there, a location
  // of THIS household (a person in two households holds roles in both), and
  // every item in its household.
  const locationId = input.locationId ?? null
  if ((stock == null) !== (locationId == null)) {
    throw badInput('`stock` and `locationId` must be sent together.')
  }
  // The location is checked only when `stock` really writes there: a
  // settings call that also sends `stock: {}` asks nothing of the location.
  if (locationId != null && stockWrites.length > 0) {
    await requireLocationRole(ctx, locationId, 'participant')
    await requireLocationInHousehold(ctx, locationId, householdId)
    await requireLocationItems(ctx, locationId, itemIds)

    // ── 6. Every item is stocked there ──
    //
    // A bulk edit never adds an item to a location (design B4).
    const rows = await prisma.itemStock.findMany({
      where: { itemId: { in: itemIds }, locationId },
    })
    const stocked = new Set(rows.map((row) => row.itemId))
    const missing = itemIds.filter((id) => !stocked.has(id))
    if (missing.length > 0) {
      throw badInput(`Not stocked at this location: ${missing.join(', ')}`, {
        reason: NOT_STOCKED_HERE,
        itemIds: missing,
      })
    }
  }

  // ── 7. The per-item overrides and the conversions ──
  //
  // Both exist only for turning Consumable off (design B13): a conversion
  // with no Consumable change would rewrite stock rows for no reason.
  if (conversions.length > 0 && settings?.consumable !== false) {
    throw badInput('`stockConversions` are only for turning Consumable off.')
  }
  if (perItem.length > 0) {
    if (settings?.consumable !== false) {
      throw badInput('`perItem` is only for turning Consumable off.')
    }
    if (settings.consumeAmount != null) {
      throw badInput('`perItem` cannot be sent with `settings.consumeAmount`.')
    }
    const picked = new Set(itemIds)
    const seen = new Set<string>()
    for (const row of perItem) {
      if (!picked.has(row.itemId)) throw badInput(`\`perItem\` names an item that is not picked: ${row.itemId}`)
      if (seen.has(row.itemId)) throw badInput(`\`perItem\` names an item twice: ${row.itemId}`)
      seen.add(row.itemId)
      if (row.targetUnit != null && row.targetUnit !== 'package') {
        throw badInput("`perItem.targetUnit` can only be 'package'.")
      }
    }
  }

  // ── 8. The values themselves ──
  //
  // An unknown name language (UNKNOWN_NAME_LANGUAGE) and an unknown
  // expiration mode (UNKNOWN_EXPIRATION_MODE). Both helpers throw; their
  // answers are built again for the write.
  if (settings?.packageUnitNames != null) {
    unitNamesForWrite('packageUnit', { names: settings.packageUnitNames })
  }
  toExpirationMode(settings?.expirationMode)
  // A consume amount is how much one "consume" takes, so it must be above 0.
  const consumeAmounts = [settings?.consumeAmount, ...perItem.map((row) => row.consumeAmount)]
  if (consumeAmounts.some((amount) => amount != null && amount <= 0)) {
    throw badInput('A consume amount must be above 0.')
  }

  // ── 9. The stock conversions ──
  //
  // Each for a picked item, one per (item, location). A conversion at the
  // location `stock` writes may not set a field `stock` also sets (two values
  // for one field). Otherwise the `stock` keys join that conversion row, and
  // the `stock` `updateMany` skips the item, so the row is written once with
  // both (Consumable off plus Active here off, for an item with opened stock
  // here). Then `participant` on EVERY named location (one location below
  // that refuses the whole call: the applyUnitSwitch rule), and an
  // `ItemStock` row for every pair: a bulk edit never adds an item to a
  // location (design B4).
  const stockValues: Stock = {}
  if (stock?.targetQuantity != null) stockValues.targetQuantity = stock.targetQuantity
  if (stock?.refillThreshold != null) stockValues.refillThreshold = stock.refillThreshold
  if (stock?.isActive != null) stockValues.isActive = stock.isActive
  const mergedIntoConversion = new Set<string>()
  const conversionsByItem = new Map<string, StockConversion[]>()
  // Amounts and conversions never come together (bulk edit polish). An
  // amount write logs each item's change from its row at `locationId`; a
  // conversion rewrites that row too, so the two would fight over one row.
  // The web locks the amounts while Consumable changes (BP19). So the merge
  // below only ever carries the target, the refill and Active here.
  if (conversions.length > 0 && writesAmounts(stock)) {
    throw badInput('Amounts cannot be sent with stock conversions.')
  }
  if (conversions.length > 0) {
    const picked = new Set(itemIds)
    const pairs = new Set<string>()
    for (const conversion of conversions) {
      if (!picked.has(conversion.itemId)) {
        throw badInput(`A stock conversion names an item that is not picked: ${conversion.itemId}`)
      }
      const pair = `${conversion.itemId}\u0000${conversion.locationId}`
      if (pairs.has(pair)) throw badInput('A stock conversion names one item and location twice.')
      pairs.add(pair)
      let quantities = conversion.quantities
      if (stockWrites.length > 0 && conversion.locationId === locationId) {
        const both = stockWrites.filter((key) => conversion.quantities[key] != null)
        if (both.length > 0) {
          throw badInput(`A stock conversion and \`stock\` both set ${both.join(', ')} at one location.`)
        }
        quantities = { ...conversion.quantities, ...stockValues }
        mergedIntoConversion.add(conversion.itemId)
      }
      const list = conversionsByItem.get(conversion.itemId) ?? []
      list.push({ locationId: conversion.locationId, quantities })
      conversionsByItem.set(conversion.itemId, list)
    }
    for (const [itemId, list] of conversionsByItem) {
      await requireStockConversions(ctx, itemId, list)
    }
    const rows = await prisma.itemStock.findMany({
      where: {
        itemId: { in: [...conversionsByItem.keys()] },
        locationId: { in: [...new Set(conversions.map((c) => c.locationId))] },
      },
      select: { itemId: true, locationId: true },
    })
    const stocked = new Set(rows.map((row) => `${row.itemId}\u0000${row.locationId}`))
    const missing = [
      ...new Set(conversions.filter((c) => !stocked.has(`${c.itemId}\u0000${c.locationId}`)).map((c) => c.itemId)),
    ]
    if (missing.length > 0) {
      throw badInput(`A stock conversion names a location where the item is not stocked: ${missing.join(', ')}`, {
        reason: NOT_STOCKED_HERE,
        itemIds: missing,
      })
    }
  }

  // ── 9b. The same tracking unit (design B10, owner answer O2) ──
  //
  // A target, a refill or a consume amount is one number for every item, so
  // every item must count in the same kind of unit. Read from the STORED
  // items, with the shared rule the web uses too. `unpackedQuantity` is in the
  // tracking unit, so it needs the rule too. `packedQuantity` does not: a
  // package is a package, whatever each item calls it (bulk edit polish).
  if (
    stock?.targetQuantity != null ||
    stock?.refillThreshold != null ||
    stock?.unpackedQuantity != null ||
    settings?.consumeAmount != null
  ) {
    const rows = await prisma.item.findMany({
      where: { id: { in: itemIds }, householdId },
      select: { id: true, targetUnit: true, measurementUnitNames: true },
    })
    const units = rows.map((row) => ({
      targetUnit: row.targetUnit,
      measurementUnitNames: row.measurementUnitNames as LocalizedNames | null,
    }))
    if (!sameTrackingUnit(units)) {
      throw badInput('These items are tracked in different units.', { reason: UNITS_DIFFER })
    }
  }

  // ── 10. The stock numbers (design C32, B11) ──
  //
  // An item that ends NOT consumable counts whole pieces and has no opened
  // stock. "Ends not consumable": `settings.consumable === false`, or no
  // change and the stored item is not consumable. The `stock` numbers are
  // checked the same way, as one conversion per item at `locationId`. The
  // amounts join them (bulk edit polish): not finite or below 0 is refused,
  // and so is `unpackedQuantity` other than 0 for an item that ends not
  // consumable.
  const stockNumbers =
    stock?.targetQuantity != null ||
    stock?.refillThreshold != null ||
    stock?.packedQuantity != null ||
    stock?.unpackedQuantity != null
      ? {
          targetQuantity: stock.targetQuantity,
          refillThreshold: stock.refillThreshold,
          packedQuantity: stock.packedQuantity,
          unpackedQuantity: stock.unpackedQuantity,
        }
      : null
  if (conversionsByItem.size > 0 || stockNumbers != null) {
    const storedNotConsumable =
      settings?.consumable == null ? await nonConsumableItemIds(householdId, itemIds) : new Set<string>()
    for (const itemId of itemIds) {
      const leavesNonConsumable = settings?.consumable === false || storedNotConsumable.has(itemId)
      const list = [...(conversionsByItem.get(itemId) ?? [])]
      // A merged conversion already carries the `stock` numbers.
      if (stockNumbers != null && locationId != null && !mergedIntoConversion.has(itemId)) {
        list.push({ locationId, quantities: stockNumbers })
      }
      checkStockConversions(list, { leavesNonConsumable })
      // Bulk only: a non-consumable item counts whole packages. Not in the
      // shared `checkStockConversions`: `applyUnitSwitch` and the shelf
      // dialog use it too, and their rows were not reviewed for this rule.
      // `upsertItemStock` has no such check (a known gap).
      if (
        leavesNonConsumable &&
        locationId != null &&
        stock?.packedQuantity != null &&
        !Number.isInteger(stock.packedQuantity)
      ) {
        throw new GraphQLError(
          `Invalid stock number at ${locationId}: packedQuantity must be a whole number for a non-consumable item`,
          {
            extensions: {
              code: 'BAD_USER_INPUT',
              reason: INVALID_STOCK_CONVERSION,
              locationId,
              field: 'packedQuantity',
            },
          },
        )
      }
    }
  }

  // ── 11. The recipe lists ──
  //
  // Each recipe is the household's, and no list ATTACHES a non-consumable
  // item. Every picked item counts as it will be after this call.
  // An item in an interchangeable group stays consumable (lib/consumable.ts):
  // one member among the picked items refuses the whole call.
  if (settings?.consumable === false) await requireNotInItemGroup(householdId, itemIds)
  await requireRecipeUpdates(householdId, recipeUpdates, {
    itemIds,
    consumable: settings?.consumable,
  })

  return {
    householdId,
    itemIds,
    links,
    stockLocationId: stockWrites.length > 0 ? locationId : null,
    stockItemIds: stockWrites.length > 0 ? itemIds.filter((id) => !mergedIntoConversion.has(id)) : [],
    conversionsByItem,
  }
}

/**
 * The `item.updateMany` data for the settings: the SAME mapping as
 * `updateItem` (`buildItemUpdateData`), so the name, unit, number and
 * expiration rules cannot drift apart. Only the keys the input carried.
 */
function settingsData(settings: Settings | null): Prisma.ItemUpdateManyMutationInput {
  if (!settings) return {}
  const input: UpdateItemInput = {}
  if (settings.consumable !== undefined) input.consumable = settings.consumable
  if (settings.consumeAmount !== undefined) input.consumeAmount = settings.consumeAmount
  if (settings.packageUnitNames !== undefined) input.packageUnitNames = settings.packageUnitNames
  if (settings.expirationMode !== undefined) input.expirationMode = settings.expirationMode
  if (settings.estimatedDueDays !== undefined) input.estimatedDueDays = settings.estimatedDueDays
  if (settings.expirationThreshold !== undefined) input.expirationThreshold = settings.expirationThreshold
  // Every key `buildItemUpdateData` can emit from these six inputs is a plain
  // column, so the update data is also valid `updateMany` data. It maps a
  // `null` on a NOT NULL column to `undefined` ("not changed"); those keys
  // are dropped here, so an empty result really means "no item write" (no
  // empty `updateMany`, no `CATALOG` event).
  const data = buildItemUpdateData(input) as Record<string, unknown>
  return Object.fromEntries(
    Object.entries(data).filter(([, value]) => value !== undefined),
  ) as Prisma.ItemUpdateManyMutationInput
}

/**
 * Write the tag and vendor link changes for every picked item (issue #715).
 * Removes first, then adds; check 2b makes the two lists disjoint, so the
 * order changes nothing but is fixed. True when any row was added or removed.
 */
async function writeLinkChanges(
  tx: Prisma.TransactionClient,
  itemIds: string[],
  links: BulkLinkChanges,
): Promise<boolean> {
  let changed = 0
  if (links.removeTagIds.length > 0) {
    changed += (await tx.itemTag.deleteMany({ where: { itemId: { in: itemIds }, tagId: { in: links.removeTagIds } } }))
      .count
  }
  if (links.addTagIds.length > 0) {
    changed += (
      await tx.itemTag.createMany({
        data: itemIds.flatMap((itemId) => links.addTagIds.map((tagId) => ({ itemId, tagId }))),
        skipDuplicates: true,
      })
    ).count
  }
  if (links.removeVendorIds.length > 0) {
    changed += (
      await tx.itemVendor.deleteMany({ where: { itemId: { in: itemIds }, vendorId: { in: links.removeVendorIds } } })
    ).count
  }
  if (links.addVendorIds.length > 0) {
    changed += (
      await tx.itemVendor.createMany({
        data: itemIds.flatMap((itemId) => links.addVendorIds.map((vendorId) => ({ itemId, vendorId }))),
        skipDuplicates: true,
      })
    ).count
  }
  return changed > 0
}

export const itemBulkResolvers: Resolvers = {
  Mutation: {
    bulkUpdateItems: async (_, { input }, ctx) => {
      const { householdId, itemIds, links, stockLocationId, stockItemIds, conversionsByItem } =
        await checkBulkUpdate(ctx, input)
      const settings = input.settings ?? null
      const itemData = settingsData(settings)
      const stockData = input.stock ? toStockData(input.stock) : {}
      const recipeUpdates = input.recipeUpdates ?? []
      const stockWritten = stockLocationId != null && stockItemIds.length > 0 && Object.keys(stockData).length > 0
      const amountWrite = stockWritten && writesAmounts(input.stock)
      const userId = requireAuth(ctx)

      // ── THE TRANSACTION (design section 6, *The transaction*) ──
      //
      // One transaction, so a failure anywhere writes nothing. The writes
      // that are the same for every item are ONE query each, so the time
      // does not grow with the item count. 20 s, not Prisma's 5 s default:
      // 200 items with conversions on Neon (about 52 ms per query) need it.
      const { logged, linksChanged } = await prisma.$transaction(
        async (tx: Prisma.TransactionClient) => {
          // The settings, on every picked item. `householdId` in the `where`
          // is a second guard: check 4 already refused another household's id.
          if (Object.keys(itemData).length > 0) {
            await tx.item.updateMany({ where: { id: { in: itemIds }, householdId }, data: itemData })
          }

          // The tag and vendor links (issue #715). At most four queries,
          // however many items: one `deleteMany` and one `createMany` per
          // table. `skipDuplicates` keeps a link an item already has (the
          // primary key is the pair). The counts say whether anything
          // really changed, for the `CATALOG` event below.
          const linksChanged = await writeLinkChanges(tx, itemIds, links)

          // What differs per item when Consumable turns off (quick edit Q3):
          // a measurement item moves to packages, with its own consume amount.
          for (const row of input.perItem ?? []) {
            const data = buildItemUpdateData({ targetUnit: row.targetUnit, consumeAmount: row.consumeAmount })
            if (Object.keys(data).length > 0) await tx.item.update({ where: { id: row.itemId }, data })
          }

          // The state at the active location. Every row exists (check 6).
          // An item whose conversion there carries the `stock` keys (check 9)
          // is written by its conversion below instead.
          //
          // An amount write (bulk edit polish, design section 4) is a stock
          // count, like a quick edit save (`upsertItemStock`). Six queries,
          // however many items:
          // 1. lock the rows in `itemId` order (one row per item here, so the
          //    order is complete). `consumeRecipes` and `checkout` also write
          //    stock rows in `itemId` order, so a bulk call, a cook and a
          //    checkout on the same items lock in one order and cannot
          //    deadlock (40P01, Prisma P2034). `COLLATE "C"` compares bytes,
          //    as their JavaScript `<` sort does; the database's default
          //    collation may sort `-` or capitals differently. The second
          //    of two bulk calls then reads the first one's total for its
          //    `delta`;
          // 2. read the rows before; 3. write; 4. read the rows after;
          // 5. read each item's `amountPerPackage`, AFTER the settings write
          //    above, as `upsertItemStock` reads it after the item save;
          // 6. ONE `createMany` of the log rows.
          // Amounts never come with conversions (check 9), so the conversion
          // loop below cannot change these rows again.
          let logged = 0
          if (stockWritten && stockLocationId != null) {
            const where = { itemId: { in: stockItemIds }, locationId: stockLocationId }
            if (!amountWrite) {
              await tx.itemStock.updateMany({ where, data: stockData })
            } else {
              await tx.$queryRaw`SELECT id FROM "ItemStock" WHERE "itemId" IN (${Prisma.join(stockItemIds)}) AND "locationId" = ${stockLocationId} ORDER BY "itemId" COLLATE "C" FOR UPDATE`
              const before = new Map((await tx.itemStock.findMany({ where })).map((row) => [row.itemId, row]))
              // An amount write is a check of every picked row here, even a
              // row whose number does not change (MCP design 2026-12-06, M1
              // and M2). The write without amounts above is not.
              await tx.itemStock.updateMany({ where, data: { ...stockData, lastCheckedAt: new Date() } })
              const after = await tx.itemStock.findMany({ where })
              const sizes = new Map(
                (
                  await tx.item.findMany({
                    where: { id: { in: stockItemIds }, householdId },
                    select: { id: true, amountPerPackage: true },
                  })
                ).map((row) => [row.id, row.amountPerPackage]),
              )
              const occurredAt = new Date()
              const data = after.flatMap((row) => {
                const change = stockCountChange(before.get(row.itemId), row, sizes.get(row.itemId))
                if (!change) return []
                return [
                  {
                    itemId: row.itemId,
                    locationId: stockLocationId,
                    userId,
                    // Both in PACKAGES, like `upsertItemStock`'s row. No
                    // `note`, no `logParams`.
                    delta: change.delta,
                    quantity: change.quantity,
                    occurredAt,
                    logKey: STOCK_COUNT_LOG_KEY,
                  },
                ]
              })
              if (data.length > 0) {
                await tx.inventoryLog.createMany({ data })
                logged = data.length
              }
            }
          }

          // Each item's numbers after Consumable off, at every named location.
          for (const [itemId, list] of conversionsByItem) {
            await writeStockConversions(tx, itemId, list)
          }

          // The recipe lists whose amounts change (design B17).
          await writeRecipeUpdates(tx, recipeUpdates)

          // Consumable off: the picked items leave every recipe
          // (lib/consumable.ts). AFTER the recipe lists, so a list that
          // still names a picked item cannot bring its link back.
          if (settings?.consumable === false) {
            await tx.recipeItem.deleteMany({ where: { itemId: { in: itemIds } } })
          }
          return { logged, linksChanged }
        },
        { timeout: 20_000 },
      )

      // ── LIVE EVENTS (design section 6, *Live events*) ──
      //
      // After the commit, never inside the callback: a transaction that
      // throws must reach no other tab. `CATALOG` when item rows, recipe
      // lists or tag and vendor links changed (a tag list that changed no
      // link, for example a tag every item had already, publishes nothing). `STOCK` in ONE call, at the `stock` location and at
      // every conversion location (`publishChange` removes duplicates and
      // sets `Location.dataUpdatedAt`). `LOG` in the same call, only when an
      // amount write wrote a log row (bulk edit polish). Amounts never come
      // with conversions (check 9), so then the only location is `stock`'s.
      const catalogChanged =
        Object.keys(itemData).length > 0 ||
        (input.perItem ?? []).length > 0 ||
        recipeUpdates.length > 0 ||
        linksChanged
      if (catalogChanged) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      const stockLocations = [
        ...(stockWritten && stockLocationId != null ? [stockLocationId] : []),
        ...[...conversionsByItem.values()].flatMap((list) => list.map((c) => c.locationId)),
      ]
      if (stockLocations.length > 0) {
        await publishChange(
          ctx,
          logged > 0 ? ['STOCK', 'LOG'] : ['STOCK'],
          stockLocations.map((locationId) => ({ locationId })),
        )
      }

      // ── THE ANSWER ──
      //
      // The items as they are now, in the order they were picked.
      const rows = await prisma.item.findMany({
        where: { id: { in: itemIds }, householdId },
        include: { tags: true, vendors: true },
      })
      const byId = new Map(rows.map((row) => [row.id, row]))
      return itemIds.flatMap((id) => {
        const row = byId.get(id)
        return row ? [toGraphQL(row)] : []
      })
    },
  },
}
