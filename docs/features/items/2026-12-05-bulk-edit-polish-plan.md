# Plan: bulk edit polish

Date: 2026-12-05. Design: [`2026-12-05-bulk-edit-polish-design.md`](2026-12-05-bulk-edit-polish-design.md)
(decisions BP1 to BP20, the server contract in its section 4). Brainstorming (owner answers
P1 to P6): [`2026-12-05-brainstorming-bulk-edit-polish.md`](2026-12-05-brainstorming-bulk-edit-polish.md).

## Order

| PR | Branch | Tasks | Release |
|---|---|---|---|
| PR A, server | `feature/bulk-edit-polish-server`, from `develop` | A.1–A.6 | any release; additive only |
| PR B, web polish | `feature/bulk-edit-polish-web`, from `develop` | B.1–B.9 | any release; no server change; independent of PR A |
| PR C, web amounts | `feature/bulk-edit-polish-amounts`, from `develop` AFTER PR A and PR B are merged | C.1–C.6 | only after Railway shows PR A's deployment active |

PR C's web sends two new input fields. An older server refuses them in GraphQL validation,
so PR C must not reach users before PR A's server (root `CLAUDE.md`, *When the web needs a
server change first*). PR C also uses PR B's `StockNumberGrid`.

The design doc and this plan sit on `feature/bulk-edit-polish`. Merge that docs branch into
`develop` first, or rebase each PR on it; do not copy the docs.

## Rules for every task

- Read root `CLAUDE.md` first: *Verification Gate*, *Proving a Test Works*, *Commits*,
  *`lint-staged` Can Silently Revert Your Fix*, *A11y Testing*, and `e2e/CLAUDE.md`.
- TDD: write the failing test, run it, see it RED with the expected message, then make it
  green.
- **Mutation checks**: copy the green file to the scratchpad, break the named line, run the
  named test, see it RED, restore from the copy (never `git checkout --` on a branch with
  uncommitted work). Report the test name and the failure text.
- **Measure, do not quote** test counts: take a baseline on the unmodified tree first.
- One commit per task (more when a task holds two concerns), scope in the message, body in
  plain English, ending with the `Co-Authored-By` line. After each commit, check with
  `git show <sha> -- <file> | grep '<a line you added>'`.
- Every text a person reads is plain English (owner rule).
- Report each task in the five-section shape of root `CLAUDE.md`, *Pull Requests and Agent
  Reports*, including *What the plan got wrong*.

## The gate (after each task's commit, from the worktree root)

```bash
pnpm lint
pnpm build 2>&1 | tee <scratchpad>/build.log
grep 'TS6385' <scratchpad>/build.log && echo FAIL || echo OK
(cd apps/web && pnpm build-storybook)     # PR B and PR C; PR A may skip it when no web file changed
pnpm check
pnpm test
```

**E2E: a PR into `develop` runs only the spec files it touched, by path, plus
`a11y.spec.ts` when it changed UI** (root `CLAUDE.md`, owner rule 2026-12-05). Never
`--grep`. `local` for every named file; `cloud` for files in `CLOUD_SPECS`. One E2E run on
the machine at a time. Copy `test-results/` aside before any re-run. The full
`pnpm test:e2e:all` runs only on the release PR into `main`.

---

## PR A — server

### A.1 The log fake: `createMany`

**Files:** `apps/server/src/test/inventoryLogFake.ts`, `apps/server/src/test/fakeCopies.test.ts`
(the fake has no test file of its own; add `inventoryLogFake.test.ts` if the cases do not fit
there).

**What:** `inventoryLog.createMany({ data: rows })` inserts every row the way `create` does
(an id when none is given, the same column defaults), returns `{ count }`, and registers
with `runInTransaction`, so a rollback removes the rows.

**Failing tests first:** two rows in, `count: 2`, `findMany` returns both; inside a
`runInTransaction` callback that throws after `createMany`, the rows are gone.

**Mutation check:** make `createMany` insert only `data[0]` → the "two rows" test goes red.

**Commit:** `test(server): model inventoryLog.createMany in the log fake`

### A.2 The schema and the guard entry

**Files:** `apps/server/src/schema/item.graphql`, `apps/server/src/resolvers/live-publish.guard.test.ts`.

**What:** add `packedQuantity: Float` and `unpackedQuantity: Float` to `BulkItemStockInput`,
with the comments of design section 4. Change the guard entry to
`bulkUpdateItems: { kinds: ['CATALOG', 'STOCK', 'LOG'] }` with the comment "LOG only when an
amount write changed an on-hand total (bulk edit polish)".

