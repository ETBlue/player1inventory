import { GraphQLError } from 'graphql'
import {
  MAX_SET_ITEMS,
  STOCK_COUNT_LOG_KEY,
  setItemsProblem,
  stockCountChange,
  subtreeIds,
} from '@p1i/types'
import { requireAuth } from '../context.js'
import { BULK_LIMIT, MAX_BULK_ITEMS } from '../lib/bulkLimits.js'
import {
  householdOfLocation,
  locationIdsWithRole,
  requireCatalogIds,
  requireCatalogRole,
  requireHousehold,
  requireLocationItems,
  requireLocationRole,
} from '../lib/authz.js'
import {
  ensureStockAtLocation,
  ensureStockAtLocationMany,
  removeItemsFromLocation,
  writeStock,
  type StockWrite,
} from '../lib/itemStockWrite.js'
import {
  checkStockConversions,
  requireStockConversions,
  toStockData,
  writeStockConversions,
  type StockInput,
} from '../lib/stockConversions.js'
import { nonConsumableItemIds, requireNotInItemGroup } from '../lib/consumable.js'
import { ItemGroupLostRace, itemGroupChanged, requiredBaseTime } from '../lib/itemGroupGuard.js'
import { COUNTS_AS_NOT_POSITIVE } from './itemGroup.resolver.js'
import { requireRecipeUpdates, writeRecipeUpdates } from '../lib/recipeUpdates.js'
import { prisma } from '../lib/prisma.js'
import { moveStock } from '../lib/moveStock.js'
import { recordActivity } from '../lib/activity.js'
import { publishChange, publishHouseholdChange } from '../lib/publishChange.js'
import {
  buildItemUpdateData,
  readStoredItemNames,
  toGraphQL as itemToGraphQL,
} from './item.resolver.js'
import type { Item, ItemStock, Resolvers } from '../generated/graphql.js'
import type { Prisma, ItemStock as PrismaItemStock } from '@prisma/client'
import type { ChangeKind } from '../lib/liveEvents.js'

/**
 * The `timeout` of `upsertItemStock`'s transaction.
 *
 * Prisma's interactive transaction times out after 5 s by default. A stock
 * save makes 5 queries (the row lock, the old row, the upsert, the item read,
 * the log row), each a round trip to the database. Under heavy load on the
 * Neon test branch one save took 5684 ms and failed with "The timeout for this
 * transaction was 5000 ms" (release #494, test plan). The count does not grow
 * with the data, so this uses the 15 s of the other fixed-size transactions
 * (`HOUSEHOLD_MOVE_TIMEOUT_MS`, `lib/household.ts`), not the 30 s of
 * `checkout` and `consumeRecipes`, whose count grows with the cart or the
 * recipe. Hitting it is safe: Prisma rolls the stock write and its log row
 * back together, and the person can save again.
 */
export const STOCK_SAVE_TIMEOUT_MS = 15_000

/**
 * The `timeout` of `setLocationItems`' transaction. Its query count is fixed
 * (three reads and writes to add, three deletes, the activity row), but each
 * statement grows with the lists, up to `MAX_SET_ITEMS` ids each. So it uses
 * the 30 s of `checkout` (`CHECKOUT_TIMEOUT_MS`), not the 15 s above.
 */
export const SET_ITEMS_TIMEOUT_MS = 30_000

// Map a Prisma ItemStock row to the GraphQL shape. GraphQL schema types
// createdAt/updatedAt as String! and dueDate as String — Date objects must be
// explicitly ISO-stringified here rather than left for the default String
// scalar serializer, which coerces via Date.valueOf() (epoch milliseconds)
// before it ever reaches toJSON(). Mirrors item.resolver.ts's toGraphQL.
export function toGraphQL(row: PrismaItemStock): ItemStock {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    // Same trap as `dueDate`: a Date left in this String field goes out as
    // epoch milliseconds, with no error (MCP design 2026-12-06, 5.1).
    lastCheckedAt: row.lastCheckedAt ? row.lastCheckedAt.toISOString() : null,
  } as unknown as ItemStock
}

