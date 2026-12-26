import type { ApolloClient } from '@apollo/client'
import { db } from '@/db'
import type {
  AllCartItemsQuery,
  AllItemNutrientsQuery,
  AllItemStocksQuery,
  EffectsQuery,
  GetItemsQuery,
  GetLocationsQuery,
  GetRecipesQuery,
  GetShelvesQuery,
  GetTagsQuery,
  GetTagTypesQuery,
  GetVendorsQuery,
  InventoryLogsQuery,
  LocationNotesQuery,
  NutrientsQuery,
  RejectedNameProposalsQuery,
  ShoppingCartsQuery,
} from '@/generated/graphql'
import {
  AllCartItemsDocument,
  AllItemNutrientsDocument,
  AllItemStocksDocument,
  EffectsDocument,
  GetItemsDocument,
  GetLocationsDocument,
  GetRecipesDocument,
  GetShelvesDocument,
  GetTagsDocument,
  GetTagTypesDocument,
  GetVendorsDocument,
  InventoryLogsDocument,
  LocationNotesDocument,
  NutrientsDocument,
  RejectedNameProposalsDocument,
  ShoppingCartsDocument,
} from '@/generated/graphql'
import { noteTargetKey } from '@/types'
import { backupNamesOf, backupUnitNamesOf } from './catalogNameBackup'
import { withItemNames, withNames, withVendorRow } from './catalogRows'
import {
  toCartItemInput,
  toInventoryLogInput,
  toItemInput,
  toItemStockInput,
  toLocationInput,
  toLocationNoteInput,
  toRecipeInput,
  toShelfInput,
  toShoppingCartInput,
  toTagInput,
  toTagTypeInput,
  toVendorInput,
} from './importData'
import { readLocalLocationDepth } from './locationDepth'
import {
  cloudRejectionBackup,
  localRejectionBackup,
} from './nameProposalRejectionBackup'
import { cloudNutrientBackup, localNutrientBackup } from './nutrientBackup'

export interface ExportPayload {
  version: number
  exportedAt: string
  items: unknown[]
  tags: unknown[]
  tagTypes: unknown[]
  vendors: unknown[]
  recipes: unknown[]
  inventoryLogs: unknown[]
  shoppingCarts: unknown[]
  cartItems: unknown[]
  shelves: unknown[]
  // The v15 Item/ItemStock split: per-location stock state, and the locations
  // it points at. `fetchLocalPayload` has populated both since v15 and
  // `fetchCloudPayload` populates both as of cloud locations PR 4b, so today
  // only a PRE-v15 backup can be missing them. Still optional for exactly that
  // reason — an old file must stay importable.
  //
  // THE ABSENCE OF THESE TWO KEYS USED TO BE A SIGNAL, AND IS NOT ANY MORE.
  // Until PR 4b a cloud export carried neither, so three readers in
  // lib/importData.ts treated "no itemStocks" as "this is a cloud payload,
  // already flat":
  //
  //   - `upgradeLegacyPayload` (importData.ts:263) — PR 4b task 5 handles it
  //   - `flattenPayloadForCloud` (importData.ts:365) — deleted by PR 4b task 3
  //   - `resolveFlattenLocationId` (importData.ts:460) — deleted by task 3
  //
  // A cloud export now carries both, so absence means "pre-v15 file" and
  // nothing else. Do not reintroduce a sniff test on these keys.
  itemStocks?: unknown[]
  locations?: unknown[]
  // The location notes (notes design 2026-12-07, section 7.2; notes plan PR
  // 5). One row per note: `{ locationId, targetKey, text, updatedAt }`, the
  // time as ISO text. No author: a local note has none, and an import makes
  // the importer the author. Optional: a file from before notes has none, and
  // still imports. `version` stays 1.
  locationNotes?: unknown[]
  // Nutrients and effects (catalog templates plan PR N2, design 10.14): the
  // household versions, the own rows and links, and the item nutrients. The
  // built-in rows are never in a file. Row shapes: lib/nutrientBackup.ts.
  // Optional: a file from before has none, and an import keeps the stored
  // rows. `version` stays 1.
  referenceOverrides?: unknown[]
  nutrients?: unknown[]
  effects?: unknown[]
  nutrientEffects?: unknown[]
  itemNutrients?: unknown[]
  // Rejected template name proposals (catalog templates plan PR M2b):
  // `{ kind, targetId, field, lang, text, rejectedAt }`. Row rules:
  // lib/nameProposalRejectionBackup.ts. Optional: a file from before has
  // none, and an import keeps the stored rows. `version` stays 1.
  nameProposalRejections?: unknown[]
  // The household's depth setting, "Levels inside a location", 1 to 8
  // (sub-locations design 2.3, Q43; plan PR W1b). Local backups only: the
  // cloud keeps it on the household. Optional: a file from before has none,
  // and an import keeps the stored setting. `version` stays 1.
  maxLocationDepth?: number
}

