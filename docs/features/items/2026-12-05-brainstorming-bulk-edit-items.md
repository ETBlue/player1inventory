# Brainstorming: bulk edit items

Date: 2026-12-04 and 2026-12-05. Design:
[`2026-12-05-bulk-edit-items-design.md`](2026-12-05-bulk-edit-items-design.md).

## The starting point

Owner: "user wants to edit multiple items. for example, set a bunch of items as
non-consumable at once".

Today a person changes one item at a time: the item page (Info and Stock tabs) or the
pantry's quick edit dialog (`QuickUpdateDialog`). Quick edit already holds most of the
fields this feature needs (design
[`2026-12-04-quick-edit-settings-ux-design.md`](2026-12-04-quick-edit-settings-ux-design.md)).
The shelf "Mark as not consumable" picks dialog changes one item per press
(`docs/features/shelf/2026-12-01-shelf-filter-consumable-design.md`).

## Questions and answers

| # | Question | Owner's answer |
|---|---|---|
| Q1 | Where does the person pick the items? | The Pantry list, in a **Select** mode. Added later: also the pantry group detail views, Pantry › shelf / vendor / recipe (`ShelfDetailView`, `VendorDetailView`, `RecipeDetailView`). In those views the item list toolbar (`ItemListToolbar`) moves to a NEW SECOND ROW, and the Select button goes in that row. The settings button stays in the first row |
| Q2 | Which fields can be changed? | Consumable, Active here, expiration mode, package unit, amount per consume, target, refill. NOT tags, vendors or recipes: the Settings pages can already change those for many items. NOT names, measurement unit or amount per package |
| Q3 | Target, refill and amount per consume are numbers in the item's tracked unit. What if the picked items use different units? | They can be changed only when every picked item tracks in the SAME unit. Otherwise the field is off, with a note that says why |
| Q4 | What does a field show when the picked items hold different values? | "Change only what I touch": the field shows **Mixed** and is left alone unless the person changes it. Update saves only the changed fields, to every picked item |
| Q5 | How is it saved? | ONE HTTP request to a NEW server mutation, `bulkUpdateItems`. It writes every picked item in ONE database transaction (all or nothing), with one role check and one live update publish. It needs a server change, so TWO releases: the server first, then the web (root `CLAUDE.md`, *When the web needs a server change first*). Local mode: one Dexie transaction, the same all-or-nothing rule |

## Defaults the main session proposed (the owner did not object)

| # | Default |
|---|---|
| D1 | In Select mode each card shows a checkbox. A tap selects the card; it does not open the item |
| D2 | Search and filters still work in Select mode |
| D3 | A **Select all shown** button |
| D4 | A bottom bar: "N selected", **Edit** and **Cancel** |
| D5 | Only a person who may edit the catalog AND this location may use it (`usePermissions`) |
| D6 | The dialog reuses quick edit's sections and controls |
| D7 | Consumable OFF uses quick edit's "converted amounts" step (#489) for items tracked in g or ml, and lists each item, old → new |
| D8 | Before saving, a confirm lists the changed fields, grouped by section like quick edit's confirm, with "This changes N items in all locations" |
| D9 | The package unit sets only the unit's name, with no conversion of amounts |
| D10 | After Update, Select mode ends |

## What reading the code changed

Found while writing the design, from the code on `develop` at `995d7d5e`:

