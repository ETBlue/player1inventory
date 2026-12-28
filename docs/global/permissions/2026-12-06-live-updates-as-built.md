# Live updates (cloud): as built

> Moved verbatim from the root `CLAUDE.md` on 2026-12-06, to make that file shorter. The
> rules stay in the root `CLAUDE.md` in short form. This file keeps the full text: history,
> measurements, per-phase tables and examples. Counts and dates below were true when written.
> Measure again before you quote them. Words like "above" and "below" point inside the old
> root `CLAUDE.md`; most of those sections are now in this file or in its sibling files listed
> in the root `CLAUDE.md`.

## Live updates (cloud)

> Design: `docs/global/permissions/2026-11-16-households-h3c-design.md`. Plans:
> `docs/global/permissions/2026-11-16-households-plan-h3c-1.md` (carts) and
> `2026-11-16-households-plan-h3c-2.md` (stock, logs, locations, catalog). Deploy:
> `docs/global/backend/2026-11-16-deploy-runbook-households-h3c-1.md` (section 9 is H3c-2).
>
> **Built in households H3c-1 and H3c-2 (2026-11-16).** H3c-1 is merged into `develop`
> (#379), and so is H3c-2 (#380). Both are deployed (release #403, 2026-11-23). A change in one
> tab reaches the other open tabs of the same household within about a second. The event
> says only "this changed" (`kind`, `locationId`); the web refetches.
>
> **Six kinds** (`enum ChangeKind` in `apps/server/src/schema/live.graphql`; five until notes
> plan PR 2 added `NOTE`):
>
> | Kind | Level | Sent by (examples) | The web refetches |
> |---|---|---|---|
> | `CART` | location | cart mutations, `checkout`, `removeItemFromLocation`, `deleteItem`, `createVendor`, `deleteVendor`, `removeAllLocationItems` (H6a), `setLocationItems` (only when it deleted a cart row, location Items tab plan PR L1) | the 5 cart queries |
> | `STOCK` | location | `upsertItemStock`, `addItemToLocation`, `checkout`, `consumeRecipes`, `applyUnitSwitch`, `applyShelfFilterPicks` (only at the locations its `stockConversions` name, since shelf PR A), stock imports, `deleteItem`, `removeAllLocationItems` (H6a), `markStockChecked` (only when it marked a row, since MCP plan PR 1c), `setLocationItems` (only when it made or deleted a row, PR L1), `moveStock` (both places, move stock M1) | `PantryData`, `ItemStocksForItem` |
> | `LOG` | location | `addInventoryLog`, `moveStock` (both places, move stock M1), `checkout`, `consumeRecipes`, `upsertItemStock` (only when it wrote a stock count row, since 2026-11-25), `bulkUpdateItems` (only when an amount write wrote a stock count row, since bulk edit polish PR A), log imports, `deleteItem`, `setLocationItems` (only when it deleted a log, PR L1) | `ItemLogs`, `InventoryLogCountByItem`, `LastPurchaseDates` |
> | `LOCATION` | household (`locationId: null`) | the location mutations and imports (not `reorderLocations` since H7b: the order is personal), `clearAllData`, `deleteAllLocations` (H6a), the household and member mutations (H5b, H5c), the four offer writes and the `user.deleted` hand-over (H6b) | **every active query** (`'all'`) |
> | `CATALOG` | household (`locationId: null`) | every catalog mutation and import, `renameHousehold`, `setStockFreshDays` (MCP plan PR 1c), `clearAllData`, `setTagItems` and `setVendorItems` (only when a link changed, PR L1) | `PantryData` and the 15 catalog queries |
> | `NOTE` | location | `setLocationNote`; `bulkCreateLocationNotes` and `bulkUpsertLocationNotes` at each location written, in `finally` (notes plan PR 3); `checkout` only when `clearNoteUpdatedAt` deleted the cart note; `deleteVendor`, `deleteShelf`, `deleteRecipe` at each location that held a note of the row (read before the delete; the notes go by cascade) (notes plan PR 2) | `LocationNotes` (since notes plan PR 5; `[]` before), `NotesDeletedWith` (since gap G7 was closed, 2026-12-09: mounted only while a delete confirm is open). NOT in `DATA_KINDS`: a note does not move `Location.dataUpdatedAt` |
>
> **Why `LOCATION` and `CATALOG` are household-level:** a deleted location cannot pass
> `requireLocationRole`, so a location-level event about a delete would never be delivered.
> A household-level event is checked against household membership instead. **Why
> `LOCATION` refetches everything:** a location change touches the switcher, the pantry,
> carts and stock pages, and it is rare. A location deleted with its rows sends no
> `CART`/`STOCK`/`LOG` for that location; the `LOCATION` event covers them.
>
> **One call per mutation, with all its kinds**, after the write has committed. A mutation
> publishes every kind it changed, including side effects: a delete that cascades into
> carts sends `CART` too. The exception is when the kinds sit at different locations:
> `deleteItem` reads, BEFORE the delete, where it has stock, logs and cart rows, and makes
> one `publishChange` call per kind with its own list of locations. A write that changes
> nothing (a refusal, a missing row, an import that skips every row)
> sends nothing. Imports publish in `finally`, because they are not one transaction
> (`withCatalogEvent` in `import.resolver.ts` for the catalog imports).
>
> | Part | Where | Rule |
> |---|---|---|
> | Event bus | `apps/server/src/lib/liveEvents.ts` | in memory, **one process only**. Before a second Railway instance, the bus must move to a shared service (Redis or similar); Neon's pooled connection has no `LISTEN/NOTIFY`. A listener that throws does not stop the others (a `Set`, not `EventEmitter`) |
> | Publishing | `publishChange(ctx, kinds, locations)` and `publishHouseholdChange(ctx, kinds, householdId)` in `lib/publishChange.ts` | call it AFTER the write or the `$transaction` has resolved, never inside the callback. It never throws. One event per (kind, location), no duplicates. `publishChange` uses the LOCATION's household; both send `ctx.clientId`. Since H7b `publishChange` also sets `Location.dataUpdatedAt` for `STOCK`, `CART` and `LOG` (decision T79) |
> | Tab id | `Context.clientId`, from `x-client-id` (HTTP) or `connectionParams.clientId` (socket) | the server never sends a tab its own change. A socket without one is refused |
> | Delivery | `shouldDeliver` in `resolvers/live.resolver.ts` | checks the role again for EVERY event: `viewer` on the location through `requireLocationRole`, or `member` of the household for a household-level event (`locationId: null`, any kind) |
> | Socket | `lib/wsServer.ts`, same port and path as HTTP (`/graphql`) | sign-in through `identifyCaller`, shared with HTTP |
> | Web runner | `LiveUpdatesRunner` (`apps/web/src/apollo/`), in cloud mode when signed in | 300 ms batch, then refetches the ACTIVE queries named in `QUERIES_BY_KIND` (`liveUpdates.ts`). A reconnect refetches every active query once. A kind the bundle does not know refetches every active query |
>
> **`QUERIES_BY_KIND` is kept by hand, and nothing catches a query missing from it.** It is
> a `Record<ChangeKind, …>`, so `tsc` fails when a KIND has no entry. Its tests check that
> every name it lists is a real query. No test checks the other direction: a new query that
> shows catalog, stock or log data, and is not added to the map, simply does not update
> live. The comment table above the map lists which kinds each query depends on; add a row
> there when you add a query. Export queries (`InventoryLogs`, `ShoppingCarts`,
> `AllItemStocks`) are left out on purpose: no mounted component watches them.
>
> **Every `Mutation` field must be in one of two lists** in
> `apps/server/src/resolvers/live-publish.guard.test.ts`: `publishes` (with its kinds) or
> `publishesNothing` (with a reason). A new mutation in no list fails the test. Today: 93
> fields, 84 in `publishes` and 9 in `publishesNothing` (measured 2026-12-08 on
> `feature/notes-3-imports`: notes plan PR 3 added `bulkCreateLocationNotes` and
> `bulkUpsertLocationNotes`, both `['NOTE']`). Before it: 91, 82 and 9 (measured 2026-12-08 on
> `feature/notes-2-location-notes`: notes plan PR 2 added `setLocationNote` with `['NOTE']`,
> and `checkout` gained `NOTE` in its list). Before that: 90, 81 and 9 (measured 2026-12-07 on
> `feature/mcp-2a-access-tokens`; the guard test reads the schema and failed with
> `expected 88 to be 90` until the two entries were added). MCP plan PR 2a added two to
> `publishesNothing`: `createAccessToken` and `revokeAccessToken`, with the reason "a
> person's own tokens; no other tab shows them". Before it: 88, 81 and 7 (measured
> 2026-12-07 on `feature/mcp-1c-mark-checked-and-setting`; count with the two commands
> in the H6b *Counts* table above). MCP plan PR 1c added two to `publishes`: `markStockChecked`
> (`STOCK` at its location, only when it marked a row; tested in
> `stock-live-publish.resolver.test.ts`) and `setStockFreshDays` (household-level
> `CATALOG`, only when the value changed; tested in `household.resolver.test.ts`). Before
> it: 86, 79 and 7 (measured 2026-12-05 on `feature/bulk-edit-items`).
> Bulk edit items PR A added `bulkUpdateItems` to `publishes` (household-level `CATALOG`
> when item rows or recipe lists changed, and ONE `STOCK` call at the `stock` location plus
> every conversion location; tested in `item-bulk.resolver.test.ts`). Bulk edit polish PR A
> changed its kinds to `['CATALOG', 'STOCK', 'LOG']`: `LOG` joins the `STOCK` call when a
> `packedQuantity` / `unpackedQuantity` write wrote at least one stock count row. The counts
> stay 86, 79 and 7 (measured 2026-12-05 on `feature/bulk-edit-amounts-server`). Before it: 85, 78 and
> 7, measured 2026-11-27 on `feature/item-relations-save-server`. The item relations Save PR A added `setItemRecipes` to `publishes`
> (household-level `CATALOG`, only when the list changed something). Before it: 84, 77
> and 7, measured 2026-11-22 after households H7b. H7b added
> `markLocationVisited` and `setLocationSort` to `publishesNothing`, and moved
> `reorderLocations` there from `publishes`: the order is the person's own, so a
> household-level `LOCATION` would make every member refetch for a change only one person
> sees. Before H7b: 82, 78 and 4. H7a added
> `setActiveHousehold` to `publishesNothing`: the person's other tabs learn of a switch on
> their next request. Before H7a: 81, 78 and 3. H6b added
> `offerOwnership`, `cancelOwnershipOffer`, `acceptOwnershipOffer` and
> `declineOwnershipOffer` to `publishes` (household-level `LOCATION`) and
> `dismissOwnershipOffer` to `publishesNothing`. Before H6b: 76, 74 and 2. H6a added
> `deleteAllLocations` and `removeAllLocationItems` to `publishes`, and `recordImport` and
> `deleteHousehold` to `publishesNothing`, each with its reason. Before H6a: 72, all in
> `publishes` (62 until households H5b task
> G.3 added `createInvite` and `revokeInvite`, 64 until task G.4 added `joinHousehold`, 65
> until task G.5 added `setHouseholdRole`, `removeMember`, `leaveHousehold` and
> `createHousehold`, all seven household-level `LOCATION`; 69 until households H5c task H.3
> added `setLocationRole`, `removeLocationRole` and `leaveLocation`, also household-level
> `LOCATION`, tested in `location-people.resolver.test.ts`). H3c-1 had a third list,
> `waitingForH3c2` (51 fields); H3c-2 task D.4 emptied it and deleted it.
> The guard cannot see whether a resolver really calls `publishChange` or
> `publishHouseholdChange`; the per-mutation tests in `cart-live-publish.resolver.test.ts`,
> `stock-live-publish.resolver.test.ts`, `location-live-publish.resolver.test.ts` and
> `catalog-live-publish.resolver.test.ts` do. It does not see queries either:
> `vendorCart` creates a missing, EMPTY cart and publishes nothing (the guard file's
> "queries that write" note).
>
> **Close codes** (`lib/wsServer.ts`, `lib/tokenCheckError.ts`):
>
> | Code | When | The `graphql-ws` client |
> |---|---|---|
> | `4401` | no user, a token Clerk rejects, no valid `clientId` | does not retry. The runner subscribes again on `online` or when the tab becomes visible |
> | `1013` | the token check failed for another reason (Clerk not reached) | retries, up to 5 times in a row |
> | `1001` | the socket is 60 minutes old | retries after about 1.3 to 4 s with a fresh token |
>
> **E2E.** The E2E web client has its own socket with `{ e2eUserId, clientId }`, and the
> E2E build puts `window.__p1iLiveUpdates` (`connects`, `terminate`) on the page. Two specs,
> both `cloud` only (in the `local` project's `testIgnore`):
>
> | Spec | Tests | What it proves |
> |---|---|---|
> | `e2e/tests/live-cart.spec.ts` | 3 | a cart change shows; another household's change never arrives; a change made while the socket was closed shows after the reconnect |
> | `e2e/tests/live-pantry.spec.ts` | 5 | on the pantry, with no reload: a quantity (`STOCK`), a rename (`CATALOG`), a new location in the switcher (`LOCATION`), a checkout's quantity, a deleted item leaving (it also checks the kinds on the socket) |
>
> Both use `e2e/helpers/liveSocket.ts`: `routeLiveSocket` puts `page.routeWebSocket` between
> page and server to count events by kind and to refuse sockets; `warmUpLiveSocket` makes a
> first change and waits for its own refetch; `markDocument` / `stillSameDocument` prove
> there was no reload.
>
> **A new location shows only to people with a role on it.** `visibleLocations`
> (`location.resolver.ts`) lists only locations where the caller holds a role, and
> `createLocation` gives a role only to its creator. So `live-pantry.spec.ts` test 3 uses the
> browser's own user on "another device", not a second member. That is location scoping,
> not a live update bug. Test 2 and test 5 need the second person to be a household
> `manager`: renaming and deleting an item need `requireCatalogRole`.
>
> Two traps `live-cart.spec.ts` found, both about absence:
>
> - **A wrongly delivered event changes nothing on screen.** It only makes the tab refetch
>   its own cart. So "another household's change does not show" must count socket messages,
>   not look at the page.
> - **A warm-up refetch can show a later step.** Test 1 passed with `publishChange` removed
>   from `addToCart`, because the warm-up's own refetch was still in flight and showed the
>   item. The warm-up now waits for its own `CartItems` refetch.
>
> Test 2 uses an ORDER check, not a fixed wait: events for one socket are queued and checked
> in order, so once a later event has arrived, an earlier one would have arrived first.

## Sub-locations (plan PR S1, 2026-12-25)

`moveLocation` and `setMaxLocationDepth` publish `LOCATION` after the commit, and nothing
when nothing changed (a move to the same parent, the same depth). `createLocation` with a
parent and `deleteLocation` with children publish `LOCATION` as before. No new kind. Pinned
in `live-publish.guard.test.ts` and `location-tree.resolver.test.ts`.

## Sub-locations (plan PR S2, 2026-12-25)

- `setLocationViewPreference` publishes nothing (`publishesNothing`): it writes only the
  caller's own view choice, like `reorderLocations`.
- `updateLocation` with the warning switches publishes `LOCATION`, as every
  `updateLocation` does.
- `checkout` and `consumeRecipes` with a line in a sub-location publish for EVERY location
  they changed, in one call: the cart's (or cook's) location and each line's place. So a
  sub-location's `STOCK` and `LOG` events go out under its own id; `shouldDeliver` reads
  the top's role.
