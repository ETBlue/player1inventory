import { GraphQLError } from 'graphql'
import { requireCatalogIds, requireCatalogRole } from '../lib/authz.js'
import { namePairsOf, namesForWrite, unitNamesForWrite } from '../lib/catalogNames.js'
import { itemDescriptionForWrite } from '../lib/longText.js'
import { logItemNoteUse } from '../lib/itemNoteUse.js'
import { prisma } from '../lib/prisma.js'
import { publishChange, publishHouseholdChange } from '../lib/publishChange.js'
import { requireAuth } from '../context.js'
import type { Item, Resolvers, UpdateItemInput } from '../generated/graphql.js'
import type { ExpirationMode, Prisma, TargetUnit } from '@prisma/client'
import type { Item as PrismaItem, ItemTag, ItemVendor } from '@prisma/client'

// Map a Prisma item (with junction rows included) to the GraphQL Item shape.
// GraphQL schema types createdAt and updatedAt as String!.
// Exported for shelf.resolver.ts's applyShelfFilterPicks, which also returns
// an Item! and needs the same mapping.
//
// The spread carries every remaining Prisma column, so the five per-location
// state fields cloud locations PR 5 dropped from `type Item` leave the payload
// on their own once the migration (task 5) drops the columns. Nothing here
// names them.
export function toGraphQL(item: PrismaItem & { tags: ItemTag[]; vendors: ItemVendor[] }): Item {
  // Prisma enum for 'days from purchase' is 'days_from_purchase' — map back to display string
  const expirationMode =
    item.expirationMode === 'days_from_purchase'
      ? 'days from purchase'
      : (item.expirationMode as string)

  return {
    ...item,
    expirationMode,
    tagIds: item.tags.map((t) => t.tagId),
    vendorIds: item.vendors.map((v) => v.vendorId),
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  } as unknown as Item
}

/** `extensions.reason` of a refused expiration mode. */
export const UNKNOWN_EXPIRATION_MODE = 'UNKNOWN_EXPIRATION_MODE'

// The GraphQL `expirationMode` strings and the Prisma enum value each one is.
// The input type is a plain `String`, so any text can arrive. The Prisma
// spelling `days_from_purchase` is taken too: no web sends it, but it is the
// stored value, and refusing it would change what an old client could send.
const EXPIRATION_MODES: Record<string, ExpirationMode> = {
  disabled: 'disabled',
  date: 'date',
  'days from purchase': 'days_from_purchase',
  days_from_purchase: 'days_from_purchase',
}

/**
 * Convert a GraphQL `expirationMode` string to the Prisma enum value.
 * `null` and `undefined` give `undefined` ("leave it": the column is NOT
 * NULL). Any other unknown text is refused with `BAD_USER_INPUT`, reason
 * `UNKNOWN_EXPIRATION_MODE`. Until 2026-12-05 it was cast as it came, and
 * Postgres refused it later with a raw error. Exported for
 * `bulkUpdateItems`, which checks it before its transaction.
 */
export function toExpirationMode(value: string | null | undefined): ExpirationMode | undefined {
  if (value === null || value === undefined) return undefined
  const mode = Object.prototype.hasOwnProperty.call(EXPIRATION_MODES, value)
    ? EXPIRATION_MODES[value]
    : undefined
  if (mode === undefined) {
    throw new GraphQLError(`Unknown expiration mode: ${value}`, {
      extensions: { code: 'BAD_USER_INPUT', reason: UNKNOWN_EXPIRATION_MODE },
    })
  }
  return mode
}

// Convert GraphQL targetUnit string to Prisma TargetUnit enum
function toTargetUnit(value: string | null | undefined): TargetUnit | undefined {
  if (value === null || value === undefined) return undefined
  return value as TargetUnit
}

// Coerce InputMaybe<number> (number | null | undefined) → number | undefined (null→undefined)
function numOr(v: number | null | undefined): number | undefined {
  return v ?? undefined
}

