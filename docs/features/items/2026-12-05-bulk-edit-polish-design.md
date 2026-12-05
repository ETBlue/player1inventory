# Design: bulk edit polish

Date: 2026-12-05. Status: PR A (server) merged into `develop` as #497 and deployed in release #500 (see *As built: PR A*); PR B (web polish) merged as #498 and deployed in release #500 (see *As built: PR B*); PR C (web amounts) built on `feature/bulk-edit-amounts-web` (see *As built: PR C*).
Branch: `feature/bulk-edit-polish`, from `develop` at `6c581408`.
Brainstorming log (the request, the owner answers P1 to P6, the defaults):
[`2026-12-05-brainstorming-bulk-edit-polish.md`](2026-12-05-brainstorming-bulk-edit-polish.md).
Plan: [`2026-12-05-bulk-edit-polish-plan.md`](2026-12-05-bulk-edit-polish-plan.md).

Earlier work on the same problem (newest first):

- 2026-12-05 Bulk edit items — [`2026-12-05-bulk-edit-items-design.md`](2026-12-05-bulk-edit-items-design.md)
  (decisions B1 to B22, `bulkUpdateItems`, Select mode). This design changes B2, B7, B8 and
  B12, and the server's "No `LOG`" rule (its section 6).
- 2026-12-04 Quick edit settings UX — [`2026-12-04-quick-edit-settings-ux-design.md`](2026-12-04-quick-edit-settings-ux-design.md)
  (the folding Stock settings section this design names as the "folds" heading style).
- 2026-11-25 Stock count log — `stockCountChange` and `STOCK_COUNT_LOG_KEY`
  (`packages/types/src/inventoryLog.ts`), written by `upsertItemStock` and local `updateItem`.
- 2026-08-27 Quick update stock settings — `docs/features/pantry/2026-08-27-brainstorming-quick-update-stock-settings.md`
  (the one `grid-cols-[auto_auto_auto]` grid of the quick edit dialog).

## 1. Goals

| As a | I want | So that I can |
|---|---|---|
| household owner, manager or member with a participant role here | the pantry toolbars to have the same two rows on every list | find sort, search and Select in the same place on the Pantry list and on a shelf, vendor or recipe view |
| the same person | Select mode to show its own bar where row 1 was | see the count and the actions at the top, next to the list I am picking from |
| the same person | to press Esc to leave Select mode | leave it without moving to the Cancel button |
| the same person | to set Packed and Unpacked for many items at once | count a shelf of items in one step (for example "every can here is 0 now") |
| the same person | each changed amount to show in the item's log | see later who counted what, the same as after a quick edit |
| household owner or manager | the dialog's number fields and headings to look like quick edit and the Info tab | read the dialog without learning a new layout |
| household owner or manager | the toolbar of a Settings item tab to stay on screen | search and filter without scrolling back up |
| app coder (a person or an AI agent) | shared components for the header rows, the section heading and the stock number grid | change one place and keep every page the same |
| app maintainer | the row and heading rules in the design guide | review a new page against a written rule |

## 2. Before and after

### App UI (household owner, manager, member)

| Where | Before | After (merged AND deployed) |
|---|---|---|
| Pantry list (`/`), phone | row 1: switcher, view toggle, Select, Add; below `sm` a second row with sort … search (`stackOnPhone`) | row 1: switcher, view toggle, Add. Row 2: sort, direction, relations, filters, search, Select at the end |
| Pantry list, desktop | one row: view toggle, sort … search, Select, Add | the same two rows as on a phone |
| shelf / vendor / recipe view | row 2 has `border-b-1`; the 1px line sits INSIDE the scroll area on the shelf view, so it scrolls away | row 2 has no border and no background; the line is under row 2, outside the scroll area, on all three |
| Select mode, every list | row 1 stays; a bottom bar holds "3 selected", Select all shown (ghost, small), Cancel (small), Edit (small) | row 1 is REPLACED by the bulk edit bar: "3 selected", Select all shown (`neutral-outline`), Cancel, Edit, all default size. No bottom bar. Row 2 stays (P3) |
| Select mode, keyboard | only Cancel or the Select toggle ends it | Esc ends it, when nothing else used the key (P4) |
| Bulk edit dialog, "At {location}" | Target and Refill in a flex row with `flex-1` labels, so the steppers sit far right | Target and Refill in the quick edit grid (`grid-cols-[auto_auto_auto]`), Reset in the third column |
| Bulk edit dialog, headings | three plain left `h3`s | three centered headings with a line left and right (Info tab style) |
| Bulk edit dialog, amounts (PR C) | no amounts | Packed (or Amount) and Unpacked at the top of "At {location}"; each changed item gets one stock count log row |
| Settings › shelf / vendor / recipe / tag › Items | the toolbar row scrolls away with the list | it stays on screen (`sticky`) |

### Frontend code (developer)

