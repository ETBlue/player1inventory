import { prisma } from './prisma.js'
import type { ItemStock, Prisma } from '@prisma/client'

/**
 * ══════════════════════════════════════════════════════════════════════════
 * THE ONE PLACE CLOUD PER-LOCATION STOCK IS WRITTEN.
 * ══════════════════════════════════════════════════════════════════════════
 *
 * ── WHY THE NAME CHANGED FROM `mirrorStock` ──
 *
 * This function used to live in `lib/stockDualWrite.ts` and was called
 * `mirrorStock`. The word *mirror* was accurate at the time: `Item` carried
 * five stock state columns — `targetQuantity`, `refillThreshold`,
 * `packedQuantity`, `unpackedQuantity`, `dueDate` — those columns were the
 * source of truth, and `ItemStock` held a copy of them for the default
 * location. Every write went to `Item` first and was then mirrored here, so
 * that a browser on a pre-PR-2 bundle, which still read `Item`'s columns,
 * kept working through PRs 2 to 4b.
 *
 * Cloud locations PR 5 drops those five columns from `Item`. `ItemStock` is
 * now the ONLY place a quantity lives, so there is nothing left to mirror and
 * nothing left to mirror from. The name says `write` because that is all it
 * does: it writes the row.
 *
 * Written down here on purpose. Without it, a reader who finds `writeStock`
 * and then finds "mirror" in a doc, a comment or `git log` has to reconstruct
 * this from history to learn whether the two are the same thing. They are.
 *
 * ── IT RETURNS THE SAVED ROW ──
 *
 * `mirrorStock` returned `void`, because the caller already held the `Item`
 * row it had just written and read its totals from there. With `Item`'s
 * columns gone, the saved `ItemStock` row is the only source for those
 * totals. `checkout` (resolvers/cart.resolver.ts) needs exactly that: the
 * inventory log it writes records the resulting ON-HAND total, which is
 * `packedQuantity + unpackedQuantity` AFTER the write — not the cart's delta.
 * A `void` return would push that caller back onto recomputing the total from
 * its own input, which is a different number whenever the row started at
 * anything but zero.
 *
 * ── EMPTY `data` ──
 *
 * `writeStock` always writes, even when `data` is empty: an empty write
 * creates the row with every column at its zero default, and returns it.
 *
 * It differs from `mirrorStock` here, which returned early and wrote nothing.
 * The difference is deliberate and reaches no caller:
 *
 *   - A function that must return the saved row cannot also decline to write
 *     one. There is no row to return.
 *   - `upsertItemStock` (resolvers/itemStock.resolver.ts), which this function
 *     absorbed, already behaved this way — its `findUnique`-then-`create`
 *     block wrote a row of zeroes for an empty input, because its GraphQL
 *     field returns `ItemStock!` and so must have a row.
 *   - `mirrorStock`'s own guard was unreachable from every one of its
 *     callers anyway. `checkout` and `consumeRecipes` both pass an object
 *     literal whose keys are always present. The one guard that MATTERED sat
 *     in its caller `mirrorStockToDefaultLocation`: it stopped `updateItem`
 *     from stocking every renamed item in the default location. PR 5 task 3
 *     deleted that function along with `updateItem`'s mirror, so there is no
 *     longer a caller that passes an empty `data` and does not want a row.
 *
 * ── AUTHORIZATION ──
 *
 * Nothing here authorizes anything. A caller must hold `participant` on
 * `locationId` before it gets this far, through
 * `requireLocationRole(ctx, locationId, 'participant')` (lib/authz.ts) — never a
 * `row.userId === ctx.userId` comparison (root CLAUDE.md, Authorization).
 *
 * Current callers and where their authorization happens:
 *
 * | Caller | Authorized by |
 * |---|---|
 * | `upsertItemStock` (itemStock.resolver.ts) | `requireLocationRole` on the named location |
 * | `applyUnitSwitch` (itemStock.resolver.ts) | `requireLocationRole` on EVERY location the switch names, before the transaction opens (`requireStockConversions`, lib/stockConversions.ts) |
 * | `applyShelfFilterPicks` (shelf.resolver.ts), with `stockConversions` | the same `requireStockConversions`, before the transaction opens |
 * | `checkout` (cart.resolver.ts) | `requireCartLocation`, which parses the location out of the cart id and calls `requireLocationRole` |
 * | `consumeRecipes` (recipe.resolver.ts) | `requireLocationRole` on `input.locationId` |
 *
 * ── WHO SETS THE CHECK (`lastCheckedAt`) ──
 *
 * `ItemStock.lastCheckedAt` records when a person or an event last stated
 * this row's on-hand amount (MCP design 2026-12-06, rule M1). This function
 * does NOT decide that. It cannot tell a count from a conversion: both pass
 * the same `StockWrite` shape. So each caller that counts passes
 * `lastCheckedAt: now` itself, and the others pass nothing:
 *
 * | Caller | Sets it? |
 * |---|---|
 * | `upsertItemStock` | yes, when the input carries `packedQuantity` or `unpackedQuantity` (M2: a save with the same number still counts) |
 * | `checkout` | yes (owner answer 18) |
 * | `consumeRecipes` | yes |
 * | `writeStockConversions` (`applyUnitSwitch`, `applyShelfFilterPicks`, `bulkUpdateItems`) | no: the numbers are converted, not counted |
 * | `ensureStockAtLocation`, `ensureStockAtLocationMany` (copy-on-add) | no: the row opens at 0 with `null`, nobody counted |
 *
 * `bulkUpdateItems` writes stock with `updateMany`, not here; it sets the
 * check only for an amount write. The two imports write the payload's value.
 * `lastCheckedWriters.guard.test.ts` (resolvers/) fails when a new stock
 * writer appears that is in neither of its two lists. It cannot see whether
 * a listed caller really passes the key; the per-caller tests check that.
 *
 * ── THE LAST PARAMETER IS THE CLIENT TO WRITE THROUGH ──
 *
 * `applyUnitSwitch` writes stock from inside a `prisma.$transaction`
 * callback. A write issued through the module-level `prisma` from in there
 * runs OUTSIDE the transaction and survives a rollback, which for a unit
 * switch means `Item` left on the new unit while some location still holds
 * old-unit numbers — the corruption that transaction exists to prevent. So
 * the client is a parameter, defaulting to the module-level `prisma`.
 *
 * **Pass `tx` whenever the call sits inside a `$transaction` callback.**
 * Omitting it there compiles and type-checks and is silently wrong; nothing
 * but this sentence stops it.
 *
 * Cloud locations PR 5 task 3 added the parameter. Before it, `applyUnitSwitch`
 * kept its own `tx.itemStock.upsert` — a third copy of this upsert, with its
 * own hand-written list of the five zero defaults.
 *
 * ── STILL NOT THE ONLY STOCK WRITER ──
 *
 * Two writers have genuinely different contracts and stay separate:
 * `bulkCreateItemStocks` / `bulkUpsertItemStocks` (import — they preserve the
 * payload's own ids and timestamps). What this function owns is every
 * per-location stock VALUE edit.
 *
 * Copy-on-add is the third contract, and since 2026-10-07 it lives in THIS
 * module as `ensureStockAtLocation` below rather than inline in the
 * `addItemToLocation` resolver. It must CREATE, never update, and it seeds from
 * another location's row — so it cannot be folded into `writeStock`, but it had
 * two callers that needed it and only one copy of the source-row search.
 */