// Coerce InputMaybe<string> → string | undefined
function strOr(v: string | null | undefined): string | undefined {
  return v ?? undefined
}

/**
 * The three stored name maps of an item, read for an old-style write, and
 * its stored description, read for the D5 length rule (descriptions and
 * notes PR 1: `itemDescriptionForWrite` skips the length check when the text
 * did not change).
 */
export type StoredItemNames = {
  names: unknown
  packageUnitNames: unknown
  measurementUnitNames: unknown
  description?: string | null
}

/**
 * True when the input sends an old single value (`name`, `packageUnit`,
 * `measurementUnit`) without its map. Only then does the write need the
 * stored map, to keep the other languages (lib/catalogNames.ts).
 */
export function needsStoredItemNames(input: UpdateItemInput): boolean {
  return (
    (input.names == null && input.name != null) ||
    (input.packageUnitNames == null && input.packageUnit != null) ||
    (input.measurementUnitNames == null && input.measurementUnit != null) ||
    // The description or its old name `note`: D5 compares with the stored text.
    input.description !== undefined ||
    input.note !== undefined
  )
}

/**
 * The stored name maps of one item of the household, or `null` when the
 * input does not need them. Read through `db`, so a caller inside a
 * transaction reads through its `tx`. Scoped by household, like every other
 * item read.
 */
export async function readStoredItemNames(
  db: Prisma.TransactionClient,
  id: string,
  householdId: string,
  input: UpdateItemInput,
): Promise<StoredItemNames | null> {
  if (!needsStoredItemNames(input)) return null
  return db.item.findFirst({
    where: { id, householdId },
    select: { names: true, packageUnitNames: true, measurementUnitNames: true, description: true },
  })
}

/**
 * Build the `prisma.item.update` data for an `UpdateItemInput`.
 *
 * Only keys the input actually CARRIED become columns. An absent key means
 * "leave it alone". A key present with null means "clear it" for a NULLABLE
 * column (`amountPerPackage`, `estimatedDueDays`, `expirationThreshold`,
 * `wikidataUrl`, and the two units through `unitNamesForWrite`), and
 * "leave it alone" for a NOT NULL column (`consumeAmount`, `targetUnit`,
 * `expirationMode`, `consumable`), which cannot be cleared.
 *
 * `description` and its old name `note` go through `itemDescriptionForWrite`
 * (notes PR 1): both columns get the same cleaned text, `description` wins,
 * null or blank clears both, and the length is checked against `stored`.
 *
 * Extracted from `updateItem` so `applyUnitSwitch`
 * (itemStock.resolver.ts) writes the Item half of a unit switch through the
 * same mapping instead of a second copy that could drift from it.
 *
 * It maps CONFIGURATION only. Cloud locations PR 5 dropped the five
 * per-location state fields from `UpdateItemInput`, so there is no longer any
 * way to reach an `ItemStock` column from here — stock is written by
 * `upsertItemStock` / `writeStock`, which name their location.
 */
