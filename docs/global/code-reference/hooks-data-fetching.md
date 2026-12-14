# Fetch policy, invalidation, reading again after a write

> Full reference for part of `apps/web/src/hooks/CLAUDE.md`, which keeps only the rules and
> an index. Moved here word for word on 2026-12-14. **Keep it current:** when you change one of
> these hooks, update its entry here. "Above" and "below" may point to a sibling
> `hooks-*.md` file in this folder. Paths like `src/` mean `apps/web/src/`.

## Cloud read fetch policy

**Every cloud READ query in this app runs on `fetchPolicy: 'cache-and-network'`, with a few named exceptions** (`useCloudLocationKnown` and the second `GetLocations` read in `useItems` are `cache-first`; `useHouseholdMemberEmails` is `no-cache`).

Apollo's default is `cache-first`. That is wrong here because the cloud Apollo cache is
persisted to IndexedDB (`Player1InventoryCloudCache`) and restored **before React mounts**
(`main.tsx` → `bootstrap.ts` → `apollo/persistence.ts`). The snapshot has no TTL and no
schema version, so `cache-first` finds a complete answer in it and **sends no request at
all**. The data stays at whatever this device last saw. On an iOS home-screen PWA there is
no reload button and no pull-to-refresh, so nothing else asks either. Fixed 2026-09-22 —
see `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.

**The policy always comes in a pair.** With `cache-and-network` the network leg runs on
every mount and **fails offline**, so every cloud branch reports
`isError: !!cloud.error && !cloud.data` — never bare `!!cloud.error`. A failed refetch over
a good cache is not an error state; reporting one would put an error screen in front of
data the user can read, which is exactly what the offline work exists to prevent.

**The pair has a second half: `isLoading` must mean "nothing to show yet", not "a request
is in flight".** With `cache-and-network` Apollo hands back the restored snapshot AND keeps
`loading: true` until the network answers. Ten components return a spinner straight out of
`if (isLoading)` (`PantryListView.tsx:239`, `ShelfGroupView.tsx:151`,
`routes/items/$id.tsx:90` and seven more), so passing Apollo's `loading` through hid
readable data behind a spinner on every cloud mount. Every cloud branch now reports
`isLoading: cloud.loading && !cloud.data` — 24 sites across nine hook files. Use
`isFetching` when you want "a request is in flight"; `useItems` and `useStockedItems`
expose it (`cloud.networkStatus < 7`) and no component reads it yet.

**Never add `errorPolicy: 'all'`.** Measured on Apollo Client 4.1.6: the default `'none'`
leaves the cached result in `data` after a failed network leg, while `'all'` moves it to
`previousData` and leaves `data` **undefined** — it blanks the screen for an offline user.
It is pinned RED by tests in `useLocations.test.tsx` and `cloudFetchPolicy.cloud.test.tsx`.

**One query stays on `cache-first`, on purpose:**

| Query | Why |
|---|---|
| `useCloudLocationKnown` (`GetLocations`) | Observes the same document and variables as `useLocations`, so it rides that hook's cache write for free. |

There used to be a second one. `useLastPurchaseDate` ran once per `ItemCard` with
`itemIds: [one]`, and `lastPurchaseDates` is keyed by `['itemIds','locationId']`
(`apollo/cloudCache.ts`), so every card owned a separate cache entry that deduplication
could not merge — `cache-and-network` there would have sent one request **per visible
card**. It was pinned to `cache-first` and left knowingly stale instead. **Deleted in
#305.** `ItemCard` now takes `lastPurchaseDate` as a required prop, fed from
`useItemSortData`'s batch query, so the batch is the only `LastPurchaseDates` query in the
app and every card's date refreshes with the list.

**Coming back to the app refetches every active query. There is no opt-out.**
`cache-and-network` refreshes a query when its component **mounts**, and resuming a
backgrounded PWA mounts nothing — so an app left open stayed as stale as the moment it was
last opened. `apollo/ApolloWrapper.tsx` handles this: its `visibilitychange` listener (which
already saved the cache on hide) calls `client.refetchQueries({ include: 'active' })`
when the app becomes visible. Three rules, all pinned by tests in `ApolloWrapper.test.tsx`:

| Rule | Why |
|---|---|
| Online only (`isOffline()` returns early) | Every request would fail. The hooks keep showing cached data either way, and the failures cost battery and mobile data. |
| At most once per `RESUME_REFETCH_MIN_GAP_MS` (30 s) | People switch apps constantly on mobile. Rows cannot meaningfully change in a shorter gap. |
| The gap clock starts at **mount**, not at 0 | Every query on screen already ran a network leg at mount, so a glance away and back a few seconds after launch must not fire a second round. |

**The opt-out that used to be here is gone (#305).** Two constants in
`apollo/constants.ts` let a query set a `context` marker that `onQueryUpdated` skipped.
They existed only because `useLastPurchaseDate` ran one `LastPurchaseDates` query per
`ItemCard`: a pantry of 40 items sent 40 requests on every resume. Measured with a counting `ApolloLink`, 20 cards produced 20 requests. `ItemCard`
now receives the date as a prop, so the only `LastPurchaseDates` query on screen is
`useItemSortData`'s single batch one and refetching everything costs one request.
`ApolloWrapper.test.tsx` (`ApolloWrapper resume refetch cost`) measures real requests
through a counting link and pins that the count does **not** grow with the number of
cards: 3 cards and 30 cards both send 1 request at mount and 1 more on resume.

It stamps no `setLastSyncedAt`: `save()` already stamps every 5 seconds while online, so a
stamp here would be replaced by a coarser one within five seconds. Local mode is untouched
— the effect returns early on `!userId`, so the listener is never attached.

This is also why the `isLoading` guard above is not optional. A refetch sets `loading` true
again while keeping `data`, so without the guard every resume would drop a spinner over the
pantry the user was reading. Pinned by `cloudFetchPolicy.cloud.test.tsx` → `a resume
refetch does not put a spinner over the pantry`.

**Two hooks reading one document still cost one request.** `useItems`/`useStockedItems`
(`PantryData`), `useItem`/`useItemStocks` (`ItemStocksForItem`) and
`useAllActiveCarts`/`useLastPurchasedByVendor` (`AllCarts`) each carry the policy on both
halves. Apollo's `queryDeduplication` (on by default, never disabled in
`apollo/client.ts`) collapses the identical in-flight operation. Measured in
`cloudFetchPolicy.cloud.test.tsx` → `two hooks on one document still cost one request`.
One exception since 2026-11-01: if a mutation answers while that shared request waits, the
request is sent again, up to `MAX_QUERY_ATTEMPTS` sends in total (see
`apollo/staleReadRetryLink.ts`). So "one request" holds only while no save lands during the
wait.
Giving the network leg to only one of a pair would work too, but then the pair breaks the
moment the other half mounts alone.

**Three cloud reads are outside `src/hooks/`:** `useInvitePreviewQuery`
(`routes/join/$token.tsx`), `useGetHouseholdQuery` (`apollo/HouseholdChangeGuard.tsx`) and
`useAllCartItemsQuery` (`routes/shopping/index.tsx`). For the last one: Its policy is pinned by an options-capture test in
`routes/shopping/index.cloud.test.tsx` instead of the real-Apollo fixture the hooks get.

**Awaited invalidation** — `useUpdateItem`, `useAddItemToLocation`, `useUpdateRecipe`, `useSetItemRecipes`, `useUpdateShelfMutation`, `useApplyShelfFilterPicks` and, since 2026-11-30, `useAddToCart` (local branch only) **return** their `invalidateQueries` from the local `onSuccess` instead of firing and forgetting it; almost every other `onSuccess` in these hooks still fires and forgets. TanStack `await`s whatever `onSuccess` returns *before* it dispatches success (`query-core@5.90.20/mutation.js:123` — `await this.options.onSuccess?.(…)` sits above `#dispatch({ type: 'success' })`), so a caller's `await` resolves only once the refetch has landed, not merely once the write has. The search tail needs that: `useItemSearchTailWiring` re-enables every row in a `finally` after that `await`, and the recipe and shelf group actions append to an array captured from the render closure — re-enabled against stale data, two quick presses drop one. Each returns the fewest keys that cover the work, since invalidation matches by **prefix**. **Cloud branches.** Ten cloud writes wait for their reads with `refetchAfterWrite` (next paragraph): `useCreateItem` (stock step), `useAddItemToLocation`, `useRemoveItemFromLocation`, `useUpdateItem` (stock step only), `useApplyUnitSwitch`, `useUpdateRecipe` (both `mutate` and `mutateAsync`), `useApplyShelfFilterPicks`, since issue #404 `useConsumeRecipes`, since the item relations Save `useSetItemRecipes`, and since 2026-11-30 `useAddToCart` (`CartItems` by name, `AllCartItems` and `AllCarts` as documents; the cart page keeps a ticked row pending until this read lands, so a fast second tap cannot add a second pack). `useAddToCart` is not in `refetchPending.cloud.test.tsx`; the cart page reads its own `pendingItemIds`, not the hook's `isPending`. `useUpdateItem`'s configuration write (`updateItem`, with `refetchQueries: [GetItems]` on the hook) does NOT wait for its `GetItems` refetch, and neither does `useUpdateShelfMutation`. (Until 2026-11-18 this said `useUpdateItem`'s cloud branch does not pass `awaitRefetchQueries`. That was half wrong: its stock step did.)

