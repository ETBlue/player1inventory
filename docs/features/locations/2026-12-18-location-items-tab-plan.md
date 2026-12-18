# Location Items tab and drafts on the Settings Items tabs — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development`
> (recommended) or `superpowers:executing-plans` to carry out this plan task by task. Tick a
> task in this file when its commit lands. Every subagent brief passes down the plain-English
> rule, the owner rules of the root `CLAUDE.md`, the report format
> (`docs/global/ai-sop/2026-12-14-pr-and-report-format.md`) with **What the plan got wrong**,
> and the rule that heavy commands run only through `pnpm gate:*`.

**Goal:** a person picks, on one page, which household items are stocked at a location, and
saves the picks at once. Every tickable item list in Settings saves with a top bar Save, not on
each tick (owner request, 2026-12-18).

**Architecture:** three new server mutations, one transaction each (`setLocationItems`,
`setTagItems`, `setVendorItems`), and their local Dexie twins. The web splits the location page
into a layout with Info and Items tabs. The five Items tabs share one draft hook (built on
`useRelationDraft`) and the layout's save slot and leave guard.

Design: [`2026-12-18-location-items-tab-design.md`](2026-12-18-location-items-tab-design.md).
Brainstorming log: [`2026-12-18-brainstorming-location-items-tab.md`](2026-12-18-brainstorming-location-items-tab.md).

**Start:** the owner answered Q1–Q4 on 2026-12-18 (design section 10), each with the
recommended answer, so the plan stands as written. Q5 (Select all) is the default; the owner
may change it in the W2 review, and the table below names the tasks that change then.
**One feature PR at a time** (root `CLAUDE.md`): L1 starts after the vendor links PR V2b is
merged, unless the owner says L1 (server only) may run beside it.

---

## Status

| Release | PR | Branch | Base | Depends on | Size target | State |
|---|---|---|---|---|---|---|
| S server | L1 `setLocationItems`, `setTagItems`, `setVendorItems` | `feature/location-items-l1-server` | `origin/develop` | – | ~450 | ✅ #680 merged, deployed (release W #682; see *As built: L1*) |
| W web | W1 the location page becomes a layout with an Info child route (no visible change) | `feature/location-items-w1-page-layout` | after L1 merged | – | ~400 | ✅ #683 merged (see *As built: W1*) |
| W web | W2 the location Items tab: tabs row, list, draft, Save, confirm, roles, local op | `feature/location-items-w2-items-tab` | after W1 merged | L1 deployed (ACTIVE), W1 | ~1000 | ✅ #685 merged (see *As built: W2*) |
| W web | W3 the tag and vendor Items tabs move to drafts | `feature/location-items-w3-tag-vendor-drafts` | after W2 merged | L1 deployed, W2 | ~700 | ✅ #687 merged (see *As built: W3*) |
| W web | W4 the recipe and shelf Items tabs move to drafts | `feature/location-items-w4-recipe-shelf-drafts` | after W3 merged | W2 | ~700 | 🔄 #690 open (see *As built: W4*) |

Sizes count changed lines of code, not tests, stories, docs or generated files. A PR that grows
past its target is split at a task boundary, and the PR says so.

**Release order (server first, root `CLAUDE.md`, *Workflow*):**

| Order | Release | Content | Gate before it merges to `main` |
|---|---|---|---|
| 1 | S | L1 (with whatever else is on `develop`) | full gate + `pnpm gate:e2e:all`; after the merge, check that Railway started a deploy of that commit and that it is ACTIVE |
| 2 | W | W1–W4 | needs S ACTIVE. A web that sends `setLocationItems` to an older server fails GraphQL validation, and the Save fails as a whole (nothing written) |

The owner may also release W1 + W2 first (the requested feature) and W3 + W4 later. Between
the two, the location tab saves with Save and the other four tabs still save on each tick.

**`CLIENT_API_LEVEL`: no bump in any PR here.** Only new mutations, a new enum value and a new
constant. If a PR finds it must change or remove a field a deployed bundle uses, it stops, and
this plan gets a new row.

