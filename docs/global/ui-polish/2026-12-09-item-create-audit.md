# Item create audit

Date: 2026-12-09. Branch `fix/item-create-dialog`.

Owner rule (2026-12-09): "All item creation from search should open the same item add dialog
like other item creation approach does. Add this rule to the design guide."

The rule is now in the design guide: *Patterns › Forms*, *Every item is created in Add Item*
(`apps/design/src/content/docs/patterns/forms.mdx`).

## Result

Every search that offers **Create** already opened Add Item (`NewItemDialog`) before this
audit. Six of them were changed on 2026-12-04
(`docs/features/items/2026-12-04-search-create-add-item-design.md`); the Pantry list did it
before that. `useCreateItem` has one caller in the app: `NewItemDialog`. So no place creates
an item at once.

The audit found one bug in the shared search box: an IME Enter opened Add Item (below).

## Creates from a search

| Place | File | Today | Follows the rule |
|---|---|---|---|
| Pantry list | `components/pantry/PantryListView.tsx` | opens Add Item with the typed name, no context; after Create the item page opens | yes |
| Pantry › shelf view | `components/pantry/ShelfDetailView.tsx` | opens Add Item; Consumable fixed to a shelf rule; a selection shelf gets the item after Create | yes |
| Shopping › vendor cart | `routes/shopping/$vendorId.tsx` | opens Add Item with the cart's vendor; not put into the cart (as before) | yes |
| Settings › tag › Items | `routes/settings/household/tags/$id/items.tsx` | opens Add Item, catalog only, the tag checked and fixed | yes |
| Settings › vendor › Items | `routes/settings/household/vendors/$id/items.tsx` | opens Add Item, catalog only, with the vendor | yes |
| Settings › recipe › Items | `routes/settings/household/recipes/$id/items.tsx` | opens Add Item, catalog only, Consumable fixed on; the recipe gets the item after Create | yes |
| Settings › shelf › Items | `routes/settings/household/shelves/$shelfId/items.tsx` | opens Add Item, catalog only; the shelf gets the item after Create | yes |

All seven use `ItemListToolbar`'s `onCreateFromSearch`: the **Create** button and Enter.

## Searches with no Create

| Place | File | Today |
|---|---|---|
| Pantry › vendor view | `components/pantry/VendorDetailView.tsx` | search and the search tail (Apply vendor, Add to location); no Create |
| Pantry › recipe view | `components/pantry/RecipeDetailView.tsx` | the same (Add to recipe); no Create |
| Add Item's own name field | `components/item/NewItemDialog/NewItemDialog.tsx` | this IS the dialog: the matching items, then `Create "<name>"` |
| Cooking search | `components/recipe/CookingControlBar/CookingControlBar.tsx` | creates a RECIPE, not an item. Out of scope |
| Entity switcher | `components/shared/EntitySwitcher/` | switches to another shelf, vendor, recipe, tag or cart; creates nothing |
| Onboarding item picker | `components/onboarding/TemplateItemsBrowser/` | search filters the templates; no typed-name create |

## Other ways an item is created

| Way | File | Today |
|---|---|---|
| Empty Pantry, **Create item** | `components/pantry/PantryListView.tsx` | opens the same Add Item, empty |
| Onboarding | `hooks/useOnboardingSetup.ts` | creates the chosen template items in one run. A list, not a typed name |
| Backup import | `lib/importData.ts` | writes the items of the file. Not a typed name |

## Bug found and fixed

| Bug | Cause | Fix |
|---|---|---|
| On all seven searches, the Enter that picks the characters of an IME (Zhuyin, Pinyin) opened Add Item before the person finished typing, and an IME Escape cleared the search | `ItemListToolbar`'s `handleSearchKeyDown` had no IME guard. `NewItemDialog`, `SuggestionList` and `EntitySwitcher` have one | the handler returns early for `e.nativeEvent.isComposing \|\| e.keyCode === 229` (Safari sends 229 and no `isComposing`) |

Tests: `apps/web/src/routes/searchCreateAddItem.test.tsx` now lists the Pantry list as a
seventh place, and has an Enter test and an IME test per place (28 tests, was 12).

## Known gaps

- `CookingControlBar`'s search has the same IME bug for **Create recipe** (line 214). Not an
  item create, so it was left out of this branch. **Fixed** on `fix/cooking-ime-and-create-item-names`
  ([bug doc](../bugs/2026-12-09-bug-cooking-ime-and-create-item-names.md)).
- The Pantry vendor and recipe views offer no **Create**. The shelf view does. Adding it
  would be a new feature, not a fix.
- The Pantry list's Create does not fill in its active filters (tag, vendor, recipe). The
  rule asks for what the PAGE knows; a filter is a view setting. Owner may decide.
- A filter shelf's Create fills in only its Consumable rule, not its tag, vendor or recipe
  filters. The new item may not show on the shelf.
- On the empty Pantry two buttons have the accessible name "Create item": the empty state
  button and the search row's Create (`aria-label`). The search row's visible text is
  "Create". **Fixed** on the same branch: the empty state button is now "Add item", the
  name of the row 1 Add button, which opens the same empty dialog.