- The new query `locationWarnings` is not in `QUERIES_BY_KIND` yet: no web document uses
  it. PR W3 adds it under `STOCK` and `CATALOG` (`LOCATION` refetches every query already).

## Interchangeable groups (plan PR G1a, 2026-12-27)

All after the commit, and nothing when nothing changed. Pinned in
`live-publish.guard.test.ts` and `itemGroup-live-publish.resolver.test.ts`.

| Mutation | Kinds |
|---|---|
| `createItemGroup`, `updateItemGroup`, `deleteItemGroup`, `updateItemGroupMember`, `reorderItemGroupMembers` | `CATALOG` |
| `addItemGroupMembers` (with `moveTargets`), `removeItemGroupMember` (with `giveBackTargets`) | `CATALOG`, plus `STOCK` at each location whose stock or group stock rows changed |
| `setItemGroupStock` | `STOCK` at its location, plus `LOG` when `memberStocks` wrote a stock count log |

- An add of members that are all in the group already, an update with no change, and a
  refused save publish nothing. `deleteItemGroup` of a group of another household answers
  `false` and publishes nothing.
- The new queries `itemGroups`, `itemGroupStocks` and `itemGroupDeleteImpact` are not in
  `QUERIES_BY_KIND` yet: no web document uses them. PR G3 adds them.