**Reading again after a cloud write** — `src/apollo/refetchAfterWrite.ts`, since 2026-11-18 (`docs/global/bugs/2026-11-18-bug-failed-refetch-rejects-saved-write.md`). With `awaitRefetchQueries: true` Apollo 4.1.6 waits for the refetches with `Promise.all` (`core/QueryInfo.js`, `markMutationResult`), so ONE failed read REJECTED a write the server had saved, and the page showed the save as failed (a create retried this way made a second item). Now the hook sends the mutation with no `refetchQueries` and then awaits the helper:

| Entry form | What the helper does | Read when nothing is mounted? |
|---|---|---|
| a name (`'ItemStocksForItem'`) or a document | `client.refetchQueries({ include })` | no, only mounted queries |
| `{ query, variables }` | `client.query({ query, variables, fetchPolicy: 'network-only' })`, written to the cache | **yes**, the same as the old legacy form in a mutation's `refetchQueries` (`QueryManager.js`, `getObservableQueries`, which makes a `network-only` `ObservableQuery` for it) |
| `'active'` instead of a list (since households H6 task J.5, the purge hooks) | `client.refetchQueries({ include: 'active' })` | no, only mounted queries that are not skipped |

Every read gets `.catch(() => {})`, and the helper awaits them all, EACH on its own. For the names and documents it waits for each promise in `client.refetchQueries(...).results`, not for the returned promise: that one is a `Promise.all`, which rejects as soon as one read fails while the others are still open (fixed 2026-11-19, review of households H5c task H.4; pinned in `apollo/refetchAfterWrite.test.ts`). So the call still resolves only once the lists are read again, a failed read does not reject it, and a failed WRITE still rejects (it throws before the helper runs). A watched query keeps its own error. **Keep `PantryData` as `{ query, variables }`**: by name Apollo reads again every `PantryData` observer, also one `skip` parked on `{ locationId: 'local' }`, which sends a `FORBIDDEN` request (`stockListRefetches` in `useItems.ts`). Each hook's `update: evictStockLists` is unchanged; it still runs inside the mutation. Hooks call `useRefetchAfterWrite()`, which also returns `isRefetching`, and report `isPending: loading || isRefetching`: under `awaitRefetchQueries` the mutation's `loading` stayed true until the reads landed, and the item Tags, Vendors and Recipes tabs keep a badge busy on `isPending`. The Members hooks call the plain function. **A test that drives these hooks through `MockedProvider` must unmock `@apollo/client/react`**: `src/test/setup.ts` stubs `useApolloClient`, and the stub's `query` resolves `{ data: {} }` without reaching the mocks (`useItemSearchTailWiring.cloud.test.tsx` needed this). Pinned by the "whose refresh fails" describes in `useItemStockWrites.cloud.test.tsx` and `useItemLocationMutations.cloud.test.tsx`, and by `useUpdateRecipe.cloud.test.tsx` and `useApplyShelfFilterPicks.cloud.test.tsx`; each has controls that go red when the await is removed. **`isPending` is pinned for all eighteen hooks** in `refetchPending.cloud.test.tsx` (the five ownership offer hooks of households H6b task K.5 joined with `MyOwnershipOffers` mounted beside them; it was thirteen before) (since 2026-11-19; the three location role hooks of households H5c task H.4 joined the seven, each with `GetHouseholdLocations` mounted beside it, because they read again by document; the three purge hooks of households H6 task J.5 joined them the same way, because `'active'` reads that mounted list too): it is true while the write is in flight, still true after the write is answered while the read is held open, and false once the read lands or fails. The read is held by `createHoldLink` (`src/test/holdLink.ts`), a link put in front of a `MockLink` that keeps a named operation open until the test calls `release` or `fail`. Dropping `|| isRefetching` from one hook turns only that hook's 2 tests red (from the three location role hooks: 6 red); making `useRefetchAfterWrite` not await, or not count, turned all 14 red when there were seven hooks. `useHouseholdMembers.ts` calls the plain `refetchAfterWrite` and reports no `isPending` from it, so it is not in that file.