export function buildItemUpdateData(
  input: UpdateItemInput,
  stored: StoredItemNames | null = null,
): Prisma.ItemUpdateInput {
  const { expirationMode, targetUnit, ...rest } = input
  return {
    // Catalog names in two languages: each map and its mirror column are
    // written together (lib/catalogNames.ts). Neither the map nor the old
    // value sent: nothing is written. An old value alone keeps the other
    // languages of `stored`. An old unit sent as `null` or `''` clears the
    // unit: today's web clears a unit by sending `null`. The create and the
    // import paths use the same rule (lib/catalogNames.ts, header).
    ...namesForWrite({ names: rest.names, name: rest.name, stored: stored?.names }),
    ...unitNamesForWrite('packageUnit', {
      names: rest.packageUnitNames,
      name: rest.packageUnit,
      stored: stored?.packageUnitNames,
    }),
    ...unitNamesForWrite('measurementUnit', {
      names: rest.measurementUnitNames,
      name: rest.measurementUnit,
      stored: stored?.measurementUnitNames,
    }),
    ...(targetUnit !== undefined && targetUnit !== null ? { targetUnit: toTargetUnit(targetUnit) } : {}),
    // NOT NULL column: `null` means "leave it", like an absent key.
    ...(rest.consumeAmount !== undefined ? { consumeAmount: numOr(rest.consumeAmount) } : {}),
    // Three NULLABLE number columns: `null` CLEARS the column, an absent key
    // leaves it. The web clears each by sending `null` (`toUpdateItemInput`
    // in apps/web/src/hooks/useItems.ts). Until 2026-12-05 these went
    // through `numOr`, which turned `null` into "leave it", so a cloud user
    // could never clear them (docs/features/items/2026-12-05-bug-update-item-
    // null-does-not-clear.md).
    ...(rest.amountPerPackage !== undefined ? { amountPerPackage: rest.amountPerPackage } : {}),
    ...(rest.estimatedDueDays !== undefined ? { estimatedDueDays: rest.estimatedDueDays } : {}),
    ...(rest.expirationThreshold !== undefined ? { expirationThreshold: rest.expirationThreshold } : {}),
    // NOT NULL column (default 'disabled', which is "no expiration"): `null`
    // means "leave it".
    ...(expirationMode !== undefined ? { expirationMode: toExpirationMode(expirationMode) } : {}),
    // Issue #335. A nullable TEXT column, so `strOr` turning an explicit null
    // into `undefined` would mean "leave it alone" and the user could never
    // clear it. Pass the value through as it arrived: null clears the column,
    // a string sets it, and an absent key is not listed here at all.
    ...(rest.wikidataUrl !== undefined ? { wikidataUrl: rest.wikidataUrl } : {}),
    // The description and its `note` mirror (notes PR 1, design 5.1a): both
    // columns get the same cleaned text, `description` wins over `note`, an
    // absent pair leaves both alone, and null or blank clears both. D5: the
    // 1000 limit is checked only when the text differs from `stored`.
    ...itemDescriptionForWrite({
      description: rest.description,
      note: rest.note,
      stored: stored?.description,
    }),
    // NOT NULL column. An omitted key and an explicit null both mean "leave
    // it alone", so null can never reach Prisma (it would be refused).
    ...(rest.consumable !== undefined && rest.consumable !== null ? { consumable: rest.consumable } : {}),
  }
}

