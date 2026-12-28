import type { ApolloCache } from '@apollo/client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import {
  type RefetchAfterWrite,
  useRefetchAfterWrite,
} from '@/apollo/refetchAfterWrite'
import type {
  BulkUpdateItemsBatchInput,
  UnitSwitchBatchInput,
} from '@/db/operations'
import {
  addItemToLocation,
  applyUnitSwitchBatch,
  bulkUpdateItemsBatch,
  createItem,
  deleteItem,
  getAllItems,
  getCartItemCountByItem,
  getInventoryLogCountByItem,
  getItem,
  getLastPurchaseDate,
  getStockedItems,
  getTreeStockRows,
  removeItemFromLocation,
  updateItem,
} from '@/db/operations'
import type {
  BulkItemSettingsInput,
  BulkItemStockInput,
  BulkUpdateItemsInput,
  CreateItemInput,
  ItemStockInput,
  PantryDataQuery,
  PantryDataQueryVariables,
  UpdateItemInput,
} from '@/generated/graphql'
import {
  GetItemsDocument,
  GetRecipesDocument,
  ItemCountByVendorDocument,
  ItemCountsByTagDocument,
  PantryDataDocument,
  useAddItemToLocationMutation,
  useApplyUnitSwitchMutation,
  useBulkUpdateItemsMutation,
  useCartItemCountByItemQuery,
  useCreateItemMutation,
  useDeleteItemMutation,
  useGetItemQuery,
  useGetItemsQuery,
  useGetLocationsQuery,
  useInventoryLogCountByItemQuery,
  useItemStocksForItemQuery,
  usePantryDataQuery,
  useRemoveItemFromLocationMutation,
  useUpdateItemMutation,
  useUpsertItemStockMutation,
} from '@/generated/graphql'
import {
  type ItemNameMaps,
  itemNameMapVars,
  type NameMapKey,
  withoutNameMaps,
} from '@/lib/catalogNameInput'
import { deserializeItem, deserializeItemStock } from '@/lib/deserialization'
import {
  joinItemStock,
  pickStockFields,
  STOCK_FIELD_KEYS,
} from '@/lib/itemStock'
import { linksVar } from '@/lib/linkInput'
import { getCurrentQuantity } from '@/lib/quantityUtils'
import { mergeTreeStock, type TreePantryItem } from '@/lib/treeStock'
import type { Item, ItemStock, PantryItem, StockFields } from '@/types'
import { toNamePairs } from '@/types'
import { useActiveLocation } from './useActiveLocation'
import {
  useCloudLocationId,
  useRequiredCloudLocationId,
} from './useCloudLocationId'
import { useCloudLocationKnown } from './useCloudLocationKnown'
import { useDataMode } from './useDataMode'
import { useSubLocationView } from './useSubLocationView'

// In local mode, item create/update accept the global Item fields plus stock
// fields (split into the active-location ItemStock by the operations layer).
//
// `consumeAmount` is optional here even though it is required on an `Item`,
// mirroring the operations layer's own `CreateItemInput`: no interactive create
// path supplies it, so the single default (0, in both `db/operations.ts` and the
// cloud `createItem` resolver) decides it. GraphQL's `CreateItemInput` already
// has it optional, so the cloud branch needs no change.
type ItemMutationInput = Omit<
  Item,
  'id' | 'createdAt' | 'updatedAt' | 'consumeAmount'
> &
  Partial<Pick<Item, 'consumeAmount'>> &
  Partial<StockFields>

// Map frontend Item (without id/timestamps) to the GraphQL `CreateItemInput`.
//
// `CreateItemInput` is CONFIGURATION ONLY since cloud locations PR 5 dropped
// the five per-location state fields from it. The new item's opening stock goes
// to `upsertItemStock` instead — see `toCreateStockInput` below.
//
// EVERY KEY IS WRITTEN OUT BY NAME. That is the guard, not a style choice, and
// it is the same guard `toItemInput` in `lib/importData.ts` carries. Measured
// 2026-10-05, in this order:
//
//   | form                                  | an undeclared key is |
//   |---------------------------------------|----------------------|
//   | `{ ...rest }`                         | NOT caught           |
//   | `const { x, ...rest } = input; rest`  | NOT caught           |
//   | `{ a: input.a, b: input.b }`          | caught, TS2353       |
//   | `{ ...rest, b: input.b }`             | caught on `b` only   |
//
// tsc excess-property-checks only the keys the literal WRITES; anything that
// arrives through a spread is exempt. So a return-type annotation alone does
// not protect this function — the explicit key list does. **Never reintroduce
// a spread of the input here.**
//
// Nothing else in the repo would catch the mistake: every web test mocks the
// Apollo client rather than validating against the schema, and nothing
// type-checks `e2e/` (issue #322). The previous version of this function sent
// `dueDate: null` plus the four quantities through `...rest` behind an
// `as CreateItemInput` cast, so **every cloud create failed GraphQL
// validation** and the app could not add an item at all. It cost 23 cloud E2E
// tests and no other check in the gate saw it.
//
// `links` (the old `wikidataUrl`) and `description` (the old `note`) are absent on purpose, and the reason changed on
// 2026-10-08 (issue #335). Until then the cloud `Item` type declared neither.
// It now declares both, on `Item`, `CreateItemInput` and `UpdateItemInput`, so
// the old reason is gone. The remaining reason is narrower: NO CREATE CALL
// SITE SUPPLIES EITHER FIELD. All seven go through `useCreateItem`
// (`NewItemDialog`, `ShelfDetailView`, `shopping/$vendorId`, and the four
// settings item pickers) and none of them passes a note or a URL — both are
// only ever typed on the Info tab of an item that already exists, which is the
// `updateItem` path. Add either key here the moment a create form grows the
// field, or it will be dropped with no error.
//
// The literal is checked against `CreateItemInputShape`, not against
// `CreateItemInput` itself, for the reason `ItemInputShape` records in
// `lib/importData.ts`: `exactOptionalPropertyTypes` is on, and codegen types an
// optional input field as `T | null` with no `| undefined`, so the plain type
// rejects the `undefined`s this mapper emits for an absent optional. The mapped
// type keeps the KEY SET exact — the half that catches an extra field — and
// allows `undefined` as a value. An `undefined` never reaches the wire: Apollo
// serialises variables as JSON, and `JSON.stringify` drops undefined-valued
// keys. (A `null` does NOT get dropped, which is precisely why the old
// `dueDate: null` was fatal.)
type CreateItemInputShape = {
  [K in keyof CreateItemInput]: CreateItemInput[K] | undefined
}

function toCreateItemInput(input: ItemMutationInput): CreateItemInput {
  // TWO STEPS, and the order is the whole guard. The literal is checked
  // against `CreateItemInputShape` on its way into an annotated `const`, which
  // is where excess-property checking happens; only then is the already-checked
  // value widened. Writing `return { … } as CreateItemInput` instead puts the
  // assertion ON the literal, and an assertion SUPPRESSES the check — that is
  // exactly how the old version compiled while sending five undeclared fields.
  // Catalog names (plan task W.4). A create input is built by its caller for
  // a NEW row, so a map in it is a map the caller chose: it is sent as pairs,
  // and the server then writes `mirrorName(map)` as the mirror. The web's
  // create paths send a map (catalog names PR 5); `name` alone is only for
  // old bundles, imports and tests. The three keys stay written out below,
  // so the excess-property check still covers them.
  const maps = itemNameMapVars({
    names: input.names,
    packageUnitNames: input.packageUnitNames,
    measurementUnitNames: input.measurementUnitNames,
  })
  const shape: CreateItemInputShape = {
    name: input.name,
    names: maps.names,
    packageUnitNames: maps.packageUnitNames,
    measurementUnitNames: maps.measurementUnitNames,
    tagIds: input.tagIds,
    vendorIds: input.vendorIds,
    targetUnit: input.targetUnit,
    consumeAmount: input.consumeAmount,
    packageUnit: input.packageUnit,
    measurementUnit: input.measurementUnit,
    amountPerPackage: input.amountPerPackage,
    estimatedDueDays: input.estimatedDueDays,
    expirationThreshold: input.expirationThreshold,
    expirationMode: input.expirationMode,
    // Add Item sends it since the template fill form (design T15). A create
    // that leaves it out sends `undefined`, and the server writes its
    // default, `true`.
    consumable: input.consumable,
  }
  // Safe to widen: the `undefined`s this shape may carry never reach the wire
  // (Apollo serialises variables as JSON, which drops undefined-valued keys).
  // The cast exists only because `exactOptionalPropertyTypes` will not let a
  // `T | undefined` value fill codegen's `T | null` optional slot.
  return shape as CreateItemInput
}

