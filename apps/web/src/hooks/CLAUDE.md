# Custom Hooks

This file holds the rules and an index. The full text of every hook is in
`docs/global/code-reference/hooks-*.md` (7 files).

- **Before you change or reuse a hook, read its entry in the reference doc.** Find it with
  `grep -n 'useHookName' docs/global/code-reference/hooks-*.md`, then read only that part.
- **When you change a hook, update its entry there.** Change this file only when a rule or the
  index changes.
- Keep new detail, history, dates and reasons out of this file.

Paths like `lib/` and `apollo/` mean `apps/web/src/lib/` and `apps/web/src/apollo/`.

**The design guide is the source of truth for design rules** (what the user sees and why). Read
the page before you change behaviour the user sees. Do not repeat its rules here or in the
reference docs. Pages are in `apps/design/src/content/docs/`:

| Topic | Page |
|---|---|
| where Back goes, page levels | `patterns/back-navigation.mdx` |
| what each role sees, read only, notes that say why | `patterns/permissions.mdx` |
| Save, Enter, unsaved changes, descriptions, links | `patterns/forms.mdx` |
| the notes panel, button, dot and card mark | `patterns/notes.mdx` |
| what a search finds, Escape, IME input | `patterns/search.mdx` |
| list header rows, Select mode, filters | `patterns/list-toolbars.mdx` |
| the title switcher and its order | `patterns/entity-switcher.mdx` |
| scroll areas, page height, breakpoints | `tokens/layout.mdx` |
| naming the location in a text | `voice-tone/copy-guidelines.mdx` |

## Cloud read fetch policy

- **Every cloud read query uses `fetchPolicy: 'cache-and-network'`.** Apollo's default,
  `cache-first`, finds its answer in the cache saved on the device and sends no request.
- Report `isError: !!cloud.error && !cloud.data`, never bare `!!cloud.error`. Report
  `isLoading: cloud.loading && !cloud.data`, never bare `cloud.loading`. Use `isFetching` for
  "a request is in flight".
- **Never add `errorPolicy: 'all'`.** It blanks the screen for an offline user.
- Exceptions, on purpose: the `GetLocations` reads that share the cache entry of
  `useLocations` (`useCloudLocationKnown`) stay on `cache-first`. `useHouseholdMemberEmails`
  uses `no-cache`.
- Coming back to the app refetches every active query (`apollo/ApolloWrapper.tsx`). So do not
  run one query per list row: use one batch query and pass the value as a prop.
- A new cloud query also goes into `QUERIES_BY_KIND` (`apollo/liveUpdates.ts`). No test finds a
  missing one.

## Reading again after a cloud write

- The live event of a write goes to OTHER tabs only. The tab that wrote must read again itself.
- **Use `useRefetchAfterWrite()` or `refetchAfterWrite(client, …)`
  (`apollo/refetchAfterWrite.ts`), never `awaitRefetchQueries`.** With `awaitRefetchQueries`
  one failed read rejects a write that the server saved, and the screen says the save failed.
- With `useRefetchAfterWrite()`, report `isPending: loading || isRefetching`.
- The form of an entry matters:

| Entry | What is read |
|---|---|
| a query name or a document | only mounted queries, but a mounted SKIPPED one too |
| `{ query, variables }` | always, from the network, also when nothing is mounted |
| `'active'` instead of a list | every mounted query that is not skipped |

- **Keep `PantryData` as `{ query, variables }`** (`stockListRefetches` in `useItems.ts`). By
  name, Apollo also sends the skipped `{ locationId: 'local' }` one, and the server answers
  `FORBIDDEN`.
- TanStack `invalidateQueries` does nothing for cloud data.

## Awaited invalidation (local mode)

- When a caller needs fresh data after `await mutateAsync(…)`, **return** the
  `invalidateQueries` promise from `onSuccess`. Do not drop an existing `return`: the search
  tail would turn its buttons on again over old data, and two quick presses can lose one. For
  `useUpdateItem` and `useAddItemToLocation` the reference records no test that catches this.