**Check:** `pnpm codegen`, then `grep -c packedQuantity apps/server/src/generated/graphql.ts`
is above its old value (codegen is all-or-nothing; read the output, not the log). The web
documents need no change: `BulkUpdateItems` passes `$input` whole.

**Note:** the guard test only checks that the field is in a list. A.4's tests prove the
real calls.

**Commit:** `feat(server): add packed and unpacked amounts to the bulk stock input`

### A.3 The checks

**Files:** `apps/server/src/resolvers/itemBulk.resolver.ts` (`stockKeysThatWrite` l.84,
check 9 l.232–292, check 9b l.294–311, check 10 l.313–336),
`apps/server/src/resolvers/item-bulk.resolver.test.ts`.

**What:** design section 4, *Checks*: the two keys count as `stock` keys (check 1 still asks
`member` for a `stock`-only call); amounts with any conversion → `BAD_USER_INPUT`; check 9b
also on `unpackedQuantity`; `stockNumbers` carries the two keys into `checkStockConversions`;
the bulk-only whole-packed rule for an item that ends not consumable
(`INVALID_STOCK_CONVERSION`). Do NOT change `checkStockConversions` itself.

**Failing tests first** (each refusal compares the whole store before and after):

| Test | Fixture that lets it fail | Expect |
|---|---|---|
| a member who is a participant, `stock: { packedQuantity: 2 }` only | the member has no `manager` role | passes the checks |
| `packedQuantity` + one `stockConversions` row | Consumable off, one measurement item | `BAD_USER_INPUT`, nothing written |
| `unpackedQuantity: 5` on a "g" item and a "ml" item | two measurement items | `UNITS_DIFFER` |
| `packedQuantity: 2` on a "g" item and a "ml" item | the same two items | passes (packages are packages) |
| `unpackedQuantity: 2` on a non-consumable item | one stored non-consumable item | `INVALID_STOCK_CONVERSION` |
| `unpackedQuantity: 0` on a non-consumable item | the same | passes |
| `packedQuantity: 1.5` on a non-consumable item; the same on a consumable item | one of each | refused / passes |
| `packedQuantity: -1`; `packedQuantity: NaN` is not sendable through GraphQL, so test `-1` only | — | `INVALID_STOCK_CONVERSION` |
| `packedQuantity: 1.5` with `settings.consumable: false` on a consumable item | the item ENDS not consumable | `INVALID_STOCK_CONVERSION` |

**Mutation checks:**

- leave the two keys out of `stockKeysThatWrite` → "a member … packedQuantity only" goes red
  (`NOTHING_TO_CHANGE`).
- drop the new check-9 refusal → "packedQuantity + one conversion" goes red.
- drop `unpackedQuantity` from the 9b condition → "g and ml" goes red.
- drop the whole-packed rule → "1.5 on a non-consumable" goes red.

**Commit:** `feat(server): check packed and unpacked amounts in bulkUpdateItems`

### A.4 The amount write, the logs and `LOG`

**Files:** `itemBulk.resolver.ts` (the transaction l.384–439, the live events l.441–466),
`item-bulk.resolver.test.ts`. Reuse `stockCountChange` and `STOCK_COUNT_LOG_KEY` from
`@p1i/types`, as `itemStock.resolver.ts` does.

**What:** design section 4, *The transaction* and *Live events*: for an amount write, the
lock (`$queryRaw … ORDER BY "itemId" COLLATE "C" FOR UPDATE`, `Prisma.join` for the id list; `itemId` order, the order of `consumeRecipes` and `checkout`), before rows,
`updateMany`, after rows, the package sizes read after the settings write, one
`createMany` of log rows. Then `publishChange(ctx, ['STOCK', 'LOG'], [{ locationId }])` when
a log row was written, else the old `STOCK` call. The test file's `$queryRaw` stub: copy the
one `itemStock.resolver.test.ts` uses (l.106, `async () => []`), and record its calls so a
test can see the lock ran inside the transaction.

**Failing tests first:**