Every PR targets `develop`. Each starts in its own worktree in `.worktrees/`: check the base
with `git log --oneline -1`; copy both `.env` files if the worktree was made by hand.

**If an answer changes later (design section 10; Q1–Q4 decided 2026-12-18, Q5 a default):**

| Question | Other answer | Tasks that change |
|---|---|---|
| Q1 | no confirm, or only for items with stock | W2.6 |
| Q2 | `participant` may remove | L1.2 (one role check), W2.7 (no disabled saved ticks) |
| Q3 | Create does not tick the new item | W2.5 (drop the "enter the draft" step) |
| Q4 | owners and managers with no role get the tab | a new server rule first: own design section, not this plan |
| Q5 | no Select all | W2.4, W3.2, W4.2 lose the checkbox |

---

## Rules every PR checks

- TDD: a failing test first, then the code. Every behaviour claim gets a mutation check
  (root `CLAUDE.md`, *Proving a Test Works*); the PR lists the mutations and that each went red.
- **Fixtures:** every location test has an item stocked only at ANOTHER location, and a removal
  test has something to remove (a stock row with a log and a cart row).
- Finish each PR with the focused `pnpm gate` (never `--full` for a `develop` PR) and the E2E
  specs listed in its section, through `pnpm gate:e2e <paths> --project=<local|cloud>`.
- `pnpm codegen` is all-or-nothing: a server schema change and the web documents that use it go
  in one commit.
- Every new `Mutation` field in `publishes` of `live-publish.guard.test.ts`.
- No new model, so `deleteHouseholdData` and the `/e2e/cleanup` SQL do not change.
- Texts in EN and TW (TW Mandarin). Name the location in every text, never "here" or "this
  location".
- A UI PR puts before and after screenshots at 390 px in its PR body (demo data only), and
  updates the design guide pages named in design section 8 for the pages it changes.
- Docs in the same PR: the code reference entries of changed routes, components and hooks
  (`docs/global/code-reference/`), `routes/settings/CLAUDE.md` and
  `household/locations/CLAUDE.md` only where a rule changes, `docs/INDEX.md`.

---

## PR L1 — the three mutations, server (release S)

Design 5 (*What Save does*), 6.

- [x] **L1.1 Limit and enum.** `MAX_SET_ITEMS = 1000` in `@p1i/types` with a comment.
  `LOCATION_ITEMS_UNSTOCKED` in `ActivityAction` (`activity.graphql`) with `count`.
- [x] **L1.2 `setLocationItems`** (`itemStock.graphql`, `itemStock.resolver.ts`). Checks before
  the transaction: lists not both empty, no repeats, no id in both, each list ≤ `MAX_SET_ITEMS`
  (`BAD_USER_INPUT`, reasons `BULK_LIMIT`, `DUPLICATE_ID`); `participant` when adding,
  `organizer` when removing; `requireLocationItems` for the added ids. One `$transaction`: the add
  path through `ensureStockAtLocation` (with `tx`), the remove path as `removeItemFromLocation`
  (move its three deletes into a helper in `lib/itemStockWrite.ts` that both call); then
  `recordActivity` LAST when any item was removed. After the commit, one `publishChange` with the
  kinds really written. Answer: the location's stock rows.
  Tests (shared fakes in `src/test/`): a participant adds; a participant who removes is
  `FORBIDDEN` and nothing is written; an organizer removes and the item's logs and cart rows at
  that location go, the ones at the other location stay; an already-stocked add and an
  unstocked remove are skipped; an item of another household is refused before any write; the
  kinds published; no event when nothing changed; one activity row with the right count.
  Mutations: drop the organizer check → red; drop the `recordActivity` call → red; publish
  inside the callback → the order test is red.
- [x] **L1.3 `setTagItems`, `setVendorItems`** (`tag.graphql`, `vendor.graphql` and their
  resolvers). `requireCatalogRole(ctx, 'manager')`, `requireCatalogIds` for the tag or vendor
  and every item, one transaction, `publishHouseholdChange(['CATALOG'])` after it when something
  changed. Tests: a member is `FORBIDDEN`; an item of another household is refused; add and
  remove in one call; an item that already has the tag is unchanged.
