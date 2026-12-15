# Form lock Implementation Plan

> **For agentic workers:** REQUIRED: use `superpowers:subagent-driven-development` (or
> `superpowers:executing-plans` when subagents are not available) to carry out this plan
> task by task. Steps use checkboxes (`- [ ]`).

**Goal:** From the press of Save until the server answers, every form locks its inputs:
text fields read only and dimmed, other controls disabled, Cancel, ✕ and Escape do
nothing. The rule is written in the design guide and applied to all forms.

**Design:** [form lock design](2026-12-15-form-lock-design.md). Read it first: section 5
is the list of forms, section 7 the traps, section 8 the decisions D1-D4.
**Brainstorming:** [form lock brainstorming](2026-12-15-brainstorming-form-lock.md).

**Architecture:** one React context, `FormLock`. A form calls `useFormLock()`, wraps
itself (and its dialog) in `FormLockProvider`, and runs its save through `lock.run(...)`.
The shared UI parts (`Input`, the text areas, `Button`, `Switch`, `Checkbox`,
`RadioGroup`, `Select`, the dialogs) read `useFormLocked()` and lock themselves.

**Tech stack:** React 19, TypeScript, Radix UI, Vitest + React Testing Library,
Storybook, Playwright, Astro/Starlight (design guide).

**Release:** ONE PR into `develop`. Web only, no server change, no `CLIENT_API_LEVEL`
bump, no database change.

## Rules for every task (put them in every subagent brief)

1. The four *Owner rules* of root `CLAUDE.md` (*AI Agent SOP*), and plain English
   (`~/.claude/CLAUDE.md`). Say "TW Mandarin", never "Chinese".
2. Report in the format of `docs/global/ai-sop/2026-12-14-pr-and-report-format.md`, with
   **What the plan got wrong**. Commit early, one commit per logical concern, scope in the
   message.
3. Touch no database.
4. Heavy runs only through the lock (`pnpm gate:*`). Finish each task with the focused
   `pnpm gate` (never `--full`: this is a `develop` PR).
5. E2E by path: `pnpm gate:e2e <files> --project=local`, then `--project=cloud` for the
   files in the cloud list. Check the list with `--list`. In zsh, pass several paths as
   an array.
6. A UI change: before and after screenshots at 390 px, demo data only, saved in the
   scratchpad, full paths in the report. Take the "after" one WHILE a save waits (a
   test that holds `onSave` open, or a slowed network in the browser).
7. No new third-party package.
8. **Every form gets two tests**, in the form's own test file:
   - `user sees the fields read only while the save waits`: `onSave` (or the mutation)
     returns a promise that never settles; after the press, every text field has the
     `readonly` attribute, the other controls are disabled, Save spins, and Escape (for a
     dialog) does not close it.
   - `user whose save is refused can fix the text and save again`: `onSave` rejects;
     after it, the fields are editable again, the typed text is still there, and the
     focus is back where it was.
9. **Mutation check for every form:** remove the form's `FormLockProvider` (or replace
   `lock.run(save)` with `save()`), run the two tests, they must go RED; restore, green.
   Report each mutation and that it went red.

## File structure

| File | New or changed | What it holds |
|---|---|---|
| `apps/web/src/components/shared/FormLock/FormLock.tsx` | new | `useFormLock`, `FormLockProvider`, `useFormLocked` |
| `apps/web/src/components/shared/FormLock/index.ts` | new | barrel |
| `apps/web/src/components/shared/FormLock/FormLock.test.tsx` | new | unit tests of the lock |
| `apps/web/src/components/shared/FormLock/FormLock.stories.tsx` (+ `.stories.test.tsx`) | new | a demo form: at rest, locked, after a refused save |
| `apps/web/src/components/ui/{input,button,switch,checkbox,radio-group,select,dialog,alert-dialog}.tsx` | changed | read the lock |
| `apps/web/src/components/shared/DescriptionField/DescriptionField.tsx` | changed | the raw `<textarea>` reads the lock |
| `apps/design/src/content/docs/patterns/forms.mdx` | changed | the section **While a save runs** |
| every form of design section 5 | changed | turn the lock on |

---

## Task 1: the shared lock, the UI parts and the design guide section

**Files:**
- Create: `apps/web/src/components/shared/FormLock/FormLock.tsx`, `index.ts`,
  `FormLock.test.tsx`, `FormLock.stories.tsx`, `FormLock.stories.test.tsx`
- Modify: `apps/web/src/components/ui/input.tsx`, `button.tsx`, `switch.tsx`,
  `checkbox.tsx`, `radio-group.tsx`, `select.tsx`, `dialog.tsx`, `alert-dialog.tsx`