// A number, or Prisma's atomic increment form. `checkout` needs the latter so
// two concurrent checkouts of the same item cannot lose an increment to a
// read-modify-write race.
type NumberWrite = number | { increment: number }

export type StockWrite = {
  targetQuantity?: number
  refillThreshold?: number
  packedQuantity?: NumberWrite
  unpackedQuantity?: NumberWrite
  dueDate?: Date | null
  // The "Active here" switch. Absent = leave an existing row alone, and open a
  // new row active (see `writeStock`).
  isActive?: boolean
  // When the amount was last stated. Absent = leave an existing row alone, and
  // open a new row at `null` ("never checked"). Only the callers that count
  // the amount pass it; see "WHO SETS THE CHECK" in the header.
  lastCheckedAt?: Date
}

// The value a brand-new row should open at. An increment applied to a row that
// does not exist yet is just the increment itself (the row's implicit 0 + n).
function seed(value: NumberWrite | undefined): number {
  if (value === undefined) return 0
  return typeof value === 'number' ? value : value.increment
}

/**
 * Write one location's stock for one item, creating the row if it is missing,
 * and return the saved row.
 *
 * A key absent from `data` is left alone on an existing row — this is a merge,
 * not a replace — and opens at 0 (or `null`, for `dueDate`) on a new one.
 *
 * One `upsert` rather than `findUnique` then `create`-or-`update`: Postgres
 * applies `INSERT ... ON CONFLICT DO UPDATE` as a single statement, so two
 * concurrent first writes for the same (item, location) pair cannot both
 * decide the row is missing and race into a unique-constraint error.
 */
