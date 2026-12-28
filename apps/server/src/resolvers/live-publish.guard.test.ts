import { describe, expect, it } from 'vitest'
import type { ChangeEvent } from '../lib/liveEvents.js'
import { createExecutableSchema } from '../schema/executableSchema.js'

// ── THE LIVE-EVENT GUARD (households H3c-1, task C.4) ──
//
// Every field of the `Mutation` type must be in EXACTLY ONE of the two
// lists below: `publishes` or `publishesNothing`. The test fails when:
//
//   - a field is in no list (a new mutation was added and nobody decided
//     whether other tabs must hear about it);
//   - a field is in two lists;
//   - a listed field no longer exists in the schema.
//
// What this test CANNOT see: whether a resolver in `publishes` really calls
// `publishChange` or `publishHouseholdChange`. The per-mutation tests in
// `cart-live-publish.resolver.test.ts`,
// `stock-live-publish.resolver.test.ts`,
// `location-live-publish.resolver.test.ts`,
// `catalog-live-publish.resolver.test.ts`,
// `notes-live-publish.resolver.test.ts`,
// `import-location-notes.resolver.test.ts` and
// `nutrients-live-publish.resolver.test.ts` check that.
//
// Until households H3c-2 task D.4 there was a third list, `waitingForH3c2`,
// for the fields that did not publish yet. D.4 emptied it and deleted it.
//
// ── QUERIES THAT WRITE ──
//
// This test reads only `Mutation` fields. One QUERY writes too:
//
// - `vendorCart` creates the cart when it is missing, for a `participant` or
//   higher only (a `viewer` gets an unsaved empty cart since households H5
//   task F.2). It publishes nothing
//   (decision Q7 of the H3c-2 plan): the cart it creates is EMPTY (only
//   `id` and `locationId`, `cart.resolver.ts`), and the web shows an empty
//   cart the same as a missing one, so no other tab shows anything
//   different. Checked in task D.4. If it ever creates a cart WITH rows,
//   it must publish `CART`.
//
// `bootstrapCarts` (a mutation) also creates empty carts, and it does
// publish `CART` (households H3c-1). That costs other tabs one refetch and
// is harmless; the two were decided at different times.
//
// The field list is read from the BUILT schema (`createExecutableSchema`),
// the one object Apollo and the socket both use. Not with `instanceof` or
// `isObjectType`: under Vitest two copies of `graphql` can be loaded (ESM and
// CommonJS), and the checks of one copy do not know the other's classes.
// `getMutationType()?.getFields()` is a plain method call and works with both.

type Kind = ChangeEvent['kind']

/**
 * Fields that publish now, with every kind each can publish. Some send a kind
 * only when it changed rows of that kind (see the resolver).
 */
