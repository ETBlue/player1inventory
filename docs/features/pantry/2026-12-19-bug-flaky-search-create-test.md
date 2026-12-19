# Bug: the vendor view search Create test fails at random

Date: 2026-12-19. Test file: `apps/web/src/components/pantry/searchCreate.test.tsx`.
The test came from PR #684 (`2026-12-18-bug-vendor-recipe-search-create.md`).

## Symptom

"user can create an item from the vendor view search" failed in about 2 of 8
runs when the file ran alone. With a larger template data set it failed about
half the runs. The other tests in the file did not fail.

## Root cause

The test had two separate races. Both were in the test. Neither is a wrong
result in the app.

| Line | What the test did | Why it failed |
|---|---|---|
| `expect(within(dialog).getByText('Costco'))` | Read the Add Item dialog AFTER pressing its Create button. | A successful save closes the dialog. When the save was fast, the dialog was already gone. |
| `expect(await screen.findByText('Butter')).toBeInTheDocument()` | Took the first element with the text "Butter". | See below. The found element was removed one render later. |

The second race needs more detail. In local mode the vendor view has two
item lists from two queries:

- The list reads `useStockedItems()` (`['items', 'stocked', {locationId}]`).
- The search tail reads `useItems()` (`['items', {locationId}]`).

After the create, both queries refetch, each on its own. When `useItems()`
finishes first, Butter is not yet in the list, so the tail shows it as an
"in this location" row (with the "Apply Costco" button). One render later
`useStockedItems()` finishes, and Butter moves to the list. React builds a
new element there. `findByText` had already returned the tail element, and
`toBeInTheDocument` then failed on that removed element.

A probe in the test showed it: the found `h3` sat under the tail rows
(`div.space-y-px`) and was no longer connected. The `h3` still on the page
sat in the list.

Measured on `origin/develop` (`943aec936`), 10 runs: 4 failed, 2 at each line.

## Fix

Test only (`searchCreate.test.tsx`). What the test checks did not change.

1. The test checks "Costco" in Add Item BEFORE it presses Create there. The
   recipe view test already did it in this order.
2. The test waits for the end state: "Butter" shows, and the tail button
   "Apply Costco: Butter" is gone. So Butter is in the vendor list.

The app was not changed.

## Proof

- Before: 4 of 10 runs failed.
- After the first fix only (step 2): 7 of 25 failed, all at the "Costco" line.
- After both fixes: 0 of 30 failed.

Mutations in `VendorDetailView.tsx`, each made red, then restored:

| Mutation | Result |
|---|---|
| The search Create sends `vendorIds: []` | Red: `expected [] to deeply equal [ Array(1) ]` |
| `inGroupIds` is always empty, so Butter also stays in the tail | Red: "Found multiple elements with the text: Butter" |
| The Add Item note names no vendor | Red: "Unable to find an element with the text: Costco" |

## Known gap

In local mode, a new item can show in the search tail for one render before
it moves to the list. A person may see a short flicker. The "Apply" press in
that window is safe: `handleApplyVendor` skips an item that already has the
vendor. Cloud mode has no such window: both hooks read one `PantryData`
result. The same applies to the shelf and recipe views, which also use
`useStockedItems()` with the tail.

A fix would build the local `useStockedItems()` list from the same data as
`useItems()`. That hook has 13 callers and a different row order, so it was
left out of this test fix.