| Test | Fixture that lets it fail |
|---|---|
| each changed item gets ONE log row with its own `delta` | 3 picked items with packed 1, 2 and 5; set packed 2: two rows (deltas +1 and −3), none for the item already at 2 |
| `quantity` and `delta` are in packages and use `amountPerPackage` | an item with `amountPerPackage: 500`, packed 1, unpacked 250; set unpacked 0: delta −0.5 |
| the log's `userId`, `locationId` and `logKey` | two locations; the item stocked at both; only `locationId` gets a row |
| a Target-only call writes no log and publishes no `LOG` | the same 3 items |
| `LOG` and `STOCK` in one `publishChange` call, only after the commit | spy on `publishChange`; a call whose amounts change nothing publishes `STOCK` only |
| a throw after `createMany` rolls the logs back | a fake `recipeItem.deleteMany` that throws (Consumable off is not allowed with amounts, so use a recipe update that throws inside the transaction) |
| the lock runs before the before-read, inside the transaction | the recorded `$queryRaw` call order |

**Mutation checks:**

- use `before` for both sides of `stockCountChange` → the "one log row" test goes red.
- read `amountPerPackage` before the settings write is not testable here (amounts and a unit
  change are not sent together); state that it is a negative control.
- publish `['STOCK']` only → the `LOG` test goes red.
- move `createMany` outside the transaction → the rollback test does NOT go red (as
  built: a throw stops the code before a write placed after the commit). The lock-order
  test records whether the log write ran inside the transaction, and THAT test goes red.
  The rollback test goes red when the log store is left out of the fake's rollback
  stores.

**Commit:** `feat(server): write a stock count log for each bulk amount change`

### A.5 Real SQL

**Files:** `e2e/tests/bulk-update-items-api.spec.ts` (cloud and `cloud-neon`, no browser).

**What:** one new test: 3 items stocked at one location with packed 1, 2, 5; one call sets
`packedQuantity: 2`; read back the three rows (`itemStocks`) and the logs (`itemLogs` per
item): two `stockCount` rows, deltas +1 and −3. This is the first real-SQL run of the lock
query with an id list. Then a refusal: `unpackedQuantity` with "g" + "ml" items writes no row.

**Mutation check:** comment out the `createMany` → the test goes red.

**Commit:** `test(e2e): bulk amount writes and their logs on real SQL`

### A.6 Docs and the gate

**Files:** root `CLAUDE.md` (*Live updates*: the `bulkUpdateItems` sentence now has `LOG`;
the *Authorization* line about `bulkUpdateItems` names the amount fields as location fields),
the first design's section 6 (a pointer: "changed by bulk edit polish, BP20"), this design
(*As built: PR A*), `docs/INDEX.md`.

**Final phase:** the gate above, then E2E by path:

```bash
pnpm test:e2e --project=cloud e2e/tests/bulk-update-items-api.spec.ts e2e/tests/item-logs.spec.ts
E2E_DATABASE=neon pnpm test:e2e --project=cloud-neon e2e/tests/bulk-update-items-api.spec.ts
```

(As built: the `cloud-neon` project refuses to start without `E2E_DATABASE=neon`; this
line said the command without it.)

No UI change, so no `a11y.spec.ts`. Report: counts before and after (live guard fields,
server tests), the Neon time of the 200-item call if measured.

**Commit:** `docs(items): record bulk edit polish PR A as built`

---

## PR B — web polish

### B.1 `SectionHeading`

**Files:** `apps/web/src/components/shared/SectionHeading/{SectionHeading.tsx,index.ts,SectionHeading.stories.tsx,SectionHeading.stories.test.tsx,SectionHeading.test.tsx}`;
then the copies: `components/item/ItemForm/ItemForm.tsx` (l.777, l.835),
`components/item/NewItemDialog/NewItemDialog.tsx` (the private function at l.95),
`components/tag/TagTypeSection/TagTypeSection.tsx` (l.144),
`routes/settings/household/shelves/$shelfId/filters.tsx` (l.186, l.249, l.323, l.362).

**What:** design BP14. First compare every copy's classes with the component. Replace only
the copies with the same look; keep each one's spacing through `className` (`pt-2` or
`my-2`) and its level through `as`; keep each `id`.

**Failing tests first:** `SectionHeading.test.tsx`: the default level is `h3`; `as="h2"`
renders an `h2`; there are two `aria-hidden` lines (or two `div`s with
`bg-accessory-emphasized`); `id` reaches the heading.

**Guard for the swap:** the existing tests that find these headings by role and level
(`ItemForm.test.tsx`, `NewItemDialog.test.tsx`, `TagTypeSection.test.tsx`, the shelf filters
tests) must stay green with no edit. A test that needs an edit means the level or the text
changed: stop and report.