// Map frontend Item partial to the GraphQL UpdateItemInput shape.
// Strips non-updatable fields and converts dueDate from Date to ISO string.
//
// Semantics:
//   - Field absent from `updates` → omitted from output → server leaves it alone
//   - Field present with undefined/null value → sent as null → server clears it
//
// This means partial updates (quantity buttons, tag assignment, etc.) safely
// omit expiration and measurement fields, leaving them untouched in the database.
// The full ItemForm explicitly sets these fields (to a value or undefined) so
// it still controls their DB state.
//
// Catalog names (plan task W.4). The three maps are sent ONLY from
// `newNames`, the maps the caller passes on purpose. A map inside `updates`
// is always dropped (`withoutNameMaps`): `updates` may be built from a stored
// row, and a stored map sent with a `name` edit makes the server write the EN
// mirror (`mirrorName`) instead of the name that was typed. See
// `lib/catalogNameInput.ts`. Until catalog names PR 5 no caller passes
// `newNames`, so every save sends `name`, `packageUnit` and
// `measurementUnit` only, as before.
export function toUpdateItemInput(
  updates: ItemUpdates,
  newNames?: ItemNameMaps,
): UpdateItemInput {
  const {
    id: _id,
    createdAt: _c,
    updatedAt: _u,
    dueDate,
    // Never sent: the old name of `description`. The server dropped it in
    // notes PR 8, so a `note` key would fail GraphQL validation.
    note: _note,
    // Never sent since catalog templates plan PR L2: the web sends `links`,
    // and the server writes the `wikidataUrl` mirror from it. Plan PR L3
    // removed the input field, so a request that sent it would fail.
    wikidataUrl: _wikidataUrl,
    // Sent through `linksVar` below, rebuilt as `{ url, kind? }`
    links: _links,
    ...rest
  } = withoutNameMaps(updates) as ItemUpdates & { note?: string }
  return {
    // Non-clearable fields (name, tagIds, quantities, etc.) pass through unchanged.
    // Guard assignments below MUST come after ...rest — they coerce optional fields that
    // rest may have written as undefined into explicit null, which the server reads as
    // an instruction to clear the field.
    ...rest,
    // The links (plan PR L2): sent only when the update names a list. An
    // empty list `[]` clears them; it is never `undefined`.
    ...linksVar(updates),
    // `description` needs a guard of its own, exactly like the six below.
    // `buildInfoUpdates` (routes/items/$id/index.tsx) sets the key to
    // `undefined` when the user empties the field, Apollo's JSON variables
    // DROP an undefined-valued key, and the server then reads the field as
    // absent and leaves the old value in place. Without this line a saved
    // description cannot be removed in cloud mode. Added with issue #335
    // (then for `note` and `wikidataUrl`).
    // The item description (notes plan PR 5, design D4): `description`, never
    // the old `note` (the server dropped it in notes PR 8).
    ...('description' in rest && { description: rest.description ?? null }),
    ...('packageUnit' in rest && { packageUnit: rest.packageUnit ?? null }),
    ...('measurementUnit' in rest && {
      measurementUnit: rest.measurementUnit ?? null,
    }),
    ...('amountPerPackage' in rest && {
      amountPerPackage: rest.amountPerPackage ?? null,
    }),
    ...('estimatedDueDays' in rest && {
      estimatedDueDays: rest.estimatedDueDays ?? null,
    }),
    ...('expirationThreshold' in rest && {
      expirationThreshold: rest.expirationThreshold ?? null,
    }),
    ...('expirationMode' in rest && {
      expirationMode: rest.expirationMode ?? null,
    }),
    ...('dueDate' in updates && {
      dueDate: dueDate instanceof Date ? dueDate.toISOString() : null,
    }),
    // Only the maps the caller passed; none from `updates` (see above)
    ...itemNameMapVars(newNames),
  }
}

// The per-location state fields, as the cloud `ItemStockInput` wants them.
//
// Cloud mode routes these to `upsertItemStock(itemId, locationId)` instead of
// leaving them inline on `updateItem`, so the write lands where PR 2's reads
// come from. Mirrors `pickStockFields`, with two deliberate differences:
//
//   - only keys PRESENT in `updates` are emitted. The server's `toData` merges
//     rather than replaces, so an absent key means "leave it alone"; zeroing
//     the four quantities the way `pickStockFields` does would turn a tag edit
//     into a stock wipe.
//   - `dueDate` is emitted whenever the KEY is present, even when the value is
//     undefined, because that is how the form clears an expiry. The server
//     tests `'dueDate' in input`, so a present-but-null value clears the date
//     and an absent key preserves it.
//   - `isActive` (the "Active here" switch) is emitted only when it is a
//     boolean. The server column is NOT NULL and reads `null` and a missing
//     key alike as "leave it", so there is no "clear" to send.
export function toStockInput(
  updates: Partial<Item> & Partial<StockFields>,
): ItemStockInput {
  const { dueDate } = updates
  return {
    ...('targetQuantity' in updates && {
      targetQuantity: updates.targetQuantity,
    }),
    ...('refillThreshold' in updates && {
      refillThreshold: updates.refillThreshold,
    }),
    ...('packedQuantity' in updates && {
      packedQuantity: updates.packedQuantity,
    }),
    ...('unpackedQuantity' in updates && {
      unpackedQuantity: updates.unpackedQuantity,
    }),
    ...('dueDate' in updates && {
      dueDate: dueDate instanceof Date ? dueDate.toISOString() : null,
    }),
    ...(typeof updates.isActive === 'boolean' && {
      isActive: updates.isActive,
    }),
  }
}

// The new item's opening stock row. Unlike `toStockInput` this fills the four
// quantities in whether or not the caller supplied them: a create has no
// existing row whose values an absent key could preserve, and `pickStockFields`
// already defaults them to `ZERO_STOCK` — the same values `db/operations.ts`'s
// `createItem` writes.
//
// `isActive` defaults to `true`: a new item is active, also with target 0
// ("no target"; owner answer Q2 of the 2026-11-26 design). It is sent
// explicitly, not left to the server's default, so the row says what it is.
// Exported for its tests only.
export function toCreateStockInput(input: ItemMutationInput): ItemStockInput {
  const fields = pickStockFields(input as unknown as Record<string, unknown>)
  return {
    targetQuantity: fields.targetQuantity,
    refillThreshold: fields.refillThreshold,
    packedQuantity: fields.packedQuantity,
    unpackedQuantity: fields.unpackedQuantity,
    isActive: fields.isActive ?? true,
    ...(fields.dueDate instanceof Date
      ? { dueDate: fields.dueDate.toISOString() }
      : {}),
  }
}

// Does this update touch per-location state at all? Used to skip the stock
// mutation entirely for a pure configuration edit (a rename, a tag change),
// which must not create an ItemStock row where none existed.
function touchesStock(updates: Partial<Item> & Partial<StockFields>): boolean {
  return STOCK_FIELD_KEYS.some((key) => key in updates)
}

// The same input with every stock key removed, so `updateItem` receives only
// the global Item's own fields.
//
// `UpdateItemInput` no longer DECLARES the five since cloud locations PR 5, so
// this is no longer about two writers for one value — it is about GraphQL
// validation. `toUpdateItemInput` maps a `PantryItem`, which still carries the
// five (joined from the active location's `ItemStock`), and sending an
// undeclared field fails the whole mutation. Stock goes to `upsertItemStock`,
// which names its location.
//
// **`STOCK_FIELD_KEYS` is the guard here, and a return-type annotation cannot
// be.** Measured 2026-10-05: tsc excess-property-checks only the keys an object
// literal WRITES, and this function builds its result by deleting keys off a
// `Record<string, unknown>`, so there is no literal left to check. Annotating
// the return type buys nothing here, so the type stays `UpdateItemInput` and
// the `as` below stays — unlike the one `toCreateItemInput` used to carry, this
// one hides nothing, because there is no literal for it to suppress a check on.
// A sixth per-location field added to `StockFields` and NOT added to
// `STOCK_FIELD_KEYS` used to leak through here silently. It no longer can:
// `STOCK_FIELD_KEYS` is an `as const satisfies` tuple with a type-level
// exhaustiveness check beside it, so `tsc` fails and names the missing key.
// That closes the *Known gaps* entry in
// `docs/features/locations/2026-10-04-cloud-locations-plan-pr5.md`.
//
// The deletion is a DENY-list on purpose, not an allow-list of
// `UpdateItemInput`'s own keys, and `links` and `description` are why.
// `ItemForm` submits both, so an allow-list that forgot them would drop them
// here with no error.
//
// Updated 2026-10-08 (issue #335). Until then the cloud `Item` type declared
// neither field, so a cloud user who typed a note got a FAILED SAVE — the
// client sent a key the schema did not know and GraphQL rejected the whole
// mutation. The deny-list was kept all the same, because a failed save is a
// visible error and a silently dropped note is not. Both fields now exist on
// the cloud `Item` type and on `UpdateItemInput`, and `UpdateItem`'s selection
// set reads them back, so the save succeeds. They must keep reaching the
// server: DO NOT start stripping them here.
function toConfigInput(
  updates: ItemUpdates,
  newNames?: ItemNameMaps,
): UpdateItemInput {
  const input = toUpdateItemInput(updates, newNames) as Record<string, unknown>
  for (const key of STOCK_FIELD_KEYS) delete input[key]
  return input as UpdateItemInput
}