- Invalidation matches by prefix: `['items']` covers `['items', id]`, its logs and the
  per-tag and per-vendor counts. It does NOT cover `['itemStocks']`, `['recipes']`, `['sort']`
  or `['cart']`.
- Invalidate every key family the write touched. A missed one shows as an old screen after a
  good save, never as an error.

## Both modes

- A hook that works in both modes gives ONE answer shape. Cloud rows go through
  `lib/deserialization.ts`. Never cast a GraphQL result to an app type.
- **One error class per refusal, in both modes.** Examples: `NoteChangedError`,
  `TextTooLongError`, `ReferenceWriteError`. Map the server's `extensions.reason` to the class
  the local writer throws. Read `extensions.code` or `extensions.reason`, never the message text.
- A batch write that must be all or nothing is ONE Dexie transaction in local mode and ONE
  mutation in cloud mode. Apollo has no client-side transaction.

## Which location id

- **All stock, carts and logs belong to one location.** Put `activeLocationId` in the query key
  (local) and in the variables (cloud).
- **Cloud read that takes a `locationId`:** skip it until `useCloudLocationKnown` is true, and
  report `isLoading: true` until then. A skipped Apollo query says `loading: false`, which would
  flash an empty screen.
- **Cloud write:** resolve the id when the write runs, with `useRequiredCloudLocationId()`
  (throws `NoCloudLocationError`) or `useCloudLocationId()` (may give `undefined`). Never use
  `activeLocationId` from the render: in a new cloud session it is the `'local'` sentinel, the
  server answers `FORBIDDEN`, and the write is lost.
- **Never use `activeLocationId` in code that moves data between the modes** (import, export,
  copy). The two modes have different ids. To write into local Dexie use
  `resolveLocalActiveLocationId()`.
- Read a cart's location with `parseCartId(id)`, never with `id.startsWith(…)`.
- `stockId` is missing when the item has no stock row here. The zeros on such a row are not real
  stock: check with `useShowStock` or `isStockedHere`.

## Permissions

- The catalog right is `canEditCatalog`. The location right is `canEditLocation(id)`, or
  `useActiveLocationRights()` for the active location. A create that also stocks the item needs
  both: `useCreateHere()`.
- The condition for a "read only" note is `roleKnown && !canEditCatalog`, never `!isLoading` alone.
- For "no access" after a role was lost, read `errorCode` (`FORBIDDEN`), not `isError`
  (`useLocationPeople`, `useHouseholdActivity`): Apollo keeps the old rows.
- A one-time `GetHousehold` read after a create or a leave uses `no-cache`. Else
  `HouseholdChangeGuard` or `NoHouseholdGate` navigates a second time.

## Catalog names

- Show a name with `useDisplayName()(row)` and a unit with `useUnitName()`. Never show
  `row.name`, `item.packageUnit` or `item.measurementUnit`: they are mirrors for old bundles.
  `lib/catalogNameReads.guard.test.ts` fails on a new read.
- **Never send a stored names map.** An update sends a map only from `newNames`, and the hooks
  drop a map found in `updates`. The one exception is `useApproveMissingName()`.
- Search with `rowNameIncludes` / `rowNameEquals` (`lib/catalogNameRows.ts`), never with your own
  `toLowerCase()`. Sort with `sortRowsByName` / `compareRowsByName`.
- A lib function that builds a display name takes the language as a required argument.
- In a form use `lib/nameField.ts` (`nameFieldText`, `sameNames`, `hasAnyName`, `nameSave`).
- **Name suggestions:** pass the SAVED map as `row.names` to `useNameProposals`. The page's own
  write goes first, then `useNameProposalFills().apply`: `applyNames` fills only an empty
  language.

## Descriptions and notes

- **Descriptions and links:** the item text is `description`, never `note`. Never select or send
  the item's `wikidataUrl`; use `links`. Send them through `descriptionVar`
  (`lib/descriptionInput.ts`) and `linksVar` (`lib/linkInput.ts`). For a description, an absent
  key keeps the stored text, and a key set to `undefined` clears it.
- `useDescriptionDraft`: every caller must call `revert()` when its save rejects.
- **Notes:** on `NoteChangedError` the notes are read again before the caller gets the error.
  The caller keeps the draft.