- Modify: `apps/web/src/components/shared/DescriptionField/DescriptionField.tsx`
- Modify: `apps/design/src/content/docs/patterns/forms.mdx`,
  `apps/design/src/content/docs/components/dialog.mdx`
- Modify: `apps/web/src/components/CLAUDE.md` (one index line), a new
  `docs/global/code-reference/components-*.md` entry (pick the file that lists the
  shared components)

- [ ] **Step 1: write the failing tests of the lock** (`FormLock.test.tsx`)

```tsx
it('user sees the fields read only from the moment they press Save', async () => {
  // Given a form whose save never settles
  render(<DemoForm onSave={() => new Promise(() => {})} />)
  const name = screen.getByRole('textbox', { name: 'Name' })
  await user.type(name, 'Milk')

  // When the user presses Save
  await user.click(screen.getByRole('button', { name: 'Save' }))

  // Then, in the same frame, the field is read only and Save spins
  expect(name).toHaveAttribute('readonly')
  expect(name).toHaveFocus() // not with the click; see the Enter case below
  expect(screen.getByRole('switch')).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Save' }).querySelector('.animate-spin')).not.toBeNull()
})

it('a second press while locked does not run a second save', async () => { /* onSave called once */ })
it('user whose save is refused gets the field back, with the text and the focus', async () => { /* … */ })
it('Escape and the close button do nothing while a dialog form is locked', async () => { /* … */ })
it('a part outside a provider is never locked', () => { /* useFormLocked() === false */ })
it('a Save rendered in a portal is locked too', async () => { /* TopBarSaveButton with saveSlot */ })
```

The demo form lives in the test file (and a copy in the story): one `Input`, one
`DescriptionField`, one `Switch`, one `Select`, one `Checkbox`, Cancel and Save, inside a
`Dialog` for the dialog cases. Use Enter in the field for the focus case (a click on Save
moves the focus to Save).

- [ ] **Step 2: run them, see them fail**
  `pnpm --filter web exec vitest run src/components/shared/FormLock` → FAIL (no module).

- [ ] **Step 3: write the lock**

```tsx
interface FormLock {
  locked: boolean
  run: <T>(save: () => Promise<T>) => Promise<T | undefined>
}

const FormLockContext = createContext<boolean>(false)

export function useFormLock(): FormLock {
  const [locked, setLocked] = useState(false)
  const lockedRef = useRef(false)
  const run = useCallback(async <T,>(save: () => Promise<T>) => {
    if (lockedRef.current) return undefined
    lockedRef.current = true
    const focused = document.activeElement as HTMLElement | null
    setLocked(true)
    try {
      return await save()
    } finally {
      lockedRef.current = false
      setLocked(false)
      // A disabled button lost the focus to the body: give it back (design 4.1).
      // After the next render, when the element is enabled again.
      requestAnimationFrame(() => {
        if (document.activeElement === document.body && focused?.isConnected) focused.focus()
      })
    }
  }, [])
  return { locked, run }
}

export function FormLockProvider({ lock, children }: { lock: FormLock; children: ReactNode }) {
  return <FormLockContext.Provider value={lock.locked}>{children}</FormLockContext.Provider>
}

export const useFormLocked = () => useContext(FormLockContext)
```

`run` lets the error through (`finally`, no `catch`): the caller shows the toast as
today. Decide in this step whether `run` returns `undefined` or throws on a second
press; write it in the report.

- [ ] **Step 4: make the UI parts read it**

| Part | Change |
|---|---|
| `Input` | `const locked = useFormLocked()`; `readOnly={props.readOnly \|\| locked}`; `data-locked={locked \|\| undefined}`; classes `data-[locked]:bg-background-base data-[locked]:border-accessory-muted` (design D4). Never an opacity on the text |
| `DescriptionField` | the same on its `<textarea>`. Do NOT set its `readOnly` prop (design trap T2) |
| `Button` | `disabled={isLoading \|\| disabled \|\| locked}` |
| `Switch`, `Checkbox`, `RadioGroup` | `disabled={props.disabled \|\| locked}` |
| `Select` | a small wrapper around `SelectPrimitive.Root` with `disabled={props.disabled \|\| locked}` |
| `DialogContent`, `AlertDialogContent` | `onEscapeKeyDown` and `onPointerDownOutside`: `preventDefault()` when locked, then call the caller's handler |
| the ✕ in `DialogHeader` | `disabled={locked}` |
| `AlertDialogCancel` | `disabled={props.disabled \|\| locked}` |