/** One note as the backup file stores it. */
export interface BackupLocationNote {
  locationId: string
  targetKey: string
  text: string
  updatedAt: string
}

export function buildExportPayload(
  data: Omit<ExportPayload, 'version' | 'exportedAt'>,
): ExportPayload {
  return { version: 1, exportedAt: new Date().toISOString(), ...data }
}

/**
 * The three name maps of a cloud item for the file. GraphQL answers each map
 * as a list of pairs; the file stores the MAP, the same shape as a local
 * backup (catalog names plan, task W.5). The mappers above may have put
 * pairs under the same keys (`nameImportFields`), so these are spread after
 * them and replace them.
 */
function fileItemNameMaps(raw: Record<string, unknown>) {
  return {
    names: backupNamesOf(raw),
    packageUnitNames: backupUnitNamesOf(raw, 'packageUnit'),
    measurementUnitNames: backupUnitNamesOf(raw, 'measurementUnit'),
  }
}

/**
 * Strip Apollo/server-only fields (__typename, familyId) from a cloud export
 * payload. Reuses the same mapper functions used on the import side so the
 * allowed field sets stay in sync.
 *
 * These mappers are ALLOW-LISTS: each one names the keys it forwards, so any
 * other key is dropped by omission. No key array names a field to remove, and
 * the strip therefore needs no edit when a selection set changes.
 *
 * The catalog names are the one exception to "the same mapper both ways". The
 * mappers build a GraphQL INPUT, with names as pairs whenever the row has
 * a map (lib/catalogNameBackup.ts). The file always holds the
 * whole MAP of each of the six catalog models (`names`, and an item's two
 * unit maps), so a cloud file looks like a local one. The file `version`
 * stays 1: an old file without maps is still read (`namesFromLegacyName`).
 *
 * `userId` is still named in the unit tests on purpose, even though issue #359
 * stopped every web document selecting it, so no live Apollo result carries it
 * any more. Those tests now prove the general rule — an unexpected key never
 * reaches the backup file — rather than one field.
 */