- [x] **L1.4 Guard and docs.** `live-publish.guard.test.ts`; the households as-built doc (the
  activity action), the live updates as-built doc (the new writers).
- E2E: a new `e2e/tests/location-items-api.spec.ts` (cloud, `makeGql`): an organizer adds two
  items and removes one in one call, and the removed item's log is gone; a participant's removal
  is refused. No unit test runs these resolvers against real SQL, so this spec is the check.
- Gate: focused (`pnpm gate`).

### As built: L1 (2026-12-18)

- **Per-entry, not whole lists.** All three mutations take `addItemIds` and `removeItemIds`
  and apply them to the stored rows. Two people who tick different items both keep theirs
  (design guide *Editing together*, rule 5). The recipe and shelf tabs (W4) still send whole
  lists through `updateRecipe` and `updateShelf`: issue #676.
- **Batch writes.** The add path is `ensureStockAtLocationMany` (three queries for the whole
  list, the same copy-on-add rules, `createMany` with `skipDuplicates`), not one
  `ensureStockAtLocation` per item. The remove path is `removeItemsFromLocation`, with
  `itemId: { in }`; `removeItemFromLocation` calls it too. Both in `lib/itemStockWrite.ts`.
- `setTagItems` and `setVendorItems` share `setCatalogItems` (`lib/setCatalogItems.ts`). A
  removed id that no row holds is allowed (the item was deleted in another tab); another
  household's id is `FORBIDDEN` in both lists.
- `MAX_SET_ITEMS` (1000) and `setItemsProblem` are in `@p1i/types/src/setItems.ts`, so the
  local op of W2 can use the same check. The whole built-in template has about 180 items.
- Migration `20261222000000_add_location_items_unstocked` (one `ADD VALUE`). Activity
  `details: { locationName, count }`; `count` is the number of stock rows deleted.
- E2E: `e2e/tests/location-items-api.spec.ts`, 3 cloud tests (the third covers the tag and
  vendor saves on real SQL).

**What the plan got wrong (L1):**

| Plan said | What happened |
|---|---|
| L1 is server only | The web's `KEY_BY_ACTION` is a `Record<ActivityAction, …>`, so the new enum value breaks the web type check after codegen. W2.8 (the activity text, EN and TW) moved into L1. |
| nothing about the fakes | The log and cart row fakes took only a plain `itemId`; the stock fake had no `createMany`. Both were added. |
| nothing about the migration list | `scripts/migrationDeploys.ts` must list every migration (`migrationDeploys.test.ts` fails otherwise). |
| nothing about `lastCheckedWriters.guard.test.ts` | The new stock writer had to be listed (it opens rows at `null`). |
| "publish inside the callback → red" as the rollback proof | The fake's rollback restores the whole store, so a write made OUTSIDE the transaction is also undone, and "move the add out of the transaction" stays green. The mutation used instead: run the callback with no transaction at all (red). |

**Still open for W2:** the copy-on-add copies the due date (design, *What the design may have
got wrong*). L1 keeps today's rule; nothing on screen was checked.

## PR W1 — the location page becomes a layout (release W)

Design 4. **No visible change.** It makes W2 smaller.

- [x] **W1.1** Split `household/locations/$id.tsx` into a layout (row 1: Back, title switcher,
  save slot; a `useLocationLayout` with `saveSlot`, the leave guard and `registerSaveControl`,
  like `useTagLayout`) and `$id/index.tsx` (today's content: name, description, People, Leave,
  Danger zone). The URL does not change. Keep the layout keyed by the id.
- [x] **W1.2** Move the tests and stories with the code (`$id.test.tsx`, `$id.cloud.test.tsx`,
  `$id.stories.tsx`, `titleSwitcher.test.tsx`, `saveFailed.cloud.test.tsx`). Every test passes
  unchanged in what it asserts.