**`mutate` sites are affected too — benignly.** They are not a separate code path: `useMutation` returns `mutate = (vars, opts) => observer.mutate(vars, opts).catch(noop)` and `mutateAsync = observer.mutate` (`react-query@5.90.20/useMutation.js:31-40`), the same function. The caller does not await the result, but everything the mutation *reports* is deferred behind the same awaited `onSuccess`: `isPending` stays true (it reads `state.status`, set by the success dispatch) and the per-call `{ onSuccess }` fires from the observer's success notification, both now landing after the refetch. Three surfaces see it, and each is an improvement rather than a regression — they now settle against fresh data:
- `routes/settings/household/shelves/$shelfId/index.tsx` — since 2026-11-25 the shelf Info save is `saveShelf()`, which awaits `updateShelf.mutateAsync` and answers whether it worked; the form's own Save then calls `goBack()`, and the unsaved-changes dialog's Save goes where the user pressed. Either way the page moves after the `['shelves']` refetch, and the Save button (bound to `updateShelf.isPending`) keeps spinning until then. (It was `updateShelf.mutate(…, { onSuccess: () => goBack() })` before.)
- `routes/items/$id/vendors.tsx:40` — `updateItem.mutate` with no per-call callback; the per-badge spinner and its `pointer-events-none` (`:77,81`) and the `useEffect` that clears `togglingVendorId` (`:28-29`) all key off `updateItem.isPending`, so the badge stays busy one refetch longer.
- `routes/items/$id/recipes.tsx:45` — the same shape for `updateRecipe.isPending` (`:33-34,80,84`).

**Regression guards — only three of the five returns are pinned.** `useUpdateRecipe` (`RecipeDetailView.test.tsx`) and `useUpdateShelfMutation` (`ShelfDetailView.test.tsx`) each have a test that goes RED when the `return` is dropped; both hold the relevant refetch open behind a `vi.mock` gate on its `queryFn` (`getRecipes` / `getShelf` — note `getShelf`, not `listShelves`: gating the `['shelves']` list would leave `['shelves', id]` free to refetch, so the row would be gone before the assertion) and assert the group-action button is still disabled. `useApplyShelfFilterPicks` (`useApplyShelfFilterPicks.test.tsx`) has the same shape of guard: it holds `getAllItems` open behind a `vi.mock` gate and asserts `mutateAsync` has not resolved until that refetch lands. **`useUpdateItem` (`useItems.ts:436`) and `useAddItemToLocation` (`useItems.ts:349`) have no such guard** — verified 2026-08-27: dropping either `return` leaves the whole web suite green. Their search-tail consumers are `VendorDetailView`'s bucket-2 action and the wiring hook's bucket-3 action, so a gate test there would have to hold `getAllItems`/`getStockedItems` open. Do not read the paragraph above as implying all five are pinned.