- The location name for a text comes from `useActiveLocationName()`.
- **Nutrients and effects:** a field left out of an update keeps its stored value. A refusal is
  `ReferenceWriteError` with a `reason`.

## Unsaved changes and Back

- A detail form registers its dirty state and a `SaveControl` with its layout, so the
  unsaved-changes dialog can save. `save()` runs the same code as the form's own Save, answers
  `true` or `false`, never rejects and never navigates.
- The leave guard of a Settings detail page is `useDetailLeaveGuard`.
- **Every in-app Back is `useAppNavigation(fallback).goBack()`.** The rule is in
  `lib/backTarget.ts`. A new route needs a row in `lib/backTarget.levels.test.ts`; the test cannot
  catch a WRONG level.
- When you change the levels or the rule, also change the guide page. No test compares them.
- `useNavigationTracker` reads two private TanStack fields (`__TSR_index`, `__TSR_key`). Check
  them again on a TanStack upgrade.
- To keep a list's scroll position use `useScrollRestoration` or
  `useListScrollRestoration`, not `window.scrollTo`.

## Tests

- **A per-file `vi.mock('@/generated/graphql', …)` REPLACES the factory in `src/test/setup.ts`.**
  It must stub every query and mutation hook the rendered tree calls, also the skipped ones. Often
  missed:
  - `useGetHouseholdQuery` (the sidebar, on every page)
  - `useMarkLocationVisitedMutation` (`ActiveLocationProvider`)
  - `useMyLocationSortQuery`, `useSetLocationSortMutation` (the location switcher)
  - `useLocationNotesQuery`, `useSetLocationNoteMutation` (Pantry, Shopping, Cooking)
  - `useNotesDeletedWithQuery` (a delete confirm)
- **A `MockedProvider` mock must carry every selected field**, or Apollo writes the result as
  incomplete: `names` and the unit maps (`cloudNames()`), `description`, `links` (items,
  vendors and carts), and `hasOwner` + `pendingTransfer` (`GetHousehold`). Start from
  `src/test/cloudFixtures.ts`.
- **A `MockedProvider` test of a hook that uses `useApolloClient` must unmock
  `@apollo/client/react`.** `setup.ts` stubs the client, and the stub's `query` never reaches the
  mocks.
- The four pantry view tests mock `@/hooks/useItems`, not the `@/hooks` barrel: hooks import each
  other by file, so a barrel mock does not reach them.
- A test that cares about the first moments of a cloud session must NOT seed
  `active-location-id:cloud`.
- Roles: use `src/test/rolePermissions.ts`. That helper must not import `@/hooks/usePermissions`,
  or the test file hangs with no output.
- Screen width: `mockScreen({ desktop: true })` (`src/test/viewport.ts`). The default is mobile.
- `tsc` does not find an old field in an untyped mock. Search for it by hand.

# Index

Fetch policy, awaited invalidation, reading again after a write, and `useUpdateRecipe`
(`useRecipes.ts`):
[hooks-data-fetching.md](../../../../docs/global/code-reference/hooks-data-fetching.md).

The file is `<hook name>.ts` or `.tsx` unless the row or the line above the table names another.

## Locations, permissions, stock and item writes

Reference: [hooks-location-stock.md](../../../../docs/global/code-reference/hooks-location-stock.md).
The location list hooks are in `useLocations.ts`. The item hooks are in `useItems.ts`.