- E2E: `e2e/tests/settings/locations.spec.ts` (local, cloud), `e2e/tests/a11y.spec.ts` (local).
- Screenshots: none (no visible change; the PR says so).
- Gate: focused.

### As built: W1 (2026-12-19, #683)

- **`useLocationLayout` has one more field than `useTagLayout`: `savedName`.** The title
  shows the name the Info tab just saved before the list is read again. That name lived in
  the old page's frame; now the Info tab sets it and the layout clears it when the stored
  name matches. No test checks this "at once" moment (a mutation that drops it stays green);
  it was untested before W1 too.
- **Local mode: the spinner and the redirect of an unknown id are in the layout**, so no top
  bar shows before the redirect.
- **`titleSwitcher.test.tsx` stays next to `$id.tsx`**: it tests the layout. The other five
  files moved into `$id/` (`index.test.tsx`, `index.cloud.test.tsx`, `index.stories.tsx`,
  `index.stories.test.tsx`, `saveFailed.cloud.test.tsx`).
- **A switch from the title keeps the tab** (`tabSuffix`, as on the tag page). With only the
  Info tab this changes nothing yet; W2's Items tab needs it.
- Two guard tests named the old file: `lib/backTarget.levels.test.ts` (the new route
  `/settings/household/locations/$id/`, level 6) and `lib/catalogNameReads.guard.test.ts`
  (the location name reads, split between the two files).

## PR W2 — the location Items tab (release W)

Design 3, 4, 5. Needs L1 ACTIVE before release W.

- [x] **W2.1 Local op.** `setLocationItems(locationId, addIds, removeIds)` in `db/operations.ts`:
  one `rw` transaction over `items`, `itemStocks`, `inventoryLogs`, `carts`, `cartItems`, reusing
  the bodies of `addItemToLocation` and `removeItemFromLocation`. Tests in
  `operations.test.ts`: a thrown write in the middle leaves nothing written.
- [x] **W2.2 Hook.** `useSetLocationItems` (`hooks/useItemStocks` or `useLocations`), dual mode.
  Cloud: the new document; the answer goes into the location's `ItemStocks` cache; refetch what
  `removeItemFromLocation` refetches today. Hook entry in the code reference.
- [x] **W2.3 Shared draft for Items tabs.** `useItemTickDraft` on top of `useRelationDraft`:
  `added`, `removed`, optional `amounts`, the clean-up on a new saved list, `reset(sent)`, a
  `SaveControl`. Pure tests for the clean-up. The layout's leave guard counts it as dirty.
- [x] **W2.4 The tab.** `$id/items.tsx` and the tabs row (`DetailTabs`: Info · Items). Rows:
  `ItemCard` `showStock={false}` with a checkbox; groups by the SAVED list; `ItemListToolbar`
  with the URL keys of the other tabs and sort key `location-items`; `SelectAllCheckbox` over the
  shown rows; Save in the save slot. Story + story test.
- [x] **W2.5 Create.** `NewItemDialog` with `context` `catalogOnly: true`; the new id enters
  `added`. `items.createReadOnly` for a household `member`.
- [x] **W2.6 The confirm.** When `removed` is not empty, Save opens a confirm that lists the
  items with the on-hand amount at {location} and "in a cart" (counts with the same location
  filter as the delete), items with stock first. The leave dialog's Save opens it on top.
- [x] **W2.7 Roles** (design 5, the role table). `roleAt(id)` of THIS location. Participant:
  saved ticks disabled with the note; viewer: all disabled with the note; no role: no Items tab
  (and `/items` redirects to the Info tab). Update
  `docs/global/code-reference/routes-location-roles-household.md`.
