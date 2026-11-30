# Plan: stock settings in the quick edit dialog

Date: 2026-11-30. Design: `2026-11-30-quick-edit-stock-settings-design.md` (approved).
Brainstorming log: `2026-11-30-brainstorming-quick-edit-stock-settings.md`. Both are in this
folder.

**Owner decisions on this plan (2026-11-30), already built into the tasks below:**

| # | Question | Answer |
|---|---|---|
| P1 | Consumable off for an item tracked in a measurement unit, in the dialog | **Blocked in the dialog.** The switch is off for such an item, with a line that says to use the Info tab. The write stays three fields (decision 3) |
| P2 | Amount per Consume: number field or stepper | **Both, on BOTH surfaces:** a typed number field inside a `−` / `+` stepper, on the Info tab AND in the quick edit dialog (decision 1b). This changes the Info tab too |
| P3 | The size of one step | **It depends on the item** (decision 1c): tracked in packages → **0.1**; tracked in a measurement unit WITH an amount per package → **0.1 × amount per package** (500 ml per bottle → 50); tracked in a measurement unit with NO amount per package → **1**. One pure helper, used by both surfaces, reading the form's CURRENT values |

Branch: `feature/quick-edit-stock-settings`, from `origin/develop` at `f2b571f3`. One PR into
`develop`. Web only: no server, GraphQL, Prisma or Dexie change. No migration. No deploy order
to choose: the web uses only mutations the deployed server already has (`updateItem`,
`upsertItemStock`, `applyUnitSwitch`).

**Read first:** the design, then the root `CLAUDE.md` (*Verification Gate*, *Proving a Test
Works*, *Component Development*, *A11y Testing*, *E2E Test Format*), `e2e/CLAUDE.md`,
`apps/web/src/components/CLAUDE.md` (`QuickUpdateDialog`, `QuantityStepper`, `ItemForm`),
`apps/web/src/routes/items/CLAUDE.md` (*The unit-switch dialog lives on Info*, *The Consumable
switch*, *Save waits for the recipes and the stock rows*).

**Every task:** TDD. Write the failing test, see it red, write the code, see it green. Run the
Verification Gate (below) at the end of the task. Commit per task, by path, with a scope, in
plain English, ending with the `Co-Authored-By` line. Check each commit with `git show` (lint-staged
can change a staged file). Report each mutation check you ran and that it went red. Restore a
mutation from a copy of the green file, never with `git checkout --` while the branch has
uncommitted work. Report what this plan got wrong.

**Measure, do not quote.** Take your own baseline of the counts in *Counts* before task Q.1.

## What the user gets

Once merged into `develop` AND released to `main`:

- A **Stock settings** section at the bottom of the quick edit dialog (the pantry's calculator
  button). It is closed each time the dialog opens. One press opens it.
- In it: **Consumable**, **Package Unit** and **Amount per Consume**, with the same labels,
  hints and checks as the item's Info tab.
- **Amount per Consume gets `−` and `+` buttons, on the Info tab too.** One press moves it by
  0.1 for an item counted in packages, by a tenth of a package for an item counted in g or ml
  (500 ml per bottle → 50 ml), and by 1 when such an item has no amount per package. Typing a
  number still works, as today.
- The dialog reacts at once: Consumable off shows the one **Amount** row, the squares and no
  "Expires on"; a new package unit shows in the Packed / Amount label.
- One **Update** button, as today. When a setting changed, a second dialog first says that the
  settings apply to every location (cloud: every location of the household). When the change
  also rewrites other things, the same dialog lists them, exactly like the Info tab does:
  the recipes the item leaves, the recipe amounts that change, and each location's numbers.
- A household `member` who may change the stock here sees the three settings read only, with
  the line "Only a household owner or manager can change this."
- An item tracked in a measurement unit cannot be made non-consumable here. The switch is off
  and a line says to use the Info tab (owner decision P1, *Solutions* decision 3).

## What the developer gets

| Gain | Detail |
|---|---|
| One rule for "what else a settings change rewrites" | the Info tab's `buildAdjustments` and `buildStockConversions` move into a pure module, `lib/itemSettingsChange.ts`, used by both surfaces. A pure function gets unit tests; today the rule is tested only through the whole Info page |
| One set of three fields | `StockSettingsFields` renders Consumable, package unit and Amount per Consume for `ItemForm` and for the dialog. The labels, hints, `aria-describedby` and the error are tested once |
| One summary of the change | `ItemSettingsChangeSummary` renders the recipe and location lines and tables for the Info tab's converted amounts dialog and for the new confirm |
| Four copies of the save become one | the four pantry views each hold the same 25 lines of quick update save code. `useQuickUpdateSave` holds it once |
| A caller cannot forget the settings | `settingsAccess` is a REQUIRED prop of `QuickUpdateDialog`, so `tsc` fails on a caller, a story or a test that leaves it out |

Costs, said plainly:

- **More reads when the dialog opens.** The hook reads `useRecipes()`, `useItemStocks(itemId)`
  and `useLocations()`. Recipes and locations are usually cached already. In cloud,
  `ItemStocksForItem` is one more request per dialog open (it is not cached on the pantry).
- **Two writes in one case.** When the change needs the unit switch path (Consumable off,
  or a consume amount change that moves recipe amounts), Update sends `applyUnitSwitch` and then
  the stock write. Not one transaction. See *Saving* below for why that is safe.
- **The Info tab is refactored** (tasks Q.1 to Q.3), and **its Amount per Consume changes**
  (task Q.4, owner decision P2). The existing Info tab tests are the
  guard; the refactor must leave every one of them green with no change to the test files.
- **A behaviour change:** the dialog seeds its values only when it opens, no longer when the
  item changes while it is open (task Q.6). A live update from another tab no longer resets
  what the person is typing. This is needed for a failed second write (see *Saving*).

## Solutions

### 1. Shared fields: a small shared component, not reuse of `ItemForm`

**Picked: a new presentational component `StockSettingsFields`**
(`components/item/StockSettingsFields/`), used by `ItemForm`'s info section and by the dialog.

Rejected: rendering `ItemForm sections={['info']}` inside the dialog, or adding a third
`sections` value. `ItemForm` is a `<form>` that holds all 18 values, a dirty baseline, a Save
portal and the unit switch handlers. Inside a dialog that already has its own state and its own
Update button it would mean two forms, two dirty rules and two Save buttons. A small component
that takes values and callbacks and holds no state fits both.

What the component owns, and what it does not:

| Owns | Does not own |
|---|---|
| the markup, labels, hints, `aria-describedby`, the `UnitInline` after "Amount per Consume", the error text slot, `readOnly`, the ids it is given | any state, the number parsing (the caller passes `consumeAmountInputProps`), the conversion that turning Consumable off runs |

**The ids are props.** `ItemForm` passes `consumable`, `packageUnit` and `consumeAmount`, the
ids it uses today, because E2E reads `#packageUnit` (`e2e/tests/onboarding.spec.ts:191`) and
`#consumeAmount` (`e2e/pages/ItemPage.ts:360`, `e2e/tests/a11y.spec.ts:1920`). The dialog passes
`quickUpdateConsumable`, `quickUpdatePackageUnit`, `quickUpdateConsumeAmount`.

### 1b. Amount per Consume: a stepper with a typed number, on both surfaces

Owner decision P2. `StockSettingsFields` renders Amount per Consume as a `QuantityStepper`
(`step` from `consumeAmountStep`, decision 1c) whose `<input>` is the typed number field. So the Info tab and the dialog show
the same control. The Info tab uses `size="default"` (like its Stock tab steppers), the dialog
`size="sm"` (like its own).

The rules, checked against the code on 2026-11-30:

| Rule | Today | With the stepper |
|---|---|---|
| typed value | any number, `step="0.01"`, `min={0.01}` on the input, `consumeAmount <= 0` shows `validation.positiveNumber` | unchanged. The input keeps `id`, `step="0.01"`, `min`, `required`, `numericInputProps` (the typed-text drafts). Typing `0.25` stays `0.25` |
| `+` / `−` | none | `value ± step`, then `stepConsumeAmount` (below). `step` is `consumeAmountStep(…)` (decision 1c) |
| lowest value | `> 0` (the validation) | `−` is disabled when `value − step` would be below `0.01`, the input's `min`. So `−` never makes an invalid value, and never clamps (decision 1c, *Near the minimum*). `+` from a stored `0` ("no step size") gives one step |
| float noise | — | `0.1 + 0.2` is `0.30000000000000004` in JavaScript. `stepConsumeAmount(value, delta, step)` rounds the sum to `max(decimalPlaces(value), decimalPlaces(step))` places, with `decimalPlaces` from `@p1i/types`. So `0.2 + 0.1` is `0.3`, `0.25 + 0.1` is `0.35`, `0.125 + 0.1` is `0.225`, `0.7 + 0.35` is `1.05` (plain JavaScript gives `1.0499999999999998`): no noise, and no digit of a typed value is lost |
| why not `roundToStep(n, 0.1)` | — | it rounds to ONE decimal, so `0.25 + 0.1` would become `0.4` and a typed `0.25` would be lost on the first press. `stepConsumeAmount` is the safe choice |

### 1c. The size of one step (owner decision P3)

One pure helper in `lib/itemSettingsChange.ts`:

```ts
consumeAmountStep({ targetUnit, amountPerPackage }): number
```

| The item | Step | Example |
|---|---|---|
| `targetUnit === 'package'` (this covers every non-consumable item) | `0.1` | bags: 1 → 1.1 |
| `targetUnit === 'measurement'` and `Number(amountPerPackage) > 0` | `0.1 × amountPerPackage`, cleaned of float noise | 500 ml per bottle → 50; 3.5 → 0.35 |
| `targetUnit === 'measurement'` and no usable amount per package (`''`, `0`, negative, not a number) | `1` | grams with no package size: 50 → 51 |

**The step follows the CURRENT values of the form, not the stored ones.** On the Info tab
`ItemForm` passes its live `targetUnit` and `amountPerPackage` state, so changing "Track in
measurement" or "Amount per Package" changes the step at once, before Save. In the quick edit
dialog the two values cannot change, so the dialog passes the item's stored values.
`amountPerPackage` is `string | number` in `ItemFormValues` (the typed text), which is why the
helper reads it with `Number(…)`.