const publishes: Record<string, { kinds: Kind[] }> = {
  addToCart: { kinds: ['CART'] },
  updateCartItem: { kinds: ['CART'] },
  removeFromCart: { kinds: ['CART'] },
  abandonCart: { kinds: ['CART'] },
  // NOTE only when `clearNoteUpdatedAt` deleted the cart note (notes PR 2).
  checkout: { kinds: ['CART', 'STOCK', 'LOG', 'NOTE'] },
  bootstrapCarts: { kinds: ['CART'] },
  setCartDescription: { kinds: ['CART'] },
  bulkCreateShoppingCarts: { kinds: ['CART'] },
  bulkUpsertShoppingCarts: { kinds: ['CART'] },
  bulkCreateCartItems: { kinds: ['CART'] },
  bulkUpsertCartItems: { kinds: ['CART'] },

  // ── Stock and logs (H3c-2 task D.2) ──
  addInventoryLog: { kinds: ['LOG'] },
  addItemToLocation: { kinds: ['STOCK'] },
  // LOG since the inventory log layout (design 2026-11-25): a save that
  // changes the on-hand total writes a `stockCount` log row. A save that
  // changes only the target or the due date sends STOCK alone.
  upsertItemStock: { kinds: ['STOCK', 'LOG'] },
  // It deletes the item's cart rows at that location too. The web does not
  // refetch carts for STOCK or LOG, so it sends CART itself (decision Q1).
  removeItemFromLocation: { kinds: ['STOCK', 'LOG', 'CART'] },
  // No LOG: a unit switch writes no inventory log. CATALOG is
  // household-level, for the item's settings and the recipe amounts.
  applyUnitSwitch: { kinds: ['STOCK', 'CATALOG'] },
  // CATALOG is household-level, for the recipes' `lastCookedAt`.
  consumeRecipes: { kinds: ['STOCK', 'LOG', 'CATALOG'] },
  bulkCreateItemStocks: { kinds: ['STOCK'] },
  bulkUpsertItemStocks: { kinds: ['STOCK'] },
  // MCP plan PR 1c, task 1c.2. Only when at least one row was marked. No
  // LOG: a check writes no inventory log.
  markStockChecked: { kinds: ['STOCK'] },
  // Move stock M1: both places, after the commit (design 3.3).
  moveStock: { kinds: ['STOCK', 'LOG'] },
  // Location Items tab plan PR L1. The kinds really written: STOCK for a
  // made or deleted row, LOG and CART for the removal's deletes. Nothing
  // when every id was skipped. Tested in stock-live-publish.resolver.test.ts.
  setLocationItems: { kinds: ['STOCK', 'LOG', 'CART'] },
  bulkCreateInventoryLogs: { kinds: ['LOG'] },
  bulkUpsertInventoryLogs: { kinds: ['LOG'] },

  // ── Locations and clear-all (H3c-2 task D.3) ──
  // All household-level (`locationId: null`, decision Q2). On the web
  // LOCATION refetches every active query (decision Q3).
  createLocation: { kinds: ['LOCATION'] },
  updateLocation: { kinds: ['LOCATION'] },
  // No CART, STOCK or LOG for the deleted location's rows (decision Q4):
  // nobody could pass the role check for them, and LOCATION refetches all.
  deleteLocation: { kinds: ['LOCATION'] },
  // Sub-locations plan PR S1 (design 5.1): the tree and access changed.
  moveLocation: { kinds: ['LOCATION'] },
  // Households H6 task J.4 (decision T57). Household-level, for the same
  // reason as `deleteLocation`. Nothing when the household had no location.
  deleteAllLocations: { kinds: ['LOCATION'] },
  // At that one location, which still exists. Only the kinds that changed
  // rows: STOCK for stock rows, CART for cart rows. Tested in
  // purges.resolver.test.ts.
  removeAllLocationItems: { kinds: ['STOCK', 'CART'] },
  // Once per household a location was written in; nothing for skipped rows.
  bulkCreateLocations: { kinds: ['LOCATION'] },
  bulkUpsertLocations: { kinds: ['LOCATION'] },
  // Every location and the whole catalog of the household go.
  clearAllData: { kinds: ['LOCATION', 'CATALOG'] },

  // ── The catalog (H3c-2 task D.4) ──
  // `CATALOG` is household-level, for the caller's household: every catalog
  // write lands there (`requireCatalogRole`, or `requireHousehold` for the
  // imports). A write that changes nothing sends nothing.
  //
  // These three also change rows the web shows by LOCATION, and the web
  // does NOT refetch stock, logs or carts for `CATALOG` (decision Q1). So
  // each sends those kinds itself, at the locations it changed.
  // The Prisma cascade deletes its stock, logs and cart rows. Each kind only
  // at the locations where it had rows, read BEFORE the delete.
  deleteItem: { kinds: ['CATALOG', 'STOCK', 'LOG', 'CART'] },
  // It also creates the new vendor's cart at the caller's location, when the
  // caller is `participant` or higher there (not for a viewer, since H5).
  createVendor: { kinds: ['CATALOG', 'CART'] },
  // It deletes the vendor's carts at every location of the household.
  // NOTE at each location whose notes of it went by cascade (notes PR 2).
  deleteVendor: { kinds: ['CATALOG', 'CART', 'NOTE'] },
  // The household name is in every member's sidebar.
  renameHousehold: { kinds: ['CATALOG'] },
  // MCP plan PR 1c, task 1c.3. The setting is on `GetHousehold`, which the
  // web refetches for CATALOG. Nothing when the value did not change.
  setStockFreshDays: { kinds: ['CATALOG'] },
  // Sub-locations plan PR S1: a household setting about locations.
  setMaxLocationDepth: { kinds: ['LOCATION'] },
  // Households H5b, decision T19: household-level `LOCATION`, which makes
  // every open tab of the household refetch everything, the invite list too.
  // `revokeInvite` publishes only when it revoked something.
  createInvite: { kinds: ['LOCATION'] },
  revokeInvite: { kinds: ['LOCATION'] },
  // Households H5b task G.4: for the joined household only, after commit.
  joinHousehold: { kinds: ['LOCATION'] },
  // Households H5b task G.5, decision T19. `setHouseholdRole` publishes only
  // when the role changed. `removeMember` and `leaveHousehold` publish to the
  // household the person left; `createHousehold` to the new household.
  setHouseholdRole: { kinds: ['LOCATION'] },
  removeMember: { kinds: ['LOCATION'] },
  leaveHousehold: { kinds: ['LOCATION'] },
  createHousehold: { kinds: ['LOCATION'] },
  // Households H5c task H.3, decision T36: household-level `LOCATION`, for
  // the caller's household, after the commit, and only when a role row
  // changed (the same role again, or no row to remove, sends nothing).
  setLocationRole: { kinds: ['LOCATION'] },
  removeLocationRole: { kinds: ['LOCATION'] },
  leaveLocation: { kinds: ['LOCATION'] },
  // Households H6b task K.3 (decision T59): household-level `LOCATION` for
  // the offer's household, after the commit, and only when something
  // changed (the same person offered again, no offer to cancel, or an offer
  // already gone sends nothing). Tested in `ownership.resolver.test.ts`.
  offerOwnership: { kinds: ['LOCATION'] },
  cancelOwnershipOffer: { kinds: ['LOCATION'] },
  acceptOwnershipOffer: { kinds: ['LOCATION'] },
  declineOwnershipOffer: { kinds: ['LOCATION'] },
  createItem: { kinds: ['CATALOG'] },
  updateItem: { kinds: ['CATALOG'] },
  createTag: { kinds: ['CATALOG'] },
  updateTag: { kinds: ['CATALOG'] },
  deleteTag: { kinds: ['CATALOG'] },
  createTagType: { kinds: ['CATALOG'] },
  updateTagType: { kinds: ['CATALOG'] },
  deleteTagType: { kinds: ['CATALOG'] },
  updateVendor: { kinds: ['CATALOG'] },
  createRecipe: { kinds: ['CATALOG'] },
  updateRecipe: { kinds: ['CATALOG'] },
  // Only when the list changed something; the same list again publishes nothing.
  setItemRecipes: { kinds: ['CATALOG'] },
  // NOTE at each location whose notes of it went by cascade (notes PR 2).
  deleteRecipe: { kinds: ['CATALOG', 'NOTE'] },
  updateRecipeLastCookedAt: { kinds: ['CATALOG'] },
  createShelf: { kinds: ['CATALOG'] },
  updateShelf: { kinds: ['CATALOG'] },
  // NOTE at each location whose notes of it went by cascade (notes PR 2).
  deleteShelf: { kinds: ['CATALOG', 'NOTE'] },
  // Not for an empty list, or ids that are not the household's.
  reorderShelves: { kinds: ['CATALOG'] },
  reorderShelfItems: { kinds: ['CATALOG'] },
  // STOCK only at the locations its `stockConversions` name ("Mark as not
  // consumable" from a shelf, shelf PR A task A.4).
  applyShelfFilterPicks: { kinds: ['CATALOG', 'STOCK'] },
  // Bulk edit (design 2026-12-05). CATALOG is household-level, when item
  // rows or recipes changed. STOCK at the active location (`stock`) and at
  // every location of `stockConversions`, in one call. A settings change is
  // not a stock count, so it sends no LOG. LOG only when an amount write
  // changed an on-hand total (bulk edit polish).
  bulkUpdateItems: { kinds: ['CATALOG', 'STOCK', 'LOG'] },
  // The imports publish once, in `finally`, when they saved at least one
  // row (`withCatalogEvent` in import.resolver.ts).
  bulkCreateItems: { kinds: ['CATALOG'] },
  bulkUpsertItems: { kinds: ['CATALOG'] },
  bulkCreateTags: { kinds: ['CATALOG'] },
  bulkUpsertTags: { kinds: ['CATALOG'] },
  bulkCreateTagTypes: { kinds: ['CATALOG'] },
  bulkUpsertTagTypes: { kinds: ['CATALOG'] },
  bulkCreateVendors: { kinds: ['CATALOG'] },
  bulkUpsertVendors: { kinds: ['CATALOG'] },
  bulkCreateRecipes: { kinds: ['CATALOG'] },
  bulkUpsertRecipes: { kinds: ['CATALOG'] },
  bulkCreateShelves: { kinds: ['CATALOG'] },
  bulkUpsertShelves: { kinds: ['CATALOG'] },

  // ── The location notes (notes plan PR 2) ──
  // Location-level, at the note's location. Nothing for a same-text write
  // or a refused one. Tested in notes-live-publish.resolver.test.ts.
  setLocationNote: { kinds: ['NOTE'] },
  // Notes plan PR 3. One NOTE per location written, in `finally`; nothing
  // when every row was skipped. Tested in import-location-notes.resolver.test.ts.
  bulkCreateLocationNotes: { kinds: ['NOTE'] },
  bulkUpsertLocationNotes: { kinds: ['NOTE'] },

  // ── Nutrients and effects (catalog templates plan PR N1c-1) ──
  // Household-level CATALOG, after the commit. Nothing for a refused call or
  // one that changed nothing (keep, restore and the deletes answer false).
  // Tested in nutrients-live-publish.resolver.test.ts.
  setReferenceOverride: { kinds: ['CATALOG'] },
  keepReferenceOverride: { kinds: ['CATALOG'] },
  restoreReference: { kinds: ['CATALOG'] },
  createNutrient: { kinds: ['CATALOG'] },
  updateNutrient: { kinds: ['CATALOG'] },
  deleteNutrient: { kinds: ['CATALOG'] },
  createEffect: { kinds: ['CATALOG'] },
  updateEffect: { kinds: ['CATALOG'] },
  deleteEffect: { kinds: ['CATALOG'] },
  setNutrientEffect: { kinds: ['CATALOG'] },
  removeNutrientEffect: { kinds: ['CATALOG'] },
  setItemNutrients: { kinds: ['CATALOG'] },
  // Plan PR N1c-2. The merges and the conversion: after the commit, nothing
  // when nothing moved. The two imports: in `finally`, once committed, only
  // when a row was written. Tested in the same file.
  mergeTags: { kinds: ['CATALOG'] },
  // Location Items tab plan PR L1: after the commit, only when an item
  // changed. Tested in catalog-live-publish.resolver.test.ts.
  setTagItems: { kinds: ['CATALOG'] },
  setVendorItems: { kinds: ['CATALOG'] },
  mergeNutrients: { kinds: ['CATALOG'] },
  convertTagsToNutrients: { kinds: ['CATALOG'] },
  bulkCreateNutrientData: { kinds: ['CATALOG'] },
  bulkUpsertNutrientData: { kinds: ['CATALOG'] },

  // ── Name suggestions (catalog templates plan PR M1) ──
  // Household-level CATALOG, after the commit; nothing when nothing changed.
  // Tested in names-live-publish.resolver.test.ts. The MCP writer
  // `suggest_names` is not a Mutation field; nameSuggestions.test.ts checks it.
  applyNames: { kinds: ['CATALOG'] },
  rejectNameSuggestions: { kinds: ['CATALOG'] },
  restoreNameSuggestions: { kinds: ['CATALOG'] },
  // Plan PR M1b: delete forever, and the rejected template proposals.
  deleteNameSuggestions: { kinds: ['CATALOG'] },
  rejectNameProposals: { kinds: ['CATALOG'] },
  restoreNameProposals: { kinds: ['CATALOG'] },

  // ── Link suggestions (vendor links plan PR V1b, design 4.4) ──
  // Household-level CATALOG, after the commit; nothing when nothing changed.
  // Tested in link-suggestions.resolver.test.ts. The MCP writer
  // `suggest_links` is not a Mutation field; linkSuggestions.test.ts checks it.
  acceptLinkSuggestions: { kinds: ['CATALOG'] },
  rejectLinkSuggestions: { kinds: ['CATALOG'] },
  restoreLinkSuggestions: { kinds: ['CATALOG'] },
  deleteLinkSuggestions: { kinds: ['CATALOG'] },
  // Vendor categories plan PR VC1b (task VC1b.4).
  // `suggest_vendor_categories` is not a Mutation field;
  // vendorCategorySuggestions.test.ts checks it.
  addVendorCategories: { kinds: ['CATALOG'] },
  rejectVendorCategories: { kinds: ['CATALOG'] },
  restoreVendorCategorySuggestions: { kinds: ['CATALOG'] },
  deleteVendorCategorySuggestions: { kinds: ['CATALOG'] },
  // Interchangeable groups plan PR G1a (task G1a.8; design 6.1). Every group
  // and member write is a catalog write. "Move the targets" and "give back"
  // also change stock rows, so those two send STOCK at each changed
  // location too. `setItemGroupStock` writes one location's group row (and,
  // optionally, member stock rows with a stock count log): STOCK, and LOG
  // when a log row was written. itemGroup-live-publish.resolver.test.ts
  // checks each.
  createItemGroup: { kinds: ['CATALOG'] },
  updateItemGroup: { kinds: ['CATALOG'] },
  deleteItemGroup: { kinds: ['CATALOG'] },
  addItemGroupMembers: { kinds: ['CATALOG', 'STOCK'] },
  removeItemGroupMember: { kinds: ['CATALOG', 'STOCK'] },
  updateItemGroupMember: { kinds: ['CATALOG'] },
  reorderItemGroupMembers: { kinds: ['CATALOG'] },
  setItemGroupStock: { kinds: ['STOCK', 'LOG'] },
  // Interchangeable groups plan PR G1b (task G1b.4): the group imports.
  // Groups and members are catalog rows; group stock rows are STOCK at each
  // location written. All publish in `finally`, only when a row was written.
  // import-item-groups.resolver.test.ts checks each.
  bulkCreateItemGroups: { kinds: ['CATALOG'] },
  bulkUpsertItemGroups: { kinds: ['CATALOG'] },
  bulkCreateItemGroupMembers: { kinds: ['CATALOG'] },
  bulkUpsertItemGroupMembers: { kinds: ['CATALOG'] },
  bulkCreateItemGroupStocks: { kinds: ['STOCK'] },
  bulkUpsertItemGroupStocks: { kinds: ['STOCK'] },
}