// One `PantryData` result -> the pantry's PantryItem list.
//
// `PantryData` asks for the global catalog and the ACTIVE LOCATION's stock rows
// in a single operation, so the join below costs no extra round trip. The join
// itself is `joinItemStock` — the very same function the Dexie path calls, not
// a cloud copy of it (that is why it was moved to `lib/itemStock.ts`).
//
// Since cloud locations PR 5 the cloud `Item` carries NO stock state of its
// own, so the catalog row joins straight onto the location's stock row. Until
// PR 5 each row had to pass through `stripStockFields` first, or the item's own
// inline `dueDate` survived the join for an item with no row here —
// `ZERO_STOCK` carries no `dueDate` key to overwrite it with — and an item
// stocked nowhere near this location still rendered an expiry.
//
// `stockedOnly` selects the two consumers: the pantry's "stocked here" list
// (`useStockedItems`) keeps only items with a row in this location, while the
// full catalog (`useItems`) keeps every item and lets the ones with no row here
// come back with `stockId: undefined` and zeroed quantities — exactly the shape
// local mode produces, which is what lets `isStockedHere` work in both modes.
//
// On the total view `data.itemStocks` also holds the rows of the places below
// `locationId`. Only the rows of `locationId` itself are joined: an item has
// one row per place, and a sub-location's row must not replace the own one.
export function joinPantryData(
  data: PantryDataQuery | undefined,
  locationId: string,
  stockedOnly: boolean,
): PantryItem[] | undefined {
  if (!data) return undefined
  const stockByItemId = new Map<string, ItemStock>(
    ownRows(data.itemStocks, locationId).map((stock) => [
      stock.itemId,
      deserializeItemStock(stock as Record<string, unknown>),
    ]),
  )
  const items = stockedOnly
    ? data.items.filter((item) => stockByItemId.has(item.id))
    : data.items
  return items.map((item) =>
    joinItemStock(
      deserializeItem(item as Record<string, unknown>),
      stockByItemId.get(item.id),
      locationId,
    ),
  )
}

// The `PantryData` variables of the active location. ONE function for
// `useItems`, `useStockedItems` and the writes that read the pantry again, so
// they all ask for the same cache entry, and Apollo sends one request.
export function pantryVariables(
  locationId: string,
  totalView: boolean,
): PantryDataQueryVariables {
  return totalView ? { locationId, includeSubLocations: true } : { locationId }
}

function ownRows<T extends { locationId: string }>(
  rows: readonly T[],
  locationId: string,
): T[] {
  return rows.filter((row) => row.locationId === locationId)
}

// The whole item catalog, each entry joined with the active location's stock.
// Items not stocked here are PRESENT, with `stockId: undefined` — the search
// tail's third bucket ("exists globally, not stocked here") is built from that
// difference, so this list must not be filtered.
export function useItems() {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const { activeLocationId } = useActiveLocation()

  const local = useQuery({
    queryKey: ['items', { locationId: activeLocationId }],
    queryFn: () => getAllItems(activeLocationId),
    enabled: !isCloud,
  })

  const locationKnown = useCloudLocationKnown(activeLocationId, isCloud)
  // `cache-and-network`, NOT Apollo's default `cache-first`. The cloud Apollo
  // cache is persisted to IndexedDB and restored before React mounts
  // (`apollo/persistence.ts`, no TTL, no schema version). A complete
  // `PantryData` entry in that snapshot satisfies `cache-first` outright, so no
  // request is sent and the pantry shows whatever stock this device last saw —
  // the bug the user hit in the iOS home-screen PWA, where there is no reload
  // button to ask with. See
  // `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.
  //
  // `useStockedItems` below asks for the SAME document with the SAME variables
  // and also carries this policy. That costs ONE request, not two: Apollo
  // deduplicates in-flight identical operations (`queryDeduplication`, on by
  // default). Measured — `useItems.cloud.test.tsx` counts the requests the mock
  // link served in "the catalog and the pantry list together cost ONE request"
  // and in the warm-cache test beside it. One exception: if a mutation answers
  // while that shared request waits, the request is sent again, up to
  // `MAX_QUERY_ATTEMPTS` sends in total (`apollo/staleReadRetryLink.ts`).
  //
  // NO `errorPolicy` here, on purpose. Measured on Apollo Client 4.1.6: under
  // the default `'none'` a failed network leg leaves the cached result in
  // `data`, while `errorPolicy: 'all'` moves it to `previousData` and leaves
  // `data` undefined — which would empty the pantry for an offline user whose
  // cache is fine. Pinned RED by a test in `useLocations.test.tsx`.
  //
  // On the total view (sub-locations plan PR W2) the variables are the SAME
  // as `useStockedItems`' (`includeSubLocations: true`), so the two hooks
  // still cost one request, not two. The answer then holds the rows of every
  // place in the tree; `joinPantryData` keeps only the active location's own
  // rows, so this catalog is joined exactly as on the own view.
  const { totalView } = useSubLocationView()
  const cloud = usePantryDataQuery({
    variables: pantryVariables(activeLocationId, totalView),
    skip: !isCloud || !locationKnown,
    fetchPolicy: 'cache-and-network',
  })

  const cloudData = useMemo(
    () => joinPantryData(cloud.data, activeLocationId, false),
    [cloud.data, activeLocationId],
  )

  // A household with NO location (real since households H5 task F.7). The
  // catalog does not depend on a location; only the stock join does, and
  // `PantryData` needs a `locationId: ID!`. So with no location `PantryData`
  // stays skipped, and the catalog comes from `GetItems` with no stock: every
  // item zeroed, `stockId` undefined, the same as an item not stocked here.
  // Before the review of F.7 this hook stayed `isLoading` with no data, so the
  // four Settings Items tabs showed "no items" and offered Create for an item
  // that already exists.
  //
  // "No location" means the list has LOADED and is empty. While `GetLocations`
  // loads, `data` is undefined and this stays false. `cache-first`, like
  // `useCloudLocationKnown`: it shares `useLocations()`'s cache entry and costs
  // no request of its own.
  const { data: locationList } = useGetLocationsQuery({ skip: !isCloud })
  const noLocations = isCloud && locationList?.locations.length === 0
  const catalog = useGetItemsQuery({
    skip: !noLocations,
    fetchPolicy: 'cache-and-network',
  })
  const catalogData = useMemo(
    () =>
      catalog.data?.items.map((item) =>
        joinItemStock(
          deserializeItem(item as Record<string, unknown>),
          undefined,
          activeLocationId,
        ),
      ),
    [catalog.data, activeLocationId],
  )

  if (noLocations) {
    // The same pair of rules as the branch below: "nothing to show yet" and
    // "an error only when there is nothing to show".
    return {
      data: catalogData,
      isLoading: catalog.loading && !catalog.data,
      isFetching: catalog.networkStatus < 7,
      isError: !!catalog.error && !catalog.data,
      refetch: catalog.refetch,
    }
  }

  if (isCloud) {
    return {
      data: cloudData,
      // `isLoading` means "there is nothing to show yet", NOT "a request is
      // in flight". With `cache-and-network` Apollo keeps `loading: true` for
      // the whole network leg even while it already hands back the restored
      // snapshot, and ten components return a spinner from `if (isLoading)`
      // (e.g. `PantryListView.tsx:239`). Without `&& !cloud.data` every one of
      // them would hide readable data behind a spinner on every mount until
      // the server answers. `isFetching` below is the field that means "a
      // request is in flight".
      //
      // Still loading while the location is being resolved — a skipped query
      // reports `loading: false`, and reporting "loaded, no items" there would
      // flash an empty pantry on every cloud page load.
      isLoading: (cloud.loading && !cloud.data) || !locationKnown,
      isFetching: !locationKnown || cloud.networkStatus < 7, // 7 = NetworkStatus.ready
      // Report an error only when there is nothing to show. With
      // `cache-and-network` the network leg runs on every mount and fails
      // offline; calling that an error would put an error state in front of a
      // pantry the user can read.
      isError: !!cloud.error && !cloud.data,
      refetch: cloud.refetch,
    }
  }

  return {
    data: local.data,
    isLoading: local.isPending ?? false,
    isFetching: local.isFetching,
    isError: local.isError,
    refetch: local.refetch,
  }
}