**The step itself must be cleaned.** Measured in Node: `0.1 * 3.5` is `0.35000000000000003` and
`0.1 * 3` is `0.30000000000000004`. With the raw product, `decimalPlaces(step)` is 17, so
`stepConsumeAmount` would round to 17 places, which does nothing, and the noise would be stored.
So the helper returns `Number((0.1 * amountPerPackage).toPrecision(12))`, the 12 significant
figures rule `convertTrackedQuantities` already uses. Measured: 500 → `50`, 3.5 → `0.35`,
3 → `0.3`, 0.25 → `0.025`, 250 → `25`, 1/3 → `0.0333333333333` (13 places; acceptable, it is
an odd package size).

**`stepConsumeAmount` with these steps**, measured in Node with the rule above:

| Value, step | Plain JavaScript | `stepConsumeAmount` |
|---|---|---|
| `30 + 50` | `80` | `80` (0 places) |
| `0.7 + 0.35` | `1.0499999999999998` | `1.05` (2 places) |
| `0.3 + 0.3` (step from 3 per package) | `0.6` (with the RAW step: `0.6000000000000001`) | `0.6` |
| `12.345 + 0.35` | — | 3 places, nothing typed is lost |

**Near the minimum: `−` turns off; it does not clamp.** Example: value 30 g, step 50. `30 − 50`
is `−20`. Two choices:

| Choice | Result | Why not / why |
|---|---|---|
| clamp to the minimum | 30 → `0.01` | rejected: one press turns a sensible 30 g into 0.01 g, and on Save every recipe amount of the item would snap to multiples of 0.01. A surprise that is easy to miss in the converted amounts dialog |
| **`−` is disabled when `value − step < 0.01`** | 30 stays 30; the person types a smaller value | **picked, the safe choice.** A press never makes a value the person did not ask for, and the rule is the same for every step. `+` still works |

So with step 50, `−` is on from 50.01 up (50.01 → 0.01 is allowed, it is still valid). With step
0.1 it is on from 0.11 up.

**`QuantityStepper` needs one new optional prop, `min`.** Today `−` is disabled only at
`value === 0`, and every result is clamped at 0. With `min` given, `−` is also disabled when
`value − step < min`. Without `min` nothing changes for the 9 existing call sites (4 in `ItemForm`, 4 in
`QuickUpdateDialog`, 1 in `CartAmountDialog`; the 12 `QuantityStepper.test.tsx` tests are the
guard).

**Does a step of 0.1 (or a tenth of a package) break a current rule?** Checked:

| Rule | Conflict? |
|---|---|
| a package-tracked item's consume amount | no whole-number rule exists. The Info tab accepts `0.01` and up today, and the cooking page and the Unpacked / Refill steppers already step by a fractional consume amount with `roundToStep` |
| a non-consumable item | its Target and Refill step by 1 whatever the consume amount (`QuickUpdateDialog.tsx`, `ItemForm.tsx`). The consume amount is not used for its stock. No conflict |
| recipe amounts | a changed consume amount snaps every recipe's `defaultAmount` (`calcNewDefault`), and the converted amounts dialog warns first. A press does not save, so only the final value counts, the same as typing it today. **But** `calcNewDefault` already has float noise for a typed `1.1`: `Math.round(3 / 1.1) * 1.1` is `3.3000000000000003`. With 0.1 steps such values become common. **Safe choice:** round the result with `roundToStep(result, newConsumeAmount)` (task Q.4). That changes the Info tab's stored recipe amount from `3.3000000000000003` to `3.3` |
| an item tracked in grams or ml (consume amounts like 50 or 100) | answered by owner decision P3: the step is a tenth of a package there, or 1 with no package size (decision 1c) |
| `getByLabelText(/amount per consume/i)` in about 30 web tests | **a trap, not a rule.** `getByLabelText` also matches an `aria-label`. Stepper buttons named "Increase amount per consume" would make every one of those queries throw "Found multiple elements". So the buttons are named `items.form.consumeAmount.decrease` / `.increase`: "Decrease consume amount" / "Increase consume amount", which the regex does not match |

There are no package unit suggestions anywhere today (`ItemForm` has a plain `Input`), so the
dialog has none either.

### 2. How "changed" is computed

The dialog compares its local values with the item's STORED values, field by field:

| Field | Stored value | Changed when |
|---|---|---|
| Consumable | `isConsumable(item)` | local `!==` stored |
| Package Unit | `item.packageUnit ?? ''` | the local text `!==` stored (no trim, the same as the Info tab's `buildInfoUpdates`) |
| Amount per Consume | `item.consumeAmount` | the parsed local number `!==` stored |

A value typed back to the original is NOT a change, because the comparison is with the stored
value, not with "was the field touched". `1.0` typed over `1` is not a change (the numbers are
equal). Turning Consumable off and on again restores a snapshot (decision 4), so it is not a
change either. The helper is `changedStockSettings(item, local)` in `lib/itemSettingsChange.ts`;
it returns only the changed keys, and `{}` when none changed.

An empty Package Unit is sent as `packageUnit: undefined` (the key present), the Info tab's
rule: `toUpdateItemInput` sends it as `null` in cloud and local `updateItem` clears it.

### 3. Turning Consumable off on a measurement item stays on the Info tab

On the Info tab, Consumable off on an item tracked in a measurement unit also turns "Track in
measurement" off: `targetUnit` becomes `package` and the consume amount is divided by
`amountPerPackage` (`handleConsumableChange` → `handleTargetUnitChange` in `ItemForm.tsx`).
Doing the same in the dialog would need a FOURTH field in the write (`targetUnit`) and a unit
conversion of the dialog's own numbers.

**Picked: in the dialog, the Consumable switch is disabled for a consumable item whose
`targetUnit` is `measurement`**, with the line `pantry.quickUpdate.settings.consumableOnInfoTab`.
Turning a non-consumable item back ON is allowed (it is a plain write, and such an item is
always in packages after the Info tab's switch). So the write keeps the three fields only, as
the brief asked, and the two branches merge cleanly. **Owner decision P1, 2026-11-30.**

### 4. Live effects of Consumable off, in the dialog

The dialog's `consumable` becomes the LOCAL value, so every branch that reads it follows the
switch: the Packed row reads "Amount", the Unpacked row, Unpack, Pack and "Expires on" go, the
bar becomes `ItemCountBar`, and the steps and rounding of Target and Refill become whole
pieces.

The numbers change too, the same way the Info tab's save changes them at every location: on
off, the dialog keeps a snapshot of `{ unpacked, target, refill }` and sets them to
`toNonConsumableQuantities(snapshot, { targetUnit: item.targetUnit })` (unpacked 0, target and
refill rounded up). On on again, it puts the snapshot back. Without this, the confirm would
round the other locations up while this location kept a fraction. A due date is never touched:
the payload sends no `dueDate` key while the item is not consumable (the issue #261 rule), so
the stored date is kept.

A new package unit changes `packedUnit` and the target and refill unit of a non-consumable
item (it is the package unit). The consume amount changes no other field, as the design says:
the steps still use the STORED consume amount until the save (see *What the design got wrong*,
item 3).

### 5. The plan of a change: the Info tab's rule, moved, not copied

`planItemSettingsChange({ item, next, recipes, stocks, locations })` returns
`{ adjustments, conversions, toNonConsumable, removedFromRecipes }`. It is the body of the Info
tab's `buildAdjustments`, `buildStockConversions` and its `removedFromRecipes` count, moved
without change (task Q.1). `next` holds `consumable`, `consumeAmount`, `targetUnit`,
`amountPerPackage` and `packageUnit`. The dialog passes the item's own `targetUnit` and
`amountPerPackage`.

For the dialog it produces:

| Change | Plan |
|---|---|
| Package Unit only | empty |
| Consumable on (was off) | empty |
| Consumable off | `toNonConsumable`, a conversion row for every location whose numbers move, `removedFromRecipes` = recipes holding the item |
| Amount per Consume, item in recipes | an adjustment per recipe whose amount moves (`calcNewDefault`) |

The plan is computed when the confirm opens and kept until it closes, like the Info tab's
`PendingSave`: a refetch must not change what the dialog shows under the person.

**Reads missing.** The plan needs the recipes and every stock row of the item. While either
has not loaded, `settingsAccess.plan` is `null` and Update is off when a setting changed (a
stock-only change still saves). When a read failed with nothing cached, the section shows
`items.detail.readsFailed`. This is the 2026-11-26 Info tab bug
(`docs/features/items/2026-11-26-bug-save-before-recipes-load.md`): a plan made before the
reads land counts no recipe and no location, and saves without the warning.

### 6. Saving

`useQuickUpdateSave(item)` returns `save(stock, settings?)`. The four pantry views call it from
their `onSubmit`, inside their existing `pendingItemIds` `try`/`finally`.

| Case | Writes |
|---|---|
| no setting changed | `useUpdateItem` with the stock fields only. Exactly today's write |
| a setting changed, empty plan | ONE `useUpdateItem` call with the changed settings AND the stock fields. Local: one Dexie transaction (`updateItem` in `db/operations.ts`). Cloud: `updateItem` with the settings, then `upsertItemStock` with the stock fields (`useUpdateItem` already splits them in that order) |
| a setting changed, plan not empty | first `useApplyUnitSwitch` with the changed settings, `stockConversions` for every location of the plan (the active one included, from its STORED row), and the recipe updates (`recipeUpdatesFor`, moved from `handleConfirmAdjustments`). Then `useUpdateItem` with the stock fields only, for the active location |

Why the active location is in the first write's conversions: if the second write fails, the
item and every location are already in the new state, so nothing is left in mixed units. The
second write then sets the person's numbers, which are already in the new state (decision 4).

Why not put the stock values into `applyUnitSwitch`'s conversion for the active location: the
unit switch writes no `stockCount` log row (`routes/items/CLAUDE.md`, *6. Log*), so a changed
amount would leave no log. The second write keeps today's log rule.

**Both writes are safe to repeat.** After a failed second write, the item refetches with the
new settings; the dialog compares again with the STORED values, finds no setting changed, and
the next Update sends the stock write only, with no confirm.

**A failure** closes the confirm and shows `common.saveFailed` in the quick edit dialog, with
every value kept, as today. See *What the design got wrong*, item 2.

### 7. Read only

`settingsAccess.canEdit` is `usePermissions().canEditCatalog` in cloud and `true` in local
mode. `false` while the role loads (the safe default). `showReadOnlyNote` is
`roleKnown && !canEditCatalog`. Read only: the switch is `disabled`, the two text fields are
`readOnly`, the section still opens, and nothing can change, so the confirm never shows. A
location `viewer` never sees the dialog (unchanged: the views pass `onQuickUpdate` only when
`canEditHere`).

### 8. Where the section sits, and how it opens

After the steppers grid and before the save-failed line, inside `DialogMain`: the last thing
above Cancel and Update. It is a Radix `Accordion type="single" collapsible` with NO
`defaultValue`, so it is closed on every mount; the trigger reads "Stock settings" and has
`aria-expanded`. Radix unmounts closed content, so the three ids do not exist while it is
closed. The dialog body scrolls when the section is open on a small phone (check at 390×844 in
E2E).

## Files both branches touch

The other branch is catalog names PR 3, `feature/catalog-name-i18n-web-data` (worktree
`.worktrees/feature-catalog-name-i18n`), measured at `406112c0`. It is not merged and may still
grow. Re-run the command before merging either one:

```bash
git diff --name-only f2b571f3...feature/catalog-name-i18n-web-data
```

| File | PR 3 | This branch |
|---|---|---|
| `apps/web/src/hooks/useItems.ts` (`useUpdateItem`, `useApplyUnitSwitch`) | changes both (`newNames`, `withoutNameMaps`) | **read only**, called, not edited |
| `apps/web/src/db/operations.ts` | changes | not edited |
| `apps/web/src/routes/items/$id/index.cloud.test.tsx` | 2 lines | not edited; it is a guard for Q.1 and Q.2 |
| `apps/web/src/routes/items/$id/stock.test.tsx` | 18 lines | not edited |
| `apps/web/src/db/CLAUDE.md` | changes | not edited |
| `apps/web/src/routes/items/$id/index.tsx` | not touched at `406112c0` | refactored in Q.1 and Q.2. **The most likely future conflict**: PR 3's later web UI work may edit `buildInfoUpdates` here. Keep `buildInfoUpdates` where it is; move only the plan code |
| `apps/web/src/i18n/locales/en.json`, `tw.json` | not touched at `406112c0` | new `pantry.quickUpdate.settings.*` keys |
| `docs/INDEX.md` | likely, in its last task | one new row |

The item settings write carries only `consumable`, `packageUnit` and `consumeAmount` (decision
3), and `packageUnit` is the old plain string. PR 3 keeps that working: a write with only the
old field keeps the other language of the stored map (root `CLAUDE.md`, *Catalog names*).
**After PR 3 merges:** `QuickUpdateDialog` shows `item.packageUnit`; if PR 3 moves the labels to
`packageUnitNames`, the dialog must follow. Not this branch's job; listed in *Known gaps*.

## i18n keys

New keys, `en.json` AND `tw.json` (the parity test `locales.test.ts` fails otherwise). All TW
values are drafts for the owner to review.

| Key | en | tw |
|---|---|---|
| `pantry.quickUpdate.settings.toggle` | Stock settings | 庫存設定 |
| `pantry.quickUpdate.settings.consumableOnInfoTab` | This item is tracked in a measurement unit. To make it not consumable, use the item's Info tab. | 這個品項以計量單位追蹤。要改成非消耗品，請到品項的「基本資訊」分頁。 |
| `pantry.quickUpdate.settings.confirmTitle` | Change settings for all locations? | 要變更所有據點的設定嗎？ |
| `pantry.quickUpdate.settings.confirmCloud` | Consumable, package unit and Amount per Consume are shared by every location in this household. The change applies to all of them. | 消耗品、包裝單位和每次消耗量由這個家庭的所有據點共用，這個變更會套用到所有據點。 |
| `pantry.quickUpdate.settings.confirmLocal` | Consumable, package unit and Amount per Consume are shared by every location. The change applies to all of them. | 消耗品、包裝單位和每次消耗量由所有據點共用，這個變更會套用到所有據點。 |
| `pantry.quickUpdate.settings.apply` | Apply | 套用 |
| `items.form.consumeAmount.decrease` | Decrease consume amount | 減少消耗量 |
| `items.form.consumeAmount.increase` | Increase consume amount | 增加消耗量 |

The two button names must not contain "amount per consume" (decision 1b, the
`getByLabelText` trap). The TW names avoid 每次消耗量 for the same reason, in case a test
queries the TW label.

Reused, not copied: `items.form.consumable.*`, `items.form.packageUnit.*`,
`items.form.consumeAmount.*`, `validation.positiveNumber`, `settings.catalogReadOnlyItem`,
`items.detail.readsFailed`, `items.detail.unitSwitchDialog.*` and
`items.detail.recipeAdjustDialog.*` (through `ItemSettingsChangeSummary`), `common.cancel`,
`common.saveFailed`. The trigger uses a new key and not `items.form.stockSettingsHeading`
("Stock Settings"), because the design writes "Stock settings" and the heading key is title
case on purpose.

## Counts

Measured 2026-11-30 at `c606397e`. Re-measure before Q.1; do not quote.

| Count | Value | Command |
|---|---|---|
| `QuickUpdateDialog.test.tsx` tests | 51 | `grep -cE "^\s+it\(" apps/web/src/components/item/QuickUpdateDialog/QuickUpdateDialog.test.tsx` |
| `QuickUpdateDialog.stories.test.tsx` tests | 33 | same command on that file |
| `ItemForm.test.tsx` tests | 71 | same command on that file |
| `QuickUpdateDialog` stories | 10 | `grep -c "^export const" apps/web/src/components/item/QuickUpdateDialog/QuickUpdateDialog.stories.tsx` |
| callers of `QuickUpdateDialog` | 4 | `git grep -l "<QuickUpdateDialog" -- apps/web/src/components/pantry` |
| cloud spec files / all spec files | 46 / 50 | the two commands in the root `CLAUDE.md`, *Proving a Test Works* |
| web and server test totals | not measured here | `pnpm test` on the unmodified tree |

Expected after the branch: the cloud list grows by 1 (47 / 51), and `QuickUpdateDialog.test.tsx`
grows by about 25.

## Existing tests that will change

| File | Why |
|---|---|
| `components/item/QuickUpdateDialog/QuickUpdateDialog.test.tsx` | `renderDialog` and the four direct `render`/`rerender` calls in *reopening the dialog* need the new required `settingsAccess` prop. Use one fixture, `EDITABLE_SETTINGS`, from a new `src/test/quickUpdateSettings.ts`. No assertion changes. If a test fails because the dialog no longer re-seeds on a prop change, report it; do not weaken it |
| `components/item/QuickUpdateDialog/QuickUpdateDialog.stories.tsx` | `settingsAccess` in the meta `args` |
| `components/pantry/{PantryListView,ShelfDetailView,VendorDetailView,RecipeDetailView}.tsx` | `onSubmit` calls `useQuickUpdateSave().save`; the four copies of the save code go |
| `components/pantry/*.test.tsx`, `routes/locationViewer.test.tsx` | only if a file mocks `@/hooks` with a factory: the factory must then supply `useQuickUpdateSave`. Check with `git grep -n "vi.mock('@/hooks'" -- apps/web/src` |
| `components/pantry/quickUpdateActive.cloud.test.tsx`, `components/pantry/saveFailed.cloud.test.tsx` | the dialog now reads `ItemStocksForItem`; the stub must answer `useItemStocksForItemQuery` (check whether `cloudServerStub` already does). The asserted variables do not change |
| `components/item/ItemForm/ItemForm.tsx` | uses `StockSettingsFields`, so the Info tab's Amount per Consume becomes a stepper (owner decision P2). `ItemForm.test.tsx` must pass with NO change to its existing tests (it is the guard for Q.3); Q.4 ADDS stepper tests |
| `components/item/QuantityStepper/` | new optional `min` prop. Its 12 tests must pass with no change |
| `routes/items/$id/index.tsx` | uses the moved planner and `ItemSettingsChangeSummary`. `$id.test.tsx`, `$id/index.cloud.test.tsx`, `$id/saveWaitsForReads.test.tsx`, `$id/unsavedDialogSave*.test.tsx` and `$id/index.stories.test.tsx` must pass with NO change |
| `e2e/pages/PantryPage.ts` | new methods; the old ones do not change. No existing spec changes: a stock-only Update opens no confirm |

**The Info tab's Amount per Consume, everywhere it is read or typed into.** All of these must
keep working with NO change. They work because the `<input>` keeps `id="consumeAmount"`, its
`<Label htmlFor>` and `numericInputProps`, and because the button names do not match
`/amount per consume/i` (decision 1b). Re-find them with
`git grep -n -i "amount per consume\|#consumeAmount\|getConsumeAmountInput\|fillConsumeAmount" -- apps/web/src e2e`:

| File | What it does with the field |
|---|---|
| `components/item/ItemForm/ItemForm.test.tsx` | `getByLabelText(/amount per consume/i)`: types `0` and expects the error (line 308), reads `1` (337), reads `'0'` (760), checks it is absent on the stock section (527), checks `#consumeAmount` is `readOnly` not disabled (the id list near line 1420) |
| `routes/items/$id.test.tsx` | `findByLabelText(/amount per consume/i)` in about 25 tests (lines 1253 to 2607): types a new value, the recipe adjust and unit switch dialogs, the stored `0` |
| `routes/items/$id/saveFailed.cloud.test.tsx` | types `3` and reads it back (181, 192) |
| `routes/items/$id/saveStays.cloud.test.tsx` | the same (145, 157) |
| `routes/items/$id/unsavedDialogSave.cloud.test.tsx` | changes the amount per consume, then leaves (around 188) |
| `routes/items/$id/index.stories.tsx` and its smoke test | render the Info tab |
| `components/item/ItemForm/ItemForm.stories.tsx` and its smoke test | render the info section |
| `e2e/pages/ItemPage.ts` | `getConsumeAmountInput()` is `#consumeAmount`; `fillConsumeAmount()` fills it |
| `e2e/tests/item-management.spec.ts` | `getConsumeAmountInput()` has value `'1'` (line 72) |
| `e2e/tests/a11y.spec.ts` | fills `#consumeAmount` with `1` (line 1920); the Info tab axe scans now include the two buttons |
| `e2e/tests/onboarding.spec.ts` | reads `#packageUnit` (line 191); the id stays |

## The Verification Gate (end of every task)

Run from the worktree root, each with its full path, as the root `CLAUDE.md` says:

```bash
cd /Users/etblue/Code/GitHub/player1inventory/.worktrees/feature-quick-edit-stock-settings
pnpm lint
pnpm build 2>&1 | tee /tmp/p1i-build.log
(cd apps/web && pnpm build-storybook)
pnpm check
grep 'TS6385' /tmp/p1i-build.log && echo "FAIL: deprecated imports found" || echo "OK: no deprecated imports"
pnpm test
```

A story change: check the story ids in `apps/web/storybook-static/index.json` (root
`CLAUDE.md`, *Never `export` a fixture*).

## Tasks

### Q.1 Move the settings plan out of the Info tab

Pure refactor plus unit tests. No behaviour change.

- New `apps/web/src/lib/itemSettingsChange.ts`. Move from `routes/items/$id/index.tsx`:
  `Adjustment`, `StockConversion`, `calcNewDefault`, `calcRecipeDefaultAfterUnitSwitch`,
  `sameQuantities`, and the bodies of `buildAdjustments`, `buildStockConversions` and the
  `removedFromRecipes` count, as `planItemSettingsChange({ item, next, recipes, stocks,
  locations })`. Also move the recipe list rewrite from `handleConfirmAdjustments` as
  `recipeUpdatesFor(plan, recipes, itemId)`. Add `StockSettingsValues`,
  `storedStockSettings(item)` and `changedStockSettings(item, local)` (decision 2).
- `routes/items/$id/index.tsx` calls them. `buildInfoUpdates` and `itemToFormValues` stay in the
  route (merge with PR 3).
- New `apps/web/src/lib/itemSettingsChange.test.ts`:
  - `user sees no plan for a package unit change`
  - `user sees every location rounded up and opened packs removed when Consumable goes off` (three
    locations, one already whole, so it is skipped)
  - `user sees the recipes the item leaves counted when Consumable goes off`, with a recipe of
    another item that must not count
  - `user sees each recipe amount snapped to a new consume amount`, with an amount of 0 that must
    stay 0
  - `user sees a unit switch convert every location` (the Info tab's path)
  - `changedStockSettings`: no key for a value typed back to the original; `1.0` over `1` is no
    change; an emptied package unit is a change to `''`; only changed keys are returned
- Guard: `$id.test.tsx`, `$id/index.cloud.test.tsx`, `$id/saveWaitsForReads.test.tsx`, both
  `$id/unsavedDialogSave*.test.tsx` pass with no change to the test files.
- Mutation checks (each must go red): (1) drop the `toNonConsumable` branch of the conversion
  rule: the lib test AND `$id.test.tsx`'s converted amounts tests go red; (2) compare
  `packageUnit` with `item.packageUnit` without `?? ''`: the typed-back test goes red for an item
  with no package unit.
- Commit: `refactor(items): move the settings change plan into lib`.

### Q.2 `ItemSettingsChangeSummary`

- New `apps/web/src/components/item/ItemSettingsChangeSummary/` (`ItemSettingsChangeSummary.tsx`,
  `index.ts`). Two exports: `ItemSettingsChangeLines` (the spans that sit INSIDE an
  `AlertDialogDescription`; there must be one description element, see the comment in the
  Info tab) and `ItemSettingsChangeTables` (the location table and the recipe table). Props: the
  plan, `fromConsumeAmount`, `toConsumeAmount`, `switchedToUnit`. Move the markup from the Info
  tab's `AlertDialog` without change, `capitalize` on location and recipe names included.
- The Info tab uses both. Its title and footer stay in the route.
- Stories `ItemSettingsChangeSummary.stories.tsx`: `NonConsumableWithRecipes`,
  `RecipeAmounts`, `UnitSwitch`, rendered inside a real `AlertDialog` open, so the story is the
  component, not a copy. Smoke test `ItemSettingsChangeSummary.stories.test.tsx`: each asserts
  a line of text and a table header.
- Guard: the same Info tab tests as Q.1, no change.
- Mutation: remove the `removedFromRecipes` line: the `NonConsumableWithRecipes` smoke test and
  `$id.test.tsx` go red.
- Commit: `refactor(items): share the settings change summary`.

**As built (Q.2):**

- The location cell has **no `capitalize`**. This plan said to keep it, and that was wrong.
  The root `CLAUDE.md`, *Name Display Convention*, says location names carry no `capitalize`
  anywhere, because a name like "my Garage" is stored with its casing on purpose. The defect
  was older than the move: the Info tab's dialog had it too. The recipe cell keeps
  `capitalize`. The `UnitSwitch` story uses the location "my Garage", and a smoke test checks
  that its cell's class does not match `/capitalize/`.
- `ItemSettingsChangeTables` takes `plan` only. The tables use nothing else.
- The smoke tests check more than "a line of text and a table header". Each one also reads one
  full table row, in order, so a table with no rows, a swapped before and after, or a lost
  non-consumable sentence turns them red.

### Q.3 `StockSettingsFields`

- New `apps/web/src/components/item/StockSettingsFields/` (`StockSettingsFields.tsx`,
  `index.ts`). Props: `ids: { consumable, packageUnit, consumeAmount }`, `consumable`,
  `onConsumableChange`, `consumableDisabled?` with `consumableNote?` (for decision 3),
  `packageUnit`, `onPackageUnitChange`, `consumeAmountInputProps` (value, onChange, onBlur),
  `consumeAmountUnit`, `consumeAmountError`, `readOnly`, `size: 'sm' | 'default'`. It renders
  exactly the three `<div>` blocks that follow the "Stock Settings" heading in `ItemForm.tsx`
  (Consumable, Package Unit, Amount per Consume), and nothing else. In this task Amount per
  Consume is still the plain number field; Q.4 makes it a stepper. Two steps, so a failure in
  the Info tab tests points at one change.
- `ItemForm` uses it with its own ids and its `numericInputProps`. The "Stock Settings"
  heading stays in `ItemForm`.
- New `StockSettingsFields.test.tsx` (the one suite for the rules):
  - `user sees the three fields named by their labels`
  - `user hears the Consumable hint through aria-describedby`
  - `user sees the consume amount error and the unit after its label`
  - `user cannot change any field when read only`
  - `user sees the switch off and its note when the caller blocks it`
- Stories `Editable`, `ReadOnly`, `NotConsumable`, `ConsumeAmountError`, `ConsumableBlocked`;
  smoke test asserts a label or the error text in each.
- Guard: `ItemForm.test.tsx` (71 today) and `ItemForm.stories.test.tsx` pass with no change;
  E2E ids are unchanged (`#packageUnit`, `#consumeAmount`).
- Mutation: drop `aria-describedby` from the switch: the hint test goes red; drop `readOnly` from
  the package unit `Input`: the read-only test goes red.
- Commit: `refactor(items): share the three stock settings fields`.

**As built (Q.3):**

- **No `size` prop yet.** In Q.3 the consume amount is still a plain `Input`, so `size` would
  do nothing. Q.4 adds it together with the stepper that uses it.
- The Consumable hint id comes from the component's own `useId()`, not from `ItemForm`'s
  `formId`. No test or E2E reads that id; the switch still names the hint in
  `aria-describedby`.
- `consumableNote` shows only while `consumableDisabled` is true, and is then added to the
  switch's `aria-describedby` after the hint. `consumableDisabled` turns off the switch only;
  Package Unit and Amount per Consume stay editable.
- One extra test beyond the plan's five: `user can change each field, and each change reaches
  the caller` (the three callbacks), plus a negative control (`shows no note when the switch
  is not blocked`).
- The stories mount the real component under a small stateful owner of the three values, so
  the fields can be used in Storybook.
- `ItemForm.test.tsx` (71 tests) and every Info tab test pass with no edit to a test file.

### Q.4 The consume amount stepper (Info tab, owner decision P2)

Behaviour change on the Info tab. Decision 1b has the rules.

- `components/item/QuantityStepper/QuantityStepper.tsx`: optional `min?: number`. With `min`,
  `−` is also disabled when `value - step < min`. No other change.
- `lib/itemSettingsChange.ts`: `CONSUME_AMOUNT_MIN = 0.01`, `consumeAmountStep({ targetUnit,
  amountPerPackage })` (decision 1c, owner decision P3), and `stepConsumeAmount(value, delta,
  step)` (rounds to `max(decimalPlaces(value), decimalPlaces(step))` places). And the noise fix in `calcNewDefault`:
  `roundToStep(nearest, newConsumeAmount)` (and the same in
  `calcRecipeDefaultAfterUnitSwitch`).
- `StockSettingsFields`: a new prop `consumeAmountStep: number` (the caller computes it with
  the helper, so the component stays free of item rules). Amount per Consume is
  `QuantityStepper` with `step={consumeAmountStep}`,
  `round={(n) => stepConsumeAmount(…)}` (or the stepped value passed through it), `min={0.01}`,
  `decreaseLabel` / `increaseLabel` from `items.form.consumeAmount.decrease` / `.increase`,
  `readOnly`, `size`, and `inputProps` = the caller's `consumeAmountInputProps` plus `id`,
  `step="0.01"`, `min={0.01}`, `required`, `error`. A new prop `onConsumeAmountStep(next)`.
  `ItemForm` passes `setConsumeAmount` (a moved value drops the draft by itself, see
  `numericInputProps`), `size="default"` and `consumeAmountStep({ targetUnit,
  amountPerPackage })` from its LIVE state. The quick edit dialog (task Q.6) passes the
  helper's answer for the item's stored values.
- `en.json` and `tw.json`: the two keys in *i18n keys*.
- Tests:
  - `QuantityStepper.test.tsx`: `user cannot step below min`, and `user sees − on at min + step`
    (the control).
  - `itemSettingsChange.test.ts`: `stepConsumeAmount` gives `0.3` for `0.2 + 0.1`, `0.35` for
    `0.25 + 0.1`, `0.225` for `0.125 + 0.1`, `0.1` for `0 + 0.1`, and `0.2` for `0.3 - 0.1`;
    `calcNewDefault(3, 1.1)` is exactly `3.3` (measured in Node: without the fix it is
    `3.3000000000000003`). With big and odd steps: `30 + 50` is `80`, `0.7 + 0.35` is `1.05`.
  - `itemSettingsChange.test.ts`, `consumeAmountStep`: `0.1` for a package item (also when it
    has an amount per package: the unit decides, not the number); `50` for measurement with
    500; exactly `0.35` for 3.5 and `0.3` for 3 (not `0.35000000000000003` /
    `0.30000000000000004`); `1` for measurement with `''`, `0`, `-5` and `'abc'`.
  - `QuantityStepper.test.tsx` also: `user cannot step 30 down by 50, and the value stays 30`
    (the button is disabled, `onStep` is not called), and `user can step 50.01 down by 50 to
    0.01` (the control).
  - `StockSettingsFields.test.tsx`: `user can step the consume amount by the step it is given`,
    `user can still type a consume amount with more decimals`, `user cannot step the consume
    amount to 0`, `user cannot step the consume amount when read only`, and `user finds one
    field by the label Amount per Consume` (`getByLabelText(/amount per consume/i)` finds
    exactly one element, the input).
  - `ItemForm.test.tsx` (new tests only): `user can step the consume amount on the Info tab and
    save it` (a package item: the submitted value is `1.1` from `1`), `user steps the consume
    amount by a tenth of a package on a measurement item` (500 per package: `100` → `150`),
    `user steps the consume amount by 1 on a measurement item with no amount per package`,
    `user sees the step follow a new amount per package before saving` (change 500 to 1000:
    `+` now adds 100), `user sees the step follow the Track in measurement switch` (switch on:
    the step changes from 0.1 to a tenth of a package), `user sees the consume amount step buttons
    the same size as the Stock tab steppers` (`sizeClasses`).
  - `routes/items/$id.test.tsx` (new test only): `user can step the consume amount and sees the
    recipe amounts adjusted without float noise` (a recipe with `defaultAmount: 3`, consume
    amount `1` → `1.1`; the dialog shows `3.3` and the saved recipe holds exactly `3.3`).
- Story: `ItemForm.stories.tsx` gets nothing new (the info stories now show the buttons);
  `StockSettingsFields` stories show them. The Info tab smoke tests must still pass.
- Guard: every row of *The Info tab's Amount per Consume* above passes with no change.
- Mutations (each must go red): (0a) return the raw `0.1 * amountPerPackage`: the exact `0.35`
  and `0.3` helper tests go red; (0b) compute the step from the STORED item in `ItemForm`
  (`initialValues`) instead of the live state: the two "step follows" tests go red; (0c) clamp
  to `min` instead of disabling `−`: the "stays 30" test goes red; (1) plain `value + delta`
  with no rounding: the `0.3` test goes red; (2) `roundToStep(n, 0.1)` instead of `stepConsumeAmount`: the `0.35` test goes red;
  (3) name the buttons "Increase amount per consume": the "one field by the label" test AND
  `ItemForm.test.tsx` line 308's test go red ("Found multiple elements"); (4) drop `min`: the
  "cannot step to 0" test goes red; (5) drop the `calcNewDefault` rounding: the `3.3` tests go
  red.
- Commit: `feat(items): add a consume amount stepper`.

**As built (Q.4):**

- **`StockSettingsFields` has a numeric `consumeAmount: number` prop.** The plan listed only
  `consumeAmountStep` and `onConsumeAmountStep`. The input's text
  (`consumeAmountInputProps.value`) can be a draft (`''`, `'1.'`, `'-'`), and stepping from
  `Number('')` would start at 0, from `Number('-')` at NaN. The buttons step from the number
  only. Test: `user steps from the last number while the field holds a draft`.
- **`changedStockSettings` compares the consume amount to 12 significant figures**, not with
  a plain `!==`. A value stored before this task can hold float noise
  (`0.30000000000000004`); `+` then `−` gives the clean `0.3`, which must not count as a
  change. A NaN still counts as a change (task Q.6 must keep an invalid value from saving).
  `stepConsumeAmount` counts the value's decimal places after the same 12-figure cleaning, so
  a noisy value still gives clean sums. The Info tab's `isDirty` still compares with `!==`:
  there `+` then `−` on a noisy stored value turns Save on, and Save stores the clean value.
- **The `−` check uses `round(value − step)`.** Without it, `50.01 − 50` is
  `0.00999999999999801`, below 0.01, and `−` would be off where decision 1c says it is on.
  `StockSettingsFields` passes `round` as `stepConsumeAmount` with the press direction.
- **The consume amount error is shown below the whole stepper**, not by the `Input`'s own
  `error` prop: inside the stepper it would sit between the two buttons and push them off
  line. The input keeps the red border (set in its `className`) and gets `aria-invalid` and
  `aria-describedby` pointing at the error.
- **`calcRecipeDefaultAfterUnitSwitch` got the same noise fix**, with its own test
  (3 packs of 1000 g, consume amount 1.1: 2999.7, not 2999.7000000000003).
- **`StockSettingsFields` gets `size`** here (Q.3 left it out). A new story, `MeasuredStep`
  (100 g, step 50). The `ConsumeAmountError` story uses the translated
  `validation.positiveNumber`.
- `components/CLAUDE.md`, `QuantityStepper`: one sentence on `min`. The rest of the docs is
  task Q.10.
- **Accepted limits of the 12-figure rule and the steps** (Q.4 review):
  - The 12-significant-figure compare in `changedStockSettings` hides a change in the 13th
    figure or later. Accepted: nobody types a consume amount that long.
  - A step below about 1e-6 does nothing, because the 12-figure cleaning absorbs it. Not
    realistic: the smallest real step is a tenth of a small package size.
  - `+` from a typed negative value goes to 0: `QuantityStepper` clamps every result at 0.
    The field then shows the "greater than 0" error.
- **Review fixes (tests only):** a test checks the error's wiring on the field
  (`aria-invalid="true"`, the error as its accessible description, the red border), with a
  negative control for a valid value. Two `stepConsumeAmount` cases need the 12-figure
  cleaning of the value: `0.30000000000000004 − 0.1` is `0.2` (else `0.20000000000000004`) and
  `0.6000000000000001 + 0.1` is `0.7` (else `0.7000000000000001`).

### Q.5 `useQuickUpdateSave`

- New `apps/web/src/hooks/useQuickUpdateSave.ts`, exported from `@/hooks`:
  `useQuickUpdateSave(item: PantryItem | null)` returns `{ settingsAccess, save }`.
  - `settingsAccess: QuickUpdateSettingsAccess` = `{ canEdit, showReadOnlyNote, scope:
    'household' | 'device', plan, readsFailed }` (decisions 5 and 7). `plan` is `null` while
    `useRecipes().data` or `useItemStocks(item.id).data` is `undefined`. Put the type in
    `lib/itemSettingsChange.ts` so the dialog can import it without the hook.
  - `save(stock, settings?)`: the three cases of decision 6. `settings` is
    `{ updates, plan }` as the dialog hands it.
- New `apps/web/src/hooks/useQuickUpdateSave.test.tsx` (local, real Dexie):
  - `user can save stock only, and no item setting is written` (read the `Item` row back: its
    `consumable`, `packageUnit` and `consumeAmount` are unchanged and `updatedAt` too)
  - `user can change the package unit and the stock in one save`
  - `user can turn Consumable off, and every location is rounded up and the item leaves its recipes`
    (two locations; the OTHER location is the one that proves it)
  - `user can change the consume amount, and the recipe amounts follow`
  - `settings plan is null until the recipes and the stock rows are read` (hold `getRecipes`
    with a never-resolving promise, the way `$id/saveWaitsForReads.test.tsx` does)
- New `apps/web/src/hooks/useQuickUpdateSave.cloud.test.tsx` (`cloudServerStub` or
  `MockedProvider`):
  - `user sends updateItem with only the changed setting, then upsertItemStock` (order and
    variables)
  - `user sends applyUnitSwitch, then upsertItemStock, when Consumable goes off` (the active
    location IS in `stockConversions`)
  - `a household member gets canEdit false and the read-only note`; `while the role loads,
    canEdit is false and there is no note`
  - `a failed applyUnitSwitch sends no stock write`
- Not used by any view yet.
- Mutations: (1) leave the active location out of `stockConversions`: the cloud order test goes
  red; (2) send all three settings every time: the "only the changed setting" test goes red;
  (3) make `plan` non-null before the reads: the plan-null test goes red.
- Commit: `feat(pantry): add the quick update save hook`.

**As built (Q.5):**

- **`settingsAccess.plan` is a function, `(next: StockSettingsValues) => ItemSettingsPlan`,
  or `null`.** The plan above says only "`plan` is `null` while …". The dialog holds the
  local values, so the hook cannot build the plan by itself; Q.6's fixtures ("a plan
  function that returns an empty plan, or `null`") already read it this way. The function
  passes the item's STORED `targetUnit` and `amountPerPackage` to `planItemSettingsChange`.
- **Four new things in `lib/itemSettingsChange.ts`:** the types `QuickUpdateStockValues`
  (the dialog's stock payload, so Q.6 can use the same type), `QuickUpdateSettingsChange`
  (`{ updates, plan }`) and `QuickUpdateSettingsAccess`, and two helpers:
  `planRewritesMore(plan)` (the Info tab's "open the dialog" rule: adjustments, conversions
  or recipes left) and `settingsToItemUpdates(updates)` (an empty package unit becomes
  `packageUnit: undefined` with the key present).
- **A settings change with an empty `updates` saves like a stock-only change.** So a caller
  that hands over `{ updates: {}, plan }` sends today's write and nothing else.
- **`save` rejects when a write fails**; the views keep their own `try`/`finally`, and the
  dialog shows `common.saveFailed` (Q.6, Q.7). `save` throws when the hook was given no item.
- **"While the role loads" is tested as "`GetHousehold` has no answer"**: the stub answers no
  data with `loading: false`, which `usePermissions` reads as role unknown. Both give
  `canEdit: false` and no note. A third test, the owner, is the control.
- **The cloud test seeds fractional numbers at BOTH locations**, so the active location's
  conversion really moves and its absence is visible.
- Mutations run, each red: (1) leave the active location out of `stockConversions`: the
  cloud `applyUnitSwitch` test; (2) send all three settings every time: both cloud order
  tests; (3) `plan` non-null before the reads: the plan-null test, and the two local tests
  that check `removedFromRecipes` and the recipe amount; (4) send the stock write before
  the unit switch, swallowing its error: the cloud order test and the failed-switch test;
  (5) `canEdit: true` always: the member test and the role-loading test.
- **Review fixes (Q.5 review):**
  - **`save` sends no setting when `canEditCatalog` is false.** It saves the stock only. The
    dialog makes the fields read only for a member, but if a dialog bug handed a setting
    over, the server would refuse it and the member's stock change would fail on every
    Update. Test: `a household member saves the stock, and no setting is sent` (cloud).
  - **A test with an item tracked in ml** (500 ml per bottle, consume amount 100 → 50, in a
    recipe, stocked at two locations): the plan converts no location, moves the recipe
    amount 230 → 250, and after `save` both locations keep their numbers.
  - **`readsFailed`**: a local test makes `getRecipes` reject; the hook gives
    `readsFailed: true` and `plan: null`. **`scope: 'device'`** is asserted in the local
    stock-only test.
  - **The cloud STOCK has a target of 5 and a refill of 4**, not the 3 and 2 that LOC_A's
    stored row converts to. So the `applyUnitSwitch` test proves the conversion comes from
    the STORED row, and the second write from the typed numbers.
  - **A local test turns Consumable off AND changes the packed amount**, and expects exactly
    one `stockCount` log row, at the active location.
  - Mutations run, each red: (a) the plan passes `targetUnit: 'package'`: the ml test
    (`expected [ { locationId: 'local', …(3) }, …(1) ] to deeply equal []`); (b)
    `readsFailed: false` always: the read-fails test; (c) `scope: 'household'` always: the
    stock-only test; (d) LOC_A's conversion built from the typed numbers: the cloud
    `applyUnitSwitch` test; (e) no stock write after the unit switch: the cloud order test
    and the stock count test (`expected [] to deeply equal [ { key: 'stockCount', … } ]`);
    (f) no `canEdit` check in `save`: the member save test.

### Q.6 The section, the fields and the live effects

- `QuickUpdateDialog.tsx`:
  - new REQUIRED prop `settingsAccess: QuickUpdateSettingsAccess`;
  - `onSubmit(stock, settings?)`: the second argument only when `changedStockSettings` is not
    empty. In this task Update calls it directly; Q.7 puts the confirm in between;
  - local state for the three settings, seeded when the dialog OPENS (an `isOpen` false → true
    transition, and on mount), never on a later item change (see *What the developer gets*,
    costs);
  - `consumable` reads the local value (decision 4), with the snapshot and
    `toNonConsumableQuantities` on off; `packedUnit` and the non-consumable target unit read the
    local package unit;
  - the `Accordion` section of decision 8 with `StockSettingsFields`, the read-only note, the
    measurement lock (decision 3) and `items.detail.readsFailed` when `readsFailed`;
  - `isUntouched` also covers the settings; Update is off while the consume amount has an error,
    or a setting changed and `plan` is `null`;
  - the payload: `unpackedQuantity` 0 and no `dueDate` key while local Consumable is off (the
    existing rules, now reading the local value).
- The four pantry views: `const quickUpdateSave = useQuickUpdateSave(quickUpdateItem)`, pass
  `settingsAccess`, and call `quickUpdateSave.save(updates, settings)` in `onSubmit`.
- `src/test/quickUpdateSettings.ts`: `EDITABLE_SETTINGS`, `READ_ONLY_SETTINGS`,
  `LOADING_SETTINGS` fixtures (a plan function that returns an empty plan, or `null`).
- Tests in `QuickUpdateDialog.test.tsx`, new describe `QuickUpdateDialog — stock settings
  section`:
  - `user sees the Stock settings section closed when the dialog opens`, and again closed after
    close and reopen
  - `user can open the section and see the three fields with the stored values`
  - `user sees the Opened row and Expires on hidden as soon as Consumable is turned off, and back
    with their values when it is turned on again`
  - `user sees the target and refill rounded up when Consumable is turned off`
  - `user sees the new package unit in the Packed label before saving`
  - `user can save a stock change with no settings, and no settings are handed over`
    (`calls[0][1]` is `undefined`)
  - `user sees Update stay off when a setting is typed back to its stored value`
  - `user sees only the changed setting handed over`
  - `user sees a member's fields read only, with the note, and can still open the section`
  - `user cannot turn Consumable off on a measurement item here, and sees why` (owner decision
    P1), with two controls in the same describe: `user can turn Consumable off on a package
    item here` and `user can turn Consumable on again for a non-consumable item here`
  - `user can step the consume amount by 0.1 in the dialog, and only it is handed over`
    (owner decisions P2 and P3; a package item, `0.2` → `0.3` exactly, `settings.updates` is
    `{ consumeAmount: 0.3 }`)
  - `user steps the consume amount by a tenth of a package in the dialog for a measurement
    item` (500 ml per bottle: `100` → `50` with one `−`), and `user sees − off when the consume
    amount is below one step` (30 ml, step 50: `−` disabled, `+` on)
  - `user sees Update off again after stepping the consume amount up and back down` (the
    typed-back rule holds for the stepper too: `0.2` → `0.3` → `0.2` is no change)
  - `user sees Update off while a setting changed and the recipes are not read yet`, and on for a
    stock-only change in the same state
  - `user keeps typed values when the item changes while the dialog is open`
- Stories: `SettingsOpen` (with a `play` that opens the section), `SettingsReadOnly`,
  `SettingsMeasurementLocked`; the smoke test asserts the field labels in each, and for the
  default story that the section is closed (`aria-expanded="false"`).
- Mutations: (1) `defaultValue="settings"` on the Accordion: the closed test goes red;
  (2) always hand over all three settings: the "no settings handed over" and "only the changed
  setting" tests go red; (3) compare with "touched" instead of the stored value: the typed-back
  test goes red; (4) ignore `canEdit`: the member test goes red; (5) seed on every item change
  again: the "keeps typed values" test goes red; (6) remove the measurement lock (let the switch
  turn off for a measurement item): the P1 test goes red, and the two controls stay green;
  (7) step with plain `value + delta`: the "up and back down" test goes red (`0.2 + 0.1` is
  `0.30000000000000004`, and minus `0.1` is `0.20000000000000004`, not `0.2`; measured in Node.
  Do not use `1` → `1.1` → `1` for this: in JavaScript `1.1 - 0.1` is exactly `1`, so that
  fixture cannot tell the two apart).
- Commit: `feat(pantry): show the stock settings in the quick edit dialog`.

**As built (Q.6):**

- **Where Q.6 stops.** Update calls `onSubmit(stock, { updates, plan })` directly. The plan
  is built from `settingsAccess.plan(localSettings)` when Update is pressed, never in an
  effect (the plan function gets a new identity on every cloud render). No confirm: that
  is Q.7. Only two of the new i18n keys are added (`settings.toggle`,
  `settings.consumableOnInfoTab`); the four confirm keys come with Q.7.
- **Seeding on open is state set during render, not an effect.** A `wasOpen` state is
  compared with `isOpen`; on false → true every local value is set again from the item.
  On mount the `useState` starts hold the item's values. A new `item` while open changes
  nothing. No existing test failed because of this change.
- **The consume amount keeps its typed text as a draft**, the same rule as `ItemForm`'s
  `numericInputProps`. The value the dialog compares is the number the text means: `'1.0'`
  over a stored `1` is no change, and `''` or `'-'` is `NaN`, which counts as a change and
  keeps Update off. Leaving the field turns a text that is not a number into 0 (the error
  shows), so in a real browser `+` on an emptied field steps from 0. The dialog does not
  promise "steps from the last number".
- **An invalid consume amount blocks Update only when the consume amount CHANGED.** An old
  item stored with consume amount 0 shows the error in the section, but a stock-only Update
  still works (test: `user can save a stock change on an item stored with consume amount
  0`). The plan did not say this; blocking on the error alone would have broken the quick
  edit of every such item.
- **The labels read the local package unit everywhere the dialog showed `item.packageUnit`**:
  Packed, the package-mode Unpacked / Target / Refill unit, and the preview's unit word.
- **Turning Consumable off keeps a snapshot** of unpacked, target and refill and sets them
  with `toNonConsumableQuantities`; turning it on again puts the snapshot back (an edit made
  while it was off is lost then, as decision 4 says).
- **The four pantry view tests now mock `@/hooks/useItems`, not the `@/hooks` barrel.** The
  views save through `useQuickUpdateSave`, which imports `./useItems` directly, so a barrel
  mock did not reach it and 8 tests failed. The assertions did not change.
- **Extra tests beyond the plan's list:** the `1.0` test and the empty / 0 / valid test
  (carry notes), the consume amount 0 control, the role-loading control (no note), the
  stock-only control while the plan is `null`, the `readsFailed` line, and the stepper size
  (`h-7` buttons and input, the same `sizeClasses` as the Packed stepper).

### Q.7 The confirm

- In `QuickUpdateDialog`, Update with a changed setting opens an `AlertDialog` on top:
  - title `pantry.quickUpdate.settings.confirmTitle`;
  - one `AlertDialogDescription` holding `confirmCloud` or `confirmLocal` (by
    `settingsAccess.scope`) and then `ItemSettingsChangeLines`; `ItemSettingsChangeTables` below;
    the plan is taken from `settingsAccess.plan` when the confirm opens and kept;
  - **Cancel** (`AlertDialogCancel`, the only one, so Radix focuses it): closes the confirm,
    every value kept, nothing written;
  - **Apply**: a plain `Button` (not `AlertDialogAction`, which closes on click); it calls
    `onSubmit(stock, { updates, plan })`, shows a spinner, and Cancel and Escape are off while it
    runs. On success the parent closes both dialogs (today's `onClose` path). On failure the
    confirm closes and the quick edit dialog shows `common.saveFailed` with every value kept.
- Tests, new describe `QuickUpdateDialog — confirm`:
  - `user sees no confirm when only the stock changed`
  - `user sees the confirm, with the household wording, when a setting changed`
  - `user sees the local wording in local mode`
  - `user can cancel the confirm, keep every value and write nothing`
  - `user can apply, and the settings and the stock are handed over together`
  - `user sees the recipes the item leaves and each location's numbers in the confirm`
  - `user sees a failed save message in the dialog, with every value kept, and can try again`
  - `a member never sees the confirm` (no setting can change)
- Story `ConfirmOpen` and `ConfirmWithRecipes` (a `play` that opens the section, changes a
  setting and presses Update); the smoke test asserts the confirm title and, for the second, a
  recipe line.
- Mutations: (1) skip the confirm (call `onSubmit` from Update): the confirm tests go red;
  (2) use `AlertDialogAction` for Apply: the failure test goes red (the confirm closes before
  the write ends, so no spinner while it runs); (3) show the cloud text in local mode: the local
  wording test goes red.
- Commit: `feat(pantry): confirm a stock settings change for all locations`.

**As built (Q.7):**

- **The plan is built from `planSettings`, not `localSettings`**, when Update is pressed
  (the fix of `4e81b260`). The confirm keeps the stock values, the changed settings, the plan,
  the stored consume amount and the unit for the conversion line in one state object
  (`PendingConfirm`), so a refetch cannot change what the person reads or what is written.
- **Update is the only guard against a setting that cannot be saved.** `handleSubmit` also
  returns early on `settingsBlocked`, but that check is a negative control: removing it
  leaves every test green, because Update is already disabled then. Apply is reachable only
  through Update.
- **The confirm closes after every save**, success or failure. After a failure the quick
  edit dialog shows `common.saveFailed` with every value kept; the next Update builds a NEW
  plan (test: the plan function is called twice).
- **The `mt-2` gap:** the confirm sentence is a `block` span, and `ItemSettingsChangeLines`
  sits in a `mt-2 block` span, rendered only when `planRewritesMore(plan)`.
  `ItemSettingsChangeLines` itself did not change.
- **`switchedToUnitOf({ targetUnit, measurementUnit, packageUnit })`** in
  `lib/itemSettingsChange.ts`. The Info tab and the confirm both use it. A package item with
  an empty package unit reads "pack" (`DEFAULT_PACKAGE_UNIT`). The dialog passes the item's
  stored `targetUnit` and `measurementUnit` and its LOCAL package unit.
- **`Cancel` is the only `AlertDialogCancel`**, so Radix focuses it when the confirm opens.
  While the save runs it is disabled, and Escape is stopped in `onEscapeKeyDown`.
- **The confirm tests assert table ROWS**: each location's cells (`my Garage`,
  `0.5 → 0`, `3.5 → 4`, `0.5 → 1`) and the recipe row (`soup`, `3`, `3.3`), built by the real
  `planItemSettingsChange`. The `ConfirmWithRecipes` smoke test reads one location row too.
- **Four Q.6 tests now press Apply** after Update (`applyConfirm`): only the changed setting,
  Consumable on again, the 0.1 step, and the float-noise plan. Their assertions did not change.
- **Mutation (2) of this task named the wrong test.** With `AlertDialogAction` for Apply the
  failure test stays green (the confirm closes on failure anyway). The test that goes red is
  `user sees Apply spin, with Cancel and Escape off, while the save runs`.

### Q.8 The pantry, end to end in tests

- Local, `components/pantry/quickEditSettings.test.tsx` through the real route tree and Dexie:
  - `user can change the package unit from the pantry and see it on the card`
  - `user can turn Consumable off from the pantry, and another location's stock is rounded up too`
  - the same two through one group detail view (`ShelfDetailView`), so a caller that forgot the
    hook would fail
- Cloud, `components/pantry/quickEditSettings.cloud.test.tsx` (stub like
  `quickUpdateActive.cloud.test.tsx`):
  - `user sends updateItem with the package unit and upsertItemStock with the numbers`
  - `user sends applyUnitSwitch then upsertItemStock when Consumable goes off`
  - `a household member who participates here sees the settings read only`
- Mutation: revert one view to the old inline save (no `settings`): its test goes red.
- Commit: `test(pantry): cover the quick edit settings through the pantry`.

**As built (Q.8):**

- **The local file covers all four views**, not only the list and `ShelfDetailView`: a
  package unit change from each of `PantryListView`, `ShelfDetailView`, `VendorDetailView`
  and `RecipeDetailView`, and Consumable off from the list and a shelf. Dropping `settings`
  from `save(updates, settings)` in any one view turns that view's test red (the Q.6 review
  asked for all four).
- **The Info tab's "Now tracking in {unit}." line has a route test** in `$id.test.tsx`
  (from the Q.7 review: replacing the text with `'ZZZ' + …` left every `routes/items/$id*`
  test green before).
- **Before Q.8, a fix (`a25efaa8`)**: focus goes back to Update when the confirm closes with
  Cancel or Escape. The confirm has no Radix trigger, so the focus went to the page body.
- **Trap: the card check reads the card link, not page text.** The dialog shows the same
  "2 / 6 jar" text. And a plain `queryByRole('dialog')` misses the quick edit dialog while
  the confirm marks it `aria-hidden`.

### Q.9 E2E, local and cloud, with axe scans

- `e2e/pages/PantryPage.ts`: `openQuickUpdateSettings()`, `getQuickUpdatePackageUnitInput()`,
  `getQuickUpdateConsumableSwitch()`, `getQuickUpdateConsumeAmountInput()`,
  `getSettingsConfirmDialog()`, `applySettingsChange()`. Each method cites its label and source
  file, like the others.
- New `e2e/tests/quick-edit-stock-settings.spec.ts`, **both projects**; add
  `'**/quick-edit-stock-settings.spec.ts'` to `CLOUD_SPECS` in `e2e/playwright.config.ts`. Not
  in `e2e/neonSpecs.ts`: one write at a time, no lock race (the same reason as
  `item-stock-active.spec.ts`). Fixture through `helpers/fixture.ts` (`seedLocalFixture` /
  `seedCloudFixture`), two locations, cleanup in `beforeEach` (`e2e/CLAUDE.md`).
  1. `user can change the package unit in the quick edit dialog and see it on the Info tab`:
     change the unit AND the packed amount, Update, Apply; reload; the item Info tab shows the
     new unit (`#packageUnit`), and `readStockAt` shows the new packed amount. Assert the confirm
     was visible first (the mechanism, not only the end state).
  2. `user can cancel the confirm and nothing is written`: read the stored unit back after Cancel.
     Assert a present thing first (the dialog still shows the typed unit), then the absence.
  3. `user can turn Consumable off and the other location is rounded up too`: a fractional
     target at the OTHER location; after Apply, `readStockAt` at that location shows the whole
     number. In cloud this is the first real-SQL run of `applyUnitSwitch` from the pantry.
  4. cloud only: `a household member sees the stock settings read only`, with
     `addHouseholdMember` BEFORE the member's context opens a page (`e2e/CLAUDE.md`, the 409
     order) and `newUserContext`.
  5. `the quick edit dialog with the settings open passes axe, light and dark`
     (`checkDialogA11y`), at desktop and at 390×844.
  6. `the settings confirm passes axe, light and dark`.
  7. `user can step the consume amount by 0.1 on the Info tab and in the quick edit dialog`
     (owner decision P2): seed the item with a consume amount of `0.2`; on the Info tab press `+`
     once, Save, reload, `#consumeAmount` reads `0.3` (without the rounding it would read
     `0.30000000000000004`); then in the quick edit dialog press `−` once, Update, Apply,
     reload, the Info tab reads `0.2`. Both projects. A value read back after a reload, so the
     stored value has no float noise. Then the same on an item tracked in ml with 500 per
     bottle: one `+` on the Info tab moves `100` to `150` (owner decision P3).
  8. cloud only, `user cannot turn Consumable off for an item tracked in grams here`: the switch
     is disabled and the Info tab line shows (owner decision P1). A cheap check that the lock
     reaches the real page.
- Run while working: `pnpm test:e2e --project=local e2e/tests/quick-edit-stock-settings.spec.ts`
  and the same with `--project=cloud` (one project at a time). Check the selection with
  `--list`. Never `--grep`.
- Mutations (each must go red, in the project named): (1) the hook writes nothing for the
  settings: test 1 red in both; (2) leave the other locations out of `stockConversions`: test 3
  red in both; (3) `canEdit: true` always: test 4 red in cloud; (4) plain `value + delta` in
  `stepConsumeAmount`: test 7 red in both (`0.30000000000000004` is stored and shown).
- Commit: `test(e2e): cover stock settings in the quick edit dialog`.

**As built (Q.9):**

- **11 tests, not 8**: the axe scans are 4 tests (the dialog and the confirm, light and
  dark; the dialog scan also runs at 390×844), and one more test types a consume amount and
  presses `+` while the field has focus, in a real browser (`0.25` → `0.35`; an emptied
  field → `0.1`, because the field settles to 0 on blur first). It also checks that the
  input lines up with its two buttons (the Q.4 review's `size="sm"` question).
- Mutations run, each red: the hook writes nothing for the settings (tests 1, 3 and 5, both
  projects); the other locations out of `stockConversions` (test 3, both); `canEdit: true`
  always (test 4, cloud); plain `value + delta` (test 5, both, `0.30000000000000004`); an
  emptied field stepping from the last number (test 6, local, `0.45` instead of `0.1`); an
  input height that does not match the buttons (test 6, local, 2 px off). The table is in
  `e2e/CLAUDE.md`.

### Q.10 Docs and the whole E2E gate

- `apps/web/src/components/CLAUDE.md`: the `QuickUpdateDialog` paragraph (the section, the
  required `settingsAccess`, seeding only on open, the confirm, decisions 3, 4 and 6), new
  entries for `StockSettingsFields` and `ItemSettingsChangeSummary`, and `ItemForm`'s use of
  the first.
- `apps/web/src/hooks/CLAUDE.md`: `useQuickUpdateSave`.
- `apps/web/src/components/CLAUDE.md` also: `QuantityStepper`'s new `min` prop, and the Info
  tab's Amount per Consume stepper (the step from `consumeAmountStep`, owner decision P3;
  `stepConsumeAmount`; `−` disabled, never clamped, near the minimum; the button names that must
  not match `/amount per consume/i`).
- `apps/web/src/routes/items/CLAUDE.md` also: *Stock Settings* on the Info tab now has the
  stepper; the `calcNewDefault` rounding.
- `apps/web/src/routes/items/CLAUDE.md`: the Info tab's dialog now reads
  `lib/itemSettingsChange.ts` and `ItemSettingsChangeSummary`; the quick edit dialog is a second
  door onto the three settings.
- `apps/web/src/routes/CLAUDE.md`: *Read-only views by role*, a row for the quick edit settings.
- `apps/web/src/i18n/CLAUDE.md`: the `pantry.quickUpdate.settings.*` keys, TW values marked as
  drafts.
- `e2e/CLAUDE.md`: the new spec, its tests and the mutation table.
- Root `CLAUDE.md`: only counts you re-measured (the cloud spec count).
- `docs/INDEX.md`: the `quick-edit-stock-settings` row to ✅ with the PR number. (It is added
  as 🔲 Pending in the commit of this plan.)
- The design doc: an *As built* section for every place this plan or the work changed it.
- Run the whole gate once, alone on the machine: `pnpm test:e2e:all`. Copy
  `e2e-results/test-results-*/` aside before any re-run. Every row must be green before the push.
- Commit: `docs(pantry): document stock settings in the quick edit dialog`.

**As built (Q.10):**

- **Rebased onto `develop` at `fb1f6859`** (catalog names PR 3 #464, the PR format #465, the
  settings link and Back plan #466). Two conflicts, both kept both sides: the `appLoad`
  import in `routes/items/$id.test.tsx` (develop's `APP_LOAD_WAIT` and this branch's
  `APP_TEST_TIMEOUT`), and the `CLOUD_SPECS` list (both new spec files). Commit ids in this
  plan were updated to the rebased ones.
- **Owner answer on wording:** the EN `confirmCloud` and `confirmLocal` say "Amount per
  Consume" (the field label) instead of "consume amount"; TW unchanged. The E2E
  `confirmText()` now checks the whole sentence in both modes.
- The cloud list is **48 of 52** spec files (47 of 51 was expected; the settings link spec
  arrived from `develop` in between).
- **`pnpm test:e2e:all` (2026-11-30, started at load average 96):** `local` 236 passed, 2
  failed, 16 skipped (9m51s); `cloud` 274 passed, 1 failed, 9 skipped (8m20s); `cloud-neon`
  41 passed (12m29s); `pwa` 79 passed (2m50s).
  - `local`: both light and dark scans of the quick edit dialog with the section open
    (`quick-edit-stock-settings.spec.ts`, the desktop scan) failed with
    `target-size: button[aria-label="Decrease consume amount"]`. An assertion, not a timeout.
    Alone at load 13: 9 passed, 2 skipped. The two tests with `--repeat-each=5` at load 7:
    10 passed. The same two scans passed in `cloud` in the same gate. Not reproduced with CPU
    throttling (rate 20) or with CSS animations slowed to 5 %.
  - **Cause found and fixed after the gate (test timing, not a component defect).** The scan
    ran while the section's open animation (`animate-accordion-down`, 0.2 s, with
    `overflow-hidden`) still clipped the last row. Proved by freezing the animation with
    `getAnimations()` and scanning at fixed points: at 116 ms and 120 ms axe reports exactly
    `target-size: button[aria-label="Decrease consume amount"]`; at 0–112 ms the row is fully
    hidden and at 122–199 ms fully shown, and both pass. At 118 ms only the top 5 px of the
    stepper shows. Only Decrease fails because the input (x 427–853) is painted over its right
    edge (x 400–428); Increase is painted over the input. The window is about 2.5 % of the
    animation, which is why a slowed animation rarely hit it. At rest the buttons are 28×28
    (27 px unobscured) and pass, at 1280 px and at 390 px. The likely reason it shows only
    under load: the page's animation clock moves once per frame, and frames come late.
  - Fix: `PantryPage.openQuickUpdateSettings` waits until every finite animation in the dialog
    has finished (`getAnimations({ subtree: true })` + `finished`), not for a fixed time
    (`0ebe35fd`).
    Proved with a probe test (not committed) that makes the open animation 3 s long: with the
    fix it waited 3035 ms and the section was at its full 244 px; with the old page object it
    waited 38 ms, the section was 0 px high and still animating, and the test went red
    (`Expected: 0, Received: 1` running animations).
  - After the fix, `--repeat-each=10` of the whole spec: `local` 90 passed, 20 skipped (cloud
    only), 0 failed, started at load average 70; `cloud` 110 passed, 0 failed (started at load average 10, 27 at the end).
  - `cloud`: `item-list-state-restore.spec.ts`, the scroll test with the filter panel open
    (`Expected: >= 2692, Received: 481`). Not touched by this branch. Alone: 4 passed. Not
    recorded as a known flaky test in `e2e/CLAUDE.md` or `docs/`. It waits a fixed 400 ms
    (`page.waitForTimeout(400)`) for the scroll restore before it reads `scrollTop`, so a slow
    machine may read it too early. A guess, not proven; not fixed here.

## Known gaps

- **Not one transaction in the unit switch case.** `applyUnitSwitch` and then the stock write.
  Safe to repeat (decision 6), but a person who closes the dialog after a failed second write
  keeps the new settings without their stock edit.
- **A member who is a household manager and a location viewer elsewhere** gets `FORBIDDEN` on
  Apply when Consumable goes off: `applyUnitSwitch` asks `participant` on every location the
  item is stocked in. The same gap as the Info tab (`routes/items/CLAUDE.md`, *What a location
  viewer sees*). The dialog shows `common.saveFailed`, which does not say why.
- **One more request per dialog open in cloud** (`ItemStocksForItem`).
- **Catalog names PR 3**: the dialog's unit labels read `item.packageUnit`. If PR 3 moves the
  display to `packageUnitNames`, the dialog must follow in that PR or after it.
- **The steps keep the stored consume amount until Save** (design: "Consume amount: no other
  field changes"). The Info tab with both sections would use the new one at once.
- **A typed consume amount that is not a multiple of the step stays off the grid.** 30 g with
  a step of 50 goes to 80, not 50. That is on purpose (a press never rounds a typed value), but
  a person may expect round numbers.
- **`−` is off below one step plus 0.01** (for example under 50.01 with a step of 50). The
  person types a smaller value. Decision 1c.
- **The `calcNewDefault` noise fix changes stored recipe amounts** on the next consume amount
  change (`2.2000000000000002` becomes `2.2`). Old rows that already hold noise stay until then.
- **Live update while the confirm is open** is not shown: the plan is kept from the moment the
  confirm opened, on purpose. **The Info tab does the same** (`PendingSave`): its converted
  amounts dialog shows the plan from the moment Save was pressed.
- **Apply reads two things LIVE, not from the frozen plan** (Q.7 review). `save` checks
  `canEditCatalog` when Apply runs: if the person's role drops to `member` while the confirm
  is open, the settings are dropped and only the stock is saved, and the dialog closes as a
  success. And `recipeUpdatesFor` rewrites the recipe rows read when Apply runs, with the
  frozen plan's adjustments: a recipe changed in another tab meanwhile is written from its
  new row, but an item ADDED to a recipe meanwhile is not in the plan.
- **The quick edit dialog's own close sends the focus to the page body.** It has no Radix
  trigger (the card's calculator button opens it through state), the same as before this
  work. The confirm's close was fixed (`a25efaa8`); the dialog's own close was not.
- **`item-list-state-restore.spec.ts` (not this branch) failed once in the Q.10 gate** in
  `cloud`. It waits a fixed 400 ms for the scroll restore. Not fixed here.
- **The EN confirm text mixes casing**: "Consumable, package unit and Amount per Consume".
  The owner asked to change only "consume amount"; "package unit" stays lower case.

## What the design got wrong or left unclear

1. **"Consume amount (`QuantityStepper`)" and "same labels, hints and validation as the Info
   tab".** The first version of this plan said these could not both hold. **Superseded by owner
   decision P2:** both surfaces get a stepper with a typed number (decision 1b), with the step
   of owner decision P3 (decision 1c).
2. **"A failed write: the dialogs stay open".** After a failed SECOND write the settings are
   already saved, so a confirm that stays open would ask about a change that is no longer
   pending. The plan closes the confirm and shows today's message in the quick edit dialog,
   with every value kept (decision 6).
3. **"Consume amount: no other field changes"** leaves the steppers on the stored step until
   Save. The plan follows the design; listed in *Known gaps*.
4. **"Write the item settings (`updateItem` with only the changed fields), then the stock"** is
   not enough. On the Info tab, Consumable off rounds up every location's stock and removes the
   item from its recipes with a warning, and a new consume amount moves recipe amounts. A bare
   `updateItem` would skip the stock rounding at the other locations and every recipe warning,
   so the two surfaces would disagree. The plan uses the Info tab's own rule and write
   (decisions 5 and 6).
5. **Consumable off on a measurement item** also turns "Track in measurement" off on the Info
   tab. The design did not cover it. **Owner decision P1:** blocked in the dialog (decision 3).
6. **"A folded section below Expires on, above Cancel and Save".** "Expires on" is the third
   row, above the progress bar, Active here, Target and Refill. The plan reads the design's
   *What the user gets* ("at the bottom of the quick edit dialog") and puts the section after
   Refill (decision 8).
7. **The design did not say what happens while the recipes or stock rows load.** The plan keeps
   Update off for a settings change until both are read, the Info tab's 2026-11-26 rule
   (decision 5).

The design, the brainstorming log and this plan were corrected for items 1, 2, 5, 6 and 7 on
2026-11-30 (owner decisions P1, P2 and P3).

## Owner questions

P1, P2 and P3 are answered (top of this file).

None. The step question was answered as P3 (decision 1c).