**Mutation check:** make the default `as` an `h2` → the level test goes red, AND at least one
`NewItemDialog` test that queries `heading, { level: 3 }` goes red (that proves the callers
use the component).

**Commit:** `refactor(web): share the centered section heading`

### B.2 `StockNumberGrid` and the quick edit dialog

**Files:** `apps/web/src/components/item/StockNumberGrid/` (component, `index.ts`, story,
smoke test, `StockNumberGrid.test.tsx`), `components/item/QuickUpdateDialog/QuickUpdateDialog.tsx`
(the grid from l.804).

**What:** design BP13. Move the quick edit rows onto `StockNumberGrid` / `StockNumberRow`
with NO change in the DOM: the same classes, the same cell order, the progress bar still a
`col-span-3` cell, "Expires on" still a fragment.

**Failing tests first:** `StockNumberGrid.test.tsx`: the container has
`grid-cols-[auto_auto_auto]`; a row with no `end` still renders 3 cells; `below` is
`col-span-3`.

**Guard for the move:** `QuickUpdateDialog.test.tsx` (the one-grid test, the row order
tests with `expectDocumentOrder`, the size tests) must pass with no edit.

**Mutation check:** make `StockNumberRow` skip the empty end cell → the "3 cells" test goes
red. **Corrected while building:** no existing quick edit test went red (the "one grid" test
uses `closest('.grid')`, and the order tests check DOM order, not columns). A new test in
`QuickUpdateDialog.test.tsx` checks that every grid row keeps three cells for a
non-consumable item; it goes red with this mutation.

**Commit:** `refactor(web): share the stock number grid of the quick edit dialog`

### B.3 The bulk dialog: grid and headings

**Files:** `components/item/BulkEditDialog/BulkEditDialog.tsx` (`numberRow` l.464–518, the
three `h3` l.566, l.614, l.681), `BulkEditDialog.test.tsx`, its stories.

**What:** BP13 and BP15. Target and Refill go in a `StockNumberGrid`; Reset is the row's
`end`; the error is `below`. The three headings become `SectionHeading`. The member note,
the numbers note and Active here keep their places.

**Failing tests first:** the Target and Refill steppers are in one element with
`grid-cols-[auto_auto_auto]`; Reset is in column 3 (the third child of its row); the three
headings are `h3`s inside a `grid-cols-[1fr_auto_1fr]` element.

**Mutation check:** put Refill back in its old flex row → the grid test goes red.

**Commit:** `style(bulk-edit): use the quick edit grid and the centered headings`

### B.4 `ListHeaderRows`, `variant="row2"`, and the cart page

**Files:** `components/shared/ListHeaderRows/` (component, `index.ts`, story, smoke test,
`ListHeaderRows.test.tsx`), `components/item/ItemListToolbar/ItemListToolbar.tsx` (a
`variant` prop), `routes/shopping/$vendorId.tsx` (l.482–572).

**What:** BP4 and BP5. The cart page moves onto `ListHeaderRows` with no visible change (it
is the model).

**Failing tests first:** `ListHeaderRows.test.tsx`: row 1 inside a `Toolbar`; with
`selectBar`, row 1 is NOT rendered and the bar is; the line comes after row 2; `sticky` adds
`sticky top-0` and `bg-background-base`. `ItemListToolbar`: `variant="row2"` gives
`bg-transparent` and `border-none` on its own `Toolbar`.

**Guard:** `routes/shopping/$vendorId.test.tsx` stays green with no edit.

**Mutation check:** render `row1` even when `selectBar` is given → the "replaces" test goes
red.

**Commit:** `feat(web): add the shared list header rows`

### B.5 The four pantry lists: two rows, the bar in row 1

**Files:** `components/pantry/PantryListView.tsx` (l.269–328, l.476–485),
`ShelfDetailView.tsx` (l.610–682, l.792), `VendorDetailView.tsx` (l.312–371, l.436),
`RecipeDetailView.tsx` (l.332–391, l.456), `components/pantry/SelectModeBar/SelectModeBar.tsx`,
`ItemListToolbar.tsx` (delete `stackOnPhone`, `childrenFirst`, the `useMediaQuery` call),
their tests and stories.

