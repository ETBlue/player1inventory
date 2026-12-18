# Search Create opens Add Item — design

Date: 2026-12-04. Owner request of 2026-12-04, option 1. Branch
`feature/search-create-add-item`.

## Goal

Today only the Pantry list's search **Create** opens Add Item (`NewItemDialog`), with the
typed name and the template suggestions. Six other item searches create the item AT ONCE
from the typed name, with no dialog, so no template can apply.

After this change all seven open Add Item. The typed name is filled in, and the template
suggestions work the same way. On **Create** the item still ends up where it does today.
**Cancel** creates nothing.

## What each place does today, and after

"Stock" means: `useCreateItem()` writes an `ItemStock` row at the active location.
"Catalog only" means: `useCreateItem({ catalogOnly: true })`, no `ItemStock` row.

| Place | File | Today | After |
|---|---|---|---|
| Pantry › shelf detail view | `components/pantry/ShelfDetailView.tsx` | creates (stock), `consumable: false` on a Not consumable shelf; on a selection shelf then `updateShelf` adds the id to `itemIds` | Add Item opens. Stock. On a shelf with a Consumable rule the switch is fixed to the rule (D6). On a selection shelf the same `updateShelf` after Create |
| Shopping › vendor cart | `routes/shopping/$vendorId.tsx` | creates (stock) with `vendorIds: [cartVendorId]` (none on the no-vendor cart). Not put into the cart | Add Item opens. Stock. The vendor is sent in the create (D1). Not put into the cart, as today |
| Settings › tag › Items | `routes/settings/household/tags/$id/items.tsx` | creates (catalog only), then `updateItem` with `tagIds: [tagId]` | Add Item opens, catalog only. The tag is checked and fixed in its tag menu, and sent in the create (D1) |
| Settings › vendor › Items | `routes/settings/household/vendors/$id/items.tsx` | creates (catalog only), then `updateItem` with `vendorIds: [vendorId]` | Add Item opens, catalog only. The vendor is sent in the create (D1) |
| Settings › recipe › Items | `routes/settings/household/recipes/$id/items.tsx` | creates (catalog only), then `updateRecipe` adds `{ itemId, defaultAmount: consumeAmount \|\| 1 }` | Add Item opens, catalog only, Consumable fixed on (D6). The same `updateRecipe` after Create |
| Settings › shelf › Items | `routes/settings/household/shelves/$shelfId/items.tsx` | creates (catalog only), then `updateShelf` adds the id | Add Item opens, catalog only. The same `updateShelf` after Create |

What stays the same in all six:

- **Who sees Create** (D5): unchanged. The pantry shelf view and the cart use
  `useCreateHere().canCreate` (catalog AND location right); the four Settings tabs use
  `canEditCatalog`. Add Item itself also offers Create only for `canEditCatalog`.
- **No navigation** (D4). Today none of the six goes to the item page. They pass
  `onSuccess` to the dialog, which then does not navigate.
- **The search box** keeps the typed text, as today.
- **A failed follow-up write** (`updateShelf`, `updateRecipe`) shows the same toast as today
  (`showSaveError`). The item is already created then, so the dialog has closed: pressing
  Create again would make a second item.
- **A failed item create** keeps the dialog open with every value, as Add Item already does
  on the Pantry list. Before, the six showed a toast.

## Decisions

| # | Question | Decision | Why |
|---|---|---|---|
| D1 | Show the page's own tag or vendor in the dialog? | **Tag page:** the tag shows checked in its tag menu and cannot be unchecked (a disabled menu item). **Vendor (Settings vendor page and cart):** Add Item has no vendor field, so the vendor is sent in the create as today. **Every place:** one short line under the dialog title says where the item will go ("It will get the tag Dairy.", "It will be added to the shelf Snacks.") | The page exists to assign this tag. An item made without it would not show on the page as assigned, so "removable" would break "the item ends up where it does today". A note line is cheap: one string per place |
| D2 | Can a template pick remove the page's tag or vendor? | No. A pick only adds tags (B10 of the template fill design), and the fixed tag cannot be turned off. The vendor is not a form field | Owner default |
| D3 | Catalog-only pages | `NewItemDialog` gets a `catalogOnly` prop and calls `useCreateItem({ catalogOnly })`. No `ItemStock` row, as today. The Stock Settings section still sets `consumable`, the units and the consume amount, which are on `Item` | Owner default |
| D4 | After Create | The same follow-up as today, and the user stays on the page | Owner default |
| D5 | Who sees Create | Unchanged | Owner default |
| D6 | The Consumable switch where the page needs one value | **Recipe Items:** fixed on (a recipe refuses a non-consumable item, `NOT_CONSUMABLE`). **Pantry shelf view with a Consumable rule:** fixed to the rule (`notConsumable` → off, `consumable` → on). The switch is disabled, and a line under it says why | Without it the follow-up would fail (recipe) or the item would not show on the shelf. Today the shelf view writes `consumable: false` for a Not consumable shelf; a Consumable shelf got the default `true`, so fixing it on keeps today's result |
| D7 | Picking an EXISTING item in the dialog's list | In these six places the dialog creates only (`createOnly`, implied by `context`). Existing items still show in the list, so the person sees that a similar item exists, but disabled with "Already exists". The "already in this location" line is not shown | On the Pantry list a pick stocks the item here (copy-on-add). On a catalog-only page that would write stock, and on every page it would skip the page's own follow-up. The page's own list (the search tail) already offers the right action for an existing item |
| D8 | Tag and vendor: one write or two? | One. They go in `tagIds` / `vendorIds` of the create, not in a second `updateItem` | Fewer writes, and no state where the item exists without the tag. The result is the same |