/**
 * The id of `locationId` and of every sub-location below it (sub-locations
 * plan PR S2). ONE read: every row of the tree that holds `locationId` (the
 * rows whose top has `locationId` among its tree rows), then `subtreeIds`
 * from the location down. Call it only after a role check on `locationId`,
 * or together with one (`locationIdsAfterRoleCheck`).
 *
 * It was two reads in a row (the row's top, then the tree) until the bug fix
 * of 2026-12-28 (docs/global/bugs/2026-12-28-bug-item-stocks-tree-round-trips.md).
 */
async function subtreeOf(locationId: string): Promise<string[]> {
  const tree = await prisma.location.findMany({
    where: { top: { treeLocations: { some: { id: locationId } } } },
    select: { id: true, parentId: true },
  })
  if (tree.length === 0) return [locationId]
  return subtreeIds(tree, locationId)
}

/**
 * The role check and the subtree read, sent TOGETHER, so the caller waits for
 * one round trip, not two (bug doc 2026-12-28). The role check still decides:
 * if it refuses, its error is thrown and the subtree ids are dropped unused.
 * Without `includeSubLocations` only the role check runs.
 */
export async function locationIdsAfterRoleCheck(
  roleCheck: Promise<unknown>,
  locationId: string,
  includeSubLocations: boolean | null | undefined,
): Promise<string[]> {
  if (!includeSubLocations) {
    await roleCheck
    return [locationId]
  }
  const [role, tree] = await Promise.allSettled([roleCheck, subtreeOf(locationId)])
  if (role.status === 'rejected') throw role.reason
  if (tree.status === 'rejected') throw tree.reason
  return tree.value
}

