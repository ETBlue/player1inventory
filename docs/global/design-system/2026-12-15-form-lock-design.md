# Design: lock the form while a save runs

Date: 2026-12-15. Branch: `feature/form-lock`. Status: ✅ Deployed (#659, merge `674d787fd`; release #661 (merge `82bccae30`, 2026-12-15)).
Brainstorming: [form lock brainstorming](2026-12-15-brainstorming-form-lock.md).
Plan: [form lock plan](2026-12-15-form-lock-plan.md).

## 1. Goal

The owner's rule (2026-12-15, word for word):

> when user saves and when waiting for response, lock the form inputs. add this to design
> guide and apply to all forms

| As a … | I want … | So that … |
|---|---|---|
| person who presses Save | the form to stop taking changes until the save is done | nothing I type during the save is lost, or marked as saved when it was not |
| person whose save is refused | the form to open again with my text still there | I can fix it and press Save again |
| screen reader user | a locked text field to be announced as "read only" | I know why my keys do nothing |
| developer | one shared lock that every form uses | a new form follows the rule without its own code |

## 2. The rule (goes in the design guide)

The rule lives in the design guide, the single source of truth for design rules:
`apps/design/src/content/docs/patterns/forms.mdx`, a new section **While a save runs**.
Code comments link to that section and do not repeat it.

| Moment | What the person sees |
|---|---|
| Save is pressed (or Enter, or Ctrl+Enter / ⌘+Enter) | The form locks at once, in the same frame. Save shows its spinner |
| While the save waits | Text fields (one-line and text areas) are **read only and dimmed**. The cursor and the focus stay where they were. Buttons, switches, select menus, dropdown menus, checkboxes, radio buttons and pressable badges are **disabled**. Cancel, the dialog's ✕, Escape and a click outside a dialog do nothing |
| A good save | A dialog closes. A page shows the saved values and unlocks (Save is off again: nothing changed) |
| A refused save | The form unlocks. The text stays as typed. The usual error toast shows. If the focus fell to the page body (a disabled button lost it), it goes back to the element that had it when Save was pressed (usually Save itself) |
| Local mode | The same rule. The lock is only short |

- A screen reader says "read only" for a locked text field (the native `readonly`
  attribute). Buttons are `disabled`.
- **Dimmed never touches the text.** The read-only text must still pass WCAG AA contrast
  (axe checks read-only fields, it skips only disabled ones). So the text keeps
  `text-foreground` and no opacity. Only the field's surface and border change, with
  existing tokens: the surface goes from `bg-background-surface` to `bg-background-base`
  (the page background), and the border from `border-accessory` to
  `border-accessory-muted`. No new colour and no customised colour
  (`apps/web/src/design-tokens/CLAUDE.md`). Decision D4 below; task 1 checks that the
  change is visible.
- The lock covers ONLY the form that saves. The sidebar, the top bar's Back and the page
  tabs still work (owner, D2).
- Only forms with a Save button lock. Lists that save on each press have no Save and are
  out of scope (owner, D3).
- The unsaved changes dialog runs the page's own save. Its Save, Discard and Cancel are
  inside the page's lock, so they lock too. This is what the guide says today
  ("every button is disabled").

## 3. Why these choices

| Choice | Why | Rejected |
|---|---|---|
| Read only, not disabled, for text fields | `disabled` moves the focus to the page body. After a refused save the person must find the field again | fully disabled (owner, Q1) |
| Start on the press | `mutation.isPending` turns on one task late. TanStack Query tells React through `notifyManager` (`setTimeout(0)`), so for 4 to 9 ms Save looked done ([bug 2026-12-07](../bugs/2026-12-07-bug-save-looks-done-before-it-starts.md)) | `isPending` as the start |
| React context | A context reaches the Save buttons rendered in a portal (`TopBarSaveButton` with `saveSlot`, the tag dialogs' footer slot). It also reaches the dialog's own ✕ and Escape handling | `<fieldset disabled>`: it does not reach a portalled button, a pressable badge with `aria-disabled`, or a Radix Select (unsure, see trap T5) |
| One shared lock | One rule, one set of tests. A new form gets it by turning the lock on | 26 separate fixes |

## 4. How it is built

### 4.1 The shared lock

A new module `apps/web/src/components/shared/FormLock/` (name to confirm in task 1):

```ts
// The form owns the lock
const lock = useFormLock()
// lock.locked: boolean
// lock.run(save): Promise<T> — locks at once, runs `save`, unlocks in `finally`.
//   A second call while locked returns at once and does nothing.
// lock.locked is also kept in a ref, so a second Enter in the same task is refused.

<FormLockProvider lock={lock}>
  …the form, its Save (also a portalled one), its dialog…
</FormLockProvider>

// Any part inside reads it
const locked = useFormLocked() // false outside a provider
```

- `run` sets the state in the press handler. React draws a discrete event's update
  before the next frame, so Save spins from the first frame (no `notifyManager` gap).
- `run` remembers `document.activeElement` when it locks. When it unlocks and the focus
  is on `document.body`, it puts the focus back on that element (if it is still in the
  page and not disabled).
- `run` passes the save's result or error through, so the form can still decide what to
  do after a good or a refused save.

### 4.2 The shared parts that read the lock

| Part | File | When locked |
|---|---|---|
| `Input` | `components/ui/input.tsx` | `readOnly`, plus the dimmed look through a `data-locked` attribute: `data-[locked]:bg-background-base data-[locked]:border-accessory-muted`. The text colour does not change. Its own `readOnly` prop still wins when the caller sets it |
| text areas | `DescriptionField`, `NoteEditor`, `NewAccessTokenDialog` (the three raw `<textarea>`s) | the same as `Input`. NOT through `DescriptionField`'s `readOnly` prop (trap T2) |
| `Button` | `components/ui/button.tsx` | `disabled`. Save passes `isLoading={lock.locked}` itself |
| `Switch`, `Checkbox`, `RadioGroup` | `components/ui/` | `disabled` |
| `Select` | `components/ui/select.tsx` | `disabled` on the root. Today `Select` is a plain re-export of `SelectPrimitive.Root`, so it needs a small wrapper |
| `DialogContent`, `AlertDialogContent` | `components/ui/dialog.tsx`, `alert-dialog.tsx` | Escape and a click outside do nothing (`preventDefault`) |
| the dialog ✕ | `DialogHeader` in `components/ui/dialog.tsx` | disabled |
| `AlertDialogCancel` | `components/ui/alert-dialog.tsx` | disabled |
| pressable badges | callers (item Tags/Vendors/Recipes tabs, `NewItemDialog`, `AddShelfDialog`, …) | `aria-disabled` and the press does nothing, through `useFormLocked()`. `Badge` itself has no press logic |
| raw `<button>` | `LocationPager` (Stock tab) | disabled through `useFormLocked()` |

A dialog places the provider AROUND `<Dialog>` (outside the portal), so `DialogContent`
and the ✕ read the same lock as the form inside.

### 4.3 What each form does

Each form:

1. calls `useFormLock()` and wraps its fields, its Save and (for a dialog) its `Dialog`
   in `FormLockProvider`;
2. runs its save through `lock.run(...)`;
3. passes `isLoading={lock.locked}` to Save and adds `lock.locked` to "Save is off";
4. drops its own `saving` / `busy` / `isPending`-based disabling of fields, Cancel and
   close, because the shared parts do it now. `isPending` from the page may stay in
   "Save is off" as an extra guard, but it is no longer the start of the lock.

## 5. The forms

Checked against the code on `develop` `8289a449e` (2026-12-15). "Today" says what
happens while a save runs. The inventory counted 36 forms; split into rows here there
are 38 rows, because the item Info and Stock tabs, and the two conversion tables, have
their own rows.

### 5.1 Forms that already lock (move to the shared lock)

| # | Form | File | Today | Change |
|---|---|---|---|---|
| 1 | Item › Tags tab | `routes/items/$id/tags.tsx` | Badges ignore presses while `updateItem.isPending`: the late flag | shared lock from the press |
| 2 | Item › Vendors tab | `routes/items/$id/vendors.tsx` | the same (`updateItem.isPending`) | the same |
| 3 | Item › Recipes tab | `routes/items/$id/recipes.tsx` | the same (`setItemRecipes.isPending`) | the same |
| 4 | Quick update dialog | `components/item/QuickUpdateDialog/QuickUpdateDialog.tsx` | own `isPending` from the press. Steppers and the date field disabled, the settings fields read only. **But Escape, ✕ and a click outside still close the dialog** during a save that has no confirm step (`onOpenChange` has no guard) | shared lock; Escape and ✕ do nothing |
| 5 | Bulk edit dialog | `components/item/BulkEditDialog/BulkEditDialog.tsx` | own `isSaving` from the press. Main fields locked. The save always runs from the confirm step, whose Escape is guarded | shared lock (its conversion table: row 36) |
| 6 | Cart amount dialog | `components/shopping/CartAmountDialog/CartAmountDialog.tsx` | own `isPending`; buttons disabled; close guarded | shared lock |
| 7 | Missing names line | `components/settings/MissingNameLine/MissingNameLine.tsx` | `busy` prop; the field is `disabled`, so the focus is lost | shared lock; the field read only |
| 8 | Post-login copy dialog | `components/global/PostLoginMigrationDialog/PostLoginMigrationDialog.tsx` | `moving`; controls and Cancel disabled | shared lock |

### 5.2 Forms that need the lock

| # | Form | File | Today | Change |
|---|---|---|---|---|
| 9 | Item › Info | `components/item/ItemForm/ItemForm.tsx`, `routes/items/$id/index.tsx` | Fields editable. After the save the baseline takes the CURRENT values (`ItemForm.tsx:433`), so text typed during the save counts as saved | lock |
| 10 | Item › Stock | `ItemForm.tsx`, `routes/items/$id/stock.tsx` | Fields, steppers and the location pager editable. The inventory names the Active switch as the one change that can be lost: check in task 3 | lock, also `LocationPager` |
| 11 | Add Item dialog | `components/item/NewItemDialog/NewItemDialog.tsx` (7 callers) | own `submitting` spins Create; fields, tag badges and Cancel editable | lock |
| 12 | Vendor › Info | `components/vendor/VendorInfoForm/VendorInfoForm.tsx` | own `saving` from the press (bug fix 2026-12-07); fields editable | lock; `saving` goes |
| 13 | New vendor dialog | `components/vendor/NewVendorDialog/NewVendorDialog.tsx` | `createVendor.isPending` (late); fields editable | lock |
| 14 | Tag › Info | `components/tag/TagInfoForm/TagInfoForm.tsx`, `routes/settings/household/tags/$id/index.tsx` | own `saving`; fields editable | lock; `saving` goes |
| 15 | Add tag dialog | `TagInfoForm` in `routes/settings/household/tags/index.tsx:700` | the same | lock |
| 16 | New tag type dialog | `components/tag/TagTypeInfoForm/TagTypeInfoForm.tsx` in `tags/index.tsx:653` | page `isPending` (late); fields editable | lock |
| 17 | Edit tag type dialog | `components/tag/EditTagTypeDialog/EditTagTypeDialog.tsx` | the same. **The dialog does not close after a good save** (`tags/index.tsx:755-774`: `onSave` never calls `onClose`) | lock; close after a good save, like every other dialog (owner, D1) |
| 18 | Recipe › Info | `components/recipe/RecipeInfoForm/RecipeInfoForm.tsx` | own `saving`; fields editable | lock; `saving` goes |
| 19 | New recipe dialog | `components/recipe/NewRecipeDialog/NewRecipeDialog.tsx` | `createRecipe.isPending` (late) | lock |
| 20 | Shelf › Info | `routes/settings/household/shelves/$shelfId/index.tsx` | Fields editable. After the save the field is set back to what was sent (`:181`), so text typed meanwhile is lost | lock |
| 21 | Add shelf dialog | `components/shelf/AddShelfDialog/AddShelfDialog.tsx` | `isPending` prop (late); fields and badges editable | lock |
| 22 | Add name dialog | `components/shared/AddNameDialog/AddNameDialog.tsx` (6 uses in 5 files: `NoLocationsGate`, `locations/index.tsx`, item `tags.tsx` ×2, `vendors.tsx`, `recipes.tsx`) | `isPending` prop (late); the field editable | lock |
| 23 | Location page | `routes/settings/household/locations/$id.tsx` | Fields editable. After the save the drafts are cleared (`:206-211`), so text typed meanwhile is lost | lock |
| 24 | Household name card | `components/settings/HouseholdNameCard/HouseholdNameCard.tsx` | Fields editable. The form is keyed on the stored name (`:70`), so a rename remounts it and drops text typed meanwhile | lock |
| 25 | Add person to a location | `components/location/AddLocationPersonDialog/AddLocationPersonDialog.tsx` | `isPending` prop; the select and role editable | lock |
| 26 | Create household dialog | `components/household/CreateHouseholdDialog/CreateHouseholdDialog.tsx` | close guarded, Cancel disabled; the field editable | lock |
| 27 | No household screen | `components/household/NoHouseholdScreen/NoHouseholdScreen.tsx` | own `busy` (two forms: the start button and the create dialog); the field editable | lock |
| 28 | Invite dialog | `components/household/InviteDialog/InviteDialog.tsx` | own `busy`; the choices editable | lock |
| 29 | New access token dialog | `components/settings/AccessTokensCard/NewAccessTokenDialog.tsx` | own `busy`; fields editable | lock (raw `<textarea>`) |
| 30 | Note editor | `components/notes/NoteEditor/NoteEditor.tsx` (in `NoteCard`, `NotesPanel`, `TargetNotesList`) | own `saving`; the text area editable; **Escape cancels during a save**; the editor closes after the save, so text typed meanwhile is lost (`NoteCard.tsx:66`) | lock; Escape does nothing while locked |
| 31 | Cart description editor | `components/notes/CartDescriptionEditor/CartDescriptionEditor.tsx` | fields editable on purpose; after the save it compares the draft and stays open if it changed (comment `:88-90`) | lock; the compare code goes; a good save always closes |
| 32 | Onboarding template overview | `components/onboarding/TemplateOverview/TemplateOverview.tsx`, `routes/onboarding.tsx` | `isLoading` from `setupMutation.isPending` (late); Edit items, Edit vendors, Back and the stock checkbox stay on | lock (only the onboarding use saves; the settings page only opens a preview) |
| 33 | Shelf filter picks dialog | `components/shelf/ShelfFilterPicksDialog/ShelfFilterPicksDialog.tsx` | own `isSubmitting`; picks editable | lock |
| 34 | Delete with a typed name | `components/shared/DeleteButton/DeleteButton.tsx` (`confirmName`) | Cancel disabled; the name field editable | lock |
| 35 | Quick update › converted amounts | `ItemSettingsChangeTables` (`components/item/ItemSettingsChangeSummary/`) in `QuickUpdateDialog` | the conversion fields editable during Apply | lock (comes from the dialog's lock) |
| 36 | Bulk edit › converted amounts | the same component in `BulkEditDialog` | the same | lock |

### 5.3 Not changed

| Form | File | Why |
|---|---|---|
| Import location dialog | `components/settings/ImportLocationDialog/ImportLocationDialog.tsx` | No save inside. Confirm hands the choice over and the dialog closes at once; the import shows its own progress in `ImportCard` |
| Template preview | `components/template/TemplatePreview/TemplatePreview.tsx` | No fields. Add moves the page to a progress screen at once (`routes/settings/household/template.tsx:102`). The page never passes `isAdding` |

Save-on-press lists are not forms with a Save: the settings Items tabs of a tag, vendor,
recipe and shelf, the shelf Filters page (already off while `updateShelf.isPending`),
the Pantry steppers and the Shopping cart rows. They are out of scope (owner, D3).

## 6. Docs to change

| File | Change |
|---|---|
| `apps/design/src/content/docs/patterns/forms.mdx` | new section **While a save runs** (section 2 above). The lines about a running save point to it: line 16 (table row "A save is running"), line 45 (Enter does nothing while a save runs), lines 98-103 (the unsaved changes dialog), line 127 (Save in the top bar, "Off"), and the code example at 21-28 (`isPending` becomes `lock.locked`) |
| `apps/design/src/content/docs/components/dialog.mdx` | the code example at line 52 (`isLoading={busy}`) points to the section |
| `apps/design/src/content/docs/patterns/notes.mdx` | line 91: Escape is Cancel, except while a save runs |
| `docs/global/notes/2026-12-14-notes-as-built.md` | line 198-199, *Typing while a save runs*: replaced by the lock |
| `docs/global/notes/2026-12-14-cart-description-design.md` | line 351: "Text typed while a save runs is kept" becomes the lock |
| `docs/global/code-reference/components-notes.md` | line 27, `CartDescriptionEditor` |
| `docs/global/code-reference/components-*.md` | a new entry for the shared lock; the entries of `Input`, `Button`, the dialogs |
| `apps/web/src/components/CLAUDE.md` | one line in the index for the shared lock |
| `docs/INDEX.md` | status |

## 7. Traps

| # | Trap |
|---|---|
| T1 | `disabled` drops the focus to the page body. A text field must be `readOnly`. A button must be disabled, so the lock gives the focus back after a refused save |
| T2 | Do NOT use the `readOnly` prop of `DescriptionField`, `LinksField` or `LocalizedNameField` for the lock. It changes the layout: the hint line, the counter, the placeholder, the Add and Remove buttons, the proposals dropdown. The lock only sets the native `readonly` and the dimmed look |
| T3 | `mutation.isPending` turns on one task late. Never start the lock from it |
| T4 | `<fieldset disabled>` does not reach a portalled Save or an `aria-disabled` badge. Use the context |
| T5 | Radix Select: it is not known whether a `disabled` root also stops a `pointerdown` that opens it on touch. Check in a browser (task 1) |
| T6 | axe checks `color-contrast` on a read-only field (it skips only `disabled`). So the text is never dimmed with opacity (D4). `a11y.spec.ts` scans pages at rest and will not see a locked field: task 1 runs axe on the locked story |
| T7 | `CartDescriptionEditor.test.tsx:225-288` has three tests of the "keep typing during a save" behaviour. They are replaced, not deleted silently |
| T8 | `lint-staged` rewrites staged files. Check each commit with `git show` (root `CLAUDE.md`) |
| T9 | A dialog that the parent closes after a good save: the close comes from the parent setting `open` to false, not from `onOpenChange`, so the lock's guard does not block it |
| T10 | A form whose save opens a second dialog first (the item unit switch, the quick and bulk edit conversion step): the lock starts when the save itself starts, in the second dialog, not when the first button opens it |

## 8. Decisions after the design (2026-12-15)

The owner answered the open questions of the first draft. D4 is the main session's
decision.

| # | Question | Answer |
|---|---|---|
| D1 | The Edit tag type dialog does not close after a good save. Close it? | Yes, close it after a good save, like every other dialog (owner) |
| D2 | Lock only the form, or also the sidebar, Back and the page tabs? | The form only. The sidebar, Back and the page tabs still work (owner) |
| D3 | Lists that save on each press (settings Items tabs, shelf Filters page, Pantry steppers)? | Out of scope. Only forms with a Save button lock (owner) |
| D4 | How does "dimmed" look? | The read-only text must still pass WCAG AA. No opacity on the text. Dim the surface and the border with existing tokens: `bg-background-base` and `border-accessory-muted` (main session) |

No question is open. Task 1 of the plan checks that D4's tokens look different enough
from a normal field, in light and dark mode and inside a dialog.

## 9. What the inventory got wrong

The first inventory (read from code before this design, 2026-12-15) was checked line by
line against `develop` `8289a449e`.

| Inventory said | The code shows |
|---|---|
| `QuickUpdateDialog` locks everything | Its fields lock, but Escape, ✕ and a click outside still close the dialog during a save that has no confirm step |
| The item Tags, Vendors and Recipes tabs lock | They do, but they start from `isPending`, which turns on one task late |
| `MissingNameLine` locks | It locks with `disabled`, so the focus is lost |
| `forms.mdx:200` talks about a running save | Line 200 is about section headings. The lines are 16, 21-28, 45, 98-103 and 127 |
| `AddNameDialog` has 6 callers | 6 uses in 5 files (`tags.tsx` has two) |
| `CartDescriptionEditor.test.tsx:223-283` | The three tests are at lines 225-288 |
| The shared fields are text input, textarea, switch, select, checkbox, button | There is no shared textarea: three raw `<textarea>`s. Also needed: `RadioGroup`, the raw ✕ in `DialogHeader`, `AlertDialogCancel`, a wrapper for `Select` (a plain re-export today), pressable badges and the raw button of `LocationPager` |
| 2 forms unclear (`ImportLocationDialog`, `TemplatePreview`) | Neither needs a change: no save waits inside them |
| 36 forms | Split into rows, 38: 8 already lock, 28 need the lock, 2 are not changed |

## 10. What changed from the plan (as built, 2026-12-15)

| Plan or design said | What was built |
|---|---|
| The Edit tag type dialog stays open after a save (D1 asked) | It closes after a good save, like every other dialog. The close runs inside `lock.run` |
| "New ..." on the item Tags, Vendors and Recipes tabs: not decided | Owner decision: it locks during a Save |
| "Remove from ..." (item Stock tab) and Delete on the item Info tab: not decided | They lock during a Save too. Rule: every button of the form is disabled. Only navigation (sidebar, Back, page tabs, pager) stays active (D2) |
| Work after a good save may follow `await lock.run(...)` | A second press makes `lock.run` answer `undefined` at once. So work after a good save (close, navigate) goes INSIDE `run` |
| `NewItemDialog` needs no special care | Its list rows looked active while locked: fixed after review (task 4) |
| 38 forms, 28 to change | All changed. Task 7 grep found no form without the lock: the rest are save-on-press lists (D3), confirm dialogs that already block themselves, or navigation |
| `RadioGroup` covered by the shared lock | Correct, but it had no test. Added `radio-group.test.tsx` (task 7) |

Known gaps (small, left on purpose): see the PR description, *Known gaps*.
