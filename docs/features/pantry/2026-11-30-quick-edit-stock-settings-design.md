# Design: stock settings in the quick edit dialog

Date: 2026-11-30. Status: approved by the owner (2026-11-30). Corrected the same day after the
plan review (owner decisions P1 and P2, and four corrections; see *Owner decisions on the plan*
at the end). Plan: `2026-11-30-quick-edit-stock-settings-plan.md`.
Brainstorming log: `2026-11-30-brainstorming-quick-edit-stock-settings.md` (same folder).
Branch: `feature/quick-edit-stock-settings`, from `develop` at `f2b571f3`. Web only. No
server, GraphQL or Dexie change.

## The problem

The quick edit dialog (the pantry's quick update) is the place people use most. To change
whether an item is consumable, its package unit or its consume amount, they must open the
item, go to the Info tab, change it, and come back.

## What the user gets

- A **Stock settings** section at the bottom of the quick edit dialog, closed each time the
  dialog opens. One tap opens it. It holds the three fields of the Info tab's *Stock
  Settings* block: **Consumable**, **Package unit**, **Consume amount**.
- The dialog reacts at once, like the Info tab: Consumable off hides the Opened row and
  "Expires on" (their values are kept); a new package unit changes the Packed row's unit.
- One Save, as today. When a setting was changed, a confirm dialog says first that the
  settings apply to every location of the household (local mode: to every location).
- A household member who may change the stock but not the catalog sees the three settings
  read-only.
- **Amount per Consume has `−` and `+` buttons, in the dialog AND on the Info tab** (owner
  decision P2). One press is 0.1 for an item counted in packages, a tenth of a package for an
  item counted in g or ml, or 1 when such an item has no package size (owner decision P3).
  Typing a number still works.
- An item tracked in a measurement unit cannot be made non-consumable in the dialog; a line
  says to use the Info tab (owner decision P1).

## What the developer gets

- The three fields come from one place, shared with `ItemForm`, so the dialog and the Info
  tab cannot drift apart (see *Shared fields*).
- Cost: the quick update `onSubmit` grows from one write to up to two, and every caller of
  `QuickUpdateDialog` must pass the item settings write too.

## The dialog

| Topic | Decision |
|---|---|
| Fields | Consumable (switch), Package unit (text; `ItemForm` has no suggestions, so none), Consume amount (a typed number inside a `QuantityStepper`, owner decision P2, with the step of owner decision P3; the Info tab gets the same control). Same labels, hints and validation as the Info tab |
| Place | a folded section at the bottom of the dialog body, after the Refill row, above Cancel and Update. Its trigger reads "Stock settings" and shows open or closed (`aria-expanded`). (Corrected: this said "below Expires on", but "Expires on" is the third row, above the progress bar) |
| Measurement items | the Consumable switch is off for a consumable item tracked in a measurement unit, with a line that says to use the Info tab (owner decision P1). Turning it off on the Info tab also turns "Track in measurement" off, which the dialog does not do. So the write stays three fields |
| Open or closed | **always closed** when the dialog opens. Nothing is remembered (owner answer 4) |
| Live effects | Consumable off: the Opened row and "Expires on" are hidden, their values kept. Package unit: the Packed row's unit label and its `aria-label` use the new unit. Consume amount: no other field changes |
| Read-only | in cloud, when `usePermissions()` says the caller may not edit the catalog: the three fields are read-only (like the catalog pages for a member), and the section can still be opened |
| Local mode | no roles: everything can be edited |

## Saving

1. Save is pressed.
2. If none of the three settings changed: write the stock, as today. Done.
3. If a setting changed: a confirm dialog opens.
   - Title: "Change settings for all locations?"
   - Text, cloud: "Consumable, package unit and consume amount are shared by every location
     in this household. The change applies to all of them." Local: "… shared by every
     location. The change applies to all of them."
   - Buttons: **Cancel** (back to the quick edit dialog, every value kept) and **Apply**.
4. Apply: write the changed settings and the stock with today's hooks. (Corrected: a bare
   `updateItem` is not enough.) The dialog uses the Info tab's own rule for what else the
   change rewrites, moved into a shared module: when Consumable goes off, every location's
   stock is rounded up and the item leaves its recipes; when the consume amount changes,
   recipe amounts follow. Then the write is `applyUnitSwitch` and then the stock write, and the
   confirm lists those changes the same way the Info tab's dialog does. Otherwise it is one
   `updateItem` call with the settings and the stock. See the plan, decisions 5 and 6.