/**
 * Fields that change nothing another tab needs to hear about. It was empty
 * until households H6 task J.2: on 2026-11-16 every one of the 62 fields
 * wrote data that some screen of another member shows. Add one here only
 * with a reason another tab does not need to know.
 */
const publishesNothing: Record<string, string> = {
  recordImport:
    "writes only an activity row; the import's own mutations already published",
  // Households H6 task J.4 (owner decision O38-A). The plan's decision T57
  // said household-level LOCATION. But `shouldDeliver` sends a
  // household-level event only to members of the household, and after the
  // delete it has none, so the event would reach nobody. The deleting tab
  // leaves on its own; other tabs learn on their next request.
  deleteHousehold:
    'the household and all its members are gone after the commit, so a household-level event reaches nobody',
  // Households H6b task K.3. "Not now" on the banner sets `dismissedAt`.
  dismissOwnershipOffer:
    "only the caller's own banner changes; their other tabs update on the next refetch",
  // Households H7 task L.2 (decision T68). It writes only the caller's own
  // `User.activeHouseholdId`. A household-level event to the new household
  // would make every member there refetch everything for one person's
  // choice.
  setActiveHousehold:
    "only the caller's own active household changes; their other tabs learn on their next request (HOUSEHOLD_CHANGED or the household guard)",
  // Households H7b task M.2 (decision T80). It writes only the caller's own
  // `LocationPreference.lastVisitedAt`, which nobody else can read. It does
  // not set `Location.dataUpdatedAt`: a visit is not a change of data.
  markLocationVisited:
    "only the caller's own last visit changes, and only they can read it; their other tabs see it on the next refetch",
  // Sub-locations plan PR S2 (design 4.3, 5.1). It writes only the caller's
  // own `LocationPreference.includeSubLocations` and
  // `includeSubLocationWarnings`, which nobody else reads.
  setLocationViewPreference:
    "only the caller's own view of the location changes, and only they see it; their other tabs show it on the next refetch",
  // Households H7b task M.3 (decision T78). Until H7 it wrote the shared
  // order and published household-level LOCATION. Now it writes only the
  // caller's own `LocationPreference.customOrder`. An event would make every
  // member refetch every query for a change only one person sees.
  reorderLocations:
    "only the caller's own order changes, and only they see it; their other tabs show it on the next read of the list",
  // Households H7b task M.3 (decision T74). It writes only the caller's own
  // `User.locationSort`.
  setLocationSort:
    "only the caller's own sort choice changes; their other tabs see it on the next refetch",
  // MCP plan PR 2a, task 2a.4 (design 9.2). A token belongs to one person.
  createAccessToken: "a person's own tokens; no other tab shows them",
  revokeAccessToken: "a person's own tokens; no other tab shows them",
}

