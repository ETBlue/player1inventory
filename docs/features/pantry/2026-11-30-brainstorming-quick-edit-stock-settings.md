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

## Decision

See `2026-11-30-quick-edit-stock-settings-design.md` beside this log.