Colours and opacity only through tokens (`apps/web/src/design-tokens/CLAUDE.md`;
`lib/colorTokens.guard.test.ts` checks it).

- [ ] **Step 5: check Radix Select in a browser (trap T5).** In Storybook, lock the demo
  form and try to open the Select with a mouse and with touch emulation. Write the
  answer in the report. If it still opens, block `onPointerDown` on the trigger too.

- [ ] **Step 6: check the dimmed look (design D4, trap T6).** Run axe on the locked story
  (Storybook a11y panel): the text must pass WCAG AA. Then look at the locked field in
  light and dark mode, on a page and inside a dialog: `bg-background-base` must look
  different from `bg-background-surface`, and the field must still look like a field.
  **Question for this task:** if `bg-background-base` and `border-accessory-muted` do
  not fit (for example the base and surface colours look the same in one theme, or in a
  dialog), no other existing token may fit either. Then stop and ask the main session.
  Do not add a new token or a customised colour.

- [ ] **Step 7: run the tests, they pass.** Run the existing `ui/*.stories.test.tsx` and
  `DescriptionField` tests too.

- [ ] **Step 8: mutation check.** (a) `FormLockProvider` returns `children` without the
  context: the tests go red. (b) `Input` ignores `locked`: the read-only test goes red.
  (c) `DialogContent` does not prevent Escape: the Escape test goes red. Restore.

- [ ] **Step 9: write the design guide section.** In `patterns/forms.mdx`, add
  **While a save runs** after *When Save can be pressed*, with the table of design
  section 2 and a short code example (`useFormLock`, `FormLockProvider`, `lock.run`).
  Point to it from line 16, line 45, lines 98-103, line 127, and change the example at
  21-28. In `components/dialog.mdx` line 52, point to it. Run `pnpm design:build`
  through the gate.

- [ ] **Step 10: story.** `FormLock.stories.tsx` mounts the real parts: *At rest*,
  *Locked* (a save that never settles, started in `play`), *Refused* (a save that
  rejects). The smoke test asserts the `readonly` attribute in *Locked*.

- [ ] **Step 11: `pnpm gate`, commit.**
  `feat(forms): add the shared form lock and lock the ui parts while a save runs` and
  `docs(design): add While a save runs to the forms pattern`.

**E2E for this task:** none on its own (no form uses the lock yet). `a11y.spec.ts` runs
in task 6.

---

## Task 2: the settings Info pages and their dialogs

**Forms (design 5.2):** rows 12, 14, 15, 16, 17, 18, 20, 23, 24.

**Files:**
- `components/vendor/VendorInfoForm/VendorInfoForm.tsx`
- `components/tag/TagInfoForm/TagInfoForm.tsx`, `routes/settings/household/tags/index.tsx`
  (Add tag and New tag type dialogs), `components/tag/TagTypeInfoForm/TagTypeInfoForm.tsx`,
  `components/tag/EditTagTypeDialog/EditTagTypeDialog.tsx`
- `components/recipe/RecipeInfoForm/RecipeInfoForm.tsx`
- `routes/settings/household/shelves/$shelfId/index.tsx`
- `routes/settings/household/locations/$id.tsx`
- `components/settings/HouseholdNameCard/HouseholdNameCard.tsx`
- their `.test.tsx` / `.cloud.test.tsx` files and stories

- [ ] Step 1: write the two tests (rules, item 8) for each form. Run: red.
- [ ] Step 2: turn the lock on (design 4.3). Remove the `saving` flags of
  `VendorInfoForm`, `TagInfoForm`, `RecipeInfoForm` (added by the 2026-12-07 bug fix):
  `lock.run` replaces them. Keep that bug's test (*Save spinning from the moment they
  save*) green.
- [ ] Step 3: the portalled Save (`TopBarSaveButton` with `saveSlot`, the tag dialogs'
  `footerSlot`) must be inside the provider in the React tree. Test it.
- [ ] Step 4: `useRegisterSaveControl` and `UnsavedChangesDialog`: the dialog's Save runs
  the same save through `lock.run`, so its three buttons lock. Add one test on one page.
- [ ] Step 5: Edit tag type dialog (design D1, owner): close the dialog after a good
  save, like every other dialog. Test: a good save closes it; a refused save keeps it
  open with the text. Mutation: remove the close, the test goes red.
- [ ] Step 6: the old text-loss spots (shelf `:181`, location `:206-211`, household card
  `:70`) cannot happen while locked. Do not change their reset code unless a test shows
  a need.