type Lists = {
  publishes: Record<string, unknown>
  publishesNothing: Record<string, unknown>
}

/**
 * Everything wrong with `lists` for these schema fields, as readable lines.
 * Empty means every field is in exactly one list and every listed name is a
 * field. A pure function, so the test below can also prove it on a made-up
 * schema.
 */
function guardProblems(fields: readonly string[], lists: Lists): string[] {
  const problems: string[] = []
  const known = new Set(fields)
  const where = new Map<string, string[]>()
  for (const [listName, list] of Object.entries(lists)) {
    for (const name of Object.keys(list)) {
      where.set(name, [...(where.get(name) ?? []), listName])
      if (!known.has(name)) problems.push(`${name}: listed in ${listName}, but it is not a Mutation field`)
    }
  }
  for (const field of fields) {
    const found = where.get(field) ?? []
    if (found.length === 0) problems.push(`${field}: in no list. Decide whether it publishes, and add it`)
    if (found.length > 1) problems.push(`${field}: in ${found.length} lists (${found.join(', ')})`)
  }
  return problems
}

function mutationFields(): string[] {
  const type = createExecutableSchema().getMutationType()
  if (!type) throw new Error('the built schema has no Mutation type')
  return Object.keys(type.getFields()).sort()
}

const lists = { publishes, publishesNothing }