export async function writeStock(
  itemId: string,
  locationId: string,
  data: StockWrite,
  client: Prisma.TransactionClient = prisma,
): Promise<ItemStock> {
  return client.itemStock.upsert({
    where: { itemId_locationId: { itemId, locationId } },
    update: data,
    create: {
      itemId,
      locationId,
      targetQuantity: data.targetQuantity ?? 0,
      refillThreshold: data.refillThreshold ?? 0,
      packedQuantity: seed(data.packedQuantity),
      unpackedQuantity: seed(data.unpackedQuantity),
      dueDate: data.dueDate ?? null,
      // EXPLICIT, not left to the column's `DEFAULT true`. The Prisma fakes
      // apply no column default, so a value left to the database is one no
      // test can see. A new row is active unless the caller says otherwise
      // (2026-11-26 design, owner answer 2A).
      isActive: data.isActive ?? true,
      // EXPLICIT `null` for the same reason: the fakes apply no default, so a
      // key left out would be absent there, not `null`.
      lastCheckedAt: data.lastCheckedAt ?? null,
    },
  })
}

/**
 * Copy-on-add: make sure `itemId` is stocked at `locationId`, and return that
 * row. The cloud counterpart of local `addItemToLocation`
 * (apps/web/src/db/operations.ts).
 *
 * Already stocked there -> returns the existing row UNTOUCHED, an inactive one
 * too. Not stocked -> creates it, INHERITING `targetQuantity`,
 * `refillThreshold` and `dueDate` from a source row, opening both on-hand
 * quantities at 0, and opening it ACTIVE (`isActive: true`, never copied from
 * the source; owner answer 1A of the 2026-11-26 design). No source row at
 * all -> every number opens at 0, and the row is still active.
 *
 * Since the v16 split there is nothing to copy for units, packaging,
 * expiration mode or consume amount: those are global `Item` fields the new
 * location shares automatically.
 *
 * ── WHY THIS IS A SHARED FUNCTION AND NOT INLINE IN ONE RESOLVER ──
 *
 * It had two callers wanting the same thing and only one of them did it:
 *
 *   - `addItemToLocation` (resolvers/itemStock.resolver.ts) held this body
 *     inline and inherited correctly.
 *   - `checkout` (resolvers/cart.resolver.ts) did NOT. It called `writeStock`
 *     with `packedQuantity: { increment }` alone, so a cart bought at a
 *     location the item was not yet stocked at opened the row with
 *     `targetQuantity: 0` — which, at that time, every reader treated as "not
 *     active at this location". Local `checkout` has always called
 *     `addItemToLocation` here. Fixed 2026-10-07; the divergence is the thing
 *     being removed, not a feature.
 *
 *     Since the "Active here" switch (2026-11-26 design) the target no longer
 *     decides that: `ItemStock.isActive` does, read through `isStockActive`
 *     (@p1i/types). This function opens every new row with `isActive: true`.
 *     It still inherits the target, so a bought item keeps its target too.
 *
 * ── WHICH SOURCE ROW ──
 *
 * `sourceLocationId` when given and stocked, else the item's most recently
 * updated row. **This is NOT identical to local mode**, whose parameter
 * defaults to `DEFAULT_LOCATION_ID` and only falls back to the most-recent row
 * when the item is not stocked there. That difference predates this function
 * and is recorded, not fixed, here — see the comment on `runCloudAdd` in
 * apps/web/src/hooks/useItems.ts. No caller passes a source in either mode.
 *
 * ── AUTHORIZATION ──
 *
 * Nothing here authorizes anything, exactly as in `writeStock` above. A caller
 * must already hold `participant` on `locationId`, and must already have
 * checked that `itemId` is an item of that location's household
 * (`requireLocationItems`, lib/authz.ts).
 *
 * `sourceLocationIds` is NOT an authorization check either — it scopes the
 * SOURCE search to the locations the caller may read, so a row the caller
 * cannot see never seeds a location. Callers pass
 * `locationIdsWithRole(ctx, 'viewer', { householdId })` (lib/authz.ts), where
 * `householdId` is the TARGET location's household (`householdOfLocation`,
 * households H5 task F.2), so a source in another household never seeds a
 * location. Until households H3a task 3.8 this was a `userId` and the
 * relation filter `location: { userId }`, "the locations I made", which
 * missed a location another member made and shares with the caller.
 *
 * ── CONCURRENCY ──
 *
 * `findUnique` then `create` is not atomic: two concurrent first writes for one
 * (item, location) pair can both decide the row is missing, and the loser gets
 * P2002. That is inherited from the `addItemToLocation` resolver this was
 * extracted from and is unchanged by the extraction. `writeStock` above avoids
 * it with a single `upsert`; this cannot, because the created row's seed values
 * must be read from ANOTHER row first, and an `upsert`'s `create` and `update`
 * share one payload — so seeding through it would overwrite an existing row's
 * `targetQuantity` on every call.
 */