export const itemResolvers: Pick<Resolvers, 'Query' | 'Mutation' | 'Item'> = {
  // The three name maps are stored as `Json` objects and answered as lists
  // of pairs (catalog names in two languages).
  Item: {
    // The old name of `description`, for old web bundles until notes PR 8
    // (design 5.1a). It answers the DESCRIPTION column, so `note` and
    // `description` always read the same text, even on a row whose two
    // columns disagree.
    // Each read prints the `item-note-use` line (at most once per request,
    // notes PR 1 task 1.6), for the release 3 decision.
    note: (item, _args, ctx, info) => {
      logItemNoteUse(ctx, 'select', info)
      return (item as unknown as { description?: string | null }).description ?? null
    },
    names: (item) => namePairsOf((item as unknown as { names: unknown }).names),
    packageUnitNames: (item) =>
      namePairsOf((item as unknown as { packageUnitNames: unknown }).packageUnitNames),
    measurementUnitNames: (item) =>
      namePairsOf((item as unknown as { measurementUnitNames: unknown }).measurementUnitNames),
  },

  // ── Household scope (households H3a, task 3.7) ──
  //
  // Every read needs household role `member` and every write `manager`
  // (design, *Household roles*), through `requireCatalogRole`
  // (lib/authz.ts). Every read is filtered by the caller's household, so an
  // item another member of the household made is read and written like the
  // caller's own. No call site compares a `householdId`.
  Query: {
    items: async (_, __, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      const items = await prisma.item.findMany({
        where: { householdId },
        include: { tags: true, vendors: true },
      })
      return items.map(toGraphQL)
    },

    item: async (_, { id }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      const item = await prisma.item.findFirst({
        where: { id, householdId },
        include: { tags: true, vendors: true },
      })
      return item ? toGraphQL(item) : null
    },

    // Issue #273: these three counted the items of every household. A client
    // could attach another household's tag to its own item, and that
    // household then saw its count go up. Now each count reads only the
    // caller's household's items, through the junction row's `item`.
    itemCountByTag: async (_, { tagId }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      return prisma.itemTag.count({ where: { tagId, item: { householdId } } })
    },

    // One read for the whole tags page, instead of one `itemCountByTag` per
    // badge. A SQL `GROUP BY "tagId"` over the junction rows of the
    // household's items. The `tag: { householdId }` filter keeps another
    // household's tag out of the answer: before #273 a client could attach
    // one to its own item, and its id must not leak here. It does not change
    // any count of the household's own tags. A tag with no item has no
    // junction row, so it is not in the list; the client reads it as 0.
    itemCountsByTag: async (_, __, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      const groups = await prisma.itemTag.groupBy({
        by: ['tagId'],
        where: { item: { householdId }, tag: { householdId } },
        _count: { _all: true },
      })
      return groups.map((g) => ({ tagId: g.tagId, count: g._count._all }))
    },

    itemCountByVendor: async (_, { vendorId }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      return prisma.itemVendor.count({ where: { vendorId, item: { householdId } } })
    },

    itemCountByRecipe: async (_, { recipeId }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      return prisma.recipeItem.count({ where: { recipeId, item: { householdId } } })
    },
  },

  Mutation: {
    createItem: async (_, { input }, ctx, info) => {
      requireAuth(ctx)
      const householdId = await requireCatalogRole(ctx, 'manager')
      // An old bundle still sends `note` (notes PR 1, task 1.6).
      if (input.note !== undefined) logItemNoteUse(ctx, 'input', info)
      const { tagIds, vendorIds, expirationMode, targetUnit, ...rest } = input

      // The names first: a refused `names` writes nothing. After the role
      // check, so a member learns nothing from the answer. A unit sent as
      // `null` and a unit not sent give the same row here: an empty map and
      // no mirror (lib/catalogNames.ts, header).
      const nameData = {
        ...namesForWrite({ names: rest.names, name: rest.name }),
        ...(unitNamesForWrite('packageUnit', {
          names: rest.packageUnitNames,
          name: rest.packageUnit,
        }) ?? { packageUnitNames: {} }),
        ...(unitNamesForWrite('measurementUnit', {
          names: rest.measurementUnitNames,
          name: rest.measurementUnit,
        }) ?? { measurementUnitNames: {} }),
      }
      // Before any write too: a refused text writes nothing. Both columns get
      // the same cleaned text; `description` wins over `note` (design 5.1a).
      // A blank or absent text stores no text: null in both columns.
      const descriptionData = itemDescriptionForWrite({ description: rest.description, note: rest.note })

      // Issue #273: every tag and vendor the new item points at must be the
      // household's. Checked BEFORE the item is created, so a refused call
      // writes nothing.
      await requireCatalogIds(ctx, householdId, 'tag', tagIds ?? [])
      await requireCatalogIds(ctx, householdId, 'vendor', vendorIds ?? [])

      // CONFIGURATION only. Cloud locations PR 5 removed the five per-location
      // state fields from `CreateItemInput`, so nothing is written for them
      // here and no value is lost: `schema.prisma` declares all four
      // quantities `Float @default(0)` and `dueDate DateTime?`, so an omitted
      // column lands on exactly the zero this code used to write by hand.
      // Task 5 drops the columns outright.
      //
      // The new item's opening stock row is the client's second step —
      // `upsertItemStock(itemId, locationId)`, which `useItems`'
      // `runCloudCreate` calls right after this mutation.
      const item = await prisma.item.create({
        data: {
          // Required-field defaults (overridden by input if provided)
          targetUnit: toTargetUnit(targetUnit) ?? 'package',
          // Default 1 (designer ruling, 2026-08-24, reversing 6302ee97's 0),
          // mirroring local mode's createItem (apps/web/src/db/operations.ts):
          // a brand-new item must be valid by nature, so it never opens on
          // ItemForm's `consumeAmount > 0` error. An explicit 0 from a client
          // still survives `??` and still means "no step size".
          consumeAmount: numOr(rest.consumeAmount) ?? 1,
          // `names` and `name`, and each unit map with its mirror.
          ...nameData,
          amountPerPackage: numOr(rest.amountPerPackage),
          estimatedDueDays: numOr(rest.estimatedDueDays),
          expirationThreshold: numOr(rest.expirationThreshold),
          expirationMode: toExpirationMode(expirationMode),
          // Issue #335. `strOr` maps an absent or null input to `undefined`,
          // which Prisma writes as NULL on this nullable column — the
          // same "no value" the local Dexie `Item` stores by leaving the
          // optional field off. Never '' : an empty string is a different
          // stored value from "never set".
          wikidataUrl: strOr(rest.wikidataUrl),
          // The description and its `note` mirror (notes PR 1, design 5.1a).
          ...descriptionData,
          // Written out, not left to the column's DEFAULT true, so the value
          // a new item gets is visible here and in the tests' payloads.
          consumable: rest.consumable ?? true,
          householdId,
        },
      })

      // `CATALOG` for the household (households H3c-2 task D.4), in
      // `finally`: the item and its tag and vendor rows are separate writes,
      // not one transaction, so once the item is saved other tabs must hear
      // about it even if a later write fails.
      try {
        if (tagIds?.length) {
          await prisma.itemTag.createMany({
            data: tagIds.map((tagId) => ({ itemId: item.id, tagId })),
          })
        }
        if (vendorIds?.length) {
          await prisma.itemVendor.createMany({
            data: vendorIds.map((vendorId) => ({ itemId: item.id, vendorId })),
          })
        }

        const full = await prisma.item.findUniqueOrThrow({
          where: { id: item.id },
          include: { tags: true, vendors: true },
        })
        return toGraphQL(full)
      } finally {
        await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      }
    },

    updateItem: async (_, { id, input }, ctx, info) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      // An old bundle still sends `note` (notes PR 1, task 1.6).
      if (input.note !== undefined) logItemNoteUse(ctx, 'input', info)

      // The item must be the household's. Another household's item gives the
      // same NOT_FOUND as a missing one.
      const existing = await prisma.item.findFirst({ where: { id, householdId } })
      if (!existing) {
        throw new GraphQLError('Item not found', { extensions: { code: 'NOT_FOUND' } })
      }

      const { tagIds, vendorIds } = input

      // Issue #273: checked BEFORE any write, so a refused call changes
      // nothing — not the item's fields, not its junction rows.
      await requireCatalogIds(ctx, householdId, 'tag', tagIds ?? [])
      await requireCatalogIds(ctx, householdId, 'vendor', vendorIds ?? [])

      // `Item` only, and `UpdateItemInput` now makes that the only option:
      // cloud locations PR 5 removed the five per-location state fields from
      // it. Until PR 5 this mutation ALSO mirrored any inline stock fields
      // onto the caller's default `ItemStock` row, for a browser on a pre-PR-2
      // bundle that sent them here with no location to name. Stock is written
      // by `upsertItemStock(itemId, locationId)` and nothing else.
      //
      // ── ONE TRANSACTION (owner answer 7A, 2026-11-27) ──
      //
      // The item write, the recipe link delete and both junction lists are
      // written together, or not at all. Until then only the item write and
      // the recipe link delete were one transaction; the tag and vendor
      // lists were replaced after it in separate writes, so a failing
      // `createMany` left the item saved with NO tags or vendors until the
      // next save (design docs/features/items/2026-11-27-item-relations-
      // save-design.md, *RBAC*, gap 3).
      //
      // Only consumable items can be in a recipe (lib/consumable.ts). A save
      // that makes the item non-consumable also deletes its recipe links, so
      // a recipe never holds a non-consumable item. `CATALOG` below covers
      // the recipe change too.
      //
      // `committed` decides the event. A transaction that throws rolled
      // everything back, so nothing changed and nothing is published. Once it
      // has committed, the event is sent in `finally`, so other tabs hear of
      // the saved change even when the read below fails.
      let committed = false
      try {
        await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          // An old-style name or unit needs the stored maps, read in this
          // transaction (lib/catalogNames.ts). The map in `input` wins.
          const stored = await readStoredItemNames(tx, id, householdId, input)
          await tx.item.update({ where: { id }, data: buildItemUpdateData(input, stored) })
          if (input.consumable === false) {
            await tx.recipeItem.deleteMany({ where: { itemId: id } })
          }

          // Replace junction rows wholesale when the field is explicitly provided
          if (tagIds !== undefined && tagIds !== null) {
            await tx.itemTag.deleteMany({ where: { itemId: id } })
            if (tagIds.length) {
              await tx.itemTag.createMany({
                data: tagIds.map((tagId) => ({ itemId: id, tagId })),
              })
            }
          }

          if (vendorIds !== undefined && vendorIds !== null) {
            await tx.itemVendor.deleteMany({ where: { itemId: id } })
            if (vendorIds.length) {
              await tx.itemVendor.createMany({
                data: vendorIds.map((vendorId) => ({ itemId: id, vendorId })),
              })
            }
          }
        })
        committed = true

        const full = await prisma.item.findUniqueOrThrow({
          where: { id },
          include: { tags: true, vendors: true },
        })
        return toGraphQL(full)
      } finally {
        if (committed) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      }
    },

    deleteItem: async (_, { id }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      // The item must be the household's before it is deleted
      const existing = await prisma.item.findFirst({ where: { id, householdId } })
      if (!existing) return false

      // ── THE LIVE EVENTS (households H3c-2 task D.4) ──
      //
      // The delete cascades (onDelete: Cascade in schema.prisma) into rows
      // other screens show by LOCATION: `ItemStock`, `InventoryLog` and
      // `CartItem`. The web does not refetch stock, logs or carts for
      // `CATALOG` (decision Q1 of the H3c-2 plan), so this sends `STOCK`,
      // `LOG` and `CART` itself, each only at the locations where it had
      // rows. After the delete those rows are gone, so their locations are
      // read BEFORE it. `ItemTag`, `ItemVendor` and `RecipeItem` cascade too;
      // they are catalog rows, covered by `CATALOG`.
      //
      // The locations are passed without a household, so `publishChange`
      // reads each LOCATION's household. That is the rule for location-level
      // events, even though today an item's rows are only at locations of
      // its own household.
      //
      // Not one transaction with the delete: a row added between the reads
      // and the delete is deleted with no event for its location. That tab
      // catches up on its next refetch.
      const stockRows = await prisma.itemStock.findMany({
        where: { itemId: id },
        select: { locationId: true },
      })
      const logRows = await prisma.inventoryLog.findMany({
        where: { itemId: id },
        select: { locationId: true },
        distinct: ['locationId'],
      })
      const cartItemRows = await prisma.cartItem.findMany({
        where: { itemId: id },
        select: { cartId: true },
      })
      const cartRows =
        cartItemRows.length === 0
          ? []
          : await prisma.cart.findMany({
              where: { id: { in: [...new Set(cartItemRows.map((r) => r.cartId))] } },
              select: { locationId: true },
            })
      const at = (rows: { locationId: string }[]) => rows.map((r) => ({ locationId: r.locationId }))

      await prisma.item.delete({ where: { id } })

      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      await publishChange(ctx, ['STOCK'], at(stockRows))
      await publishChange(ctx, ['LOG'], at(logRows))
      await publishChange(ctx, ['CART'], at(cartRows))
      return true
    },
  },
}