describe('every Mutation field has a live-event decision', () => {
  it('every field is in exactly one list, and every listed name is a field', () => {
    expect(guardProblems(mutationFields(), lists)).toEqual([])
  })

  it('every entry says what it publishes, or why not', () => {
    for (const [name, { kinds }] of Object.entries(publishes)) {
      expect(kinds.length, name).toBeGreaterThan(0)
    }
    for (const [name, reason] of Object.entries(publishesNothing)) {
      expect(reason.trim().length, name).toBeGreaterThan(0)
    }
  })

  it('the schema has as many fields as the two lists hold', () => {
    // A second, plainer check of the same rule. If this fails and the first
    // passes, `guardProblems` itself is wrong.
    const listed = Object.keys(publishes).length + Object.keys(publishesNothing).length
    expect(listed).toBe(mutationFields().length)
  })
})

describe('guardProblems', () => {
  const empty = { publishes: {}, publishesNothing: {} }

  it('names a field that is in no list', () => {
    expect(guardProblems(['a', 'b'], { ...empty, publishes: { a: 1 } })).toEqual([
      'b: in no list. Decide whether it publishes, and add it',
    ])
  })

  it('names a field that is in two lists', () => {
    expect(
      guardProblems(['a'], { ...empty, publishes: { a: 1 }, publishesNothing: { a: 'x' } }),
    ).toEqual(['a: in 2 lists (publishes, publishesNothing)'])
  })

  it('names a listed field the schema no longer has', () => {
    expect(guardProblems([], { ...empty, publishesNothing: { gone: 'x' } })).toEqual([
      'gone: listed in publishesNothing, but it is not a Mutation field',
    ])
  })
})