| The brief said | What the code shows | What the design does |
|---|---|---|
| Target and refill are household-wide | They are `ItemStock` columns, one value per location (`apps/server/src/schema/itemStock.graphql`; quick edit writes them through `upsertItemStock` for the active location) | Target, Refill and Active here are an "At {location}" group: they change the ACTIVE location only. The confirm says so. Only the item settings change every location |
| Stock Settings holds target, refill, Active here; Advanced holds Consumable, consume amount, package unit, expiration | Quick edit's groups (`SETTINGS_GROUPS` in `lib/itemSettingsChange.ts`): **Stock Settings** = Consumable, Package Unit, Amount per Consume; **Advanced Stock Settings** = Track in measurement, Measurement Unit, Amount per Package, the expiration fields | The design keeps quick edit's groups, plus the "At {location}" group for the three per-location fields |
| The package unit sets only the name, no conversion | True: the package unit is a name only. No amount depends on it. But it is a name MAP in two languages (`packageUnitNames`, written through `unitNamesForWrite` in `apps/server/src/lib/catalogNames.ts`) | The field is a `LocalizedNameField` (app language plus the "Other languages" fold), and Update sends the WHOLE map to every item, as quick edit does (`settingsToItemUpdates`). See open question O1 |
| Consumable OFF converts only g / ml items | `planItemSettingsChange` gives conversion rows for ANY item that goes non-consumable and holds opened stock or a fractional target or refill, also an item tracked in packages | The convert step lists every item × location row the plan gives, not only g / ml items |
| A changed amount per consume is one field write | A changed consume amount also re-snaps each recipe's `defaultAmount` for that item (`calcNewDefault` in `planItemSettingsChange`) | The bulk mutation takes recipe updates, like `applyUnitSwitch` |
| Consumable OFF is one flag | On an item tracked in a measurement unit, it also sets `targetUnit: 'package'` and divides the consume amount (quick edit decision Q3). That differs per item | The mutation takes a small per-item list for exactly this case |
| (not in the brief) | Prisma's interactive transaction times out after 5 seconds by default, and no resolver sets a timeout. A Neon query takes about 52 ms | The mutation uses `updateMany` for writes that are the same for every item, caps the input sizes, and sets an explicit timeout |

## Decisions

The decisions are in the design doc, *Decisions* (B1 to B20) and *Open questions* (O1 to O6). The short version:

- Select mode on four lists; the detail views get a second toolbar row.
- A household member with a location role here may use it for the "At {location}" fields.
- One dialog, quick edit's controls, every field starts as "not changed".
- One mutation, one transaction; the web works out every number, the server checks them.
- Two PRs, two releases: server first.

## Owner answers to the design's open questions (2026-12-05)

| # | Question | Owner's answer | Final decision |
|---|---|---|---|
| — | The "At {location}" group: Target, Refill and Active here change only the current location | Yes | design B8, B15 |
| O2 | "The same unit" for Target, Refill and Amount per Consume: same kind, or also the same name? | **Same kind only.** All in packages (any package name: "bag" and "bottle" count as the same), or all in the same measurement unit (all "g") | design B10; server check 9b refuses other mixes with `UNITS_DIFFER`; one shared function `sameTrackingUnit` in `packages/types` |
| O3 | Picks hidden by a later filter or search | Keep them; the confirm lists every picked item name | design B6, B15 |
| O4 | May a household member with a participant or organizer role here use bulk edit? | **Yes**, with only the "At {location}" group editable | design B3, B21: the member sees Select; the catalog sections are HIDDEN for them (not read-only: in a bulk dialog they would mostly say "Mixed", which tells the member nothing). Server: a call with only `stock` needs household `member` and location `participant`; any catalog field needs `manager` |
| O1 | Package unit: whole map or app-language name only? | Not answered | **Main session default, owner may change:** the whole map |
| O5 | How to prove the rollback | Not answered | **Main session default, owner may change:** unit tests prove the rollback; the cloud spec proves one request writes every item and one refusal writes none |
| O6 | Keep the number lock when Consumable turns ON too? | Not answered | **Main session default, owner may change:** yes, both directions |

The owner chose against the recommendation twice: O2 (the recommendation was "same kind AND
same name") and O4 (the recommendation was "no member access now").

## Rationale

- **Reuse quick edit.** The person already knows its fields, and its rules (the unit switch
  plan, the converted amounts, the confirm groups) are tested. A second copy of those rules
  would drift.
- **One request, one transaction.** N requests that fail halfway leave some items changed
  and some not, with nothing on screen to say which. The owner asked for all or nothing.
- **The web works out the numbers.** `applyUnitSwitch` and `applyShelfFilterPicks` already
  work this way: the web plans, the server checks and writes. The rules live in one place
  (`lib/itemSettingsChange.ts`).
- **Target and refill stay per location.** Writing them at every location would be a new
  meaning for these fields. The owner's words name the Pantry list, which shows one location.