| Hook | What it gives; main trap |
|---|---|
| `useLocations` | the caller's locations; `isFromServer` is true once the server answered in this mount |
| `useServerAnswered` | `true` once the server answered a `cache-and-network` query in this mount; shared by `useLocations` and `useCartsOfVendor` |
| `useCreateLocation`, `useUpdateLocation`, `useDeleteLocation` | location writes. The cloud update throws on an `order` change |
| `useReorderLocations` | reorder; the server refuses a list that is not the full set |
| `useHouseholdLocations` | the list of Settings › Locations only; `myRole: null` means "No access" |
| `useLocationSort` | the person's location sort, for the settings list and the switcher |
| `useMoveLocation`, `useMaxLocationDepth`, `useSetMaxLocationDepth` | move a location into another one; the household's depth setting (local: on the device) |
| `useLocationMove` (`useLocationMove.ts`) | the location page's move: `plan` (move at once, or the confirm's gain and loss lists, read from the server) and `move` |
| `useLocationTreeRows` | the shown tree rows and `toggle`; the open rows are kept on the device. Pass rows already sorted |
| `useActiveLocation` (`.tsx`) | `{ activeLocationId, setActiveLocationId, activeLocation }` |
| `useLocationSwitchBlocker` (`useActiveLocation.tsx`) | hold a switch of the active location while a draft is unsaved |
| `usePermissions` | every `can…` flag and `roleAt(id)` |
| `useActiveLocationRights`, `useCreateHere` (`useActiveLocationRights.ts`) | rights at the active location; rights for "create and stock here" |
| `useCloudLocationId`, `useRequiredCloudLocationId` (`useCloudLocationId.ts`) | the location id for a cloud WRITE |
| `useCloudLocationKnown` | the gate for a cloud READ that takes a `locationId` |
| `useItems`, `useItem` | every global item (or one), joined with stock at the active location |
| `useStockedItems` | only items stocked at the active location: the pantry's source. On the total view, one line per item of the whole tree (`TreePantryItem`) |
| `useItemsInView` | the catalog as Shopping and Cooking see it: on the total view an item stocked anywhere in the tree is its tree line. Same one cloud request |
| `useSubLocationView` | the person's "Include sub-locations" choice for the active location, the tree's place ids and labels |
| `useLocationWarnings`, `useLocationWarningDraft`, `useMarkStockChecked` | the counts of each location's warning icon (with the view choice); the location page's warnings draft; Mark as checked, both modes |
| `useLocationWarningItems`, `useLocationWarningPanel` (`.tsx`) | the items behind a location's warnings, read only while a panel is open; the location page's warning button and panel |
| `useQuickUpdatePlace` | which place of a total view line the quick edit dialog changes |
| `useItemStocks` | one item's stock rows at every location |
| `useMoveStock`, `useMovePurchaseDates` (`useMoveStock.ts`) | move an amount between two locations, both modes; a refusal is `MoveStockError`, and `STOCK_CHANGED` reads the rows again first |
| `useCreateItem` | creates and stocks here. `{ catalogOnly: true }` writes no stock: use it on Settings pages |
| `useUpdateItem` | splits catalog fields from the five stock fields; the server refuses stock fields in `updateItem` |
| `useDeleteItem` | deletes the global item |
| `useAddItemToLocation` | stocks an existing item at a location |
| `useRemoveItemFromLocation` | also deletes the item's logs and cart rows there; the cloud needs `organizer` |
| `useItemsAtLocation`, `useCartCountsAtLocation`, `useSetLocationItems` (`useLocationItems.ts`) | the location Items tab: the catalog joined with ONE location (the page's, not the active one), cart counts for its confirm, the one-write Save |
| `useApplyUnitSwitch` | unit switch in one write: item, all stock rows, recipe amounts |
| `useBulkUpdateItems` | many items, one change, one transaction |
| `useBulkItemEdit` | the reads and the save of the bulk edit dialog |
| `useSelectMode` | picked ids. Pass every pickable id, not only the shown ones |
| `usePantryBulkEdit` | select mode + dialog for the four pantry views. Pass the rows BEFORE search and filters, never the search tail |
| `useQuickUpdateSave` | the save of the quick edit dialog. `settingsAccess.plan` is a new function on each cloud render: keep it out of an effect that sets state |
| `useItemSearchTail` | the two groups of a search tail. Call `useItemSearchTailWiring` instead |
| `useItemSearchTailWiring` (`.tsx`) | all props of `ItemSearchTail`. `inGroupIds` is the page's own list at this location, before the search. `onAction` must not show its own error message |
| `useShowStock` | `(item) => boolean` for `ItemCard`'s `showStock` |
| `useInventoryLogCountByItem`, `useCartItemCountByItem` | counts for the remove confirm; pass `locationId` to count only that location |

## Shopping and shelves

Reference: [hooks-shopping-shelves.md](../../../../docs/global/code-reference/hooks-shopping-shelves.md).
The cart hooks are in `useShoppingCart.ts`, the shelf CRUD hooks in `useShelves.ts`.

| Hook | What it gives; main trap |
|---|---|
| `useVendorCartCounts` | items per vendor at the active location. `useVendorItemCounts` is the global count |
| `useVendorCart`, `useAllActiveCarts`, `useLastPurchasedByVendor` | one cart, all carts, last purchase dates, at the active location |
| `useCartsOfVendor`, `useSetCartDescription` | one vendor's carts at every location; save a cart's description and links (`code-reference/hooks-shopping-shelves.md`) |
| `useCartItems` | the rows of one cart |
| `useAddToCart` | adds a row; waits for the read (*hooks-data-fetching.md*) |
| `useCheckout` | send EVERY cart row being bought (`isBeingBought`), not only the visible ones. On `CART_CHANGED` it reloads the cart, then rejects |
| `useShelvesQuery`, `useShelfQuery` | all shelves; one shelf |
| `useCreateShelfMutation`, `useUpdateShelfMutation`, `useDeleteShelfMutation` | shelf writes. Build a changed filter with `buildFilterConfig`, so other keys are kept |
| `useReorderShelvesMutation`, `useReorderShelfItemsMutation` | shelf order; item order in a shelf |
| `useApplyShelfFilterPicks` | makes one item match a filter shelf, in one atomic write |

## Forms, navigation, lists, counts, logs, recipes

Reference:
[hooks-forms-navigation-lists.md](../../../../docs/global/code-reference/hooks-forms-navigation-lists.md).

| Hook | What it gives; main trap |
|---|---|
| `useItemLayout`, `useTagLayout`, `useVendorLayout`, `useRecipeLayout`, `useShelfLayout`, `useLocationLayout` (`.tsx`) | dirty state, save control and save slot of a detail layout |
| `useSaveControlState`, `useRegisterSaveControl` (`useSaveControl.ts`) | the first is for a layout, the second for a form |
| `useRelationDraft` | unsaved presses of the item Tags, Vendors and Recipes tabs. `reset(sent)` takes out only the ids the Save sent |
| `useRelationTabSave`, `useLayoutTabSave` (`useRelationTabSave.ts`) | connects such a tab to the item layout; the second to any detail layout |
| `useCheckedOnlyView` | the **Checked only** filter of a list with ticks: keeps the rows ticked when it was turned on |
| `useItemTickDraft` | the draft of a Settings Items tab: Select all, a saved tick a participant may not take off, a per-row add rule, recipe amounts |
| `useFilterConfigDraft` | the draft of the shelf Filters tab. `config` is built from the LATEST saved config plus the draft |
| `useSetTagItems`, `useSetVendorItems` (`useSetCatalogItems.ts`) | the one-write Save of the tag and vendor Items tabs: only the person's own ticks |
| `useDetailLeaveGuard` | leave guard for tabs, Back and the entity switcher |
| `useAppNavigation` | `goBack()` with a fallback |
| `useNavigationTracker` | records page visits; used once, in `__root.tsx` |
| `useIsDesktop`, `useMediaQuery` (`useIsDesktop.ts`) | only when the width changes what renders; use `lg:` classes for style |
| `useUrlSearchAndFilters` | search and filters in the URL. `vendor`, `recipe`, `consumable`, `unit`, `effects`, `evidence` and `strongest` are reserved `f_` keys |
| `useSortFilter` | sort field and direction, saved per page |
| `useScrollRestoration`, `useListScrollRestoration` (`useScrollRestoration.ts`) | keeps the scroll position of an inner container |
| `useVendorItemCounts`, `useRecipeItemCounts` | global item counts as a map |
| `useTagItemCounts` | global counts per tag, child tags INCLUDED |
| `useItemCountsByTag` (`useTags.ts`) | direct counts per tag, one request. A tag with no item is not in the map: use `?? 0` |
| `useItemCountByTag` (`useTags.ts`), `useItemCountByRecipe` (`useRecipes.ts`) | one count per id, one request each. Do not call them per list row |
| `useItemSortData` | `quantities`, `expiryDates`, `purchaseDates` for a list, in one batch. "Purchase" means the last time stock went up, stock counts too |
| `useItemLogs`, `useAddInventoryLog` (`useInventoryLogs.ts`) | an item's log at the active location; add a log row |
| `useSetItemRecipes` (`useRecipes.ts`) | sets the exact recipes of an item in one write |
| `useConsumeRecipes` (`useRecipes.ts`) | cooking done, in one write. Each item sends `delta` (minus the amount used), not a total |
| `usePantryShelfGroups`, `usePantryVendorGroups`, `usePantryRecipeGroups` (`usePantryGroups.ts`) | the pantry group lists, in the order the entity switcher also uses |
| `useShoppingCartList` | the Shopping list order, shared with the cart page's switcher |

## Cloud, auth and household

Reference: [hooks-cloud-household.md](../../../../docs/global/code-reference/hooks-cloud-household.md).
Cloud only: the queries are skipped in local mode.

| Hook | What it gives; main trap |
|---|---|
| `useHousehold` | `{ id, name, role, hasOwner, pendingTransfer }`; `errorCode` is separate from `isError` |
| `useCreateHousehold`, `useRenameHousehold` (`useHousehold.ts`) | create (for a person in no household); rename (owner only) |
| `usePostLoginMigration` | the copy of local data into the cloud after sign-in. Read its whole entry before any change |
| `useImportTargetLocations` | the locations an import may write to, from the server |
| `useHouseholdMembers`, `useHouseholdInvites` (`useHouseholdMembers.ts`) | Members page reads. Pass `enabled: canManageMembers` to the invites |
| `useCreateInvite`, `useRevokeInvite`, `useSetHouseholdRole`, `useRemoveMember` (`useHouseholdMembers.ts`) | Members page writes. A revoke that gives `false` was already closed |
| `useLeaveHousehold` (`useHouseholdMembers.ts`) | leaves and moves the page itself; one leave at a time |
| `useHouseholdMemberEmails` | e-mail by user id. Keep `no-cache` and its own document, or it damages the cached member list |
| `useLocationPeople` | the people of a location; read `errorCode` |
| `useSetLocationRole`, `useRemoveLocationRole`, `useLeaveLocation` (`useLocationPeople.ts`) | location role writes |
| `useHouseholdActivity` | the activity log with `loadMore`. Keep `refetchWritePolicy: 'merge'`, or a refetch drops the older pages |
| `useClearHousehold`, `useDeleteAllLocations`, `useRemoveAllLocationItems`, `useDeleteHousehold` (`usePurges.ts`) | danger zone writes. A purge that deletes the active location calls `expectLocationLoss()` first |
| `useMyOwnershipOffers`, `useOfferOwnership`, `useCancelOwnershipOffer`, `useAcceptOwnershipOffer`, `useDeclineOwnershipOffer`, `useDismissOwnershipOffer` (`useOwnershipOffers.ts`) | ownership hand-over. Use `isOfferGoneError` only for accept, decline and dismiss |
| `useMyHouseholds`, `useSwitchHousehold`, `useCreateAnotherHousehold` (`useMyHouseholds.ts`) | list, switch, create and switch. The switch reloads the page |
| `useMyAccessTokens`, `useCreateAccessToken`, `useRevokeAccessToken` (`useAccessTokens.ts`) | MCP tokens. Keep `no-cache` on create, and never log the token |

## Names and name suggestions

Reference: [hooks-catalog-names.md](../../../../docs/global/code-reference/hooks-catalog-names.md).

| Hook | What it gives; main trap |
|---|---|
| `useDisplayName`, `useUnitName`, `useAppLanguage` (`useDisplayName.ts`) | the name to show, the unit to show, the app language |
| `useCommittedText` | the committed text of a field, for a list under a field that is not a `SearchInput` |
| `useMissingNames`, `useApproveMissingName`, `useApproveMissingNames` (`useMissingNames.ts`) | the Missing names page: rows, approve one, approve many |
| `useNameSuggestions`, `useNameSuggestionWrites` (`useNameSuggestions.ts`) | AI suggestions, cloud only; `apply`, `reject`, `restore`, `deleteForever` |
| `useLinkSuggestions`, `useLinkSuggestionWrites` (`useLinkSuggestions.ts`) | AI vendor link suggestions, cloud only; `accept`, `reject`, `restore`, `deleteForever` |
| `useNameProposals` | proposals for ONE row's empty languages. `enabled: false` loads nothing |
| `useNameProposalFills` | saves a picked AI suggestion like Approve |
| `useNameProposalRejections`, `useNameProposalRejectionWrites` (`useNameProposalRejections.ts`) | rejected template proposals, both modes. The local read uses Dexie `liveQuery`, because some forms have no `QueryClientProvider` |
| `useUpdateTag`, `useUpdateTagType` (`useTags.ts`), `useUpdateVendor`, `useCreateVendor` (`useVendors.ts`) | catalog writes; the updates take `newNames` |

## Notes, templates, nutrients and effects

Reference:
[hooks-notes-nutrients-templates.md](../../../../docs/global/code-reference/hooks-notes-nutrients-templates.md).

| Hook | What it gives; main trap |
|---|---|
| `useDescriptionDraft` | the description draft of an Info form |
| `useLocationNotes`, `useSetLocationNote` (`useLocationNotes.ts`) | the notes of one location by target key; write one note |
| `useActiveLocationName` | the active location's name for a text |
| `useNotesPanel`, `useLocationNotesPlace`, `useNotedTargets` (`useNotesPanel.tsx`) | the notes button and panel, the location's entry, the card marks. Saves go to the location the panel was opened at |
| `useNotesDeletedWith` | does a delete take notes with it? Call it only while the confirm is open |
| `useNotesAbout` | the answer from the cache; may miss notes at locations not loaded yet |
| `useTemplateNutrientSyncNeeded`, `useTemplateNutrientSyncRun` (`useTemplateNutrientSync.ts`) | items follow the template's nutrients: one run at app start per new version |
| `useTemplateHousehold`, `useTemplateStockTarget`, `useRunTemplatePlan`, `useStockedItemIdsAt` (`useAddFromTemplate.ts`) | Add from template: the lists to match, where to stock, the writer, what a pack location stocks already |
| `useOnboardingSetup` | the onboarding write; the same writer |
| `useNutrients`, `useEffects`, `useItemNutrients`, `useAllItemNutrients`, `useItemsByEffect` (`useNutrients.ts`) | nutrient and effect reads |
| `useEffectFilter` | the effect filter of an item list: `filter` is the last step of Branch B (one list, normal order), `entryOf` feeds `ItemCard`'s `effect`. Not active while a search is typed |
| `useReferenceOverride`, `useOwnReferenceWrites`, `useSetItemNutrients`, `useReplaceItemNutrients`, `useConvertTags` (`useNutrients.ts`) | nutrient and effect writes. `useConvertTags` also changes tags and items |

`useVendors`, `useRecipes`, `useTags` and `useTagTypes` (`useVendors.ts`, `useRecipes.ts`,
`useTags.ts`) are the plain lists. Their rows carry `names` and `description`, and vendors `links`.

## Hooks with no reference entry (read the source)

| File | Hooks |
|---|---|
| `useItems.ts` | `useItemWithQuantity` (its purchase date comes from Dexie in both modes) |
| `useRecipes.ts` | `useRecipe`, `useCreateRecipe`, `useDeleteRecipe`, `useUpdateRecipeLastCookedAt` |
| `useTags.ts` | `useCreateTagType`, `useDeleteTagType`, `useTagsWithDepth`, `useTagsByType`, `useCreateTag`, `useDeleteTag`, `useTagCountByType` |
| `useVendors.ts` | `useDeleteVendor`, `useItemCountByVendor` |
| `useShoppingCart.ts` | `useUpdateCartItem`, `useRemoveFromCart`, `useAbandonCart` |
| own file | `useDataMode`, `useIsOffline`, `useLanguage`, `useServiceWorkerUpdate`, `useTheme` |