// Items stocked in the active location (have an ItemStock row there), joined
// with that location's stock. This is the pantry's data source — items not
// stocked in the active location are absent. Switching the active location
// re-scopes the result: it is part of the query key in local mode, and a query
// VARIABLE in cloud mode.
//
// Cloud mode derives this from the SAME `PantryData` result `useItems` reads,
// filtered to the items that have a row in `itemStocks`. It deliberately issues
// no second request — Apollo serves both hooks from the one result.
export function useStockedItems() {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const { activeLocationId } = useActiveLocation()
  // The total view (sub-locations plan PR W2, design 4.3 and 4.4): with
  // "Include sub-locations" on a location that has sub-locations, the list
  // holds one line per item stocked ANYWHERE in the tree (`mergeTreeStock`).
  // Otherwise everything below is exactly the own view.
  const view = useSubLocationView()
  const { totalView, placeIds, labelOf, includeSubLocationWarnings } = view

  const local = useQuery({
    queryKey: ['items', 'stocked', { locationId: activeLocationId }],
    queryFn: () => getStockedItems(activeLocationId),
    enabled: !isCloud && !totalView,
  })
  // The tree's rows. Under `['items']`, so every stock write's
  // `invalidateQueries({ queryKey: ['items'] })` reads it again.
  const localTree = useQuery({
    queryKey: ['items', 'stocked', { locationId: activeLocationId, placeIds }],
    queryFn: () => getTreeStockRows(placeIds),
    enabled: !isCloud && totalView,
  })

  const locationKnown = useCloudLocationKnown(activeLocationId, isCloud)
  // Same policy and same reason as `useItems` above, including why the two
  // together still cost one request, also on the total view.
  const cloud = usePantryDataQuery({
    variables: pantryVariables(activeLocationId, totalView),
    skip: !isCloud || !locationKnown,
    fetchPolicy: 'cache-and-network',
  })

  const cloudData = useMemo(() => {
    if (!totalView) return joinPantryData(cloud.data, activeLocationId, true)
    if (!cloud.data) return undefined
    return mergeTreeStock({
      items: cloud.data.items.map((item) =>
        deserializeItem(item as Record<string, unknown>),
      ),
      stocks: cloud.data.itemStocks.map((stock) =>
        deserializeItemStock(stock as Record<string, unknown>),
      ),
      activeLocationId,
      placeOrder: placeIds,
      labelOf,
      includeWarnings: includeSubLocationWarnings,
    })
  }, [
    cloud.data,
    activeLocationId,
    totalView,
    placeIds,
    labelOf,
    includeSubLocationWarnings,
  ])

  const localTreeData = useMemo(
    () =>
      localTree.data
        ? mergeTreeStock({
            ...localTree.data,
            activeLocationId,
            placeOrder: placeIds,
            labelOf,
            includeWarnings: includeSubLocationWarnings,
          })
        : undefined,
    [
      localTree.data,
      activeLocationId,
      placeIds,
      labelOf,
      includeSubLocationWarnings,
    ],
  )

  if (isCloud) {
    return {
      data: cloudData as TreePantryItem[] | undefined,
      // See `useItems` above — skipped is not loaded, and cached data is not
      // a spinner.
      isLoading: (cloud.loading && !cloud.data) || !locationKnown,
      isFetching: !locationKnown || cloud.networkStatus < 7, // 7 = NetworkStatus.ready
      // See `useItems` above — offline is not an error while the cache answers.
      isError: !!cloud.error && !cloud.data,
      refetch: cloud.refetch,
    }
  }

  if (totalView) {
    return {
      data: localTreeData,
      isLoading: localTree.isPending ?? false,
      isFetching: localTree.isFetching,
      isError: localTree.isError,
      refetch: localTree.refetch,
    }
  }

  return {
    data: local.data as TreePantryItem[] | undefined,
    isLoading: local.isPending ?? false,
    isFetching: local.isFetching,
    isError: local.isError,
    refetch: local.refetch,
  }
}

// The whole catalog as Shopping and Cooking see it (sub-locations plan PR
// W2b, design 4.4). On the own view it is exactly `useItems()`. On the total
// view, every item stocked ANYWHERE in the tree is its total line
// (`useStockedItems`, with `places`), so it counts as stocked; every other
// item is the catalog entry, not stocked.
//
// Cloud: `useItems` and `useStockedItems` ask for the same `PantryData`
// variables (`pantryVariables`), so this still costs ONE request
// (`useItems.cloud.test.tsx`).
export function useItemsInView() {
  const all = useItems()
  const stocked = useStockedItems()
  const { totalView } = useSubLocationView()
  const data = useMemo(() => {
    if (!totalView || !all.data) return all.data as TreePantryItem[] | undefined
    if (!stocked.data) return undefined
    const lineOf = new Map(stocked.data.map((line) => [line.id, line]))
    return all.data.map((item) => lineOf.get(item.id) ?? item) as
      | TreePantryItem[]
      | undefined
  }, [totalView, all.data, stocked.data])
  if (!totalView) return { ...all, data }
  return {
    ...all,
    data,
    isLoading: all.isLoading || stocked.isLoading,
    isFetching: all.isFetching || stocked.isFetching,
    isError: all.isError || stocked.isError,
    refetch: async () => {
      await Promise.all([all.refetch(), stocked.refetch()])
    },
  }
}

// One item, joined with the active location's stock.
//
// Cloud pairs `GetItem` with `ItemStocksForItem` rather than reusing
// `PantryData`, and the choice is between two costs. `PantryData` would be a
// cache hit when the user arrived from the pantry, but a cold deep link to
// /items/$id would pull the entire catalog to render one row. These two ask
// only for what the page shows, and `ItemStocksForItem` is the query the Stock
// tab's all-locations pager reads as well — so the pager shares this exact
// cache entry instead of adding a request of its own. Switching the active
// location then costs no request at all: every location's row is already here
// and the active one is picked out of the set.
export function useItem(id: string) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const { activeLocationId } = useActiveLocation()

  const local = useQuery({
    queryKey: ['items', id, { locationId: activeLocationId }],
    queryFn: () => getItem(id, activeLocationId),
    enabled: !!id && !isCloud,
  })

  // Both on `cache-and-network` — see `useItems` above for why the default
  // `cache-first` leaves a restored snapshot unrefreshed. `ItemStocksForItem`
  // is the same document and variables `useItemStocks` reads for the Stock
  // tab's pager, and Apollo's deduplication keeps the pair at one request.
  const cloud = useGetItemQuery({
    variables: { id },
    skip: !isCloud || !id,
    fetchPolicy: 'cache-and-network',
  })
  const cloudStocks = useItemStocksForItemQuery({
    variables: { itemId: id },
    skip: !isCloud || !id,
    fetchPolicy: 'cache-and-network',
  })

  const cloudData = useMemo(() => {
    const raw = cloud.data?.item
    if (!raw) return undefined
    const stock = cloudStocks.data?.itemStocksForItem.find(
      (row) => row.locationId === activeLocationId,
    )
    return joinItemStock(
      deserializeItem(raw as Record<string, unknown>),
      stock
        ? deserializeItemStock(stock as Record<string, unknown>)
        : undefined,
      activeLocationId,
    )
  }, [cloud.data, cloudStocks.data, activeLocationId])

  if (isCloud) {
    return {
      data: cloudData,
      // Each half reports loading only when its own cached answer is missing
      // — see `useItems` above.
      isLoading:
        (cloud.loading && !cloud.data) ||
        (cloudStocks.loading && !cloudStocks.data),
      // Each half reports an error only when its own cached answer is missing
      // — see `useItems` above.
      isError:
        (!!cloud.error && !cloud.data) ||
        (!!cloudStocks.error && !cloudStocks.data),
    }
  }

  return {
    data: local.data,
    isLoading: local.isLoading,
    isError: local.isError,
  }
}

export function useItemWithQuantity(id: string) {
  const { activeLocationId } = useActiveLocation()
  const itemQuery = useItem(id)
  const lastPurchaseQuery = useQuery({
    queryKey: ['items', id, 'lastPurchase', { locationId: activeLocationId }],
    queryFn: () => getLastPurchaseDate(id, activeLocationId),
    enabled: !!id,
  })

  return {
    item: itemQuery.data,
    quantity: itemQuery.data ? getCurrentQuantity(itemQuery.data) : 0,
    lastPurchaseDate: lastPurchaseQuery.data,
    isLoading: itemQuery.isLoading,
  }
}

/**
 * @param options.catalogOnly Create the item in the global catalog only,
 * without writing an `ItemStock` in the active location. Opt-in — omitting it
 * keeps the historic behaviour (stock the new item here), which is what the
 * pantry's Add flow needs. Only the Settings assignment tabs pass `true`.
 * Honoured in BOTH modes: cloud follows the create with an
 * `upsertItemStock` in the active location unless this is set.
 */
export function useCreateItem(options?: { catalogOnly?: boolean }) {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()
  const { activeLocationId } = useActiveLocation()
  const resolveCloudLocationId = useCloudLocationId()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()
  const catalogOnly = options?.catalogOnly ?? false

  const localMutation = useMutation({
    mutationFn: (input: ItemMutationInput) =>
      createItem(input, activeLocationId, { catalogOnly }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['items'] })
    },
  })

  const [cloudCreate, { loading: cloudCreateLoading }] = useCreateItemMutation({
    refetchQueries: [{ query: GetItemsDocument }],
  })

  // The second half of a cloud create: the new item's ItemStock in the active
  // location. `GetItems` alone would not refresh the pantry — `itemStocks` is
  // a different root field — so this one carries the stock-list refetches, the
  // same pair `useAddItemToLocation` uses.
  const [cloudStockNewItem, { loading: cloudStockLoading }] =
    useUpsertItemStockMutation({
      update: (cache) => evictStockLists(cache),
    })

  if (mode === 'cloud') {
    // Create, then stock — the same two steps `db/operations.ts`'s `createItem`
    // takes, in the same order, honouring the same `catalogOnly` opt-out.
    // `pickStockFields` (not `toStockInput`) because a brand-new row genuinely
    // starts at zero for anything the form did not supply; there is no existing
    // row whose values an absent key should preserve.
    const runCloudCreate = async (input: ItemMutationInput) => {
      const created = (
        await cloudCreate({ variables: { input: toCreateItemInput(input) } })
      ).data?.createItem
      if (!created) return undefined
      // No strip needed: since cloud locations PR 5 `createItem` returns
      // configuration only, so there are no inline state values that could
      // show through the join below.
      const item = deserializeItem(created as Record<string, unknown>)
      if (catalogOnly) return joinItemStock(item, undefined, activeLocationId)

      // Resolved at CALL time, not render time. On a fresh cloud session
      // `activeLocationId` is still the `'local'` sentinel until `GetLocations`
      // resolves, and stocking the brand-new item with it is refused by
      // `requireLocationRole` — the item lands in the catalog, stocked nowhere,
      // and the dialog hangs. See `useCloudLocationId`.
      const locationId = await resolveCloudLocationId()
      // A household with no location (households H5 task F.7): the item stays
      // in the catalog and is stocked nowhere. The `'local'` sentinel is never
      // sent. The pantry's Add dialog cannot get here (`NoLocationsGate`), but
      // a create from another page can.
      if (locationId === undefined) {
        return joinItemStock(item, undefined, activeLocationId)
      }

      const stockRow = (
        await cloudStockNewItem({
          variables: {
            itemId: created.id,
            locationId,
            input: toCreateStockInput(input),
          },
        })
      ).data?.upsertItemStock
      await refetchAfterWrite(stockListRefetches(locationId))
      // Joined, so callers reading `stockId` / the stock fields off the result
      // (NewItemDialog's `onSuccess`, and through it the recipe-items dialog)
      // see the row that was just written. Before cloud locations PR 5 the
      // join also had to beat the Item's own inline columns; the cloud `Item`
      // has none now, so the row is the only source.
      return joinItemStock(
        item,
        stockRow
          ? deserializeItemStock(stockRow as Record<string, unknown>)
          : undefined,
        locationId,
      )
    }

    return {
      mutate: (
        input: ItemMutationInput,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        runCloudCreate(input).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: runCloudCreate,
      isPending: cloudCreateLoading || cloudStockLoading || isRefetching,
    }
  }

  return localMutation
}

