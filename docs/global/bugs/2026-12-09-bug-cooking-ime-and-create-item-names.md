# Bug: IME Enter opens Create recipe; two "Create item" buttons on an empty Pantry

Date: 2026-12-09. Branch: `fix/cooking-ime-and-create-item-names`.

Two small bugs in one PR. Both were left as known gaps by the item create audit
(`docs/global/ui-polish/2026-12-09-item-create-audit.md`, PR #581).

## Bug 1: Enter during an IME composition opens Create recipe

### Bug description

On Cooking, a person types a recipe name in the search with an IME (Zhuyin, Pinyin,
Japanese). They press Enter to pick the characters. The Enter also opens the New recipe
dialog, with the half-typed name. Escape during the composition also clears the search.

### Root cause

`CookingControlBar`'s search `onKeyDown` has no IME guard. PR #581 added the guard to
`ItemListToolbar` only. The same gap is in other Enter handlers that save or create:

| Place | File | Why it had no guard |
|---|---|---|
| Cooking search | `components/recipe/CookingControlBar/CookingControlBar.tsx` | its own `onKeyDown`, no guard |
| `LocalizedNameField` `onKeyDown` prop (used by New recipe, Add shelf) | `components/shared/LocalizedNameField/LocalizedNameField.tsx` | the prop goes straight to the input |
| `useSuggestionCombobox` when the list is off (Add name dialogs, New vendor with no template list) | `components/shared/SuggestionList/SuggestionList.tsx` | the guard is in `handleKeyDown`, but with `enabled: false` the caller's `onKeyDown` is passed on as it is |
| Import: new location name | `components/settings/ImportLocationDialog/ImportLocationDialog.tsx` | own `onKeyDown`, no guard |
| Delete confirm: typed name | `components/shared/DeleteButton/DeleteButton.tsx` | own `onKeyDown`, no guard |
| Cart amount field | `components/shopping/CartAmountDialog/CartAmountDialog.tsx` | own `onKeyDown`, no guard |

### Fix applied

Each handler returns first when `e.nativeEvent.isComposing` is true or `e.keyCode` is
229, the guard of `ItemListToolbar` (#581). Fixed in all six places of the table, plus
`NoteEditor`: an Escape while an IME composes is not Cancel, and it calls
`stopPropagation`, so the notes panel around it does not close and drop the draft.

- `LocalizedNameField` and `useSuggestionCombobox` guard the `onKeyDown` they are given,
  so New recipe, Add shelf, New vendor and the Add name dialogs need no guard of their own.
- The rule is now in the design guide, *Accessibility › Keyboard Navigation*, *A key during
  an input method composition*.

### Test added

One test per place. Each sends an IME Enter (or Escape) as `isComposing: true` and as
`keyCode: 229`, checks that nothing happens, then sends a plain key as a positive control.

| Test | File |
|---|---|
| *user typing with an IME does not open New recipe or clear the search* | `apps/web/src/routes/cooking.test.tsx` |
| *does not pass on a key pressed while an IME composes* | `components/shared/LocalizedNameField/LocalizedNameField.test.tsx` |
| *with the list off, a key pressed while an IME composes does not reach the caller* | `components/shared/SuggestionList/SuggestionList.test.tsx` |
| *user typing a new location name with an IME does not import …* | `components/settings/ImportLocationDialog/ImportLocationDialog.test.tsx` |
| *the Enter that ends an IME composition does not confirm, even when the field already holds the name* | `components/shared/DeleteButton/DeleteButton.test.tsx` |
| *the Enter that ends an IME composition in the field does not save* | `components/shopping/CartAmountDialog/CartAmountDialog.test.tsx` |
| *an Escape while an IME composes is not Cancel, and does not reach the panel* | `components/notes/NoteEditor/NoteEditor.test.tsx` |

Mutation check: each guard was turned into `if (false) return`, one file at a time. All 7
tests went red, and green again after the file was restored from a copy.

## Bug 2: two buttons named "Create item" on an empty Pantry

### Bug description

On an empty Pantry, with a search typed, two buttons have the accessible name
"Create item":

| Button | Where | What it does |
|---|---|---|
| empty state button, text "Create item" (`pantry.empty.createButton`) | `components/pantry/PantryListView.tsx` | opens Add Item, empty |
| search row **Create**, `aria-label` "Create item" (`itemListToolbar.createItem`) | `components/item/ItemListToolbar/ItemListToolbar.tsx` | opens Add Item with the typed name |

Same name, different result. In TW both are 「新增品項」.

### Root cause

The empty state button got its own text. The row 1 **Add** button (`pantry.addItem`,
"Add item") does exactly what the empty state button does, but has a different name.

### Fix applied

The empty state button now uses `pantry.addItem` ("Add item" / 「加入品項」), the name of the
row 1 Add button. Both open the same empty Add Item. "Create item" now names only the search
row Create, which opens Add Item with the typed name. The key `pantry.empty.createButton` is
removed. The E2E page object `PantryPage.clickAddItem` takes the first match (row 1),
because an empty pantry now has two "Add item" buttons.

Rejected: give the search Create a longer name (`Create item "milk"`). It would change the
name that 57 test lines look for (`name: /create item/i` or `'Create item'`, counted 2026-12-09), and the empty state button
would still have a name different from the row 1 Add button that does the same thing.

### Test added

- `apps/web/src/routes/index.test.tsx`: *user sees only one "Create item" button on an empty
  pantry while searching* (new), and the existing empty-CTA test now expects two "Add item".
- `routes/index.stories.test.tsx` and `routes/locationViewer.test.tsx` updated to the new name.

Mutation check: the empty state button set back to "Create item" (`itemListToolbar.createItem`)
turned the new test and the empty-CTA test red (`expected [...] to have a length of 1 but got
2`); restored, both green.

## PR / commit

Branch `fix/cooking-ime-and-create-item-names`: `eb33f144` (bug 2), `c0136377` (bug 1),
`ca74aa5c` (bug 2, a test missed in the first commit). PR: *TBD*
