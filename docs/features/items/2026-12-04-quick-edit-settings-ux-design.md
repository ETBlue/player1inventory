# Design: quick edit dialog, settings UX

Date: 2026-12-04. Status: owner requests of 2026-12-04, decisions made by the agent (below).
Branch: `feature/quick-edit-settings-ux`, from `develop` at `7fcd3b64`. Web only. No server,
GraphQL or Dexie change.

Earlier work on the same dialog:

- 2026-11-30 Stock settings in the quick edit dialog —
  `docs/features/pantry/2026-11-30-quick-edit-stock-settings-design.md` (and its plan). It
  added the folded "Stock settings" section, the confirm, and the measurement lock (owner
  decision P1) that this design removes.
- 2026-12-02 The editable confirm table (shelf consumable PR E) —
  `docs/features/shelf/2026-12-01-shelf-filter-consumable-design.md`, decisions C29 to C34.
- 2026-11-27 The "Active here" switch — `docs/features/items/` (item stock active design).
- 2026-12-04 Add Item phone layout (template fill form, design T21) —
  `docs/features/items/2026-12-04-template-fill-form-design.md`.

## Owner requests (2026-12-04)

| # | Owner's words (short) |
|---|---|
| 1 | Mobile scroll: when Stock settings is open the dialog can be taller than the screen. Let the user scroll on a phone (390 × 844). |
| 2 | "Active here": move it below the target / refill inputs. A checkbox on the left, then the text. Out of the grid. No description text. |
| 3 | Consumable: let the user turn it on and off for every item. Owner answer: **confirm on Update**, with the same "converted amounts" step as the Info tab. Shorten its description. |
| 4 | "add advanced stock settings section to the dialog as an expanded section." |
| 5 | Warn that stock settings apply to the whole household (every location), not only this location. |
| 6 | (Added later the same day.) The confirm: "instead of listing every field plainly, write the content in field group with list like 'stock settings (... unordered list of fields)' 'advanced stock settings (... ul of fields)'". |

## What the user gets

- On a phone, the dialog body scrolls. The title, Cancel and Update stay on screen.
- **Active here** is a switch under Refill, with its label on the right. The item Stock tab
  has the same switch in the same place (*Change after merge*, below).
- Consumable can be turned off for an item tracked in g or ml too. Update then shows the
  converted amounts for every location before anything is saved.
- An **Advanced Stock Settings** section (open when the Stock settings open): Track in
  measurement, Measurement Unit, Amount per Package, Expiration mode, "Expires in" days and
  "Warn before". The same fields as the item Info tab.
- A line at the top of the Stock settings says the settings apply to every location.

## What the developer gets

- The expiration fields are one component (`ExpirationFields`), shared by the Info tab and
  the dialog, like `StockSettingsFields` and `MeasurementFields`.
- The dialog has no second copy of the unit switch rule: the plan is still
  `planItemSettingsChange`, the confirm still `ItemSettingsChangeLines` / `Tables`, and the
  save still `useQuickUpdateSave` (`applyUnitSwitch`, then the stock write).
- Cost: `StockSettingsValues` grows from 3 to 9 fields, and `changedStockSettings` /
  `settingsToItemUpdates` compare and write all of them.

## Decisions