// What both cloud location mutations do about the cache, in one place.
//
// The mutation result is a normalized `ItemStock` entity, and that can never
// teach Apollo that the `itemStocks(locationId:)` / `itemStocksForItem(itemId:)`
// ROOT FIELDS gained or lost an entry — the same reasoning `useCreateLocation`
// records for `Query.locations`. So:
//
//   `update` evicts both root fields, covering the lists that are NOT mounted.
//   The Stock tab can stock an item while the pantry is off screen; without the
//   eviction the pantry's next mount would be served the pre-mutation list from
//   the cache under the default cache-first policy.
//
//   `refetchAfterWrite` (`apollo/refetchAfterWrite.ts`), awaited AFTER the
//   mutation, reads the lists again. `PantryData` is read by
//   `{ query, variables }` for the location just written, NOT by name, so it
//   is read from the network even when no pantry is mounted.
//   Name-based refetching was the first shape and it is wrong here in a way
//   that broke cloud E2E: Apollo refetches EVERY `PantryData` observer with
//   that name — including one that `skip` has parked on an unresolved
//   `locationId` — so a refetch the app deliberately declined to make is made
//   anyway and comes back `FORBIDDEN`. (Under the old `awaitRefetchQueries`
//   that failure REJECTED the mutation that had already succeeded, and the
//   dialog hung on a write that landed.) Targeting the written location is
//   also simply more correct: another location's list is unaffected by this
//   write, and anything unmounted is already covered by the eviction above.
//
//   `ItemStocksForItem` stays a NAME: its only variable is an item id, which is
//   always valid, and the pager may be mounted for an item this call does not
//   know. `useCheckout` refetches `'VendorCart'` the same way.
//
//   The read is AWAITED so `mutateAsync` resolves only once the lists have
//   landed — the search tail's bucket-3 row re-enables in a `finally` after
//   that await, and the local branches return their invalidations from
//   `onSuccess` for exactly the same reason. A FAILED read does not reject
//   the call: the write worked. That is why this is not the mutation's own
//   `refetchQueries` with `awaitRefetchQueries: true`, which rejects the
//   mutation when one read fails (docs/global/bugs/
//   2026-11-18-bug-failed-refetch-rejects-saved-write.md).
//
// `GetItems` is deliberately absent: an item's own row is untouched by stocking
// it somewhere. `PantryData` does have to be listed even though it shares
// `ROOT_QUERY.items` with `GetItems`, because `itemStocks` is a different root
// field that a `GetItems` refetch never reaches.
//
// Exported for `useConsumeRecipes` (`useRecipes.ts`): a cook changes stock at
// one location the same way, and its mutation returns no `ItemStock` either
// (issue #404).
//
// `pantry` replaces the own-view variables when the list on screen is another
// one: the total view of the active location (`useUpdateItem`'s `pantry`).
export function stockListRefetches(
  locationId: string,
  pantry?: PantryDataQueryVariables,
): RefetchAfterWrite[] {
  return [
    { query: PantryDataDocument, variables: pantry ?? { locationId } },
    'ItemStocksForItem',
  ]
}

const CLOUD_ADD_RETURNED_NO_STOCK =
  'addItemToLocation resolved without an ItemStock — the item was not stocked.'

// Exported for `useApplyShelfFilterPicks`: "Mark as not consumable" from a
// shelf converts stock rows the same way a unit switch does.
export function evictStockLists(cache: ApolloCache) {
  cache.evict({ id: 'ROOT_QUERY', fieldName: 'itemStocks' })
  cache.evict({ id: 'ROOT_QUERY', fieldName: 'itemStocksForItem' })
  cache.gc()
}

// The extra fields `removeItemFromLocation` invalidates in CLOUD mode. Since
// PR 3c that resolver also deletes the item's inventory logs at the location
// and its entries in the location's carts, so every cached field that counted
// or listed those rows now holds a number that is too high. The local branch
// does the same through `queryClient.invalidateQueries`.
export function evictRemoveCascade(cache: ApolloCache) {
  for (const fieldName of [
    'inventoryLogCountByItem',
    'cartItemCountByItem',
    'itemLogs',
    'inventoryLogs',
    'lastPurchaseDates',
    'cartItems',
    'allCartItems',
  ]) {
    cache.evict({ id: 'ROOT_QUERY', fieldName })
  }
  cache.gc()
}

type AddToLocationVars = {
  itemId: string
  // The Stock-tab pager adds to the location on the page being viewed, which
  // is not necessarily the active one; defaults to the active location.
  locationId?: string
}

// Stock an existing global item in a location via copy-on-add (inherits all
// stock fields except packed/unpacked -> 0). No-op if the item is already
// stocked there. Both modes: local writes the ItemStock row through Dexie,
// cloud sends `addItemToLocation`, whose resolver performs the same
// copy-on-add server-side.
export function useAddItemToLocation() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()
  const { activeLocationId } = useActiveLocation()
  const resolveCloudLocationId = useRequiredCloudLocationId()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()

  const localMutation = useMutation({
    mutationFn: ({ itemId, locationId }: AddToLocationVars) =>
      addItemToLocation(itemId, locationId ?? activeLocationId),
    // RETURNED, not fire-and-forget, for the same reason as `useUpdateItem`
    // below: `mutateAsync` awaits what `onSuccess` returns, and the search
    // tail's bucket-3 "Add to <location>" action re-enables every row in a
    // `finally` after that await (`useItemSearchTailWiring`). Without this the
    // row re-enables while the just-stocked item is still absent from the
    // refetched lists, so it has not yet been promoted out of bucket 3.
    // `['items']` covers every `['items', …]` key by PREFIX; `['itemStocks']`
    // is a separate family.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['items'] }),
        queryClient.invalidateQueries({ queryKey: ['itemStocks'] }),
      ]),
  })

  const [cloudAdd, { loading: cloudAddLoading }] = useAddItemToLocationMutation(
    { update: (cache) => evictStockLists(cache) },
  )

  if (mode === 'cloud') {
    // `sourceLocationId` is left out, so the resolver copies from the item's
    // most recently updated row. The two modes' defaults are NOT identical:
    // local's parameter defaults to `DEFAULT_LOCATION_ID` and only falls back
    // to the most-recent row when the item is not stocked there. No call site
    // passes one in either mode, and nothing today depends on which row is
    // copied — the difference is recorded rather than papered over.
    //
    // The Stock-tab pager passes the location of the page being viewed as
    // `locationId`, exactly as in local mode.
    // `resolveCloudLocationId` rather than `?? activeLocationId`: the active id
    // is still the `'local'` sentinel until `GetLocations` resolves on a fresh
    // cloud session, and the resolver refuses it. See `useCloudLocationId`.
    const runCloudAdd = async ({ itemId, locationId }: AddToLocationVars) => {
      const target = await resolveCloudLocationId(locationId)
      const result = await cloudAdd({
        variables: { itemId, locationId: target },
      })
      await refetchAfterWrite(stockListRefetches(target))
      return result
    }

    return {
      mutate: (
        vars: AddToLocationVars,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        runCloudAdd(vars).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      // Returns a deserialized `ItemStock`, the same type the local branch
      // resolves to — `NewItemDialog` reads the freshly copied row's fields off
      // it rather than off the stale pre-add item, and a union of "Dexie row |
      // wire row | undefined" would not let it. A resolved mutation with no row
      // is a broken response, not an empty result, so it throws.
      mutateAsync: (vars: AddToLocationVars) =>
        runCloudAdd(vars).then((r) => {
          const row = r.data?.addItemToLocation
          if (!row) throw new Error(CLOUD_ADD_RETURNED_NO_STOCK)
          return deserializeItemStock(row as Record<string, unknown>)
        }),
      isPending: cloudAddLoading || isRefetching,
    }
  }

  return localMutation
}