| Where | Before | After |
|---|---|---|
| `components/shared/ListHeaderRows` (new) | each list builds row 1, row 2 and the line by hand, with different classes | one component; every pantry list uses it |
| `components/shared/SectionHeading` (new) | 8 hand-written copies of the centered heading (`grid-cols-[1fr_auto_1fr]`) in 4 files, the private `SectionHeading` in `NewItemDialog` among them | one component with `as` (`h2` / `h3`) and `className` |
| `components/item/StockNumberGrid` (new) | the quick edit grid is inline in a 1426-line file; the bulk dialog has its own flex rows | one grid and one row component, used by both dialogs |
| `ItemListToolbar` | `stackOnPhone`, `childrenFirst` and `useMediaQuery` for the phone row order; callers pass `className="bg-transparent border-none"` for row 2 | `stackOnPhone` and `childrenFirst` deleted (no caller left); `variant="row2"` gives the row 2 look; its search Escape marks the event it used |
| `SelectModeBar` | a bottom `<section>` with `border-t-2` | the row 1 replacement, inside `ListHeaderRows` |
| `usePantryBulkEdit` | no keyboard handling | one `keydown` listener on `document` while Select mode is on |
| `db/operations.ts` (PR C) | `bulkUpdateItemsBatch` writes no log | Packed / Unpacked and one `stockCount` log per changed item, in the same Dexie transaction |

### Server and data (developer)

| Where | Before | After (PR A) |
|---|---|---|
| `BulkItemStockInput` (`schema/item.graphql`) | `targetQuantity`, `refillThreshold`, `isActive` | plus optional `packedQuantity`, `unpackedQuantity` |
| `bulkUpdateItems` | writes no inventory log; publishes `CATALOG`, `STOCK` | one `stockCount` log row per item whose on-hand total changed; publishes `LOG` with `STOCK` when it wrote one |
| `live-publish.guard.test.ts` | `bulkUpdateItems: { kinds: ['CATALOG', 'STOCK'] }` | `['CATALOG', 'STOCK', 'LOG']` |
| `test/inventoryLogFake.ts` | no `createMany` | `createMany` |

### Repo docs (developer)

| Where | Before | After |
|---|---|---|
| design guide | no rule for list toolbar rows, for "toolbars do not scroll", for heading styles, or for Esc in Select mode | a new page `patterns/list-toolbars.mdx`; a headings section in `patterns/forms.mdx`; a Select mode row in `accessibility/keyboard-navigation.mdx`; a toolbar note in `components/button.mdx` |
| `apps/web/src/components/CLAUDE.md` | describes the bottom bar and `stackOnPhone` | describes `ListHeaderRows`, `SectionHeading`, `StockNumberGrid`, the bar in row 1 and Esc |

## 3. Decisions

Numbered BP1 to BP20, so they do not clash with B1 to B22 of the first design.

### The header rows (PR B)

