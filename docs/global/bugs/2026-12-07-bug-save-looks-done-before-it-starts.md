# Bug: Save looks done before the save has started (tag, vendor, recipe Info tabs)

Date: 2026-12-07. Branch: `fix/recipe-rename-enter`.

## Bug description

The release gate for develop `0a2150ab` failed one E2E test in the `local` project:
`e2e/tests/settings/recipes.spec.ts` › *user can edit recipe name on Info tab*.

The test renames the recipe to "Waffles Qx", presses Enter, waits until Save is off and
not spinning (`expectSaveDone()`), and loads the page again. The page showed "Waffles",
the name from the save before. So the Enter save was not stored, but the test thought it
was done. The same test passed in `cloud`.

## Root cause

Two faults together. Both were proved with a temporary probe spec that logged every
change of the Save button and every committed IndexedDB write (15 runs, no extra load).

1. **The form showed "done" for a moment before the save started (product).**
   `RecipeInfoForm`, `TagInfoForm` and `VendorInfoForm` move their "saved" baseline at
   once in `submit()`, so Save turns off at once. The spinner comes from the page's
   `isPending`. TanStack Query sets `isPending` at once, but tells React about it through
   `notifyManager`, whose scheduler is `setTimeout(0)`. So React drew one or more frames
   with Save **off and not spinning** before the write had started. The probe saw this
   window in **15 of 15** runs, 4 to 9 ms long.
2. **`expectSaveDone()` checked two things at two moments (test).** It ran
   `expect(spinner).toHaveCount(0)` and then `expect(save).toBeDisabled()`. The first
   check could pass in the window above, and the second while Save was spinning (a
   spinning `Button` is disabled too). The probe saw `expectSaveDone()` pass while the save
   still spun in **10 of 15** runs, and before the Dexie `items,recipes` transaction
   committed in **8 of 15** runs.

The test then called `page.goto`. In `local` the write is an IndexedDB transaction in the
page, and leaving the page aborts it, so the new name was lost. In `cloud` the request has
already gone to the server, so the test passed there.

Hypotheses that were killed:

- *A refetch after the first save puts the old name back in the field.* No: the three
  forms copy the stored row into the field only when they mount. The probe never saw the
  field or Save change back after "Waffles Qx" was typed.
- *A real person loses text.* Only a person who reloads within a few milliseconds of
  pressing Save. The real defect is that Save looked done when it was not.

Reproduced: the unchanged test, 40 runs with 8 busy CPU loops beside it: **2 failed**,
both `Received: "Waffles"`. 40 runs without the extra load: 0 failed.

## Fix applied

- `RecipeInfoForm`, `TagInfoForm`, `VendorInfoForm`: a form-local `saving` flag, set in
  the same update that moves the baseline and cleared in a `finally`. `busy = isPending ||
  saving` drives `canSave` and Save's `isLoading`. Save now spins from the first frame
  after a save starts until `onSave` settles (which, in local mode, is after the refetch,
  so after the commit).
- The shelf page did not have the fault: it moves its baseline only after the save.
- `e2e/helpers/saveDone.ts`: `expectSaveDone(page)`, ONE locator for "Save, disabled,
  without a spinner". `RecipeDetailPage`, `TagDetailPage`, `vendors.spec.ts` and
  `shelves.spec.ts` use it instead of two assertions in a row.
- `recipes.spec.ts`: the two local seed helpers now resolve on the transaction's
  `complete`, not the request's `success` (root `CLAUDE.md`, *E2E Test Format*). This was
  not the cause here (the seed survived), but the same trap.

## Test added

- `RecipeInfoForm.test.tsx`, `TagInfoForm.test.tsx`, `VendorInfoForm.test.tsx`: *user
  sees Save spinning from the moment they save, before the page reports the save as
  running*. `onSave` never settles and `isPending` stays `false`; after a click Save must
  be disabled AND show `.animate-spin`. Each went red with the form file put back as it
  was, and green with the fix.
- Removing only the `finally { setSaving(false) }` makes 4 (recipe), 8 (tag, the first 8
  shown) and 5 (vendor) existing tests fail, so the flag cannot get stuck unnoticed.

## PR / commit

Branch `fix/recipe-rename-enter`. Product fix and unit tests: `d0bb66dd`. E2E helper
and seed fix: `0739833b`. PR: opened by the main session.