type RemoveFromLocationVars = {
  itemId: string
  // The Stock-tab pager removes from the location on the page being viewed,
  // which is not necessarily the active one; defaults to the active location.
  locationId?: string
}

// Un-stock an item from a location. The global Item survives, so the item stays
// in the Add combobox catalog and can be re-added.
//
// The LOCAL branch also cascades that location's inventory logs and cart
// entries (see `removeItemFromLocation`), so it invalidates every query family
// the cascade touches and removing from the ACTIVE location leaves the UI
// consistent without a reload: `['items']` (the pantry `getStockedItems` list,
// single-item reads and the item's logs, which are keyed
// `['items', id, 'logs', ...]`), `['itemStocks']`, `['cart']` (the deleted cart
// entries) and `['sort']` (expiry/purchase dates derived from the deleted logs).
//
// The CLOUD branch has no cascade to mirror yet: `removeItemFromLocation`'s
// resolver deletes the stock row only, because cloud carts and inventory logs
// gain a `locationId` in PR 3. When they do, their queries belong in the
// refetch list next to the two stock lists.
export function useRemoveItemFromLocation() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()
  const { activeLocationId } = useActiveLocation()
  const resolveCloudLocationId = useRequiredCloudLocationId()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()

  const localMutation = useMutation({
    mutationFn: ({ itemId, locationId }: RemoveFromLocationVars) =>
      removeItemFromLocation(itemId, locationId ?? activeLocationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['items'] })
      queryClient.invalidateQueries({ queryKey: ['itemStocks'] })
      queryClient.invalidateQueries({ queryKey: ['cart'] })
      queryClient.invalidateQueries({ queryKey: ['sort'] })
      // The two per-item counts the cascade changes. No UI consumer today, but
      // Task 2's confirmation dialog is specified to name what gets deleted.
      queryClient.invalidateQueries({ queryKey: ['inventoryLogs'] })
      queryClient.invalidateQueries({ queryKey: ['cartItems'] })
    },
  })

  const [cloudRemove, { loading: cloudRemoveLoading }] =
    useRemoveItemFromLocationMutation({
      update: (cache) => {
        evictStockLists(cache)
        evictRemoveCascade(cache)
      },
    })

  if (mode === 'cloud') {
    // See `useCloudLocationId` — the active id can still be the `'local'`
    // sentinel on a fresh cloud session.
    const runCloudRemove = async ({
      itemId,
      locationId,
    }: RemoveFromLocationVars) => {
      const target = await resolveCloudLocationId(locationId)
      const result = await cloudRemove({
        variables: { itemId, locationId: target },
      })
      await refetchAfterWrite(stockListRefetches(target))
      return result
    }

    return {
      mutate: (
        vars: RemoveFromLocationVars,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        runCloudRemove(vars).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      // Resolves to void, like the local branch: the resolver's `Boolean!` is
      // always `true` (it throws on failure), so returning it would invite a
      // caller to test a flag that can never be false.
      mutateAsync: async (vars: RemoveFromLocationVars) => {
        await runCloudRemove(vars)
      },
      isPending: cloudRemoveLoading || isRefetching,
    }
  }

  return localMutation
}

// An item update without the three name maps. A map in a spread still
// passes `tsc` (only the keys a literal writes are checked), so the hooks
// also drop the maps at run time (`withoutNameMaps`).
export type ItemUpdates = Omit<Partial<Item>, NameMapKey> & Partial<StockFields>

type ItemUpdateVars = {
  id: string
  updates: ItemUpdates
  // New name maps the caller chose on purpose (catalog names, plan task W.4).
  // The ONLY way a map reaches the writer, in both modes. Leave it out to
  // save with `name` / `packageUnit` / `measurementUnit` only: the stored
  // maps then keep their other language, and the mirror is the value sent.
  newNames?: ItemNameMaps
  // Which location's ItemStock the stock fields are written to, in BOTH modes.
  // The Stock-tab pager saves to the location on the page being viewed;
  // everything else omits it and writes to the active location.
  locationId?: string
  // Cloud only: the `PantryData` variables to read again after a stock write,
  // when the pantry on screen is not the own view of `locationId`. The total
  // view (sub-locations plan PR W2) passes `pantryVariables(active, true)`, so
  // the save reads the ONE list on screen, not a list nobody shows.
  pantry?: PantryDataQueryVariables
}

export function useUpdateItem() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()
  const { activeLocationId } = useActiveLocation()
  const resolveCloudLocationId = useRequiredCloudLocationId()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()

  const localMutation = useMutation({
    mutationFn: ({ id, updates, locationId, newNames }: ItemUpdateVars) =>
      updateItem(
        id,
        { ...withoutNameMaps(updates), ...newNames },
        locationId ?? activeLocationId,
      ),
    // RETURNED, not fire-and-forget: `mutateAsync` awaits what `onSuccess`
    // returns, so returning the invalidations makes the caller's `await`
    // resolve only once both refetches have landed. The search tail's group
    // action re-enables every row in a `finally` after that await
    // (`useItemSearchTailWiring`) while appending to an `item.vendorIds` array
    // captured from the render closure — re-enabling against a stale array
    // drops one of two quick presses.
    //
    // Two keys, not the five this replaced: invalidation matches by PREFIX,
    // so `['items']` already covers `['items', id]`, the two count keys, and
    // BOTH item list queries — `useItems` (`['items', {locationId}]`) and
    // `useStockedItems` (`['items', 'stocked', {locationId}]`).
    // `['itemStocks']` is a separate family and must be awaited alongside:
    // stock fields are written to an ItemStock row, which the raw-stock
    // reader `useItemStocks`, behind the Stock pager, reads back. (It named
    // `useItemStock` too until that hook was deleted on 2026-10-07 — it had no
    // caller; see hooks/useItemStocks.ts.)
    //
    // `['sort']` too, since 2026-11-26: a save that raises the amount writes a
    // stock count row, and that row now moves the last purchase date
    // (`getLastPurchaseDate`), so the expiry and the Purchased sort read it
    // again (`useItemSortData`).
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['items'] }),
        queryClient.invalidateQueries({ queryKey: ['itemStocks'] }),
        queryClient.invalidateQueries({ queryKey: ['sort'] }),
      ]),
  })

  const [cloudUpdate, { loading: cloudUpdateLoading }] = useUpdateItemMutation({
    refetchQueries: [{ query: GetItemsDocument }],
  })

  // The stock half of a cloud update. Separate from `cloudUpdate` because the
  // two touch different root fields: `updateItem` changes `ROOT_QUERY.items`,
  // which `GetItems` and `PantryData` share, while `upsertItemStock` changes
  // `itemStocks` / `itemStocksForItem`, which a `GetItems` refetch never
  // reaches. Same cache handling as `useAddItemToLocation` — see the
  // stockListRefetches comment for why an eviction AND a targeted refetch.
  const [cloudUpsertStock, { loading: cloudStockLoading }] =
    useUpsertItemStockMutation({
      update: (cache) => evictStockLists(cache),
    })

  if (mode === 'cloud') {
    // Cloud mode splits the input the way local mode's `updateItem` does:
    // configuration fields go to the global Item, the five state fields go to
    // ONE location's ItemStock — `locationId` when the Stock-tab pager passes
    // one, the active location otherwise.
    //
    // Absent fields are omitted (server leaves them alone); fields present with
    // undefined/null are sent as null (server clears them).
    const runCloudUpdate = async ({
      id,
      updates,
      locationId,
      newNames,
      pantry,
    }: ItemUpdateVars) => {
      const config = toConfigInput(updates, newNames)
      // Resolved at CALL time — see `useCloudLocationId`. And BEFORE the
      // configuration write: in a household with no location it throws
      // `NoCloudLocationError`, and then nothing at all has been sent.
      const target = touchesStock(updates)
        ? await resolveCloudLocationId(locationId)
        : undefined
      // A pure stock edit (the quantity buttons, the Stock tab) sends no
      // `updateItem` at all, and a pure configuration edit (a rename, a tag
      // change) creates no ItemStock row where none existed.
      const itemResult =
        Object.keys(config).length > 0
          ? await cloudUpdate({ variables: { id, input: config } })
          : undefined
      if (target !== undefined) {
        await cloudUpsertStock({
          variables: {
            itemId: id,
            locationId: target,
            input: toStockInput(updates),
          },
        })
        // `LastPurchaseDates` by NAME (only a mounted list asks), since
        // 2026-11-26: the server writes a stock count row when the amount
        // changed, and a row that raised it now moves the last purchase date.
        // The live `LOG` event never reaches the tab that made the change.
        await refetchAfterWrite([
          ...stockListRefetches(target, pantry),
          'LastPurchaseDates',
        ])
      }
      const updated = itemResult?.data?.updateItem
      // The names pairs as a map, the same shape a query hook gives. NOTE:
      // `UpdateItem` selects no `createdAt`, so the result's `createdAt` is
      // epoch (`deserializeItem`'s fallback), not the real date. No caller
      // reads it today; read `GetItem` if you need the dates.
      return updated
        ? deserializeItem(updated as Record<string, unknown>)
        : undefined
    }

    return {
      mutate: (
        vars: ItemUpdateVars,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        runCloudUpdate(vars).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: runCloudUpdate,
      isPending: cloudUpdateLoading || cloudStockLoading || isRefetching,
    }
  }

  return localMutation
}