5. A failed write: the confirm closes, and the quick edit dialog stays open with every value
   kept and today's "not saved" message. (Corrected: this said "the dialogs stay open". After a
   failed SECOND write the settings are already saved, so a confirm that stays open would ask
   about a change that is no longer pending.) Update again compares with the stored values
   again, so it writes only what is still not saved; both writes are safe to repeat.
6. While the item's recipes or stock rows have not loaded, Update is off for a settings change
   (a stock-only change still saves). When a read failed, the section says so
   (`items.detail.readsFailed`). (Added: the design did not say. This is the Info tab's rule
   since `docs/features/items/2026-11-26-bug-save-before-recipes-load.md`.)
7. A member (read-only settings) never sees the confirm dialog, because they cannot
   change a setting.

The confirm shows every time a setting changed, also when the household has one
location: the rule is about the data, not the number of locations.

## Shared fields

The Info tab renders these three fields inside `ItemForm`. **Decided in the plan:** a small
shared component, `StockSettingsFields`, used by `ItemForm` and by the dialog, with one test
suite for the fields' rules. Reusing `ItemForm` inside the dialog would give two forms and two
Save buttons. The consume amount stepper (owner decision P2) lives in this component, so both
surfaces get it.

## Tests

- Unit: the section starts closed; it opens; the live effects; Save with no setting change
  writes the stock only and shows no confirm; Save with a change shows the confirm; Cancel
  keeps the values and writes nothing; Apply writes the settings then the stock; a failed
  settings write and a failed stock write; a member sees read-only fields and no confirm;
  local mode wording.
- Stories: closed, open, read-only, not consumable, the confirm dialog.
- E2E, local and cloud: change the package unit in the quick edit dialog, Apply, open the
  item's Info tab and see it.
- Axe scans: the dialog with the section open, and the confirm dialog, light and dark.
- Mutation checks: open by default; the confirm skipped; the settings written when
  unchanged; the member's fields editable.
- Added with P1 and P2: the measurement lock (a test, and the mutation that removes the lock);
  the consume amount stepper on both surfaces (0.1 per press, no float noise, `−` stops above
  0, read only, typed values kept), and E2E that steps it on the Info tab and in the dialog.

## Owner decisions on the plan (2026-11-30)

| # | Question | Answer |
|---|---|---|
| P1 | Consumable off for an item tracked in a measurement unit, in the dialog | **Blocked in the dialog.** The switch is off for such an item, with a line that says to use the Info tab. The write stays three fields |
| P2 | Consume amount: number field or stepper | **Both, on BOTH surfaces:** a typed number inside a `−` / `+` stepper, on the Info tab and in the quick edit dialog |
| P3 | The size of one step | **It depends on the item.** Tracked in packages: **0.1**. Tracked in a measurement unit (g, ml) WITH an amount per package: **0.1 × amount per package** (500 ml per bottle → 50). Tracked in a measurement unit with NO amount per package: **1**. One pure helper, `consumeAmountStep`, used by both surfaces. It reads the form's CURRENT values, so on the Info tab a new amount per package or a flip of Track in measurement changes the step before Save |