- [x] **W2.8 Activity text** for `LOCATION_ITEMS_UNSTOCKED` ("{actor} removed {count} items from
  {location}"), EN and TW.
- [x] **W2.9 Design guide.** Design section 8: the location page rows of `forms.mdx`,
  `detail-page-top-bar.mdx`, `permissions.mdx`.
- Tests: `$id/items.test.tsx` (local: tick, Save, the pantry of that location shows the item at
  0; untick a stocked item, confirm, the stock and its logs are gone), `$id/items.cloud.test.tsx`
  (roles; a failed save keeps the draft; the leave dialog).
- E2E: `e2e/tests/settings/locations.spec.ts` (local, cloud): *user can stock several items at a
  new location with one Save*; *user sees the confirm before an item with stock is removed*;
  cloud: *location participant cannot untick a saved item*, *location viewer sees the ticks
  disabled*; leaving with a draft asks. `e2e/tests/a11y.spec.ts` (local): the Items tab light and
  dark, the confirm with `checkDialogA11y`.
- Screenshots (390 px and desktop): the Info tab with the new tabs row; the Items tab with a
  draft (Save on); the confirm; the participant view; the viewer view.
- Gate: focused.

### As built: W2 (2026-12-19)

- **The data is the catalog joined with the page's location** (`useItemsAtLocation`,
  `hooks/useLocationItems.ts`). Cloud reads `PantryData` with the page's id, so no new query
  and no new `QUERIES_BY_KIND` row; live `STOCK` and `CATALOG` events refetch it.
- **The confirm counts cart rows with `AllCartItems`** (cloud) or `getCartItemsAtLocation`
  (local), filtered by `parseCartId(...).locationId`: the filter the remove deletes by. It
  reads only while the confirm is open. The on-hand amount is `getCurrentQuantity` with the
  tracking unit.