// Commit a unit switch — the Item's configuration, every location's converted
// quantities, and every recipe amount expressed in the old unit — as ONE
// transaction. Doing it as 1 + N + M separate writes can leave the item on the
// new unit while some rows still hold old-unit numbers.
//
// DUAL-MODE SINCE PR 3c. Local goes through one Dexie transaction
// (`applyUnitSwitchBatch`); cloud sends one `applyUnitSwitch` mutation, which
// the server runs inside one `prisma.$transaction`. It has to be one mutation:
// Apollo has no client-side transaction to borrow, so three round trips that
// fail partway would leave the same mixed units this exists to prevent.
//
// Until PR 3c this hook THREW in cloud, because PR 1 shipped
// `itemStock.graphql` without the mutation the design (§2) requires.
/**
 * A unit switch. `newNames` holds the name and unit maps the caller passes
 * on purpose, the same field as `useUpdateItem`'s (since catalog names task
 * D.5: the item Info page saves its name and units through this path when
 * the tracked unit changes). A map inside `updates` is still dropped.
 */
export type UnitSwitchVars = UnitSwitchBatchInput & { newNames?: ItemNameMaps }

export function useApplyUnitSwitch() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()
  const { activeLocationId } = useActiveLocation()
  const resolveCloudLocationId = useCloudLocationId()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()

  const localMutation = useMutation({
    mutationFn: ({ newNames, ...input }: UnitSwitchVars) =>
      applyUnitSwitchBatch({
        ...input,
        // No name map from `updates` (see `toUpdateItemInput`); only the
        // maps the caller passed in `newNames`
        updates: { ...withoutNameMaps(input.updates), ...newNames },
        locationId: input.locationId ?? activeLocationId,
      }),
    // One pass over every family the transaction touched. Listed in full rather
    // than relying on prefix matching so a reader can see the coverage: missing
    // one shows up as a stale screen after a successful save, not as an error.
    onSuccess: (_, { itemId }) => {
      queryClient.invalidateQueries({ queryKey: ['items'] })
      queryClient.invalidateQueries({ queryKey: ['items', itemId] })
      queryClient.invalidateQueries({ queryKey: ['items', 'countByTag'] })
      queryClient.invalidateQueries({ queryKey: ['items', 'countByVendor'] })
      queryClient.invalidateQueries({ queryKey: ['itemStocks'] })
      queryClient.invalidateQueries({ queryKey: ['recipes'] })
      queryClient.invalidateQueries({ queryKey: ['recipes', 'itemCount'] })
    },
  })

  // Same cache handling as the other stock writers — an eviction of the two
  // stock list fields, plus the targeted refetches below. A unit switch changes
  // EVERY location's row, so the evicted `itemStocksForItem` is what makes the
  // Stock-tab pager re-read instead of showing old-unit numbers.
  const [cloudApply, { loading: cloudApplyLoading }] =
    useApplyUnitSwitchMutation({
      update: (cache) => evictStockLists(cache),
    })

  if (mode === 'cloud') {
    const runCloudSwitch = async ({ newNames, ...input }: UnitSwitchVars) => {
      // Resolved at CALL time — see `useCloudLocationId`. It is the PANTRY's
      // location, used only to name the `PantryData` refetch below; the
      // conversions carry their own location ids, which came from the loaded
      // stock rows.
      const pantryLocationId = await resolveCloudLocationId(input.locationId)
      const result = await cloudApply({
        variables: {
          input: {
            itemId: input.itemId,
            // Configuration only. The five per-location state keys are the
            // conversions' to write, and the server ignores them here anyway.
            updates: toConfigInput(input.updates, newNames),
            stockConversions: input.stockConversions.map((conversion) => ({
              locationId: conversion.locationId,
              quantities: toStockInput(conversion.quantities),
            })),
            recipeUpdates: input.recipeUpdates.map((update) => ({
              recipeId: update.recipeId,
              items: update.items.map((recipeItem) => ({
                itemId: recipeItem.itemId,
                defaultAmount: recipeItem.defaultAmount,
              })),
            })),
          },
        },
      })
      // The same three families local mode invalidates: the catalog, this
      // location's stock rows, and the recipes whose amounts were rewritten.
      // `{ query }` entries are read even when nothing is mounted.
      await refetchAfterWrite([
        { query: GetItemsDocument },
        { query: GetRecipesDocument },
        // No pantry to refetch in a household with no location.
        ...(pantryLocationId === undefined
          ? []
          : stockListRefetches(pantryLocationId)),
      ])
      const switched = result.data?.applyUnitSwitch
      // As for `updateItem`: `ApplyUnitSwitch` selects no `createdAt`, so the
      // result's `createdAt` is epoch, not the real date. No caller reads it.
      return switched
        ? deserializeItem(switched as Record<string, unknown>)
        : undefined
    }

    return {
      mutate: (
        input: UnitSwitchVars,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        runCloudSwitch(input).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: runCloudSwitch,
      isPending: cloudApplyLoading || isRefetching,
    }
  }

  return localMutation
}

// Bulk edit (design docs/features/items/2026-12-05-bulk-edit-items-design.md,
// sections 6 to 8): many items, one change, ONE transaction in both modes.
// Local goes through `bulkUpdateItemsBatch` (one Dexie transaction); cloud
// sends ONE `bulkUpdateItems` mutation (one `prisma.$transaction`).
//
// `locationId` is the location of `stock`. Left out, it is the ACTIVE
// location. It is sent only with `stock`: the server refuses one without the
// other.
//
// No new query, so `QUERIES_BY_KIND` (apollo/liveUpdates.ts) does not
// change: the server publishes `CATALOG` and `STOCK`, and the queries that
// read them are listed there already.

/**
 * The cloud input of a bulk edit. Every key is written out by name, the
 * same guard as `toCreateItemInput` above: a spread would let a key the
 * schema does not know through, and the whole request would fail
 * validation. Exported for its tests.
 */
export function toBulkUpdateItemsInput(
  input: BulkUpdateItemsBatchInput,
  stockLocationId: string | undefined,
): BulkUpdateItemsInput {
  const out: BulkUpdateItemsInput = { itemIds: [...input.itemIds] }
  const settings = input.settings
  if (settings) {
    const sent: BulkItemSettingsInput = {}
    if (settings.consumable !== undefined) {
      sent.consumable = settings.consumable
    }
    if (settings.consumeAmount !== undefined) {
      sent.consumeAmount = settings.consumeAmount
    }
    if (settings.packageUnitNames !== undefined) {
      // The whole map; `[]` clears the unit
      sent.packageUnitNames = toNamePairs(settings.packageUnitNames)
    }
    if (settings.expirationMode !== undefined) {
      sent.expirationMode = settings.expirationMode
    }
    // `null` clears these two, so the key decides, not the value
    if (settings.estimatedDueDays !== undefined) {
      sent.estimatedDueDays = settings.estimatedDueDays
    }
    if (settings.expirationThreshold !== undefined) {
      sent.expirationThreshold = settings.expirationThreshold
    }
    out.settings = sent
  }
  if (input.stock && stockLocationId !== undefined) {
    const stock: BulkItemStockInput = {}
    if (input.stock.targetQuantity !== undefined) {
      stock.targetQuantity = input.stock.targetQuantity
    }
    if (input.stock.refillThreshold !== undefined) {
      stock.refillThreshold = input.stock.refillThreshold
    }
    if (input.stock.isActive !== undefined) {
      stock.isActive = input.stock.isActive
    }
    // The amounts (bulk edit polish PR C). They need PR A's server: an older
    // schema does not know them and refuses the whole request.
    if (input.stock.packedQuantity !== undefined) {
      stock.packedQuantity = input.stock.packedQuantity
    }
    if (input.stock.unpackedQuantity !== undefined) {
      stock.unpackedQuantity = input.stock.unpackedQuantity
    }
    out.locationId = stockLocationId
    out.stock = stock
  }
  if (input.perItem) {
    out.perItem = input.perItem.map((row) => ({
      itemId: row.itemId,
      ...(row.targetUnit !== undefined && { targetUnit: row.targetUnit }),
      ...(row.consumeAmount !== undefined && {
        consumeAmount: row.consumeAmount,
      }),
    }))
  }
  if (input.stockConversions) {
    out.stockConversions = input.stockConversions.map((conversion) => ({
      itemId: conversion.itemId,
      locationId: conversion.locationId,
      quantities: toStockInput(conversion.quantities),
    }))
  }
  if (input.recipeUpdates) {
    out.recipeUpdates = input.recipeUpdates.map((update) => ({
      recipeId: update.recipeId,
      items: update.items.map((recipeItem) => ({
        itemId: recipeItem.itemId,
        defaultAmount: recipeItem.defaultAmount,
      })),
    }))
  }
  // Tags and vendors (issue #715): sent only when the list has an id, so a
  // household member's save never carries a catalog field
  if (input.addTagIds?.length) out.addTagIds = [...input.addTagIds]
  if (input.removeTagIds?.length) out.removeTagIds = [...input.removeTagIds]
  if (input.addVendorIds?.length) out.addVendorIds = [...input.addVendorIds]
  if (input.removeVendorIds?.length) {
    out.removeVendorIds = [...input.removeVendorIds]
  }
  return out
}