How P2 and P3 are built (plan, decisions 1b and 1c): a press adds or takes one step and
rounds the sum to the decimals of the value or of the step, whichever is more, so `0.2 + 0.1`
is `0.3`, not `0.30000000000000004`, and a typed `0.25` is not lost. The step itself is cleaned
too (`0.1 × 3.5` is `0.35000000000000003` in JavaScript; the helper gives `0.35`). **Near the
minimum, `−` turns off; it does not clamp:** with 30 g and a step of 50, `−` is disabled and the
value stays 30, because clamping would turn 30 g into `0.01` g with one press. `0.01` stays the
lowest value, as on the Info tab today. The stepper buttons are named "Decrease
consume amount" / "Increase consume amount", so the many tests that find the field by
"Amount per Consume" still find one element. A step of 0.1 breaks no current rule. The step for an item tracked in grams or ml, the
last open question, is answered by P3.

Corrections made the same day, from the plan review: the section sits after Refill; Apply uses
the Info tab's rule and write, not a bare `updateItem`; a failed write closes the confirm; and
Update waits for the recipes and stock rows.


## As built (2026-11-30, tasks Q.1 to Q.10)

Branch `feature/quick-edit-stock-settings`. The plan's *As built* notes under each task have
the detail. Where the work differs from this design:

| This design said | As built |
|---|---|
| Labels "Package unit", "Consume amount" | the Info tab's labels: **Package Unit**, **Amount per Consume** (the same `StockSettingsFields`) |
| Confirm text: "Consumable, package unit and consume amount are shared …" | EN: "Consumable, package unit and **Amount per Consume** are shared …" (owner answer 2026-11-30). TW unchanged |
| "One Save, as today" | the dialog's button is still **Update**; the confirm's button is **Apply** |
| "Live effects: Consumable off hides the Opened row and Expires on" | also: the target and refill are rounded up to whole pieces at once, and turning Consumable on again puts the typed numbers back |
| "Read-only … like the catalog pages for a member" | the three fields are read only and the section opens, with the note `settings.catalogReadOnlyItem` once the role is known. `useQuickUpdateSave` also never SENDS a setting for a member, so a dialog bug cannot make the stock save fail |
| "Apply: write the changed settings and the stock" | three cases (`hooks/CLAUDE.md`, `useQuickUpdateSave`): stock only; one `updateItem`; or `applyUnitSwitch` then the stock write. The plan is built when Update is pressed and kept while the confirm is open |
| Not covered | **Values are seeded only when the dialog opens.** A live update while it is open no longer resets what the person types (this changed today's dialog too) |
| Not covered | **An item stored with consume amount 0** shows the error in the section, but a stock-only Update still works: only a CHANGED consume amount must be valid |
| Not covered | **The stepper rounds**: `stepConsumeAmount`, and `calcNewDefault` / `calcRecipeDefaultAfterUnitSwitch` round their result (3 × 1.1 is `3.3`). `changedStockSettings` compares the consume amount to 12 significant figures, so `+` then `−` on an old noisy value is no change |
| Not covered | **Focus after the confirm**: Cancel or Escape puts the focus back on Update |
| Not covered | the converted amounts table no longer capitalizes location names (a defect older than this work, fixed when the markup moved into `ItemSettingsChangeSummary`) |

Known gaps are listed in the plan, *Known gaps*.

## Follow-up (2026-12-02): an editable confirm table

The consumable shelf filter work changed the confirm "Change settings for all locations?"
(PR E of `docs/features/shelf/2026-12-01-shelf-filter-consumable-plan.md`, decisions C29 to
C34 of its design):

| Before | After |
|---|---|
| each location `before → after` as text | when Consumable goes off, each location's new Target and Refill are number fields, whole numbers, 0 or more |
| the active location's row showed the STORED row's suggestion, while the save wrote the numbers typed in this dialog | the active row is text, shows the dialog's numbers, with "Set in the quick edit." |
| a location the person may only view made Apply fail after the press (`FORBIDDEN`) | that row is read only with "You can view this location, but not change it.", and Apply is off |