export function sanitiseCloudPayload(payload: ExportPayload): ExportPayload {
  return {
    ...payload,
    items: payload.items.map((i) => {
      const raw = i as Record<string, unknown>
      return { ...toItemInput(raw), ...fileItemNameMaps(raw) }
    }),
    tags: payload.tags.map((t) => {
      const raw = t as Record<string, unknown>
      return { ...toTagInput(raw), names: backupNamesOf(raw) }
    }),
    tagTypes: payload.tagTypes.map((t) => {
      const raw = t as Record<string, unknown>
      return { ...toTagTypeInput(raw), names: backupNamesOf(raw) }
    }),
    vendors: payload.vendors.map((v) => {
      const raw = v as Record<string, unknown>
      return { ...toVendorInput(raw), names: backupNamesOf(raw) }
    }),
    recipes: payload.recipes.map((r) => {
      const raw = r as Record<string, unknown>
      return { ...toRecipeInput(raw), names: backupNamesOf(raw) }
    }),
    inventoryLogs: payload.inventoryLogs.map((l) =>
      toInventoryLogInput(l as Record<string, unknown>),
    ),
    // A new file writes both keys on every cart row. The mapper leaves a key
    // out when the row has none, and for the "no vendor" cart.
    shoppingCarts: payload.shoppingCarts.map((c) => ({
      description: null,
      links: [],
      ...toShoppingCartInput(c as Record<string, unknown>),
    })),
    cartItems: payload.cartItems.map((ci) =>
      toCartItemInput(ci as Record<string, unknown>),
    ),
    shelves: payload.shelves.map((s) => {
      const raw = s as Record<string, unknown>
      return { ...toShelfInput(raw), names: backupNamesOf(raw) }
    }),
    // Both keys are optional on `ExportPayload`, so a pre-v15 payload has
    // neither. Leave the key absent in that case rather than writing `[]` —
    // the import side still has to tell "no stock rows" from "an old file".
    ...(payload.itemStocks != null
      ? {
          itemStocks: payload.itemStocks.map((st) =>
            toItemStockInput(st as Record<string, unknown>),
          ),
        }
      : {}),
    // A cloud backup carries NO `isDefault`. Until households task 3.12 this
    // kept the flag in the file, because the import side used it to find the
    // payload's default location. A household has no default location, and
    // cloud no longer selects the field. So the import side now treats the
    // location with the lowest `order` as the payload's default
    // (`findPayloadDefaultLocationId` in lib/importData.ts). Older cloud
    // backups still carry the flag, and that reader still honours it.
    ...(payload.locations != null
      ? {
          locations: payload.locations.map((l) =>
            toLocationInput(l as Record<string, unknown>),
          ),
        }
      : {}),
    ...(payload.locationNotes != null
      ? {
          locationNotes: payload.locationNotes.map((n) =>
            toLocationNoteInput(n as Record<string, unknown>),
          ),
        }
      : {}),
  }
}

/**
 * A row as a NEW backup file writes it: always with a `description` key,
 * `null` when the row has none (notes plan PR 5, review fix). On import, a
 * row with NO key is a file from before descriptions, and `replace` keeps
 * the stored description (trap T7). So a new file must say "none" out loud,
 * or a restore could not take a later description away. Dexie leaves the
 * key out for "none", so the export adds it. A cloud backup gets the key
 * from GraphQL (`description: null`) through the import mappers.
 */
function withFileDescription<T extends { description?: string }>(
  row: T,
): Omit<T, 'description'> & { description: string | null } {
  return { ...row, description: row.description ?? null }
}

export async function fetchLocalPayload(): Promise<ExportPayload> {
  const [
    items,
    tags,
    tagTypes,
    vendors,
    recipes,
    inventoryLogs,
    shoppingCarts,
    cartItems,
    shelves,
    itemStocks,
    locations,
    locationNotes,
  ] = await Promise.all([
    db.items.toArray(),
    db.tags.toArray(),
    db.tagTypes.toArray(),
    db.vendors.toArray(),
    db.recipes.toArray(),
    db.inventoryLogs.toArray(),
    db.shoppingCarts.toArray(),
    db.cartItems.toArray(),
    db.shelves.where('type').notEqual('system').toArray(),
    // v15 split: quantities, units and expiration live on ItemStock, one row
    // per (item × location) — without these the backup carries no stock at all.
    db.itemStocks.toArray(),
    db.locations.toArray(),
    db.locationNotes.toArray(),
  ])
  const nutrientData = await localNutrientBackup()
  const nameProposalRejections = await localRejectionBackup()

  // Permanent carts (v13+): every cart is exported. Scope cartItems to existing
  // carts so orphaned items (cartId pointing at a deleted cart) are dropped.
  const cartIds = new Set(shoppingCarts.map((c) => c.id))
  const exportedCartItems = cartItems.filter((ci) => cartIds.has(ci.cartId))

  // The catalog rows go through the read boundary (`lib/catalogRows.ts`), so
  // a row written with no names map (an E2E seed, a row from before Dexie
  // v23) still gets one in the file. The stored `name` is kept as it is.
  return buildExportPayload({
    items: items.map((row) => withFileDescription(withItemNames(row))),
    tags: tags.map((row) => withFileDescription(withNames(row))),
    tagTypes: tagTypes.map((row) => withFileDescription(withNames(row))),
    // `links` on every vendor, `[]` for none (catalog templates plan PR L2)
    vendors: vendors.map((row) => withFileDescription(withVendorRow(row))),
    recipes: recipes.map((row) => withFileDescription(withNames(row))),
    inventoryLogs,
    // `links` on every cart, `[]` for none, like `description: null`
    // (cart description design 6.4)
    shoppingCarts: shoppingCarts.map((row) => ({
      ...withFileDescription(row),
      links: row.links ?? [],
    })),
    cartItems: exportedCartItems,
    shelves: shelves.map((row) => withFileDescription(withNames(row))),
    itemStocks,
    locations: locations.map(withFileDescription),
    // The Dexie row's `id` stays out: the file names a note by its place.
    locationNotes: locationNotes.map(
      (n): BackupLocationNote => ({
        locationId: n.locationId,
        targetKey: n.targetKey,
        text: n.text,
        updatedAt: n.updatedAt.toISOString(),
      }),
    ),
    ...nutrientData,
    nameProposalRejections,
    maxLocationDepth: readLocalLocationDepth(),
  })
}