- **`save()` waits for the confirm.** With removals it opens the confirm and answers only when
  it closes (Confirm → the write's result, Cancel → `false`), so the unsaved dialog's Save
  opens the confirm on top and leaves only after a good save.
- **`useLayoutTabSave`** is `useRelationTabSave` for any layout; `useRelationTabSave` now calls
  it with `useItemLayout()`. W3 and W4 use it with their own layouts.
- **Roles read `roleAt(id)` in both modes.** Local `usePermissions` answers `organizer`, so
  the page has no mode branch, and the role test runs on local data with
  `test/rolePermissions.ts` (`$id/items.roles.test.tsx`), not with Apollo mocks.
- **A page with no Items tab shows no tabs row** (the "No access" owner or manager): one tab
  alone is not a tab row.
- **Create needs both rights:** the catalog right (`canEditCatalog`) and participant or
  higher at the location, because the new item enters the draft to be stocked there.
- **The copied due date (open question of L1) shows no warning.** `ItemCard` shows an expiry
  only when `getCurrentQuantity(item) > 0`, and a new row has 0 on hand. No change.
- The local op checks the two lists with `setItemsProblem` first, the server's check.
- Activity text (W2.8) was already done in L1.

**What the plan got wrong (W2):**

| Plan said | What happened |
|---|---|
| `useItemTickDraft` with optional `amounts` | No `amounts` yet: only W4's recipe tab needs them, and W2 has no caller to test them. W4 adds them |
| `$id/items.cloud.test.tsx` for roles, a failed save and the leave dialog | Roles: `$id/items.roles.test.tsx` on local data with the role override (no `MockedProvider` needed, since roles are the only cloud part). The leave dialog and a failed save (the draft stays) are in `$id/items.test.tsx` |
| nothing about the route tree | `routeTree.gen.ts` is committed and only the Vite plugin writes it; a test run does not. It was regenerated with `@tanstack/router-generator` by hand |
| nothing about the guards | `lib/backTarget.levels.test.ts` (a row for `/settings/household/locations/$id/items`), `lib/catalogNameReads.guard.test.ts` (the location name reads), and `locales.test.ts` refused "這個地點" (this location) in the Add Item note |

## PR W3 — the tag and vendor Items tabs move to drafts (release W)

Design 2, 3.

- [x] **W3.1 Local ops and hooks.** `setTagItems`, `setVendorItems` in `db/operations.ts` (one
  `rw` transaction over `items`); `useSetTagItems`, `useSetVendorItems`, dual mode.
- [x] **W3.2 The tabs.** `tags/$id/items.tsx`, `vendors/$id/items.tsx`: `useItemTickDraft`,
  Select all, Save in the layout's save slot, groups by the saved list, the layout's leave guard.
  Create from search: unchanged (`catalogOnly`, not ticked). A household `member`: unchanged.
- [x] **W3.3 Design guide** rows for these two tabs (design section 8), and *While a save runs*.
- Tests: update `items.test.tsx` of both tabs (a tick writes nothing; Save writes once);
  `catalogItemsReadOnly.test.tsx`; `unsavedDialogSave.cloud.test.tsx` gains an Items tab case.
- E2E: `e2e/tests/settings/tags.spec.ts`, `e2e/tests/settings/vendors.spec.ts`,
  `e2e/tests/settings-global-pages.spec.ts` (local, cloud; their tick steps now press Save, page
  objects `TagDetailPage.ts`), `e2e/tests/unsaved-dialog-save.spec.ts` (local),
  `e2e/tests/a11y.spec.ts` (local).
- Screenshots: the tag Items tab with a draft (Save on), before and after.
- Gate: focused.

### As built: W3 (2026-12-19, #687)

- **Hooks:** `useSetTagItems`, `useSetVendorItems` in `hooks/useSetCatalogItems.ts`. Cloud
  selects `id` and `tagIds` or `vendorIds`, so the cache updates each named item; then it reads
  `GetItems` and the count queries again by name. Local: `setTagItems`, `setVendorItems` in
  `db/operations.ts` (one shared body, one `rw` transaction over `items`). An id no item holds
  is skipped in both lists (the server refuses an unknown ADDED id; locally the item list is the
  only source, so a skip is enough).
- **The tabs copy the location tab's shape:** `useItemTickDraft` with `canEdit: canEditCatalog`
  (no `canRemoveSaved`: a household manager may untick anything), the form lock, Select all
  over the shown rows, `TopBarSaveButton` in the layout's slot, `useLayoutTabSave`. No confirm:
  a removal takes only the link. The too-many note reuses `settings.locations.items.tooMany`
  (the text names no location).
- **Create from search is unchanged:** the create itself carries the tag or vendor, so the new
  item is saved with it at once and shows ticked. It does not enter the draft. Create is off
  while a Save runs.
- `test/setup.ts` stubs the two new mutation hooks: the tab tests render with no
  `ApolloProvider`, and the real `useMutation` needs one.
- E2E: `settings/tags.spec.ts` presses Save after a tick and reads the result after a reload;
  `settings/vendors.spec.ts` gained *user can give a vendor to an item with one Save on the
  Items tab* (local and cloud; cloud runs `setVendorItems` on real SQL). The vendor setup moved
  into `seedShopAndMango`.

**What the plan got wrong (W3):**

| Plan said | What happened |
|---|---|
| `settings-global-pages.spec.ts` and `unsaved-dialog-save.spec.ts` tick on these tabs and need Save | Neither ticks on a tag or vendor Items tab (they only open it). They ran unchanged. The dialog's Save for an Items tab draft is covered in `unsavedDialogSave.cloud.test.tsx` |
| page object `TagDetailPage.ts` only | There is no vendor detail page object; the new vendor test uses the labels directly |
| "Create from search: unchanged (`catalogOnly`, not ticked)" | The create already sends the tag or vendor, so the new row IS ticked (and saved). Unchanged means that: it still writes at once, outside the draft |

## PR W4 — the recipe and shelf Items tabs move to drafts (release W)

Design 2, 3.

- [x] **W4.1 Recipe.** `recipes/$id/items.tsx`: ticks and amounts in the draft (`amounts`); Save
  sends ONE `updateRecipe` built from the latest saved list plus the draft. A new row gets
  `consumeAmount || 1`.
- [x] **W4.2 Shelf.** `shelves/$shelfId/items.tsx`: the draft; Save sends ONE `updateShelf`
  with `itemIds` from the latest saved list plus the draft (no repeated id). Household member:
  unchanged.
- [x] **W4.3 Design guide** rows for these two tabs.
- Tests: the two `items.test.tsx` files; a recipe amount change writes nothing until Save.
- E2E: `e2e/tests/settings/recipes.spec.ts`, `e2e/tests/settings/shelves.spec.ts` (local,
  cloud; page object `RecipeDetailPage.ts`), `e2e/tests/a11y.spec.ts` (local).
- Screenshots: the recipe Items tab with a changed amount (Save on), before and after.
- Gate: focused.

### As built: W4 (2026-12-19, #690)

- **`useItemTickDraft` gained the two options W4 needed:** `savedAmounts` (the draft keeps
  `amounts`, a changed amount per ticked id, and `setAmount`) and `canAddId` (a row that may not
  be ticked on). An amount counts only while its row is ticked and differs from the saved one;
  that clean-up is stored, so a dropped amount does not come back when the saved amount moves
  again. A changed amount alone makes the draft dirty, so the leave guard asks.
- **The recipe tab:** Save sends ONE `updateRecipe` with `draft.shown` (the saved list of the
  latest render plus the draft) and, for each id, the draft amount, else the saved amount, else
  `consumeAmount || 1`. `canAddId` refuses a non-consumable item, so "Select all shown" leaves it
  out; a saved old link to one keeps its tick and can be taken off and put back (the server
  accepts a link the recipe already holds). The per-row spinner on the amount buttons is gone:
  the whole list locks while Save runs.
- **The shelf tab:** Save sends ONE `updateShelf` with `itemIds: draft.shown` (no repeated id;
  saved order first, then the new ticks). A filter or system shelf has no draft and no Save.
- **Create from search writes at once on both tabs, as before** (the same as W3): it sends the
  SAVED list plus the new item, so the draft is not sent and stays a draft. Create is off while
  a Save runs.
- No server change. No `MAX_SET_ITEMS` note on these tabs: they do not send id lists to the new
  mutations.

**What the plan got wrong (W4):**

| Plan said | What happened |
|---|---|
| Tests: "the two `items.test.tsx` files" | Also `saveFailed.cloud.test.tsx` (the recipe and shelf failures moved into the "a failed Save keeps the draft" table) and `unsavedDialogSave.cloud.test.tsx` (the dialog's Save for both tabs) |
| `useItemTickDraft` only needs `amounts` | It also needed a per-row add rule (`canAddId`): the recipe tab must not tick a non-consumable item, and "Select all shown" must skip it |
| E2E `shelves.spec.ts` covers the tab | It had no Items tab test. It gained *user can put two items on a selection shelf with one Save* (local and cloud) |

---

## Traps (read before each PR)

- **The location page's tab is about THAT location**, not the active one. Never read
  `useActiveLocation()` on it.
- **Copy-on-add needs the caller's visible locations** (`locationIdsWithRole(ctx, 'viewer', …)`)
  as `addItemToLocation` passes them. Inside the transaction pass `tx`.
- **Publish after the commit**, one call, only the kinds really written.
- **The confirm's counts must use the same location filter as the delete** (items
  `CLAUDE.md`, *Remove from {location}*).
- **"The row does not exist" is not "the row was deleted"**: a just-created item stays in
  `added` until the catalog refetch lands (item relations save, *The draft*, the trap).
- **`TopBarSaveButton` needs the form id or an `onClick`**; check Save with Enter and a click in
  E2E (`expectSaveDone`).
- **Groups follow the saved list**, or a row jumps under the finger.
- `lint-staged` can rewrite a staged file: check the commit with `git show`.

## What the design may have got wrong (check in L1 and W2)

- `MAX_SET_ITEMS = 1000` is a guess. Count the items of the biggest template; a household with
  more items than the limit cannot Select all and Save in one go (the web turns Save off with a
  note).
- The copy-on-add copies the due date too. With 0 on hand, a copied due date may show an
  "expires" warning for an empty row. Check what the pantry shows for such a row; if it warns,
  the add path should leave `dueDate` empty (a question for the owner, not a silent change).