| # | Decision |
|---|---|
| Q1 | Scroll like Add Item: `DialogContent` is `flex flex-col max-h-[calc(100%-2rem)]`, `DialogMain` is `overflow-y-auto min-h-0 flex-1`, the footer is outside it. No viewport unit (`lib/pageHeightRule.test.ts`). |
| Q2 | Active here is a row after the Refill row, outside the grid. Its accessible name stays "Active here". The dialog no longer shows `items.form.isActive.hint`; the key stays, because the item Stock tab still uses it. **Changed after merge (2026-12-04):** the row is `ActiveHereSwitch`, a `Switch` + `Label`, not a `Checkbox` (see *Change after merge*). |
| Q3 | The measurement lock is removed (`consumableLocked`, `consumableOnInfoTab`). Turning Consumable off on an item tracked in a measurement unit does what the Info tab does: the dialog moves the item to packages (`targetUnit: 'package'`), divides the consume amount by the amount per package (the Info tab's `handleTargetUnitChange` rule), and rounds the dialog's own target and refill up to whole packs. Turning it on again before Update puts the numbers, the unit and the consume amount back. |
| Q4 | Update with Consumable off on such an item opens the existing confirm. The plan now gets the dialog's LOCAL `targetUnit` and `amountPerPackage` (before: the stored ones), so `planItemSettingsChange` builds the same rows as on the Info tab. Apply writes `applyUnitSwitch` with `consumable: false`, `targetUnit: 'package'` and the new consume amount, then the stock. |
| Q5 | `items.form.consumable.hint` is shortened. It is shared by the Info tab and Add Item, so they get the shorter text too. |
| Q6 | The Advanced section sits INSIDE the Stock settings section, after the three fields, so the warning line covers both. It is a nested accordion item that starts open (`defaultValue`), with the heading `items.form.advancedStockSettingsHeading` as its trigger. It shows only while the local Consumable is on, as on the Info tab. |
| Q7 | The Advanced fields reuse `MeasurementFields` and the new `ExpirationFields`. A change of Track in measurement converts the dialog's unpacked, target, refill and consume amount like the Info tab (`handleTargetUnitChange`), and goes through the confirm on Update (a unit switch plan). |
| Q8 | The checks are the Info tab's: a measurement unit and an amount per package are required while tracked in a measurement unit. Update is off while a changed setting has an error. A stock-only Update still works on an item stored with an error. |
| Q9 | The "Expires on" row and the submitted `dueDate` key follow the LOCAL expiration mode. Leaving date mode sends no `dueDate` key, so the stored date is kept (the Info tab does the same; only the Stock tab clears a date). |
| Q10 | `estimatedDueDays` counts only in "days from purchase" mode, compared with the stored value in the same rule. So leaving that mode clears it, as `buildInfoUpdates` does. |
| Q11 | The warning is one line, first in the Stock settings section: `pantry.quickUpdate.settings.sharedCloud` or `.sharedLocal` (by `settingsAccess.scope`). It has an id, and the section region names it in `aria-describedby`. The item page has no such line today (it says it only in the confirm), so the text is new. |
| Q12 | The confirm text now says "Stock settings" instead of naming three fields, because there are more fields now (`confirmCloud`, `confirmLocal`). |
| Q13 | A household `member` sees every Advanced field read only (switch and select disabled, text fields `readOnly`), as before for the three fields. |
| Q14 | The confirm lists the CHANGED fields under the heading of their form section: "Stock Settings" (Consumable, Package Unit, Amount per Consume) and "Advanced Stock Settings" (Track in measurement, Measurement Unit, Amount per Package and the three expiration fields). A group with no changed field is left out. Each group is an `h3` followed by a `ul` (a `role="group"` was tried; Biome's `useSemanticElements` asks for a `fieldset`, which is for form controls). Names only, no values: the confirm showed no values before. The rule is one pure function, `changedSettingGroups` (`lib/itemSettingsChange.ts`). The confirm exists only in the quick edit dialog; the Info tab's "converted amounts" dialog is another dialog and lists no fields. The groups sit inside the confirm's one description (`AlertDialogDescription asChild` on a `div`, because a `p` may not hold a `ul`), after the sentence. |
| Q15 | (Review of 2026-12-04.) The dialog's unpacked, target, refill and consume amount follow the FINAL tracked unit, package size and measurement unit, by the same rule as every other location. When Track in measurement first moves away from the stored unit, the dialog keeps a snapshot of those four amounts in the STORED unit. On every change of the tracked unit, the amount per package or the measurement unit, it works the shown amounts out from the snapshot again with `amountsInTrackedUnit` (`lib/itemSettingsChange.ts`): `convertTrackedQuantities` for the three per-location numbers (the plan's rule, so the active row and the other rows agree) and `unitToggleScale` for the consume amount (the Info tab's rule). The fields rescale live, before Update, so the person sees the numbers that will be saved and the bar is right. A field the person changed by hand after the switch keeps their number (rule: a field whose value still equals the one the dialog last worked out follows; any other value was typed). Back to the stored unit: every field not changed by hand gets its stored number back exactly, with no inverse scale (100 ml no longer comes back as 99.999); a field changed by hand is converted back with the package size of now. |

## Change after merge (2026-12-04, PR #489 follow-up)

Owner request, the same day #489 merged: "Active here" should look and sit the same in the
quick edit dialog and on the item Stock tab.

| Place | Before | After |
|---|---|---|
| quick edit dialog | a `Checkbox`, then the label, below Refill, no hint | a `Switch`, then the label, below Refill, no hint |
| item Stock tab | a `Switch`, then the label and the hint, ABOVE Target Quantity | the same switch and hint, BELOW Refill When Below |

Both use one component, `ActiveHereSwitch` (`components/item/ActiveHereSwitch`). The Stock
tab passes `showHint`, so it keeps `items.form.isActive.hint`; the dialog does not (decision
Q2 still holds). The accessible name, the read-only rule (`disabled={readOnly}` on the Stock
tab for a location viewer), and the save logic of both places are unchanged.

## Sketch (phone width, Stock settings open)

```
┌ Update Flour ───────────────────┐
│ Packed (pack)     [−][1][+] Unpack
│ Unpacked (g)      [−][50][+] Pack
│ ◀ ████████░░░░  1.2 / 2 pack ▶  │
│ Target (g)        [−][2][+]  hint│   ← scrolls
│ Refill (g)        [−][1][+]  hint│
│ ◉ Active here                   │
│ ▾ Stock settings                │
│   These settings apply to every │
│   location in this household…   │
│   Consumable ◉                  │
│   Package Unit [bag]            │
│   Amount per Consume [−][1][+]  │
│   ▾ ADVANCED STOCK SETTINGS     │
│     Track in measurement ◉      │
│     Measurement Unit | Amount   │
│     Expiration [Disabled ▾]     │
├─────────────────────────────────┤
│ [Cancel]              [Update]  │   ← always on screen
└─────────────────────────────────┘
```

## i18n

| Key | Change |
|---|---|
| `items.form.consumable.hint` | shortened (EN, TW draft) |
| `pantry.quickUpdate.settings.consumableOnInfoTab` | kept: the dialog no longer shows it, but the Not consumable shelf view (`ShelfDetailView`, shelf design C11) still does |
| `pantry.quickUpdate.settings.sharedCloud`, `.sharedLocal` | added |
| `pantry.quickUpdate.settings.confirmCloud`, `.confirmLocal` | reworded (Q12) |

## A11y

- The scroll area is the dialog body; the footer is not in it, so Update is never off screen.
- The switch's name is its `Label` ("Active here").
- The warning line is visible text, first in the section, and named by the section region's
  `aria-describedby`.
- The Advanced trigger shows `aria-expanded`.
- Axe scans of the open dialog with the settings and the Advanced section open, light and
  dark (E2E).

## Tests

- Unit (`QuickUpdateDialog.test.tsx`): the scroll classes, the switch saves, the lock is
  gone and the confirm shows the converted rows for a measurement item, the Advanced section
  is open, a Track in measurement change goes through the confirm, the warning line.
- `lib/itemSettingsChange.test.ts`: the new fields in `storedStockSettings`,
  `changedStockSettings` and `settingsToItemUpdates`.
- `hooks/useQuickUpdateSave*.test.tsx`: the plan reads the local unit; Consumable off on a
  measurement item writes `applyUnitSwitch` with `targetUnit: 'package'`.
- `ExpirationFields.test.tsx` and its story.
- E2E: the quick edit specs, a phone-width test (Update can be reached), axe scans.

## Known gaps

- The shortened Consumable hint also changes the Info tab and Add Item (Q5).
- The Not consumable shelf view still says "use the item's Info tab" for an item tracked in a
  measurement unit (shelf design C11), though the quick edit dialog can now do it. Not changed
  here: the shelf dialog has its own write path.
- No E2E test changes the expiration mode through the Radix select in the dialog; the unit
  tests change the warning days only (a Radix Select is slow to drive in jsdom).

## Open questions

- Q5: is a shorter Consumable hint on the Info tab and in Add Item also wanted? It is one key.
- The confirm lists field NAMES only (Q14). The owner's words did not ask for values; the
  confirm showed none before.

## As built

| Commit | What |
|---|---|
| `b8011a2e` | `ExpirationFields` out of `ItemForm`, no behaviour change |
| `274eeed9` | the settings model (`StockSettingsValues` with 9 fields, `changedStockSettings`, `settingsToItemUpdates`, `unitToggleScale`, the hook plans with the local unit) and the dialog (Q1 to Q13) |
| `0b0c6a03` | request 6: the confirm groups the changed fields (Q14) |

What changed from the plan above:

- `consumableOnInfoTab` is kept (see *i18n*).
- A bug found by `quickEditSettings.cloud.test.tsx`: a cloud item answers `null` for an empty
  amount per package or threshold. `storedStockSettings` read it as stored `null`, and the
  dialog's `undefined` differed, so EVERY Update sent `amountPerPackage: null,
  expirationThreshold: null` as a setting change. It now reads `null` as `undefined`.
- Turning Consumable off on an item tracked in a measurement unit also changes "Track in
  measurement" (the item moves to packages), so the confirm lists that field under
  "Advanced Stock Settings" too.
- Q14 first used `role="group"` for each group. Biome's `useSemanticElements` asks for a
  `fieldset`, which is for form controls, so each group is an `h3` followed by a `ul`.

### Review fixes (2026-12-04)

An independent review found four problems after the E2E gate passed. Each is fixed in its
own commit.

| Finding | Cause | Fix |
|---|---|---|
| HIGH: the active location was saved in another scale. Flour in bags with no unit and no package size: switch on, type g and 1000. My Home saved 4 g, my Garage 6000 g. Rice 1000 g per bag: switch on, then 500 per bag. My Home 2000 g, my Garage 1500 g | the dialog converted its own numbers only when the switch moved, with the package size of that moment. `handleApply` then put the dialog's numbers into the active row, while the plan converted every other row from the stored rows with the FINAL package size | decision Q15: a snapshot in the stored unit, and `amountsInTrackedUnit` on every change of the unit, the package size or the measurement unit |
| LOW: round trip drift (100 → 33.333 → 99.999) | the switch back applied the inverse scale, rounded to 3 places | decision Q15: back to the stored unit restores the snapshot |
| LOW: `StockSettingsFields`' `consumableDisabled` / `consumableNote` had no caller | the lock they served is gone (Q3) | removed, with the `ConsumableBlocked` story and its tests |
| LOW: stale comments and docs ("three stock settings", "the mode is never written", 6 i18n keys) | not updated with Q6, Q9, Q11 and Q14 | updated; `pantry.quickUpdate.settings.*` has 9 keys |

What changed because of Q15:

- The shown numbers after a unit switch use `convertTrackedQuantities`, which keeps 12
  significant figures (`stripFloatDust`), not 3 decimal places. So 100 ml at 3 ml per bottle
  shows 33.3333333333, not 33.333. This is the number the plan already saved for every other
  location, and the number the Info tab saves for every location.
- Not changed: turning Consumable off after a unit switch still divides the consume amount
  with `unitToggleScale` (3 places). No drift case was found there, so it was left alone.