- [ ] Step 7: mutation check per form (rules, item 9). Run the tests: green.
- [ ] Step 8: `pnpm gate`; commit per area (`feat(vendors): …`, `feat(tags): …`, …).

**E2E (by path):** `e2e/tests/settings/vendors.spec.ts`, `settings/tags.spec.ts`,
`settings/recipes.spec.ts`, `settings/shelves.spec.ts`, `settings/locations.spec.ts`,
`e2e/tests/descriptions.spec.ts`, `e2e/tests/unsaved-dialog-save.spec.ts`,
`e2e/tests/catalog-names.spec.ts`. `local` and `cloud`.
`e2e/helpers/saveDone.ts` (`expectSaveDone`) should still work; if a spec now finds a
field read only where it typed, the spec typed during a save: fix the spec, say so.

---

## Task 3: the item pages

**Forms:** rows 1, 2, 3, 9, 10, 22.

**Files:**
- `components/item/ItemForm/ItemForm.tsx`, `routes/items/$id/index.tsx`,
  `routes/items/$id/stock.tsx`, `components/item/LocationPager/LocationPager.tsx`
  (its raw `<button>` reads `useFormLocked()`), `QuantityStepper`, `StockProgressRow`
  (they use `Button`: check)
- `routes/items/$id/tags.tsx`, `vendors.tsx`, `recipes.tsx` (the pressable badges read
  `useFormLocked()`; the lock replaces `updateItem.isPending` / `setItemRecipes.isPending`
  as the start)
- `components/shared/AddNameDialog/AddNameDialog.tsx` (6 uses in 5 files)
- tests and stories of each

- [ ] Step 1: the two tests per form; red.
- [ ] Step 2: lock. `ItemForm` renders its own Save into the slot: it must be inside the
  provider. The unit switch dialog of the Info tab: the lock starts when the save
  starts (trap T10).
- [ ] Step 3: check the inventory's note about the Stock tab's Active switch (design row
  10). Write what you found.
- [ ] Step 4: `ItemForm.tsx:433` (`savedAt` sets the baseline from the current values) is
  safe while locked. Add a test: text typed while locked is refused, so the baseline
  equals what was saved.
- [ ] Step 5: mutation check per form; `pnpm gate`; commit.

**E2E:** `e2e/tests/item-management.spec.ts`, `item-stock-input.spec.ts`,
`item-stock-pager.spec.ts`, `item-stock-active.spec.ts`, `item-relations-save.spec.ts`,
`consumable-items.spec.ts`, `unsaved-dialog-save.spec.ts`. `local` and `cloud`.

---

## Task 4: the item and shopping dialogs

**Forms:** rows 4, 5, 6, 11, 35, 36.

**Files:**
- `components/item/NewItemDialog/NewItemDialog.tsx` (its `submitting` becomes
  `lock.run`; tag badges read `useFormLocked()`)
- `components/item/QuickUpdateDialog/QuickUpdateDialog.tsx` (its own `isPending` goes;
  **the main dialog's Escape, ✕ and outside click must do nothing during a save**: today
  they close it)