## The new `NewItemDialog` props

One prop object, so the six callers cannot pass half of it:

```ts
context?: {
  catalogOnly?: boolean        // D3
  tagIds?: readonly string[]   // D1: checked and fixed
  vendorIds?: readonly string[]// D1: sent in the create
  consumable?: boolean         // D6: the switch is fixed to this value
  consumableNote?: string      // D6: why it is fixed
  note?: string                // D1: "It will be added to …"
}
```

With `context` the dialog is create only (D7). `onSuccess(item)` (already a prop) gets the
created item, and the page runs its follow-up there. No template logic is copied: the
callers mount the same dialog.

`StockSettingsFields` gets two optional props for D6: `consumableDisabled` and
`consumableNote` (the note is named by the switch's `aria-describedby`). `TagTypeMenu` and
`StoredTagTypeMenu` get `lockedIds` (a locked row is a disabled menu item, checked).

## Plan

| Task | What |
|---|---|
| S.1 | `StockSettingsFields` (`consumableDisabled`, `consumableNote`) and `TagTypeMenu` (`lockedIds`), with tests and stories |
| S.2 | `NewItemDialog` `context` prop: catalog only, fixed tags, vendors, fixed Consumable, note line, create only. Tests and a story |
| S.3 | The six pages open Add Item. Tests per page: Create opens Add Item with the name; Create writes the item with the template values and the context; Cancel writes nothing |
| S.4 | E2E: `shelf-filter-consumable.spec.ts` test 5 goes through the dialog; a new test picks 牛奶 in a TW app on Settings › tag › Items and checks the unit and the tag |
| S.5 | Docs: `components/CLAUDE.md`, the route `CLAUDE.md` files, `docs/INDEX.md`, the template fill form design |

## As built (2026-12-04)

All five tasks are done on `feature/search-create-add-item`. What differs from the plan, or
was decided while building:

| Point | As built |
|---|---|
| The open state | one small hook, `useAddItemDialog()` (beside `NewItemDialog`): `openWith(query)` for the toolbar, `dialogProps` to spread. Each page mounts the dialog once |
| The note line | a `DialogDescription`, so the dialog is described by it. The name is in its own span with the page's casing class (`capitalize` for a tag, recipe or shelf; none for a vendor), so the translated words are never title cased |
| Pantry shelf view, Consumable rule | the switch is fixed for BOTH rules (`notConsumable` → off, `consumable` → on). Before, only `notConsumable` wrote a value; a Consumable shelf got the default `true`, so the result is the same |
| A failed item create | Add Item stays open with its own message (`items.addDialog.createFailed`), as on the Pantry list. Before, the six pages showed the save toast. The tests that pinned the toast now check the dialog's alert |
| A failed follow-up write (recipe, shelf) | the dialog is already closed, and the page shows the save toast, as before |
| The toolbar's `isCreating` | now shows only the follow-up write (recipe, shelf); the item create spins in the dialog's own Create button. On the pantry shelf view that follow-up has its own `useUpdateShelfMutation` instance, so Create does not spin while the search tail's Add to shelf write runs (review fix) |
| A fixed Consumable value | read on every render (`fixedConsumable ?? chosenConsumable`), so a shelf rule that changes while Add Item is open moves the switch and the create (review fix) |
| i18n | 9 new keys in `items.addDialog`: `alreadyInCatalog`, `alreadyExists`, and 7 under `context` (`tag`, `vendor`, `recipe`, `shelf`, `recipeConsumable`, `shelfConsumable`, `shelfNotConsumable`). The TW texts are drafts |

Tests: `NewItemDialog.context.test.tsx` (8), `routes/searchCreateAddItem.test.tsx` (12: a
template pick and Cancel on each of the six places), stories `FromTagPage` and
`FromRecipePage` with smoke tests, `ConsumableFixed` (`StockSettingsFields`) and `LockedTag`
(`TagTypeMenu`). 37 older tests were changed to press Create in the dialog. E2E: the Not
consumable shelf create goes through the dialog, and one new test picks 牛奶 in a TW app on a
tag's Items page. See `e2e/CLAUDE.md`, *Search Create goes through Add Item*.

## Addendum 2026-12-18: the pantry vendor and recipe views

The six places above left out two pantry views: `/?groupBy=vendor&id=…` and
`/?groupBy=recipe&id=…` had no search Create at all (owner report). They now work like the
pantry shelf view: `useCreateHere().canCreate` (D5), the item is stocked at the active
location, no navigation (D4). The vendor view sends the vendor in the create (like the cart
page). The recipe view fixes Consumable on (D6) and then adds the item to the recipe. The
"No vendor" and "not in a recipe" pages create only. Bug doc:
`docs/features/pantry/2026-12-18-bug-vendor-recipe-search-create.md`.