| # | Decision |
|---|---|
| BP1 | **Two rows on every pantry item list, at every width.** Row 1 is a `Toolbar` with its default look (`bg-background-surface`, `border-b-2 border-accessory-default`). Row 2 has no background and no border. After row 2 (and after its filter and search rows) comes ONE 1px line, `h-px bg-accessory-default`. This is the shopping cart page today (`routes/shopping/$vendorId.tsx` l.484–571) |
| BP2 | **Pantry list (`/`).** Row 1: `LocationSwitcher` (`lg:hidden`), `ViewToggle`, a spacer, Add. Row 2: `ItemListToolbar` (sort, direction, relations, filters, search) with **Select** at its end (its `children`). Replaces B2's one-row list and the M2 `stackOnPhone` fix: row 2 holds at most 6 icon buttons, which fit at 320 px. `stackOnPhone`, `childrenFirst` and the `useMediaQuery(SM_MEDIA_QUERY)` call in `ItemListToolbar` have no caller left and are deleted |
| BP3 | **shelf / vendor / recipe detail views.** Row 1 stays: switcher (`lg:hidden`), Back, title, settings link. Row 2: `ItemListToolbar` with Select at its end. Only the classes change: row 2 loses `border-b-1`, and row 1 loses its `border-b-1` override, so it gets the `Toolbar` default `border-b-2`. The shelf view's 1px line moves out of its scroll area (`ShelfDetailView.tsx` l.680). **As built:** the vendor and recipe views had the same line inside their scroll area, so all three moved |
| BP4 | **One component: `ListHeaderRows`** (`components/shared/ListHeaderRows/`). Props: `row1?: ReactNode` (rendered inside a `Toolbar`), `selectBar?: ReactNode` (when given, it REPLACES `row1`), `row2?: ReactNode`, `sticky?: boolean`. It renders row 1 (or the bar), row 2, then the line. It owns no state. The page puts it in the `auto` row of its `grid-rows-[auto_1fr]` layout, so it never scrolls. With `sticky` it adds `sticky top-0 z-10 bg-background-base` for a page whose scroll area it lives in (BP6) |
| BP5 | **`ItemListToolbar` gets `variant?: 'row1' \| 'row2'`** (default `row1`, today's look). `row2` gives `bg-transparent border-none`. The four callers that pass that `className` today (the cart page and the four Settings item tabs) switch to `variant="row2"` |
| BP6 | **Toolbars never scroll away (owner answer P6).** The Settings item tabs (`routes/settings/household/{shelves/$shelfId,vendors/$id,recipes/$id,tags/$id}/items.tsx`) live inside `LayoutInnerPages`' scroll area. They wrap their toolbar and its line in `ListHeaderRows` with `sticky` and no `row1` (the page's row 1 is `LayoutInnerPages`' own toolbar). Rejected: a portal into a new `LayoutInnerPages` slot, like `saveSlot`. It needs a context in four detail layouts for the same result |

### Select mode (PR B)

| # | Decision |
|---|---|
| BP7 | **The bulk edit bar replaces row 1** (owner request). `SelectModeBar` keeps its content and its rules (B7: the count in a polite `<output>`, Edit off at 0 and above 200, the `tooManyPicked` note). It moves from the bottom grid row into `ListHeaderRows`' `selectBar`. The four lists change from `grid-rows-[auto_1fr_auto]` to `grid-rows-[auto_1fr]`. It stays a `<section aria-label="Selected items">` and is rendered inside the `Toolbar` look (surface background, `border-b-2`), so it reads as row 1 |
| BP8 | **Buttons.** Select all shown, Cancel and Edit use the default `Button` size (no `size="sm"`). Select all shown is `neutral-outline`, like Cancel. Edit stays the filled default. Order: count, Select all shown, a spacer, Cancel, Edit (unchanged) |
| BP9 | **Row 1 is gone in Select mode, so the switcher and Back are gone too.** That is on purpose: B5 / M1 end Select mode when the location changes. To leave, the person uses Cancel, the Select toggle in row 2, or Esc |
| BP10 | **A narrow phone.** At 320 px the four parts may not fit one line ("Select all shown" is the long one, 選取所有顯示的品項 in TW). The bar keeps `flex-wrap`, so it wraps to two lines and never scrolls sideways. An E2E test at 320 px checks no button is cut off (the M2 test shape). Shortening the label is an open point (section 9) |
| BP11 | **Esc ends Select mode (owner answer P4).** While Select mode is on, `usePantryBulkEdit` listens for `keydown` on `document` (bubble phase). It ends Select mode on `Escape` when `event.defaultPrevented` is false and `event.isComposing` is false. Why this works for every case: Radix's `DismissableLayer` (dialogs, alert dialogs, dropdown menus) listens on `document` in the CAPTURE phase and calls `event.preventDefault()` before it closes (checked in `@radix-ui/react-dismissable-layer` 1.1.11, `dist/index.mjs` l.59–67), so an Escape that closes a dialog or the sort menu never ends Select mode. The search field's Escape handler (`ItemListToolbar.tsx` l.178) calls `preventDefault()` only when it cleared some text. So: text in the search → Esc clears it; empty search or focus anywhere else → Esc ends Select mode |
| BP12 | **After Esc** the focus goes to the Select toggle in row 2, as after Cancel. Today Cancel unmounts with the bar and the focus falls to the page body; this design fixes both: `end()` from Cancel or Esc moves focus to the Select toggle (a ref from `SelectModeButton`) |

### The dialog (PR B)

| # | Decision |
|---|---|
| BP13 | **`StockNumberGrid`** (`components/item/StockNumberGrid/`). `StockNumberGrid` is the container `grid grid-cols-[auto_auto_auto] items-center gap-2`. `StockNumberRow` takes `label: ReactNode`, `control: ReactNode` (a `QuantityStepper`), `end?: ReactNode` (column 3; an empty `<span />` when left out, so the grid keeps 3 columns) and `below?: ReactNode` (a `col-span-3` cell for an error or a note). It is a fragment, so its cells join the parent grid. `QuickUpdateDialog` uses it for its rows (the DOM stays the same: the existing "one grid" and row order tests are the guard). `BulkEditDialog` uses it for Target and Refill, with Reset in column 3 |
| BP14 | **`SectionHeading`** (`components/shared/SectionHeading/`): `grid grid-cols-[1fr_auto_1fr] gap-4 items-center`, a line, the heading (`text-sm font-medium uppercase`), a line. Props: `as?: 'h2' \| 'h3'` (default `h3`), `id?`, `className?` (the spacing: `pt-2` in forms, `my-2` in `TagTypeSection` and the shelf filters), `children`. It replaces the copies with the same look: `ItemForm.tsx` l.777 and l.835, `NewItemDialog.tsx` l.95 (its private `SectionHeading`), `TagTypeSection.tsx` l.144, `shelves/$shelfId/filters.tsx` l.186, l.249, l.323, l.362. A copy that differs in any class is left alone and named in the PR |
| BP15 | **The bulk dialog's three headings** ("At {location}", Stock Settings, Advanced Stock Settings) use `SectionHeading` (`h3`). They do not fold, so they are centered (BP16) |
| BP16 | **The heading rule** (design guide, `patterns/forms.mdx`). A heading that FOLDS (opens and closes) is a left-aligned accordion trigger with a chevron, like the quick edit dialog's Stock settings. A heading that does NOT fold is a `SectionHeading`: centered, with a line on each side, like the item Info tab and the bulk dialog. Never mix the two in one form level |

### The amounts (PR A server, PR C web)

| # | Decision |
|---|---|
| BP17 | **Two new fields in `stock`**: `packedQuantity`, `unpackedQuantity`. "Change only what you touch" (P1): each starts not changed; **Mixed** when the picked items' rows at the active location differ; a typed value goes to every picked item. They are LOCATION fields, like Target (decision D1 of the log): a household `member` with `participant` here may set them (B21, owner answer O4 of the first design) |
| BP18 | **Where in the dialog** (PR C). At the top of "At {location}", above Target and Refill, in the same `StockNumberGrid`. Label: "Amount ({unit})" when every picked item is not consumable, else "Packed ({unit})" (`pantry.quickUpdate.amountField` / `packedField`). The unit is the shared package unit name, else "packs" (`pantry.bulkEdit.packs`). **Unpacked shows only when** every picked item is consumable AND `sameTrackingUnit` is true (P1); its unit is the tracking unit (the `unpackedUnit` rule of `QuickUpdateDialog.tsx` l.518). Otherwise Unpacked is hidden and a muted line says why (`pantry.bulkEdit.unpackedHidden`). No Pack / Unpack / Fill buttons: those depend on each item's own numbers |
| BP19 | **Rules in the dialog** (PR C). Packed steps by 1; when any picked item is not consumable it takes whole numbers only (the B11 error under the field). Unpacked steps by the shared consume amount, else 1. B12 extends: while Consumable is changed, Packed and Unpacked are reset and off too ("Change Consumable first."). The confirm lists Packed and Unpacked in the "At {location}" group, with one more line: "Each item whose amount changes gets a stock count entry in its log." (`pantry.bulkEdit.logNote`) |
| BP20 | **One log row per changed item** (P1). The same rule as `upsertItemStock` and local `updateItem`: `stockCountChange(before, after, item.amountPerPackage)`, read after the write; `null` (no change in the on-hand total) writes no row. A Target-only or Active-here-only bulk edit still writes no log |

## 4. The server contract (PR A)

### Schema (`apps/server/src/schema/item.graphql`)

```graphql
# The state at `locationId`. For each key: absent or `null` means "not
# changed". The columns are NOT NULL, so `null` cannot clear them.
input BulkItemStockInput {
  targetQuantity: Float
  refillThreshold: Float
  isActive: Boolean
  # On-hand amounts (bulk edit polish). Every picked item gets the same value.
  # Each item whose on-hand total changes gets ONE `stockCount` log row.
  # Not together with `stockConversions`.
  packedQuantity: Float
  # In the item's tracking unit, so every picked item must be tracked in the
  # same unit (UNITS_DIFFER), and must stay consumable (an item that ends not
  # consumable takes only 0).
  unpackedQuantity: Float
}
```

Additive only: two optional input fields. Today's web documents stay valid, so PR A can
deploy alone. A web bundle that SENDS the fields (PR C) fails validation against an older
server ("Field "packedQuantity" is not defined by type "BulkItemStockInput""), so PR C
waits for PR A to be live.

### Checks (the table of the first design, section 6, with these changes)

| # | Change |
|---|---|
| 1 | `stockKeysThatWrite` (`itemBulk.resolver.ts` l.84) counts the two new keys. They are location fields: a call with only `stock` keys still asks `member` (owner answer O4) |
| 3 | "Something to write" counts them |
| 5, 6 | unchanged: they run when `stock` writes any key, so `participant` at `locationId`, and every item stocked there (`NOT_STOCKED_HERE`) |
| 9 | **New:** `stock.packedQuantity` or `stock.unpackedQuantity` with ANY `stockConversions` row → `BAD_USER_INPUT`, "Amounts cannot be sent with stock conversions." The web never sends both (BP19 locks the numbers while Consumable changes). The existing merge of `stock` keys into a conversion at `locationId` stays for `isActive` only |
| 9b | **Also runs** when `stock.unpackedQuantity` is sent. `packedQuantity` alone does NOT trigger it: a package is a package, whatever it is called (B10 kind (a)), and a measurement item counts packages too |
| 10 | The `stock` numbers passed to `checkStockConversions` include the two new keys, so: not finite → refused; below 0 → refused; `unpackedQuantity` other than 0 for an item that ends not consumable → refused (all `INVALID_STOCK_CONVERSION`). **New, bulk only:** `packedQuantity` that is not a whole number for an item that ends not consumable → `INVALID_STOCK_CONVERSION`, message "packedQuantity must be a whole number for a non-consumable item". Not added to the shared `checkStockConversions`, because `applyUnitSwitch` and the shelf dialog also use it and their rows are not reviewed for this |

What was chosen for "unpacked only for consumable / same tracking unit", and why:

- **Same tracking unit: yes, server side.** Unpacked is in the tracking unit, so one number
  for "g" and "ml" items is wrong. The same shared `sameTrackingUnit` as Target.
- **Consumable: through the existing number rule, not a new refusal.** An item that ends
  not consumable may get `unpackedQuantity: 0` (it holds no opened stock anyway); any other
  value is refused by `checkStockConversions`. So a call that sets Unpacked to 0 for a mix of
  items is valid. The web still hides the field for a mix (BP18), the same as quick edit.

### The transaction

When `stock` writes `packedQuantity` or `unpackedQuantity` ("an amount write"), the
`stock` step changes from one `updateMany` to these queries. The count does not grow with
the number of items:

| Step | Query |
|---|---|
| 1. lock | `tx.$queryRaw` `SELECT id FROM "ItemStock" WHERE "itemId" IN (…) AND "locationId" = … ORDER BY "itemId" COLLATE "C" FOR UPDATE` (`Prisma.join`). As `upsertItemStock` does, so two saves of one row read the old row one after the other. In `itemId` order (one row per item at one location, so the order is complete), because `consumeRecipes` and `checkout` write stock rows in `itemId` order too: a bulk call, a cook and a checkout on the same items then lock in one order and cannot deadlock (`40P01`, Prisma `P2034`). `COLLATE "C"` compares bytes, like their JavaScript `<` sort. (This said `ORDER BY id` until a review of PR A: `ItemStock.id` order and `itemId` order of the same rows can differ) |
| 2. before | `tx.itemStock.findMany({ where: { itemId: { in: stockItemIds }, locationId } })` |
| 3. write | the existing `tx.itemStock.updateMany` |
| 4. after | the same `findMany` again |
| 5. package sizes | `tx.item.findMany({ where: { id: { in }, householdId }, select: { id, amountPerPackage } })`, AFTER the item settings write, as `upsertItemStock` reads it after the item save |
| 6. logs | one `tx.inventoryLog.createMany({ data })`: for each item where `stockCountChange(before, after, amountPerPackage)` is not `null`: `itemId`, `locationId`, `userId` (`requireAuth(ctx)`), `delta`, `quantity`, `occurredAt` (one `now` for the call), `logKey: STOCK_COUNT_LOG_KEY`. No `note`, no `logParams` |

Without an amount write the transaction is unchanged (no lock, no reads, no log). A throw
in any step rolls back every write, the logs included.

Cost: 5 more queries for an amount write. On Neon (about 52 ms per query) that is about
260 ms more. The first design measured 1112 ms for 200 items; the 20 s `timeout` stays.

### Live events

- `STOCK` and `LOG` at `locationId` in ONE `publishChange` call, when at least one log row
  was written. Check 9 makes an amount write and conversions exclusive, so `LOG` and `STOCK`
  are at the same single location; no second call is needed.
- `STOCK` only, as today, for every other write.
- `CATALOG` unchanged.
- `live-publish.guard.test.ts`: `bulkUpdateItems: { kinds: ['CATALOG', 'STOCK', 'LOG'] }`,
  with a comment: "LOG only when an amount write changed an on-hand total (bulk edit polish)".

### Limits

Unchanged: 1 to 200 items, at most 1000 conversions, at most 200 recipe updates. One
amount write adds at most 200 log rows, in one `createMany`.

## 5. Local mode (PR C)

`bulkUpdateItemsBatch` (`apps/web/src/db/operations.ts` l.938) mirrors the server:

| Part | Change |
|---|---|
| `BulkItemStock` / `STOCK_BULK_KEYS` (l.782) | plus `packedQuantity`, `unpackedQuantity` |
| `checkBulkInput` | amounts with any `stockConversions` → refused (server check 9) |
| the same-unit check | also when `unpackedQuantity` is sent |
| `checkStockNumbers` | gets the amounts; plus the whole-packed rule for an item that ends not consumable |
| the transaction tables | plus `db.inventoryLogs` |
| the stock write | for each item: read the row before, write, read after, `stockCountChange(before, after, item.amountPerPackage)` with the item read after the settings write, then `db.inventoryLogs.add(…)` as local `updateItem` does (l.565–576) |

A throw anywhere aborts the Dexie transaction, logs included. `useBulkUpdateItems` also
invalidates the log queries that `useUpdateItem` relies on (the plan checks which).

## 6. PRs and order

| PR | Branch | What | Release |
|---|---|---|---|
| PR A, server | `feature/bulk-edit-polish-server`, from `develop` after this docs branch | the two input fields, checks, the amount write with logs, `LOG`, the guard entry, `inventoryLogFake.createMany`, an E2E API test | any release. Additive only |
| PR B, web polish | `feature/bulk-edit-polish-web`, from `develop` | `ListHeaderRows`, `SectionHeading`, `StockNumberGrid`, the two rows on four lists, the bar in row 1, Esc, the sticky Settings toolbars, the design guide pages | any release. **No server change, no order rule.** Independent of PR A |
| PR C, web amounts | `feature/bulk-edit-polish-amounts`, from `develop` AFTER PR A and PR B are merged | Packed / Unpacked in the dialog, the local batch with logs, E2E | **only after Railway shows PR A's deployment active** (root `CLAUDE.md`, *When the web needs a server change first*) |

Order rules:

- PR B may merge and release before or after PR A.
- PR C needs PR B merged (it uses `StockNumberGrid`) and PR A **deployed** (its web sends
  the new input fields).
- Merge this docs branch into `develop` first, or rebase PR A and PR B on it; do not copy
  the docs.

## 7. Shared components

| Component | Folder | Users | Story | Tests |
|---|---|---|---|---|
| `ListHeaderRows` | `components/shared/ListHeaderRows/` | `PantryListView`, `ShelfDetailView`, `VendorDetailView`, `RecipeDetailView`, the four Settings item tabs (`sticky`) | `TwoRows`, `SelectBarReplacesRow1`, `Row2Only`, `Sticky` | the bar replaces row 1; the line comes after row 2; `sticky` classes |
| `SectionHeading` | `components/shared/SectionHeading/` | `ItemForm`, `NewItemDialog`, `TagTypeSection`, shelf filters, `BulkEditDialog` | `Default`, `AsH2`, `WithNewMark` | the level; the two lines |
| `StockNumberGrid`, `StockNumberRow` | `components/item/StockNumberGrid/` | `QuickUpdateDialog`, `BulkEditDialog` | `QuickEditRows`, `WithResetAndError` | 3 columns; `end` defaults to an empty cell; `below` spans 3 |

The shared cart page (`routes/shopping/$vendorId.tsx`) and the cooking page already follow
BP1. PR B moves the cart page to `ListHeaderRows` too, so the model and the copies use one
component. The cooking page uses `CookingControlBar`, not `ItemListToolbar`; it stays as it
is and is named in the design guide as following the rule.

## 8. Design guide

| Page | Change |
|---|---|
| `patterns/list-toolbars.mdx` (new; add it to the `Patterns` list in `apps/design/astro.config.mjs`) | the two rows (BP1), what goes in each row on each page (BP2, BP3), "toolbars never scroll away" (BP6), the Select mode bar replacing row 1 (BP7 to BP10), Esc (BP11). A code sample with `ListHeaderRows` |
| `patterns/forms.mdx` | a section "Section headings": folds vs does not fold (BP16), with `SectionHeading` and the quick edit accordion as the two examples |
| `accessibility/keyboard-navigation.mdx` | a row for Esc in Select mode, and the rule that Esc goes to the innermost thing first (dialog, menu, search text) |
| `components/button.mdx` | toolbar buttons: icon buttons in rows 1 and 2; text buttons at the default size in the Select mode bar; Select all and Cancel `neutral-outline` |
| `tokens/layout.mdx` | *Page layout patterns*: one line that links to the new page |

## 9. i18n (EN and a TW draft; the owner reviews TW)

| Key | PR | EN | TW draft |
|---|---|---|---|
| `pantry.bulkEdit.unpackedHidden` | C | Unpacked can be changed only when every item is consumable and tracked in one unit. | 只有在所有品項都可消耗、且使用同一個計算單位時，才能變更已開封數量。 |
| `pantry.bulkEdit.logNote` | C | Each item whose amount changes gets a stock count entry in its log. | 數量有變更的品項，會在紀錄中各新增一筆盤點紀錄。 |
| `pantry.bulkEdit.packedField` | C | Packed | 未開封 |
| `pantry.bulkEdit.unpackedField` | C | Unpacked | 已開封 |
| `pantry.bulkEdit.amountField` | C | Amount | 數量 |

PR C reuses `pantry.quickUpdate.decreasePacked` / `increasePacked` / `decreaseUnpacked` /
`increaseUnpacked` / `decreaseAmount` / `increaseAmount` for the stepper buttons, and
`pantry.bulkEdit.packs` for the unit of a mix. PR B adds no key: the bar keeps
`selectAllShown`, `common.cancel` and `pantry.bulkEdit.edit`.

## 10. A11y

- `ListHeaderRows` keeps the DOM order = the visual order, so Tab goes row 1, then row 2.
  With the bar in row 1, Tab reaches the bar first.
- The bar stays a named `<section>`; its count stays a polite `<output>`.
- Esc: the focus goes to the Select toggle after the mode ends (BP12).
- `SectionHeading` keeps a real `h2` / `h3`, so the heading outline does not change.
- Each new stepper has the quick edit names ("Decrease packed"). A Mixed Packed field has the
  "Mixed" placeholder AND `aria-describedby` (B9 / the first design's section 11).
- The hidden Unpacked has its reason as visible text, not only a missing field.

## 11. Tests (summary; the plan has the full list and the mutation checks)

| PR | Where | What |
|---|---|---|
| A | `item-bulk.resolver.test.ts` | one log per changed item, none for an unchanged one; `delta` per item from its own before row; `amountPerPackage` read after the settings write; refusals (amounts + conversions; unpacked with "g" + "ml"; unpacked 2 for a non-consumable; packed 1.5 for a non-consumable); a member's amount-only call passes; `LOG` with `STOCK` only when a row was written; rollback removes the logs |
| A | `e2e/tests/bulk-update-items-api.spec.ts` | real SQL: 3 items, packed set, one log each, read back through `itemLogs`; the lock query runs on Postgres |
| B | unit | `ListHeaderRows`, `SectionHeading`, `StockNumberGrid`; Esc (search text, empty search, dialog open, sort menu open, IME); the bar replaces row 1 on all four lists; Settings toolbar `sticky` |
| B | E2E | `bulk-edit-items.spec.ts` (Esc; the bar in row 1; 320 px); `shelves.spec.ts`, `vendors-group.spec.ts`, `recipes-group.spec.ts`; the Settings item specs; `a11y.spec.ts` |
| C | unit | `bulkItemEdit.test.ts` (Mixed amounts, `bulkInput`), `BulkEditDialog.test.tsx` (labels, hidden Unpacked, whole Packed, lock on Consumable change, confirm), `operations.test.ts` (local logs and rollback) |
| C | E2E | `bulk-edit-items.spec.ts` (local and cloud: set Packed for 3 items, read the Log tab), `a11y.spec.ts` |

## 12. Risks and open points

| Risk or open point | What the design does |
|---|---|
| "Select all shown" may wrap the bar to two lines at 320 px (BP10) | Accepted: it wraps, nothing is cut off; E2E checks it. **Open for the owner:** shorten the label to "Select all" (選取全部)? B6 says picks hidden by a filter stay picked, and "shown" says which rows the button adds, so the design keeps "shown" |
| In Select mode, row 1 (switcher, Back, Add) is hidden (BP9) | On purpose: a location change ends Select mode anyway. A person must leave Select mode to go back |
| A Radix version that stops calling `preventDefault` on Escape would make Esc close a dialog AND end Select mode | A unit test opens a real Radix `Dialog` and a real `DropdownMenu` in Select mode and presses Escape: Select mode must stay. It fails if Radix changes |
| A whole-packed rule exists in bulk only, not in `upsertItemStock` (quick edit trusts the web's `normalizePacked`) | Known gap, named. Not fixed here: it would change `upsertItemStock` for every client |
| Two bulk amount writes on the same rows at once | The lock (`FOR UPDATE`, ordered by id) runs them one after the other, so the second log's `delta` starts from the first one's total. Proved by call order in the fake only; the fake has no row lock |
| `sticky` on the Settings item tabs needs `bg-background-base` to hide the rows under it | The same token as the page; checked in both themes in the a11y scans |
| `SectionHeading` replaces 8 copies; one may differ in a class nobody noticed (as built: none differed) | BP14: a copy that differs is left alone and named in the PR |
| Expires on (date mode) is not in the bulk dialog | Not asked for. Out of scope |

## 13. What this design changes in the first design

| First design | Now |
|---|---|
| B2: the Pantry list keeps one row; Select next to Add | BP2: two rows; Select at the end of row 2 |
| B7: the bottom bar | BP7: the bar replaces row 1 |
| B8: three sections with plain `h3`s | BP15: centered `SectionHeading`s |
| B12: Consumable changed → Target, Refill, Amount per Consume locked | BP19: Packed and Unpacked locked too |
| Section 6: "No inventory log row is written", "No `LOG`" | BP20 and section 4: one `stockCount` log per item whose amount changed; `LOG` when written |
| M2 (As built): `stackOnPhone` | deleted (BP2) |

## As built: PR A (server, 2026-12-05)

Branch `feature/bulk-edit-amounts-server` (section 6 named it `feature/bulk-edit-polish-server`),
from `080d59e0`. Plan tasks A.1 to A.6. Section 4 is built as written, with these notes:

| Part | As built |
|---|---|
| `inventoryLogFake.createMany` | inserts each row through the same code as `create`; returns `{ count }`. Pinned in the new `apps/server/src/test/inventoryLogFake.test.ts` (2 tests) |
| checks | `stockKeysThatWrite` counts the two keys; `writesAmounts(stock)` (exported) is the "amount write" test. Check 9 refuses amounts with any conversion BEFORE the conversion loop. The whole-packed rule is in `checkBulkUpdate`, after `checkStockConversions`, with the same error shape (`reason: INVALID_STOCK_CONVERSION`, `field: 'packedQuantity'`) |
| the transaction | without an amount write: the old single `updateMany`. With one: lock, before `findMany`, `updateMany`, after `findMany`, `item.findMany` for `amountPerPackage`, one `createMany`. The lock is `SELECT id FROM "ItemStock" WHERE "itemId" IN (…) AND "locationId" = … ORDER BY "itemId" COLLATE "C" FOR UPDATE` (`Prisma.join`), the same order as `consumeRecipes` and `checkout` |
| live events | `['STOCK', 'LOG']` in the one existing `publishChange` call when at least one row was written, else `['STOCK']` |
| unit tests | `item-bulk.resolver.test.ts`: 10 check tests, 6 write and log tests, 2 live event tests. The test's Prisma mock gained `inventoryLog` (rolled back with the rest), a `$queryRaw` stub and a `$transaction` wrapper that records whether a lock, read or log write ran inside a transaction |
| E2E | `bulk-update-items-api.spec.ts` +2 tests (5 → 7): the packed write with its two logs, and the `UNITS_DIFFER` refusal. Green in `cloud` and in `cloud-neon` |

Known gaps:

- The older path with no amounts (only the target, the refill or Active here) is one
  `updateMany` and takes no explicit lock, so the order in which it locks rows is whatever
  order Postgres scans them in. Out of scope here.

What the plan got wrong is listed in the PR description; the plan itself is corrected
(the rollback mutation of task A.4, and `E2E_DATABASE=neon` in task A.6).

## As built: PR B

Built 2026-12-05 on `feature/bulk-edit-polish`, tasks B.1 to B.9. No server change.

| Decision | As built |
|---|---|
| BP1–BP3 | as designed. The 1px line was inside the scroll area on all three detail views, not only the shelf view; all three moved |
| BP4 | `ListHeaderRows` renders `selectBar` as given. `SelectModeBar` brings the row 1 look itself (its `section` has the surface background and `border-b-2`), so the landmark wraps its own content |
| BP9 (review note) | on the shelf, vendor and recipe views the page `<h1>` (the view title) is in row 1, so Select mode left the page with no title `h1`. `ListHeaderRows` takes `title`: while `selectBar` replaces row 1 it renders `<h1 className="sr-only">{title}</h1>` before the bar, so the page has exactly one title `h1`, with the same text, in both modes. The Pantry list (`/`) has no `h1` of its own: its `h1` is the app name in `Layout` (sr-only below `lg`) and in `Sidebar` (from `lg`), outside the list, so Select mode does not change it |
| BP5 | `variant="row2"` on the cart page, the four Settings item tabs and the four pantry lists |
| BP2 | `stackOnPhone`, `childrenFirst`, the `useMediaQuery` call in `ItemListToolbar` AND `SM_MEDIA_QUERY` (`hooks/useIsDesktop.ts`) deleted: no caller was left |
| BP6 | `ListHeaderRows sticky` on the four Settings item tabs |
| BP7, BP8, BP10 | as designed. (Note 2026-12-05, `feature/top-bar-cancel-style`: Cancel is `destructive-ghost` now, not `neutral-outline`, by the top bar Cancel rule in the design guide, *Button › Top bar Cancel*; Select all shown is a checkbox since the select-all checkbox design.) At 320 px the bar wraps; E2E checks that no bar button is cut off (with `flex-wrap` removed, Edit is cut off and the test fails) |
| BP11, BP12 | as designed. `ItemListToolbar`'s search Escape did NOT call `preventDefault` before this PR; it does now, only when the search had text. `usePantryBulkEdit` returns `cancel` and `selectButtonRef` |
| BP13 | as designed. The quick edit DOM is the same (one grid, same cells) |
| BP14 | 8 copies in 4 files; none differed in a class, so all 8 use `SectionHeading` |
| BP16 | in the design guide, `patterns/forms.mdx`, *Section headings* |

Tests added: `SectionHeading.test.tsx` (4), `StockNumberGrid.test.tsx` (5), `ListHeaderRows.test.tsx` (5),
the three new story smoke test files, `usePantryBulkEdit.test.tsx` (7, Esc), `itemTabToolbar.test.tsx` (4,
sticky), 13 header-row tests in `bulkSelect.test.tsx`, 2 in `BulkEditDialog.test.tsx`, 1 in
`QuickUpdateDialog.test.tsx` (every grid row keeps three cells), 2 in `ItemListToolbar.stories.test.tsx`.
The two `stackOnPhone` Tab order tests became one. E2E: `bulk-edit-items.spec.ts` test 7 rewritten
(two rows and the bar at 320 px) and test 8 (the bar in row 1, Esc); `settings/tags.spec.ts` (the
sticky Items toolbar); `a11y.spec.ts` (the shelf view in Select mode at 390 px).

## As built: PR C (web amounts, 2026-12-05)

Branch `feature/bulk-edit-amounts-web` (section 6 named it `feature/bulk-edit-polish-amounts`),
from `develop` at `8ac8fba3`, after PR A was deployed (release #500). Plan tasks C.1 to C.6.

| Part | As built |
|---|---|
| the rules (`lib/bulkItemEdit.ts`) | `BulkItem` and `bulkFieldValues` carry `packedQuantity` and `unpackedQuantity`, so both can be Mixed. `bulkInput` sends a changed amount in `stock` and drops it while Consumable changes. New: `unpackedAllowed` (every item consumable AND `numbersEnabled`, which is `sameTrackingUnit`), `packedMustBeWhole` (any item not consumable), `packedUnitLabel` (the shared PACKAGE unit name, else "packs"; a "g" item counts packages here too) |
| the local batch (`bulkUpdateItemsBatch`) | section 5 as written. `STOCK_BULK_KEYS` holds the five keys; `writesAmounts` mirrors the server's; amounts with any conversion: `Error('Amounts cannot be sent with stock conversions.')`, checked before the transaction; Unpacked joins the same-unit check; the whole-packed rule is next to `checkStockNumbers`, not inside it (conversions share that function). With an amount write each item's row is read before and after `upsertItemStock`, and `db.inventoryLogs.add` follows, as in `updateItem`. Without one, no extra read |
| the hook (`useBulkUpdateItems`) | `toBulkUpdateItemsInput` did NOT forward the two new keys; it does now. Cloud: after an amount write, `ItemLogs`, `InventoryLogCountByItem` and `LastPurchaseDates` are read again by name. Local: nothing new; `['items']` already covers the Log tab's key |
| the dialog | BP18 and BP19 as written, with one change: the `unpackedHidden` line is left out when NO picked item is consumable. Such items have one "Amount" field and no opened stock at all (quick edit hides Unpacked for them with no line), so the line would explain a field that never exists for them. The new label keys are `pantry.bulkEdit.packedField` / `unpackedField` / `amountField` (no unit in the text; the unit is a separate span, like Target), not the `pantry.quickUpdate.*Field` keys BP18 names |
| i18n | the five keys of section 9; the TW texts are still drafts for the owner |
| E2E | `bulk-edit-items.spec.ts` test 13 (local and cloud). The cloud seed writes a stock count row of its own (it uses `upsertItemStock`), so the test compares the log with the rows read before the edit. `a11y.spec.ts`: the bulk edit scan checks the Packed and Unpacked rows and scans the confirm with the log note (light, dark, mobile) |

Known gaps:

- The whole-packed rule is in bulk only, on both sides. `upsertItemStock` (quick edit) still
  trusts the web (section 12).
- No E2E test types Unpacked for a mix that hides it; the unit tests cover it.