**What:** BP1 to BP3, BP7, BP8. Every list: `grid-rows-[auto_1fr]`, `ListHeaderRows` with
`row1`, `row2` and, while `bulk.active`, `selectBar={<SelectModeBar …/>}`. Select moves to
the end of row 2 on the Pantry list. `SelectModeBar`: no `size="sm"`; Select all shown
`neutral-outline`; the `border-t-2` goes (the row look comes from `ListHeaderRows`).

**Failing tests first** (one shared table test over the four lists, or one per list):

| Test | Fixture |
|---|---|
| the Pantry list: Add is in row 1, Select is the last button of row 2 | local, a participant |
| in Select mode the switcher, view toggle and Add are gone; the bar's count, Select all shown, Cancel and Edit are in the first row; row 2's sort button is still there | 2 items, one picked |
| no element with `border-t-2` (the old bottom bar) is rendered | the same |
| Select all shown has the `neutral-outline` classes; no bar button has the `sm` size classes | the same |
| the shelf view's 1px line is outside the scroll element | a shelf with 2 items |

Delete the tests of `stackOnPhone` and the phone Tab order; say in the report which ones,
and why (no caller left). **Corrected while building:** there is no
`ItemListToolbar.test.tsx`. The two Tab order tests are in
`components/pantry/bulkSelect.test.tsx` (*Pantry list toolbar Tab order*); they became one.

**Mutation check:** pass `row1` instead of `selectBar` in Select mode in `PantryListView` →
"the switcher … gone" goes red.

**Commit:** `feat(pantry): two toolbar rows on every list, and the Select mode bar in row 1`

### B.6 Esc ends Select mode

**Files:** `hooks/usePantryBulkEdit.ts`, `hooks/usePantryBulkEdit.test.tsx` (new; the hook
has no test file today), `components/item/ItemListToolbar/ItemListToolbar.tsx` (l.178: call
`e.preventDefault()` only when the search had text), `components/pantry/SelectModeButton/SelectModeButton.tsx`
(forward a ref for BP12).

**What:** BP11 and BP12.

**Failing tests first** (through `PantryListView` in the route tree, local mode):

| Test | Expect |
|---|---|
| Select mode on, focus on a card checkbox, Esc | Select mode ends; the focus is on the Select toggle |
| search open with text "mi", focus in it, Esc | the search is empty; Select mode is still on |
| the same, Esc a second time | Select mode ends |
| the bulk dialog open, Esc | the dialog closes; Select mode is still on |
| the sort menu open (a real Radix `DropdownMenu`), Esc | the menu closes; Select mode is still on |
| a `keydown` Escape with `isComposing: true` | Select mode stays |
| Cancel | the focus goes to the Select toggle |
| Select mode off, Esc | nothing happens (no listener) |

**Mutation checks:**

- drop the `defaultPrevented` check → the dialog test AND the sort menu test go red.
- make the search handler always call `preventDefault` → the "second Esc" test goes red.
- remove the listener cleanup → "Select mode off, Esc" stays green: a negative control; say
  so. Instead check with a spy that `removeEventListener` runs on end. **Corrected while
  building:** a spy on `document.removeEventListener('keydown', …)` passes before the
  feature exists (Radix and other parts of the page remove keydown listeners too). The test
  instead ends the mode, focuses the search toggle and presses Esc: a listener left behind
  moves the focus to the Select toggle, so the test goes red.

**Commit:** `feat(pantry): leave Select mode with Esc`

### B.7 The Settings item tabs keep their toolbar on screen

**Files:** `routes/settings/household/{shelves/$shelfId,vendors/$id,recipes/$id,tags/$id}/items.tsx`
(the `ItemListToolbar` and the line after it), their tests.

**What:** BP6: wrap the toolbar and its line in `ListHeaderRows` with `sticky` and no
`row1`; `variant="row2"`. The `max-w-2xl` column stays.

**Failing tests first:** on each page the element that holds the search button has the
classes `sticky` and `top-0`, and the 1px line is inside it.

**Mutation check:** drop `sticky` from one page → that page's test goes red.

**E2E check (B.9):** a test in `settings-global-pages.spec.ts` (or the tag items spec) seeds
enough items to scroll, scrolls the list to the bottom, and checks the search button is
still in the viewport (`toBeInViewport`).

**Commit:** `fix(settings): keep the item tab toolbar on screen while the list scrolls`

### B.8 The design guide