export function useBulkUpdateItems() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()
  const { activeLocationId } = useActiveLocation()
  const resolveCloudLocationId = useCloudLocationId()
  const resolveRequiredLocationId = useRequiredCloudLocationId()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()

  const localMutation = useMutation({
    mutationFn: (input: BulkUpdateItemsBatchInput) =>
      bulkUpdateItemsBatch({
        ...input,
        ...(input.stock && {
          locationId: input.locationId ?? activeLocationId,
        }),
      }),
    // Returned, so `mutateAsync` resolves only after the screens re-read:
    // the dialog ends Select mode then (design B19).
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['items'] }),
        queryClient.invalidateQueries({ queryKey: ['itemStocks'] }),
        queryClient.invalidateQueries({ queryKey: ['recipes'] }),
        queryClient.invalidateQueries({ queryKey: ['sort'] }),
      ]),
  })

  // Conversions may change EVERY location's row, so the two stock list
  // fields are evicted, as after a unit switch.
  const [cloudBulk, { loading: cloudLoading }] = useBulkUpdateItemsMutation({
    update: (cache) => evictStockLists(cache),
  })

  if (mode === 'cloud') {
    const runCloud = async (input: BulkUpdateItemsBatchInput) => {
      // Resolved at CALL time (see `useCloudLocationId`). With `stock` the
      // write needs a location; without it, only the refetch below does.
      const stockLocationId = input.stock
        ? await resolveRequiredLocationId(input.locationId)
        : undefined
      const pantryLocationId =
        stockLocationId ?? (await resolveCloudLocationId(input.locationId))
      const amountWrite =
        input.stock?.packedQuantity !== undefined ||
        input.stock?.unpackedQuantity !== undefined
      const tagWrite =
        (input.addTagIds?.length ?? 0) + (input.removeTagIds?.length ?? 0) > 0
      const vendorWrite =
        (input.addVendorIds?.length ?? 0) +
          (input.removeVendorIds?.length ?? 0) >
        0
      await cloudBulk({
        variables: { input: toBulkUpdateItemsInput(input, stockLocationId) },
      })
      // The catalog, the pantry's stock rows and the recipe amounts. A
      // failed read does not reject the write that worked.
      await refetchAfterWrite([
        { query: GetItemsDocument },
        { query: GetRecipesDocument },
        // Consumable off deletes recipe links, and this tab gets no CATALOG
        // event of its own (by name: only a mounted count is read again;
        // the same as `useApplyShelfFilterPicks`)
        'ItemCountByRecipe',
        ...(pantryLocationId === undefined
          ? []
          : stockListRefetches(pantryLocationId)),
        // An amount write makes the server write stock count rows (bulk
        // edit polish BP20). The live LOG event never reaches this tab, so
        // the log reads are read again here, by NAME: only a mounted one is
        // asked (the same as `useUpdateItem`'s `LastPurchaseDates`).
        ...(amountWrite
          ? ['ItemLogs', 'InventoryLogCountByItem', 'LastPurchaseDates']
          : []),
        // Tags and vendors (issue #715): the item counts of a tag's and a
        // vendor's page and of Settings › Tags. The CATALOG event never
        // reaches this tab, so they are read again here, by NAME.
        ...(tagWrite ? ['ItemCountByTag', 'ItemCountsByTag'] : []),
        ...(vendorWrite ? ['ItemCountByVendor'] : []),
      ])
    }
    return {
      mutateAsync: runCloud,
      isPending: cloudLoading || isRefetching,
    }
  }

  return {
    mutateAsync: async (input: BulkUpdateItemsBatchInput) => {
      await localMutation.mutateAsync(input)
    },
    isPending: localMutation.isPending,
  }
}

export function useDeleteItem() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: ({ id }: { id: string; vendorIds?: string[] }) =>
      deleteItem(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['items'] })
      queryClient.invalidateQueries({ queryKey: ['recipes'] }) // cascade invalidation
    },
  })

  const [cloudDelete, { loading: cloudDeleteLoading }] = useDeleteItemMutation()

  if (mode === 'cloud') {
    const buildRefetchQueries = (vendorIds?: string[], tagIds?: string[]) => [
      { query: GetItemsDocument },
      { query: GetRecipesDocument },
      ...(vendorIds ?? []).map((vendorId) => ({
        query: ItemCountByVendorDocument,
        variables: { vendorId },
      })),
      // ONE read for every tag count (Settings › Tags), not one
      // `ItemCountByTag` per tag of the item. A page that shows one tag's
      // count (the tag page) reads it again when it mounts.
      ...(tagIds && tagIds.length > 0
        ? [{ query: ItemCountsByTagDocument }]
        : []),
    ]

    return {
      mutate: (
        {
          id,
          vendorIds,
          tagIds,
        }: { id: string; vendorIds?: string[]; tagIds?: string[] },
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudDelete({
          variables: { id },
          refetchQueries: buildRefetchQueries(vendorIds, tagIds),
        }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: ({
        id,
        vendorIds,
        tagIds,
      }: {
        id: string
        vendorIds?: string[]
        tagIds?: string[]
      }) =>
        cloudDelete({
          variables: { id },
          refetchQueries: buildRefetchQueries(vendorIds, tagIds),
        }).then((r) => r.data?.deleteItem),
      isPending: cloudDeleteLoading,
    }
  }

  return localMutation
}

// Both counts accept an optional locationId that scopes them to the rows
// `removeItemFromLocation` would delete for that (item, location) pair — the
// Stock tab's remove confirmation names one location, so an item-global count
// would over-report. Omitting it keeps the item-global count. The location is
// part of the query key so the two scopes never share a cache entry; the
// remove mutation invalidates the whole `['inventoryLogs']` / `['cartItems']`
// families, so both re-resolve after a removal.
//
// BOTH MODES since PR 3c. They were Dexie-only while cloud's
// `removeItemFromLocation` deleted the stock row alone: there was no cloud
// cascade for the numbers to describe. Now there is, so the confirmation
// shows them in cloud too and each hook needs a cloud branch that reads the
// SAME rows the resolver deletes.
//
// The cloud log count REQUIRES a location — `inventoryLogCountByItem(locationId: ID!)`
// — so the cloud branch is skipped when the caller omits one, and `data` stays
// undefined rather than answering a different question. The only caller that
// omits it is the local item-global count. The cloud cart count takes an
// optional `locationId`: null means every location, which is the whole-account
// form the item list uses.
export function useInventoryLogCountByItem(
  itemId: string,
  locationId?: string,
) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  // A cloud READ must not be sent with an id this account does not have — see
  // `useCloudLocationKnown`. The Stock tab passes a location off the loaded
  // list, so this normally resolves true on the first render.
  const locationKnown = useCloudLocationKnown(locationId ?? '', isCloud)
  const { data: cloudData, loading: cloudLoading } =
    useInventoryLogCountByItemQuery({
      // `cache-and-network` — see `useItems` above. This count is shown in a
      // deletion confirmation, so a stale number would name rows that are not
      // there. Only the Stock tab's CURRENT page renders it, so it is one
      // request, not one per location.
      variables: { itemId, locationId: locationId ?? '' },
      skip: !isCloud || !itemId || !locationId || !locationKnown,
      fetchPolicy: 'cache-and-network',
    })

  const localQuery = useQuery({
    queryKey: ['inventoryLogs', 'countByItem', itemId, { locationId }],
    queryFn: () => getInventoryLogCountByItem(itemId, locationId),
    enabled: !isCloud && !!itemId,
  })

  if (isCloud) {
    return {
      data: cloudData?.inventoryLogCountByItem,
      // Skipped is not loaded, and cached data is not a spinner — see
      // `useItems`.
      isLoading: (cloudLoading && !cloudData) || !locationKnown,
      isError: false,
    }
  }
  return localQuery
}

export function useCartItemCountByItem(itemId: string, locationId?: string) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const locationKnown = useCloudLocationKnown(locationId ?? '', isCloud)
  const { data: cloudData, loading: cloudLoading } =
    useCartItemCountByItemQuery({
      // `cache-and-network` — same confirmation dialog, same reason as
      // `useInventoryLogCountByItem` above.
      variables: { itemId, locationId: locationId ?? null },
      // No `locationId` is the whole-account count, which the server answers
      // without a role check — so only a NAMED location has to be known first.
      skip: !isCloud || !itemId || (!!locationId && !locationKnown),
      fetchPolicy: 'cache-and-network',
    })

  const localQuery = useQuery({
    queryKey: ['cartItems', 'countByItem', itemId, { locationId }],
    queryFn: () => getCartItemCountByItem(itemId, locationId),
    enabled: !isCloud && !!itemId,
  })

  if (isCloud) {
    return {
      data: cloudData?.cartItemCountByItem,
      // Cached data is not a spinner — see `useItems`.
      isLoading:
        (cloudLoading && !cloudData) || (!!locationId && !locationKnown),
      isError: false,
    }
  }
  return localQuery
}