- `components/item/BulkEditDialog/BulkEditDialog.tsx` (`isSaving` goes)
- `components/item/ItemSettingsChangeSummary/ItemSettingsChangeSummary.tsx` (its
  `Input`s lock through the dialog's provider; check)
- `components/shopping/CartAmountDialog/CartAmountDialog.tsx`

- [ ] Step 1: the two tests per dialog, plus for Quick update: *Escape does not close
  the dialog while the save waits* (red today).
- [ ] Step 2: lock. The conversion step is a second dialog: put the provider around
  both dialogs, so the confirm step and the main dialog share one lock.
- [ ] Step 3: mutation check; `pnpm gate`; commit.

**E2E:** `e2e/tests/quick-edit-stock-settings.spec.ts`, `bulk-edit-items.spec.ts`,
`shopping.spec.ts`, `unified-item-search.spec.ts`, `item-management.spec.ts` (Add Item),
`cooking.spec.ts` (Add Item from Cooking). `local` and `cloud`.

---

## Task 5: the other create dialogs, household and account forms

**Forms:** rows 7, 8, 13, 19, 21, 25, 26, 27, 28, 29, 32, 33, 34.

**Files:** `NewVendorDialog`, `NewRecipeDialog`, `AddShelfDialog`,
`ShelfFilterPicksDialog`, `DeleteButton` (`confirmName` field), `AddLocationPersonDialog`,
`CreateHouseholdDialog`, `NoHouseholdScreen`, `InviteDialog`, `NewAccessTokenDialog`
(raw `<textarea>`: reads `useFormLocked()`), `MissingNameLine` (its field goes from
`disabled` to the lock's read only), `PostLoginMigrationDialog`, `TemplateOverview` and
`routes/onboarding.tsx` (the lock starts on the press, not on `setupMutation.isPending`;
the settings Add from template page does not save here and is not changed).

- [ ] Step 1: the two tests per form; red.
- [ ] Step 2: lock; remove the own `busy` / `moving` / `isSubmitting` disabling that the
  shared parts now do. Keep a guard that stops a second submit (the lock does it).
- [ ] Step 3: `DeleteButton` is used in 21 files. Only its name field and Cancel change.
  Run the tests of every caller that uses `confirmName`.
- [ ] Step 4: mutation check; `pnpm gate`; commit per area.

**E2E:** `e2e/tests/settings/vendors.spec.ts`, `settings/recipes.spec.ts`,
`settings/shelves.spec.ts`, `e2e/tests/shelves.spec.ts`, `shelf-filter-consumable.spec.ts`,
`location-people.spec.ts`, `household-invites.spec.ts`, `household-switch.spec.ts`,
`household-ownership.spec.ts`, `account-tokens.spec.ts`, `missing-names.spec.ts`,
`onboarding.spec.ts`, `settings/data-mode-migration.spec.ts`. `local` and `cloud` (several
are cloud only: check with `--list`).

---

## Task 6: the note editor and the cart description editor

**Forms:** rows 30, 31.

**Files:**
- `components/notes/NoteEditor/NoteEditor.tsx` (its `saving` becomes `lock.run`; the
  raw `<textarea>` reads the lock; its own Escape handler does nothing while locked)
- `components/notes/CartDescriptionEditor/CartDescriptionEditor.tsx`: drop the "compare
  after save" code and the comment at `:88-90`; a good save always closes the editor
- `CartDescriptionEditor.test.tsx:225-288`: the three tests *keeps the text typed while
  a save runs*, *changes a link while the text is saved*, *closes when only a space was
  typed while the save ran* are replaced by the two lock tests
- Docs: `apps/design/src/content/docs/patterns/notes.mdx:91` (Escape is Cancel, except
  while a save runs), `docs/global/notes/2026-12-14-notes-as-built.md:198-199`,
  `docs/global/notes/2026-12-14-cart-description-design.md:351`,
  `docs/global/code-reference/components-notes.md:27`

- [ ] Step 1: the two tests per editor, plus *Escape does not cancel the note while the
  save waits*; red.
- [ ] Step 2: lock; remove the compare code.
- [ ] Step 3: `NoteDraftGuard` and `useLocationSwitchBlocker` still work (an unsaved draft
  asks first). Run their tests.
- [ ] Step 4: mutation check; `pnpm gate`; commit (`feat(notes): …`, then
  `docs(notes): …`).

**E2E:** `e2e/tests/notes.spec.ts`, `settings/notes-tabs.spec.ts`,
`cart-description.spec.ts`. `local` and `cloud`.

---

## Task 7: the final checks and the docs

- [ ] Step 1: grep for forms the plan missed: files with `onSubmit=`, `mutateAsync` or
  `isLoading=` in `apps/web/src` that have no `FormLockProvider`. List each one with a
  reason (out of scope, or fixed now).
- [ ] Step 2: `docs/INDEX.md`: the row goes to ✅ (or 🔄 Implemented, PR open).
- [ ] Step 3: the design doc: fill in what changed from the plan.
- [ ] Step 4: `pnpm gate` (focused, NOT `--full`).
- [ ] Step 5: E2E: every spec file named in tasks 2 to 6, plus `e2e/tests/a11y.spec.ts`,
  by path, `local` then `cloud`.
- [ ] Step 6: screenshots at 390 px (before and after, the "after" while a save waits)
  for: the item Info tab, a create dialog, the note editor.
- [ ] Step 7: `git status` clean. PR into `develop`, body from the PR format doc, in a
  scratchpad file named for this PR.

## Decisions (design section 8)

- D1: the Edit tag type dialog closes after a good save (task 2).
- D2: the lock covers the form only. The sidebar, Back and the page tabs still work.
  Do not lock them (task 1).
- D3: lists that save on each press with no Save button stay out of scope. Do not
  change them (task 7 lists them as out of scope).
- D4: no opacity on locked text. Surface `bg-background-base`, border
  `border-accessory-muted`.

## Open question

- Task 1, step 6: if the D4 tokens do not look different enough in one theme or inside
  a dialog, no other existing token may fit. Ask the main session before any new token.