export async function ensureStockAtLocation(
  itemId: string,
  locationId: string,
  sourceLocationIds: readonly string[],
  sourceLocationId?: string | null,
  client: Prisma.TransactionClient = prisma,
): Promise<ItemStock> {
  const existing = await client.itemStock.findUnique({
    where: { itemId_locationId: { itemId, locationId } },
  })
  if (existing) return existing

  const all = await client.itemStock.findMany({
    where: { itemId, locationId: { in: [...sourceLocationIds] } },
  })
  return client.itemStock.create({
    data: newStockRow(itemId, locationId, pickSource(all, sourceLocationId)),
  })
}

/**
 * The source row of a copy-on-add: `sourceLocationId`'s row when given and
 * present, else the most recently updated one. `rows` are ONE item's rows.
 */
function pickSource(rows: readonly ItemStock[], sourceLocationId?: string | null): ItemStock | undefined {
  return (
    (sourceLocationId ? rows.find((s) => s.locationId === sourceLocationId) : undefined) ??
    [...rows].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0]
  )
}

/** The `create` data of a copy-on-add row. The rules are on `ensureStockAtLocation`. */
function newStockRow(itemId: string, locationId: string, source: ItemStock | undefined) {
  return {
    itemId,
    locationId,
    targetQuantity: source?.targetQuantity ?? 0,
    refillThreshold: source?.refillThreshold ?? 0,
    dueDate: source?.dueDate ?? null,
    packedQuantity: 0,
    unpackedQuantity: 0,
    // Always active, NOT copied from the source (owner answer 1A, 2026-11-26
    // design): adding or buying an item at a location is a choice to use it
    // there. Explicit for the same reason as in `writeStock`.
    isActive: true,
    // Never checked, NOT copied from the source (MCP design 2026-12-06,
    // M1): the row opens at 0 and nobody counted it. `checkout` sets it
    // right after, through `writeStock`. Explicit `null`, for the fakes.
    lastCheckedAt: null,
  }
}

/**
 * `ensureStockAtLocation` for many items at one location, in three queries
 * instead of three per item (`setLocationItems`, location Items tab plan PR
 * L1). The same rules: an item already stocked there is left UNTOUCHED, a new
 * row copies the target, refill point and due date from the item's most
 * recently updated row among `sourceLocationIds`, and opens at 0, active,
 * never checked. Returns how many rows it created.
 *
 * `skipDuplicates`: a row another request created between the read and the
 * write is skipped, not an error. The item is stocked either way, which is
 * what the caller asked for.
 *
 * Nothing here authorizes anything; see `ensureStockAtLocation`. Pass `tx`
 * inside a `$transaction` callback.
 */
export async function ensureStockAtLocationMany(
  itemIds: readonly string[],
  locationId: string,
  sourceLocationIds: readonly string[],
  client: Prisma.TransactionClient = prisma,
): Promise<number> {
  if (itemIds.length === 0) return 0
  const existing = await client.itemStock.findMany({
    where: { locationId, itemId: { in: [...itemIds] } },
  })
  const stocked = new Set(existing.map((s: ItemStock) => s.itemId))
  const missing = itemIds.filter((id) => !stocked.has(id))
  if (missing.length === 0) return 0
  const sources = await client.itemStock.findMany({
    where: { itemId: { in: missing }, locationId: { in: [...sourceLocationIds] } },
  })
  const { count } = await client.itemStock.createMany({
    data: missing.map((id) =>
      newStockRow(id, locationId, pickSource(sources.filter((s: ItemStock) => s.itemId === id))),
    ),
    skipDuplicates: true,
  })
  return count
}

/** What `removeItemsFromLocation` deleted. */
export type RemovedFromLocation = { stock: number; logs: number; cartItems: number }

/**
 * Remove items from one location: their stock rows there, their inventory
 * logs there, and their rows in that location's carts. The carts and the
 * `Item` rows stay. The body of `removeItemFromLocation`
 * (resolvers/itemStock.resolver.ts, where the reasons are), shared with
 * `setLocationItems` since location Items tab plan PR L1.
 *
 * Both filters name THIS location, so the same items at another location keep
 * every row. Nothing here authorizes anything: the caller holds `organizer`
 * on `locationId`. Pass `tx`: the three deletes must not half-apply.
 */
export async function removeItemsFromLocation(
  client: Prisma.TransactionClient,
  locationId: string,
  itemIds: readonly string[],
): Promise<RemovedFromLocation> {
  const itemId = { in: [...itemIds] }
  const stock = await client.itemStock.deleteMany({ where: { itemId, locationId } })
  const logs = await client.inventoryLog.deleteMany({ where: { itemId, locationId } })
  const cartItems = await client.cartItem.deleteMany({ where: { itemId, cart: { locationId } } })
  return { stock: stock.count, logs: logs.count, cartItems: cartItems.count }
}