export async function exportAllData(): Promise<void> {
  const payload = await fetchLocalPayload()
  triggerDownload(payload)
}

function triggerDownload(payload: ExportPayload): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `player1inventory-backup-${new Date().toISOString().split('T')[0]}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export async function fetchCloudPayload(
  client: ApolloClient,
): Promise<ExportPayload> {
  const fetchPolicy = 'network-only' as const

  const [
    itemsResult,
    tagsResult,
    tagTypesResult,
    vendorsResult,
    recipesResult,
    inventoryLogsResult,
    shoppingCartsResult,
    allCartItemsResult,
    shelvesResult,
    locationsResult,
    itemStocksResult,
    nutrientsResult,
    effectsResult,
    itemNutrientsResult,
    rejectionsResult,
  ] = await Promise.all([
    client.query<GetItemsQuery>({ query: GetItemsDocument, fetchPolicy }),
    client.query<GetTagsQuery>({ query: GetTagsDocument, fetchPolicy }),
    client.query<GetTagTypesQuery>({
      query: GetTagTypesDocument,
      fetchPolicy,
    }),
    client.query<GetVendorsQuery>({ query: GetVendorsDocument, fetchPolicy }),
    client.query<GetRecipesQuery>({ query: GetRecipesDocument, fetchPolicy }),
    client.query<InventoryLogsQuery>({
      query: InventoryLogsDocument,
      fetchPolicy,
    }),
    client.query<ShoppingCartsQuery>({
      query: ShoppingCartsDocument,
      fetchPolicy,
    }),
    client.query<AllCartItemsQuery>({
      query: AllCartItemsDocument,
      fetchPolicy,
    }),
    client.query<GetShelvesQuery>({ query: GetShelvesDocument, fetchPolicy }),
    // Reuses the pantry's own `GetLocations` — there is no second operation for
    // export. It selects every column `LocationInput` needs, by `order`.
    client.query<GetLocationsQuery>({
      query: GetLocationsDocument,
      fetchPolicy,
    }),
    // Every location's stock in ONE request. `itemStocks(locationId:)` would
    // cost one request per location and a backup needs them all.
    client.query<AllItemStocksQuery>({
      query: AllItemStocksDocument,
      fetchPolicy,
    }),
    // Nutrients and effects (catalog templates plan PR N2): the merged reads,
    // rebuilt into the five file keys by `cloudNutrientBackup`.
    client.query<NutrientsQuery>({ query: NutrientsDocument, fetchPolicy }),
    client.query<EffectsQuery>({ query: EffectsDocument, fetchPolicy }),
    client.query<AllItemNutrientsQuery>({
      query: AllItemNutrientsDocument,
      fetchPolicy,
    }),
    // Rejected template name proposals (catalog templates plan PR M2b)
    client.query<RejectedNameProposalsQuery>({
      query: RejectedNameProposalsDocument,
      fetchPolicy,
    }),
  ])

  // Permanent carts — all carts are active (no status, no filtering needed)
  const allShoppingCarts = (shoppingCartsResult.data?.allCarts ?? []) as Array<{
    id: string
    lastPurchasedAt?: string | null
  }>
  const allCartIdSet = new Set(allShoppingCarts.map((c) => c.id))
  const allCartItems = (allCartItemsResult.data?.allCartItems ?? []) as Array<{
    cartId: string
  }>
  const exportCartItems = allCartItems.filter((ci) =>
    allCartIdSet.has(ci.cartId),
  )

  // The notes of every location the caller can see (notes plan PR 5). There
  // is no query for all of them, so one `LocationNotes` per location, after
  // the locations are known. `GetLocations` lists only locations where the
  // caller has a role, so every one of these reads is allowed (`viewer`).
  const locationIds = (locationsResult.data?.locations ?? []).map((l) => l.id)
  const notesResults = await Promise.all(
    locationIds.map((locationId) =>
      client.query<LocationNotesQuery>({
        query: LocationNotesDocument,
        variables: { locationId },
        fetchPolicy,
      }),
    ),
  )
  const locationNotes = notesResults.flatMap((result) =>
    (result.data?.locationNotes ?? []).map(
      (n): BackupLocationNote => ({
        locationId: n.locationId,
        targetKey: noteTargetKey(
          n.kind === 'LOCATION'
            ? { kind: 'location' }
            : {
                kind: n.kind.toLowerCase() as 'vendor' | 'shelf' | 'recipe',
                id: n.targetId ?? null,
              },
        ),
        text: n.text,
        updatedAt: n.updatedAt,
      }),
    ),
  )

  const allShelves = (shelvesResult.data?.shelves ?? []) as Array<{
    type: string
  }>
  const userShelves = allShelves.filter((s) => s.type !== 'system')

  const payload = buildExportPayload({
    items: itemsResult.data?.items ?? [],
    tags: tagsResult.data?.tags ?? [],
    tagTypes: tagTypesResult.data?.tagTypes ?? [],
    vendors: vendorsResult.data?.vendors ?? [],
    recipes: recipesResult.data?.recipes ?? [],
    inventoryLogs: inventoryLogsResult.data?.inventoryLogs ?? [],
    shoppingCarts: allShoppingCarts,
    cartItems: exportCartItems,
    shelves: userShelves,
    // NEITHER OF THESE IS FILTERED, unlike `shelves` and `cartItems` above,
    // and the reasons differ:
    //
    //   - `locations`: there is no system-row equivalent to filter out. Every
    //     location is the user's own, the default one included — and the
    //     default must be IN the payload, because the import side remaps its
    //     id onto the destination account's default and cannot find it
    //     otherwise.
    //   - `itemStocks`: an orphan cannot exist. `ItemStock` has FK cascades to
    //     both `Item` and `Location` (schema.prisma:279-280), `allItemStocks`
    //     is scoped through the location (`{ location: { userId } }`), and
    //     `locations` is scoped by the same user — so every row returned here
    //     names a location that is also in `locations`. The `cartItems` filter
    //     above exists because `CartItem.userId` and `Cart.userId` are
    //     separate columns that CAN disagree (issue #327); `ItemStock` has no
    //     `userId` column at all, so it has nothing to disagree with.
    locations: locationsResult.data?.locations ?? [],
    itemStocks: itemStocksResult.data?.allItemStocks ?? [],
    locationNotes,
    ...cloudNutrientBackup(
      nutrientsResult.data?.nutrients ?? [],
      effectsResult.data?.effects ?? [],
      itemNutrientsResult.data?.items ?? [],
    ),
    nameProposalRejections: cloudRejectionBackup(
      rejectionsResult.data?.rejectedNameProposals ?? [],
    ),
  })

  return sanitiseCloudPayload(payload)
}

export async function exportCloudData(client: ApolloClient): Promise<void> {
  const payload = await fetchCloudPayload(client)
  triggerDownload(payload)
}