**Files:** `apps/design/src/content/docs/patterns/list-toolbars.mdx` (new),
`apps/design/astro.config.mjs` (the `Patterns` list), `patterns/forms.mdx`,
`accessibility/keyboard-navigation.mdx`, `components/button.mdx`, `tokens/layout.mdx`.

**What:** design section 8. Plain English, short sentences, tables. A code sample per rule
(`ListHeaderRows`, `SectionHeading`).

**Check:** `pnpm design:build` passes and the new page is in the sidebar of the built site.

**Commit:** `docs(design): the list toolbar rows and the section heading rule`

### B.9 Docs, E2E and the gate

**Files:** `e2e/tests/bulk-edit-items.spec.ts` (Esc; the bar in row 1; the 320 px bar does
not cut a button; the narrow phone test that M2 added now checks the two-row layout),
`e2e/tests/a11y.spec.ts` (the Select mode scans now show the bar in row 1; add a scan of
the shelf view in Select mode at 390 px), `apps/web/src/components/CLAUDE.md`
(`ListHeaderRows`, `SectionHeading`, `StockNumberGrid`, the bar, Esc; remove `stackOnPhone`),
`apps/web/src/hooks/CLAUDE.md` (`usePantryBulkEdit`: Esc), this design (*As built: PR B*),
`docs/INDEX.md`.

**Final phase:** the gate, then E2E by path, `local` and `cloud` (all of these are in
`CLOUD_SPECS` except `a11y.spec.ts`):

```bash
FILES="e2e/tests/bulk-edit-items.spec.ts e2e/tests/shelves.spec.ts e2e/tests/vendors-group.spec.ts \
  e2e/tests/recipes-group.spec.ts e2e/tests/shopping.spec.ts e2e/tests/item-list-state-restore.spec.ts \
  e2e/tests/quick-edit-stock-settings.spec.ts e2e/tests/settings-global-pages.spec.ts \
  e2e/tests/settings/tags.spec.ts e2e/tests/settings/vendors.spec.ts e2e/tests/settings/recipes.spec.ts \
  e2e/tests/settings/shelves.spec.ts"
pnpm test:e2e --project=local $FILES e2e/tests/a11y.spec.ts
pnpm test:e2e --project=cloud $FILES
```

Confirm the selection with `--list` first. Then `pnpm design:build`.

**Commit:** `docs(items): record bulk edit polish PR B as built`

---

## PR C — web amounts (after PR A is live)

### C.0 Check the server first

Before any code: confirm with the owner (or the Railway dashboard) that PR A's deployment
is active. Then `pnpm codegen` and check
`grep -c packedQuantity apps/web/src/generated/graphql.ts` is above 0 for
`BulkItemStockInput`.

### C.1 The pure rules

**Files:** `apps/web/src/lib/bulkItemEdit.ts`, `bulkItemEdit.test.ts`.