## Live updates: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


> **Full text** (the kinds table, close codes, the E2E specs and traps, the history of the
> guard counts): `docs/global/permissions/2026-12-06-live-updates-as-built.md`. Design:
> `docs/global/permissions/2026-11-16-households-h3c-design.md`.

A change in one tab reaches the household's other open tabs in about a second. The event
says only "this changed" (`kind`, `locationId`); the web refetches. Kinds: `CART`, `STOCK`,
`LOG`, `NOTE` (location level; `NOTE` since notes plan PR 2) and `LOCATION`, `CATALOG`
(household level, `locationId: null`). `LOCATION` refetches every active query. `NOTE` is
not a data kind: it does not move `Location.dataUpdatedAt`. The web's `QUERIES_BY_KIND.NOTE`
is `['LocationNotes', 'NotesDeletedWith']` (notes PR 5; the second since G7 was closed).

- Publish with `publishChange(ctx, kinds, locations)` or
  `publishHouseholdChange(ctx, kinds, householdId)` (`lib/publishChange.ts`) AFTER the
  write or the `$transaction` has resolved, never inside the callback. One call per
  mutation, with every kind it changed, side effects included (exception: kinds at
  different locations, like `deleteItem`). A write that changes nothing publishes nothing.
  Imports publish in `finally`.
- **Every `Mutation` field must be in `publishes` or `publishesNothing`** in
  `apps/server/src/resolvers/live-publish.guard.test.ts`. The guard cannot see whether a
  resolver really publishes; the `*-live-publish.resolver.test.ts` files check that.
- The event bus (`lib/liveEvents.ts`) is in memory, one process only. Before a second
  Railway instance, it must move to a shared service (Neon's pooler has no `LISTEN/NOTIFY`).
- `QUERIES_BY_KIND` (`apps/web/src/apollo/liveUpdates.ts`) is kept by hand. Nothing
  catches a new query missing from it: add the query, and a row to its comment table.
- `shouldDeliver` checks the role again for every event. The server never sends a tab its
  own change (`x-client-id` / `connectionParams.clientId`).
- E2E: prove "an event did not arrive" by counting socket messages, not by looking at the
  page. A warm-up must wait for its own refetch. Helpers: `e2e/helpers/liveSocket.ts`.
