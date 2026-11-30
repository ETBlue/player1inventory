# Brainstorming: stock settings in the quick edit dialog

Date: 2026-11-30. Owner: ETBlue.

## The request

"I would like to add item stock settings to the quick edit dialog, because it's very
frequently used in reality."

## What was found in the code first

- `QuickUpdateDialog` (`components/item/QuickUpdateDialog`) already edits every
  per-location stock field: packed and opened amounts, target, refill level, "Active here"
  and the expiry date.
- The item Info tab (`ItemForm`, `info` section) has two blocks of settings shared by all
  locations: **Stock Settings** (Consumable, Package unit, Consume amount) and **Advanced
  Stock Settings** (Track in measurement, Measurement unit, Amount per package, Expiration
  mode, Estimated due days, Expiration threshold).
- The shared settings need the household `owner` or `manager` role in cloud; the stock
  amounts need a location role of `participant` or higher.

## Questions and answers

| # | Question | Answer |
|---|---|---|
| 1 | Which settings? | **Stock Settings** only: Consumable, Package unit, Consume amount |
| 2 | Where in the dialog? | **A folded section** at the bottom, closed by default |
| 3 | A participant who is only a household member? | **Read-only fields**; Save writes only what they may change |
| 4 | (Design review) Remember open or closed? | **No. Always closed when the dialog opens**: the next quick edit is usually another item |
| 5 | (Design review) Live effects: Consumable off hides Opened and Expires on; a new package unit changes the Packed label | **Yes** |
| 6 | (Design review) One Save, two writes, only write the settings when they changed | **Yes**, plus: **when the user changed a setting, a dialog first tells them the settings apply to all locations of the household** |
| 7 | (Design review) Roles: read-only for a member; local mode has no roles | **Yes** |
| 8 | (Design review) Everywhere the quick edit dialog opens, local and cloud | **Yes** |
| 9 | (Design review) Tests, stories, E2E round trip, axe scans | **Yes** |
| 10 | (Plan review, P1) Consumable off for an item tracked in a measurement unit, in the dialog? On the Info tab it also turns "Track in measurement" off, which needs a fourth field and a unit conversion | **Block it in the dialog.** The switch is off for such an item, with a line saying to use the Info tab. The write stays three fields |
| 11 | (Plan review, P2) Consume amount: a number field like the Info tab, or a `+` / `−` stepper? | **Both, on BOTH the Info tab and the quick edit dialog, with a step of 0.1** (the step was refined by answer 12) |
| 12 | (Plan review, P3) 0.1 is of little use for an item counted in g or ml (consume amounts like 50 or 100). Which step? | **By the item:** packages 0.1; a measurement unit WITH an amount per package 0.1 × amount per package (500 ml per bottle → 50); a measurement unit with NO amount per package 1. One pure helper for both surfaces, following the form's current values |

## Decision

See `2026-11-30-quick-edit-stock-settings-design.md` beside this log, and its section *Owner
decisions on the plan*.

## Plan review corrections (2026-11-30)

The plan (`2026-11-30-quick-edit-stock-settings-plan.md`) found four places where the design
was wrong or silent. The owner accepted the fixes with answers 10 and 11:

- The section goes after the Refill row, at the bottom of the dialog body, not "below Expires
  on" (that row is above the progress bar).
- Apply uses the Info tab's own rule for what else a settings change rewrites (stock at every
  location, recipes), not a bare `updateItem`.
- A failed write closes the confirm and keeps every value in the quick edit dialog.
- Update waits for the recipes and stock rows before a settings change can be saved.

Answer 11 replaces the plan's first proposal (a number field only). A step of 0.1 breaks no
current rule; the plan rounds each step so no float noise is stored, and rounds the recipe
amounts that follow a new consume amount for the same reason.

Answer 12 made the step depend on the item. Two choices followed from it, recorded in the plan
(decision 1c): the step is cleaned of float noise itself (`0.1 × 3.5` is `0.35000000000000003`
in JavaScript), and near the minimum `−` turns off instead of clamping, so 30 g with a step of
50 stays 30 g and is never turned into 0.01 g by one press.