**What:** `bulkFieldState` for `packedQuantity` and `unpackedQuantity` (the values of the
picked items' rows at the active location); `bulkInput` puts the changed amounts in
`stock`; `unpackedAllowed(items)` = every item consumable AND `sameTrackingUnit` (BP18);
`packedMustBeWhole(items)` = any item not consumable (BP19).

**Failing tests first:** Mixed when two items differ; the common value when they agree;
`bulkInput` sends only the changed keys; `unpackedAllowed` false for one non-consumable
item, false for "g" + "ml", true for "bag" + "bottle"; `packedMustBeWhole` true for a mix.

**Mutation check:** make `unpackedAllowed` ignore `consumable` → the non-consumable test
goes red.

**Commit:** `feat(bulk-edit): the rules for packed and unpacked amounts`

### C.2 The local batch with logs

**Files:** `apps/web/src/db/operations.ts` (`BulkUpdateItemsBatchInput`, `STOCK_BULK_KEYS`
l.782, `checkBulkInput`, `checkStockNumbers`, `bulkUpdateItemsBatch` l.938),
`db/operations.test.ts` (or the bulk test file beside it).

**What:** design section 5. The transaction gets `db.inventoryLogs`. Each item: the row
before, the write, the row after, `stockCountChange(before, after, item.amountPerPackage)`
with the item read after the settings write, then one `db.inventoryLogs.add` like
`updateItem` (l.565–576).

**Failing tests first** (real Dexie, `fake-indexeddb`):

| Test | Fixture |
|---|---|
| one `stockCount` row per changed item, none for an unchanged one | 3 items, packed 1, 2, 5; set 2 |
| `delta` uses `amountPerPackage` | an item with 500 per package, unpacked 250 → 0 |
| amounts + a conversion → refused, nothing written (logs too) | Consumable off |
| unpacked 2 for a non-consumable item → refused | — |
| packed 1.5 for a non-consumable item → refused | — |
| a failed write after the logs rolls the logs back | a recipe update that names a missing item |

**Mutation check:** drop `db.inventoryLogs` from the transaction table list → Dexie throws
`NotFoundError` / the log test goes red; drop the "amounts + conversion" check → that test
goes red.

**Commit:** `feat(local): bulk amounts and stock count logs in the Dexie batch`

### C.3 The hook

**Files:** `apps/web/src/hooks/useItems.ts` (`useBulkUpdateItems` l.1461), its test.

**What:** after a local save also invalidate the log queries the Log tab reads (copy what
`useUpdateItem` does, or find the key in `hooks/useInventoryLogs.ts`; `hooks/useItemLogs.stockCount.test.tsx` shows how a quick edit row reaches the Log tab; if
`useUpdateItem` invalidates none, say so and check how the Log tab sees a new quick edit
row). Cloud: the live `LOG` event covers other tabs; check that this tab's Log tab refetches
when it mounts (it may already, through `cache-and-network`).

**Failing test first:** a local bulk amount save, then the item's log query returns the new
row without a reload.

**Commit:** `feat(bulk-edit): refresh the item logs after a bulk amount save`

### C.4 The dialog

**Files:** `components/item/BulkEditDialog/BulkEditDialog.tsx`, `BulkEditDialog.test.tsx`,
`BulkEditDialog.stories.tsx` (+ its smoke test), `apps/web/src/i18n/locales/{en,tw}.json`
(the five keys of design section 9).

**What:** BP18 and BP19: Packed (or Amount) and Unpacked rows at the top of the
"At {location}" `StockNumberGrid`, with Reset in column 3; the hidden-Unpacked line; the
whole-number error; the Consumable lock; the confirm rows and `logNote`.

**Failing tests first:**

| Test | Fixture |
|---|---|
| Packed shows Mixed when the rows differ, and a typed 2 is sent as `stock.packedQuantity: 2` only | 2 items, packed 1 and 3 |
| the label is "Amount (…)" when every item is not consumable, "Packed (…)" otherwise | two fixtures |
| Unpacked is hidden, with `unpackedHidden`, for "g" + "ml"; shown for "g" + "g" | two fixtures |
| Packed 1.5 with a non-consumable item shows the whole-number error and Update is off | a mix |
| changing Consumable turns Packed and Unpacked off and resets them | 2 consumable items |
| the confirm lists Packed under "At {location}" and shows `logNote` | — |
| a member (B21) sees Packed and Unpacked | `access.canEditCatalog: false` |

**Mutation checks:** drop Packed from the B12 lock → the Consumable test goes red; show
Unpacked always → the "g + ml" test goes red.

**Commit:** `feat(bulk-edit): set packed and unpacked amounts for many items`

### C.5 E2E

**Files:** `e2e/tests/bulk-edit-items.spec.ts`, `e2e/tests/a11y.spec.ts`.

**What:** `local` and `cloud`: pick 3 items, set Packed 2, Update; read back each item's
stock and its Log tab (one "stock count" row for the two that changed, none for the third).
A scan of the dialog with the Packed and Unpacked rows, light and dark.

**Mutation check:** send no `packedQuantity` from `bulkInput` → the read-back goes red.

**Commit:** `test(e2e): bulk packed amounts and their log rows`

### C.6 Docs and the gate

**Files:** `apps/web/src/components/CLAUDE.md` (the dialog's amount rows),
`apps/web/src/db/CLAUDE.md` (the bulk batch now writes `stockCount` rows; the table of who
writes that key), `apps/web/src/i18n/CLAUDE.md` (the `stockCount` row: one more writer),
this design (*As built: PR C*), `docs/INDEX.md` (✅).

**Final phase:** the gate, then:

```bash
pnpm test:e2e --project=local e2e/tests/bulk-edit-items.spec.ts e2e/tests/item-logs.spec.ts e2e/tests/a11y.spec.ts
pnpm test:e2e --project=cloud e2e/tests/bulk-edit-items.spec.ts e2e/tests/item-logs.spec.ts e2e/tests/bulk-update-items-api.spec.ts
```

**Commit:** `docs(items): record bulk edit polish PR C as built`