export const itemStockResolvers: Pick<Resolvers, 'Query' | 'Mutation'> = {
  Query: {
    // One role check on `locationId`. It covers the whole tree below it: a
    // role on a sub-location is the role on its top (sub-locations PR S1).
    // With `includeSubLocations` (PR S2, design 4.3) the rows of the
    // location's subtree are read too: the rows of its tree, then
    // `subtreeIds` from the location down. Never the rest of the tree, never
    // another tree. The tree read goes out with the role check, so the total
    // view waits for 2 queries in a row, like the own view.
    itemStocks: async (_, { locationId, includeSubLocations }, ctx) => {
      const locationIds = await locationIdsAfterRoleCheck(
        requireLocationRole(ctx, locationId, 'viewer'),
        locationId,
        includeSubLocations,
      )
      const rows = await prisma.itemStock.findMany({
        where: { locationId: locationIds.length === 1 ? locationIds[0] : { in: locationIds } },
      })
      return (rows as unknown as PrismaItemStock[]).map(toGraphQL)
    },

    // Every location of the caller's household where the caller holds a role,
    // any role. Households H3a task 3.8 moved it off `location: { userId }`
    // ("the locations I made"); H5 task F.2 limited it to one household (see
    // below).
    itemStocksForItem: async (_, { itemId }, ctx) => {
      // Scoped THROUGH the location — ItemStock has no userId of its own.
      // Postgres gives no ordering guarantee for findMany without orderBy; a
      // stable order is genuinely better for the client, not just testable.
      //
      // One household: the caller's (households H5 task F.2, decision T5). A
      // person in two households holds roles in both. Only a broken row could
      // put this household's item at the other household's location, but
      // nothing in the schema stops one.
      const locationIds = await locationIdsWithRole(ctx, 'viewer', {
        householdId: await requireHousehold(ctx),
      })
      const rows = await prisma.itemStock.findMany({
        where: { itemId, locationId: { in: locationIds } },
        orderBy: { locationId: 'asc' },
      })
      return (rows as unknown as PrismaItemStock[]).map(toGraphQL)
    },

    // Every location the caller holds a role on, at once. Cloud export needs
    // all of it in one request; `itemStocks(locationId:)` would cost one
    // request per location.
    //
    // `locationIdsWithRole`, NOT `requireLocationRole`: that helper takes a
    // single `locationId` and this query names none. `locationIdsWithRole`
    // (lib/authz.ts) is the list of locations the caller may read, with the
    // decision H18 filter, so a stale role row of a person who left the
    // household does not count. ItemStock has no userId of its own, by
    // design (root CLAUDE.md, Authorization). Until households H3a task 3.8
    // the scope was `location: { userId }`.
    //
    // One household only since households H4 task E.5 (decision T15): the
    // caller's household, `requireHousehold`. A person in two households
    // holds roles in both, so without the filter an export would carry the
    // other household's stock.
    allItemStocks: async (_, __, ctx) => {
      const locationIds = await locationIdsWithRole(ctx, 'viewer', {
        householdId: await requireHousehold(ctx),
      })
      // Postgres gives no ordering guarantee for findMany without orderBy, and
      // an export that reorders its rows on every run produces a different
      // file each time. `locationId` alone is not enough here: unlike
      // `itemStocksForItem`, this query spans several items, so many rows share
      // one location. `(locationId, itemId)` IS a total order, because
      // @@unique([itemId, locationId]) (prisma/schema.prisma:282) makes the
      // pair unique — no two rows can tie.
      const rows = await prisma.itemStock.findMany({
        where: { locationId: { in: locationIds } },
        orderBy: [{ locationId: 'asc' }, { itemId: 'asc' }],
      })
      return (rows as unknown as PrismaItemStock[]).map(toGraphQL)
    },
  },

  Mutation: {
    // Move stock (design docs/features/locations/2026-12-28-move-stock-design.md,
    // section 4; plan PR M1). The checks, the dates and the one transaction
    // are in `lib/moveStock.ts`. Published after the commit, once, for both
    // places: their stock rows and their logs changed (design 3.3).
    moveStock: async (_, { input }, ctx) => {
      const { from, to } = await moveStock(ctx, input)
      await publishChange(ctx, ['STOCK', 'LOG'], [{ locationId: from.locationId }, { locationId: to.locationId }])
      return { from: toGraphQL(from), to: toGraphQL(to) }
    },

    upsertItemStock: async (_, { itemId, locationId, input }, ctx) => {
      // The author of the stock count log below. `requireLocationRole` would
      // also refuse a caller with no user, with the same error.
      const userId = requireAuth(ctx)
      await requireLocationRole(ctx, locationId, 'participant')
      // The item must be an item of the location's household (households
      // H3a, task 3.8). Checked before the write, so a refusal writes nothing.
      await requireLocationItems(ctx, locationId, [itemId])
      // A save that carries an amount key is a check, even when the number
      // is the same (MCP design 2026-12-06, M2): the Stock tab and quick edit
      // always send both amounts, and a save means "I looked at this number".
      // A save of only the target, refill, due date or "Active here" is not.
      const counted = input.packedQuantity != null || input.unpackedQuantity != null
      const data: StockWrite = {
        ...toStockData(input as StockInput),
        ...(counted ? { lastCheckedAt: new Date() } : {}),
      }
      // `writeStock` (lib/itemStockWrite.ts) is the one place per-location
      // stock is written. Until cloud locations PR 5 this was followed by a
      // REVERSE mirror onto `Item`'s five legacy state columns; PR 5 dropped
      // those columns, so there is nothing to mirror onto.
      //
      // ── THE STOCK COUNT LOG (design 2026-11-25, inventory log layout) ──
      //
      // A manual save (the Stock tab, Quick update) is a stock count, 盤點.
      // When it changes the on-hand total, ONE `stockCount` log row is written
      // in the SAME transaction as the stock write, so a failed log write
      // leaves no stock change and a stock change never misses its log. The
      // server writes it, not the web, so no client can forget it.
      //
      // The web calls this mutation only from `useUpdateItem` and
      // `useCreateItem` (`apps/web/src/hooks/useItems.ts`), and both are manual
      // paths. Checkout, cooking, `addItemToLocation` and `applyUnitSwitch`
      // write stock through `writeStock` directly and log nothing here.
      //
      // `SELECT … FOR UPDATE` first, as in `consumeRecipes`: two saves of the
      // same row at once then read the old row one after the other, so the
      // second log's `delta` starts from the first save's total. A missing row
      // locks nothing; two first saves then both start from 0.
      const { saved, logged } = await prisma.$transaction(
        async (tx: Prisma.TransactionClient) => {
          await tx.$queryRaw`SELECT id FROM "ItemStock" WHERE "itemId" = ${itemId} AND "locationId" = ${locationId} FOR UPDATE`
          const before = await tx.itemStock.findUnique({
            where: { itemId_locationId: { itemId, locationId } },
          })
          const saved = await writeStock(itemId, locationId, data, tx)
          // Read after the write, through `tx`. `useUpdateItem` saves the
          // item's configuration first, so this is the new `amountPerPackage`,
          // and both totals use it (`stockCountChange`).
          const item = await tx.item.findUnique({
            where: { id: itemId },
            select: { amountPerPackage: true },
          })
          const change = stockCountChange(before, saved, item?.amountPerPackage)
          // Set only after the row is written, so `LOG` is published for a
          // written row and never for a skipped one.
          let logged = false
          if (change) {
            await tx.inventoryLog.create({
              data: {
                itemId,
                locationId,
                userId,
                // Both in PACKAGES, like a checkout row. The Log tab converts
                // to the item's tracking unit when it shows the row.
                delta: change.delta,
                quantity: change.quantity,
                occurredAt: new Date(),
                // Data only: no `note`, no `logParams`.
                logKey: STOCK_COUNT_LOG_KEY,
              },
            })
            logged = true
          }
          return { saved, logged }
        },
        { timeout: STOCK_SAVE_TIMEOUT_MS },
      )
      // After the commit (households H3c-2 task D.2). `writeStock` always
      // writes a row, so `STOCK` is always sent. `LOG` only when a row was
      // written: a save that changed only the target or the due date logs
      // nothing.
      await publishChange(ctx, logged ? ['STOCK', 'LOG'] : ['STOCK'], [{ locationId }])
      return toGraphQL(saved)
    },

    // Copy-on-add, matching local `addItemToLocation` (db/operations.ts).
    //
    // The body moved to `ensureStockAtLocation` (lib/itemStockWrite.ts) on
    // 2026-10-07 so `checkout` could call the SAME copy-on-add instead of
    // opening a row at `targetQuantity: 0`. Everything the old inline version
    // did — the no-op on an already-stocked location, the source-row search,
    // inheriting targetQuantity / refillThreshold / dueDate, zeroing the
    // on-hand quantities — is documented there. Since households H3a task 3.8
    // the source search reads the locations the caller holds a role on
    // (`locationIdsWithRole`), not `location: { userId }`.
    //
    // Neither this mutation nor `removeItemFromLocation` ever mirrored onto
    // `Item`'s legacy state columns, and that was deliberate rather than an
    // oversight — see `removeItemFromLocation` below. The columns are gone
    // since cloud locations PR 5, so nothing here has to mirror anything.
    addItemToLocation: async (_, { itemId, locationId, sourceLocationId }, ctx) => {
      await requireLocationRole(ctx, locationId, 'participant')
      await requireLocationItems(ctx, locationId, [itemId])
      // The copy-on-add reads the TARGET location's household only
      // (households H5 task F.2, decision T5). Not the caller's
      // (`requireHousehold`): the item is the location's household's
      // (`requireLocationItems` above), so its settings are there.
      const row = await ensureStockAtLocation(
        itemId,
        locationId,
        await locationIdsWithRole(ctx, 'viewer', { householdId: await householdOfLocation(locationId) }),
        sourceLocationId,
      )
      // After the write (households H3c-2 task D.2). Published even when the
      // item was already stocked here and nothing was written: knowing that
      // would need a second read or a new return shape for
      // `ensureStockAtLocation`, and the web only offers "add" for an item
      // not stocked here. A spare event costs the other tabs one refetch.
      await publishChange(ctx, ['STOCK'], [{ locationId }])
      return toGraphQL(row as unknown as PrismaItemStock)
    },

    removeItemFromLocation: async (_, { itemId, locationId }, ctx) => {
      requireAuth(ctx)
      // `organizer`, not `participant` (owner decision, 2026-11-11, plan H3a
      // *Owner decisions 2026-11-11*). The removal deletes EVERY log of the
      // item at this location, including the logs other members wrote, so it
      // needs a higher role than editing stock. No `requireLocationItems`
      // here: the mutation only deletes, so it never attaches an item.
      await requireLocationRole(ctx, locationId, 'organizer')
      // Three deletes, matching local's `removeItemFromLocation`
      // (apps/web/src/db/operations.ts): the stock row, this item's inventory
      // logs at this location, and this item's entries in this location's
      // carts. The carts themselves survive — every item in the location
      // shares them.
      //
      // The global Item survives too. An item removed from its last location
      // becomes an orphan: absent from the pantry but still in the catalog, so
      // it can be re-added. PR 3a added InventoryLog.locationId and
      // Cart.locationId, but their FK cascade fires on deleting a Location,
      // not on removing one item from one — so this resolver does it.
      //
      // HISTORY, kept so the absence is not read as an oversight. Between PRs
      // 2 and 4b a dual-write bridge copied the default location's stock onto
      // `Item`'s five legacy state columns. This mutation and
      // `addItemToLocation` above were the two stock mutations that never
      // joined it, because both mutate MEMBERSHIP and `Item`'s columns could
      // not express membership at all — the pre-location schema has no
      // "stocked here" concept, so any mirror here would have had to invent a
      // value (zeroing on remove would tell a pre-PR-2 browser "you have 0 of
      // this" while the item was still stocked elsewhere). Cloud locations
      // PR 5 dropped the columns and the bridge, so the question no longer
      // arises for any mutation.

      // One transaction: three deletes that must not half-apply. A stock row
      // deleted while its logs survive leaves the location's history pointing
      // at an item that is no longer stocked there, and a cart entry that
      // outlives its stock row is bought into a location the item has left.
      //
      // The three deletes live in `removeItemsFromLocation`
      // (lib/itemStockWrite.ts) since location Items tab plan PR L1, shared
      // with `setLocationItems`. What each filter means:
      //
      // - logs: `locationId` alone, with NO `?? DEFAULT_LOCATION_ID` fallback.
      //   Local needs one because Dexie logs written before the Location
      //   feature carry none; cloud's `InventoryLog.locationId` is NOT NULL
      //   since PR 3a.
      // - cart rows: `cart: { locationId }` is a relation filter on
      //   `Cart.locationId`. `cartItemCountByItem` (resolvers/cart.resolver.ts)
      //   filters the SAME way. The Stock tab shows that count in the
      //   confirmation dialog, so the two must agree on what "in this
      //   location" means.
      // - No `userId`: every row of the item in this location's carts goes,
      //   whoever added it (households H3b task B.4). `CartItem.userId` means
      //   "added by" and is never a scope.
      const deleted = await prisma.$transaction((tx: Prisma.TransactionClient) =>
        removeItemsFromLocation(tx, locationId, [itemId]),
      )

      // ── THE LIVE EVENT (households H3c-2 task D.2) ──
      //
      // After the transaction has committed. One call, with each kind whose
      // rows the transaction really deleted (decision Q1: events stay
      // honest). `CART` matters most: the web does NOT refetch the cart
      // queries for `STOCK` or `LOG`, so without it other tabs keep showing
      // the deleted cart rows.
      const kinds: ChangeKind[] = []
      if (deleted.stock > 0) kinds.push('STOCK')
      if (deleted.logs > 0) kinds.push('LOG')
      if (deleted.cartItems > 0) kinds.push('CART')
      await publishChange(ctx, kinds, [{ locationId }])
      return true
    },

    // The location Items tab's Save (location Items tab design 2026-12-18,
    // section 5; plan PR L1). Many `addItemToLocation` and
    // `removeItemFromLocation` calls in one transaction, with the same rules.
    //
    // The two lists carry only the person's own ticks, never the whole list,
    // so two people who tick different items at the same time both keep
    // theirs (design guide *Patterns › Editing together*, rule 5). An id
    // already in the asked state is skipped, not an error.
    //
    // Every check runs before the transaction, so a refusal writes nothing:
    //   1. the two lists (`setItemsProblem`, @p1i/types): BAD_USER_INPUT;
    //   2. `participant` to add, `organizer` to remove (owner decision Q2,
    //      2026-12-18: a removal deletes the logs other people wrote, as in
    //      `removeItemFromLocation`). FORBIDDEN refuses the whole call;
    //   3. every added id is an item of the location's household. A removed id
    //      is not checked: the deletes are scoped by this location, so another
    //      household's id matches no row.
    setLocationItems: async (_, { locationId, addItemIds, removeItemIds }, ctx) => {
      const userId = requireAuth(ctx)
      const problem = setItemsProblem(addItemIds, removeItemIds)
      if (problem) {
        throw new GraphQLError(`Pick 1 to ${MAX_SET_ITEMS} items in each list, each once.`, {
          extensions: { code: 'BAD_USER_INPUT', reason: problem },
        })
      }
      if (addItemIds.length > 0) await requireLocationRole(ctx, locationId, 'participant')
      if (removeItemIds.length > 0) await requireLocationRole(ctx, locationId, 'organizer')
      await requireLocationItems(ctx, locationId, addItemIds)
      const householdId = await householdOfLocation(locationId)
      // The copy-on-add reads only the locations the caller may see, in the
      // location's household (the same as `addItemToLocation`).
      const visible = await locationIdsWithRole(ctx, 'viewer', { householdId })

      const written = await prisma.$transaction(
        async (tx: Prisma.TransactionClient) => {
          const added = await ensureStockAtLocationMany(addItemIds, locationId, visible, tx)
          const removed = await removeItemsFromLocation(tx, locationId, removeItemIds)
          // LAST, and only when an item really left the location. The name is
          // stored: the location may be renamed or deleted later (T53).
          if (removed.stock > 0) {
            const location = await tx.location.findFirst({ where: { id: locationId }, select: { name: true } })
            await recordActivity(tx, {
              householdId,
              actorId: userId,
              action: 'LOCATION_ITEMS_UNSTOCKED',
              locationId,
              details: { locationName: location?.name ?? '', count: removed.stock },
            })
          }
          return { added, ...removed }
        },
        { timeout: SET_ITEMS_TIMEOUT_MS },
      )

      // After the commit, one call, only the kinds really written.
      const kinds: ChangeKind[] = []
      if (written.added > 0 || written.stock > 0) kinds.push('STOCK')
      if (written.logs > 0) kinds.push('LOG')
      if (written.cartItems > 0) kinds.push('CART')
      await publishChange(ctx, kinds, [{ locationId, householdId }])
      const rows = await prisma.itemStock.findMany({ where: { locationId }, orderBy: { itemId: 'asc' } })
      return (rows as unknown as PrismaItemStock[]).map(toGraphQL)
    },

    // "The stock status of these items at this location was checked now"
    // (MCP design 2026-12-06, M1 and 6.1; plan PR 1c, task 1c.1). It writes
    // `lastCheckedAt` and nothing else: no number moves, so no inventory log
    // is written (a check is not a stock movement).
    //
    // Every check runs before the write, so a refusal writes nothing:
    //   1. `participant` at the location (a viewer may not state amounts);
    //   2. 1 to `MAX_BULK_ITEMS` ids (BAD_USER_INPUT, `BULK_LIMIT`);
    //   3. every id is an item of the location's household. Another
    //      household's item is FORBIDDEN, an unknown id BAD_USER_INPUT.
    // An item with no stock row here is skipped, not created: the `where`
    // matches only existing rows. `locationId` in the `where` keeps the same
    // item's rows at other locations as they are.
    markStockChecked: async (_, { locationId, itemIds }, ctx) => {
      requireAuth(ctx)
      await requireLocationRole(ctx, locationId, 'participant')
      if (itemIds.length === 0 || itemIds.length > MAX_BULK_ITEMS) {
        throw new GraphQLError(`Pick 1 to ${MAX_BULK_ITEMS} items.`, {
          extensions: { code: 'BAD_USER_INPUT', reason: BULK_LIMIT },
        })
      }
      await requireLocationItems(ctx, locationId, itemIds)
      const where = { locationId, itemId: { in: [...itemIds] } }
      const { count } = await prisma.itemStock.updateMany({ where, data: { lastCheckedAt: new Date() } })
      // After the write (task 1c.2). `STOCK` only: no log is written. Only
      // when a row was marked: a write that changes nothing publishes
      // nothing (root CLAUDE.md, *Live updates*).
      if (count > 0) await publishChange(ctx, ['STOCK'], [{ locationId }])
      const rows = await prisma.itemStock.findMany({ where, orderBy: { itemId: 'asc' } })
      return (rows as unknown as PrismaItemStock[]).map(toGraphQL)
    },

    // One unit switch, all-or-nothing. The cloud counterpart of local's
    // `applyUnitSwitchBatch` (apps/web/src/db/operations.ts), which does the
    // same over `items`, `itemStocks` and `recipes` in one Dexie transaction.
    //
    // A switch touches three kinds of row: the Item's configuration, one
    // ItemStock per location holding quantities in the OLD unit, and one
    // recipe per `defaultAmount` expressed in it. Written separately, a
    // failure partway leaves the item on the NEW unit while some locations
    // and recipes still hold old-unit numbers — mixed units, silently, with
    // no error for the user to act on. So it is one `prisma.$transaction`.
    applyUnitSwitch: async (_, { input }, ctx) => {
      const { itemId, updates, stockConversions, recipeUpdates, itemGroupMember } = input

      // ── AUTHORIZATION: the catalog first ─────────────────────────────────
      //
      // A unit switch is a CATALOG edit as well as a stock write: it writes
      // the Item's configuration and recipe amounts. So it needs household
      // role `manager`, the role every catalog write needs (households H3a,
      // task 3.7), as well as location `participant` below. A household
      // `member` who is a location participant may change quantities but not
      // the item's unit.
      const householdId = await requireCatalogRole(ctx, 'manager')

      // ── AUTHORIZATION: every location, before anything is written ────────
      //
      // `participant` on EVERY named location, and each location in the
      // item's household. One location below `participant` refuses the whole
      // switch with FORBIDDEN (decided 2026-09-20). The reasons are with the
      // helper (lib/stockConversions.ts), shared with `applyShelfFilterPicks`.
      //
      // The return value is dropped. Until cloud locations PR 5 this loop also
      // collected which of the named locations was the caller's DEFAULT, for a
      // mirror onto `Item`'s five legacy state columns inside the transaction
      // below. PR 5 drops those columns, so `isDefault` is nothing this
      // resolver needs to know.
      await requireStockConversions(ctx, itemId, stockConversions)

      // The Item, and every item a recipe update names, must be the
      // household's (issue #273). Another household's id is FORBIDDEN, an id
      // no row holds is BAD_USER_INPUT. Until task 3.8 the Item was read with
      // `where: { id, userId }` (a missing item was NOT_FOUND), and the
      // recipes' item ids were not checked at all.
      await requireCatalogIds(ctx, householdId, 'item', [
        itemId,
        ...recipeUpdates.flatMap((update) => update.items.map((i) => i.itemId)),
      ])

      // ── THE STOCK NUMBERS (design decision C32) ──────────────────────────
      //
      // Before the transaction, so a refusal writes nothing. Whole numbers
      // and no opened stock are required only when the item ends NOT
      // consumable: `updates.consumable === false`, or no change and the
      // stored item is not consumable. That stored value is read only in the
      // second case, with the same reader the recipe check below uses.
      const leavesNonConsumable =
        updates.consumable === false ||
        (updates.consumable == null &&
          stockConversions.length > 0 &&
          (await nonConsumableItemIds(householdId, [itemId])).has(itemId))
      checkStockConversions(stockConversions, { leavesNonConsumable })

      // Every recipe, also before the transaction: the household's, and no
      // list may ATTACH a non-consumable item. The switched item counts as it
      // will be AFTER this switch (`updates.consumable`), the others as they
      // are stored. A link the recipe already holds is not "attached", so a
      // switch that turns the item off may still name its own old links: they
      // are deleted in the transaction below. The rules are with the helper
      // (lib/recipeUpdates.ts), shared with `bulkUpdateItems`.
      const switchedTo = updates.consumable
      // An item in an interchangeable group stays consumable (lib/consumable.ts).
      if (switchedTo === false) await requireNotInItemGroup(householdId, [itemId])

      // The member row (plan PR G1b, task G1b.2): "counts as" in the new
      // tracked unit. A catalog write, so the `manager` check above covers it
      // (owner answer GQ1 C). Checked here, written in the transaction.
      const memberWrite = itemGroupMember
        ? { countsAs: itemGroupMember.countsAs, base: requiredBaseTime(itemGroupMember.baseUpdatedAt) }
        : null
      if (memberWrite && !(Number.isFinite(memberWrite.countsAs) && memberWrite.countsAs > 0)) {
        throw new GraphQLError('"Counts as" must be a number above 0.', {
          extensions: { code: 'BAD_USER_INPUT', reason: COUNTS_AS_NOT_POSITIVE, itemIds: [itemId] },
        })
      }
      await requireRecipeUpdates(householdId, recipeUpdates, {
        itemIds: [itemId],
        consumable: switchedTo,
      })

      // Whether the switch changed the catalog (the item's own settings, or a
      // recipe's item list). Set inside the callback, read only after
      // `$transaction` has resolved, for the live event below.
      let catalogChanged = recipeUpdates.length > 0 || memberWrite != null
      try {
        await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          // The Item's own configuration — `targetUnit`, `amountPerPackage`,
          // `consumeAmount` and the rest — through the SAME mapping `updateItem`
          // uses.
          //
          // No per-location state can arrive this way any more. Until cloud
          // locations PR 5 task 4, `UpdateItemInput` carried the five state
          // fields and five `delete itemData.<field>` lines stood here to drop
          // them before the write. The input no longer declares them and
          // `buildItemUpdateData` cannot emit them, so the deletes were removed
          // with the fields. Per-location state is `stockConversions`' to write,
          // and only `writeStockConversions` below writes it.
          // An old-style name or unit keeps the other languages of the stored
          // maps, read here in the transaction (lib/catalogNames.ts).
          const stored = await readStoredItemNames(tx, itemId, householdId, updates)
          const itemData = buildItemUpdateData(updates, stored)
          if (Object.keys(itemData).length > 0) {
            await tx.item.update({ where: { id: itemId }, data: itemData })
            catalogChanged = true
          }

          // EVERY named location, through `tx` (lib/stockConversions.ts: why
          // `tx` is required there).
          await writeStockConversions(tx, itemId, stockConversions)

          // Replace each recipe's item list wholesale (lib/recipeUpdates.ts).
          await writeRecipeUpdates(tx, recipeUpdates)

          // The switch makes the item non-consumable: its recipe links go, in
          // this same transaction (lib/consumable.ts). After the recipe updates
          // above, so a list that still named it cannot bring a link back.
          if (switchedTo === false) {
            const { count } = await tx.recipeItem.deleteMany({ where: { itemId } })
            if (count > 0) catalogChanged = true
          }

          // The member row LAST, conditional on the screen's `updatedAt` (the
          // group guard, lib/itemGroupGuard.ts). A stale row, or an item no
          // longer in a group, rolls back every write above.
          if (memberWrite) {
            const { count } = await tx.itemGroupMember.updateMany({
              where: { itemId, updatedAt: memberWrite.base, group: { householdId } },
              data: { countsAs: memberWrite.countsAs },
            })
            if (count === 0) throw new ItemGroupLostRace()
          }
        })
      } catch (err) {
        if (err instanceof ItemGroupLostRace) throw itemGroupChanged()
        throw err
      }

      // ── THE LIVE EVENTS (households H3c-2 task D.2) ──
      //
      // After the transaction has committed. `STOCK` at every location the
      // switch converted. `CATALOG` for the household when it changed the
      // item's settings or a recipe. No `LOG`: a unit switch writes no
      // inventory log (the H3c-2 plan's table said it did).
      await publishChange(
        ctx,
        ['STOCK'],
        stockConversions.map((c) => ({ locationId: c.locationId })),
      )
      if (catalogChanged) await publishHouseholdChange(ctx, ['CATALOG'], householdId)

      const full = await prisma.item.findUniqueOrThrow({
        where: { id: itemId },
        include: { tags: true, vendors: true },
      })
      return itemToGraphQL(full) as Item
    },
  },
}
