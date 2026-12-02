# Brainstorming: a Consumable rule on filter shelves

Date: 2026-12-01. Owner and main session. Branch `feature/shelf-filter-consumable`, from
`origin/develop` at `1967380b`.

Design: `2026-12-01-shelf-filter-consumable-design.md`. Plan:
`2026-12-01-shelf-filter-consumable-plan.md`.

## The request (owner)

A filter shelf can filter by tags, vendors and recipes. The owner wants it to filter by
**Consumable** too, so a shelf can hold, for example, only the cups and plates (not
consumable) or only the food (consumable).

## What the code does today (checked)

| Part | Today |
|---|---|
| Shelf rule | `FilterConfig` (`packages/types/src/index.ts:324`): `tagIds`, `vendorIds`, `recipeIds`. Stored as a JSON column in cloud (`Shelf.filterConfig Json?`, `apps/server/prisma/schema.prisma:291`) and inside the Dexie row in local |
| Matching | web only: `matchesFilterConfig` (`apps/web/src/lib/shelfUtils.ts:14`) |
| Item flag | `Item.consumable?: boolean`, read through `isConsumable` (`packages/types/src/index.ts:65-80`) |
| Item list filter | `ConsumableFilter` = `'all' \| 'consumable' \| 'notConsumable'`, URL `f_consumable=yes\|no` (`lib/filterUtils.ts:95-110`) |
| Recipes | only consumable items can be in a recipe. The server refuses a new link with `NOT_CONSUMABLE` (`apps/server/src/lib/consumable.ts`); turning an item non-consumable deletes its recipe links (`updateItem`, `item.resolver.ts:358-359`; local `updateItem`, `db/operations.ts:532`) |
| Add to shelf | `ShelfFilterPicksDialog` asks one question per unmet axis; the write is one transaction (`applyShelfFilterPicksBatch`, `db/operations.ts:702`; `applyShelfFilterPicks`, `shelf.resolver.ts:154`) |

## Decisions

### Q1. What values does the rule take?

**Answer (owner, 2026-12-01):** an optional `consumable` rule with the values
`consumable` and `notConsumable`. No value means "Any". These are the same three states as
the item list's Consumable filter (`f_consumable=yes|no`). A shelf whose ONLY rule is
Consumable is a valid filter shelf.

**Why:** one set of words and values for "consumable" across the app. The item list
filter already uses `'consumable' | 'notConsumable'`, so the shelf rule can reuse the type.

### Q2. What happens when a searched item has the other value?

**Answer (owner, 2026-12-01):**

- In the "Add to shelf" dialog (`ShelfFilterPicksDialog`), the item gets a **Consumable**
  row: "Mark as consumable" or "Mark as not consumable", already picked.
- Turning an item non-consumable removes it from its recipes. The row says how many.
- A new item created from that search gets the shelf's value directly.
- The flag change and the other picks are saved in ONE write: local
  `applyShelfFilterPicksBatch`, cloud `applyShelfFilterPicks` with a new optional
  `consumable` input. The cloud write deletes the recipe links with the same rule as
  `updateItem`, inside its transaction.

**Why:** the dialog already exists to confirm what will be written to the item. A change
that also removes recipe links must be seen before it happens, the same as on the item
page ("Mark as not consumable?", "It will be removed from N recipes").

### Q3. What about "Not consumable" plus a recipe rule?

"Not consumable" and a recipe rule can never both match: a recipe holds consumable items
only (`NOT_CONSUMABLE`).

**Answer (owner, 2026-12-01):** the settings page blocks it.

- While "Not consumable" is chosen, the Recipes section is disabled, with the note
  "Recipes hold consumable items only".
- Choosing "Not consumable" while recipes are selected asks first, then clears the
  recipes.
- The same in `AddShelfDialog`.

**Why:** a shelf that can never hold an item is a mistake the person cannot see. Asking
first keeps the person in control of the recipe filters they set.

### Q4. Technical shape (proposed by the main session, approved by the owner)

- Server GraphQL: an optional field on `FilterConfig` and `FilterConfigInput`, as a
  nullable enum `ConsumableRule { consumable notConsumable }`; an optional
  `consumable: Boolean` on `ApplyShelfFilterPicksInput`.
- No Prisma migration: `filterConfig` is a JSON column.
- The web selects a new field, so it ships in TWO releases: PR A server first (wait for
  Railway), then PR B web.
- Matching stays web-only.
- Backups keep the field.
- Every place that copies `filterConfig` key by key must keep the new key, with a test that
  fails if it is dropped.

## Points the design added while checking the code

These were not asked. The design records each as a decision (C-numbers), and the plan's
owner questions list the ones that need an answer.

| Point | What was found | Design decision |
|---|---|---|
| A measurement item | the item page turns "Track in measurement" off when Consumable goes off, and the quick edit dialog blocks it for a measurement item (`pantry.quickUpdate.settings.consumableOnInfoTab`). A flag-only write would leave a non-consumable item tracked in grams | C11: the search row shows that same note instead of **Add to shelf** |
| Opened stock | the item page and the quick edit dialog also drop opened stock and round target and refill up at every location when Consumable goes off (`lib/itemSettingsChange.ts`). The first design made the picks write flag-only | first C12: flag only. Replaced by the owner's answer Q5 below: full conversion |
| An old web bundle | an old bundle's `updateShelf` sends `filterConfig` without the new key, which would erase the rule | C6: the server keeps the stored rule when the key is absent |
| The shelf page's own Consumable filter | the brief said it "keeps narrowing further". On a real shelf the filter row is hidden (`hideFiltersToggle={!isUnsorted}`, `ShelfDetailView.tsx:485`); only the Unsorted shelf shows it | no change; the design says so |
| Create from search | on a filter shelf today, a created item gets NO tags, vendor or recipe from the rule (`handleCreateFromSearch`, `ShelfDetailView.tsx`). Only the Consumable value is new | C14; a known gap |

## Second round: the four open questions (owner, 2026-12-01)

The first design ended with four owner questions. The owner answered them the same day.

### Q5. Opened stock when an item is marked not consumable from a shelf

**Options offered:** A, change the flag only (the read side already shows whole packed
pieces); B, do the same stock changes as the item page and the quick edit dialog.

**Answer (owner): B, full conversion.** The same stock changes as the item page and the
quick edit dialog: opened stock goes to 0 and the target and refill are rounded up to whole
packs at every location, plus whatever else they do. The picks dialog shows the same kind of
summary (each location `before → after`) before saving. Reuse the existing conversion code;
keep it one write if possible, and say so plainly if it cannot be.

**Why (owner):** one item, one rule. An item made non-consumable from a shelf must end in the
same state as one made non-consumable on the item page.

**How the design does it** (decisions C12, C24 to C28):

| Choice | Picked | Rejected, and why |
|---|---|---|
| Where the write happens | extend `applyShelfFilterPicks` with an optional `stockConversions` (the input type `applyUnitSwitch` takes), and `applyShelfFilterPicksBatch` with the same, so it stays ONE transaction in both modes | (a) call `applyUnitSwitch`, then `applyShelfFilterPicks`: two transactions. If the second failed, the item would be non-consumable with converted stock but without the shelf's tags or vendor, so not on the shelf, and a retry would try the conversion again. (b) add the tag, vendor and recipe picks to `applyUnitSwitch`: it would mix the shelf write into the unit switch, and the shelf's recipe rule (refuse a non-consumable item) would have to move with it |
| The conversion code | move the location checks and the `writeStock` loop out of `applyUnitSwitch` into `lib/stockConversions.ts`; both resolvers call them. Local: the same with the `upsertItemStock` loop of `applyUnitSwitchBatch` | a second copy in `shelf.resolver.ts`, which could drift from the first |
| Who computes the numbers | the web, with `planItemSettingsChange`, as the Info tab and the quick edit dialog do; the server writes finished rows | the server computes them: a second copy of `toNonConsumableQuantities` on the server |
| Where the summary shows | inside the picks dialog, under the Consumable row, with `ItemSettingsChangeLines` and `ItemSettingsChangeTables` | a second confirm on top of the picks dialog: the picks dialog already is the confirm step, so it would ask twice |

Result: one write in both modes. No gap about a failed second write.

### Q6. A consumable item tracked in a measurement unit

**Answer (owner):** recommended option A. The search row shows "This item is tracked in a
measurement unit. To make it not consumable, use the item's Info tab." in place of **Add to
shelf**. (C11.) So a shelf write never changes the unit.

### Q7. The Consumable row in the picks dialog

**Answer (owner):** recommended option A. A one-option radio, already picked; it cannot be
turned off. (C13.)

### Q8. Wording

**Answer (owner):** recommended option A. Reuse the item filter's labels: "All",
"Consumable", "Not consumable". (C17, C20.)

## Third round (owner, 2026-12-01)

### Q9. Can the person change the new numbers?

**Answer (owner):** yes. In the "Mark as not consumable" summary, the new **Target** and
**Refill** of each location are number fields, filled with the suggested values. Opened stays
fixed at 0. Whole numbers, 0 or more; an error turns Add off. The quick edit confirm
"Change settings for all locations?" gets the SAME editable table, so the app has one
behaviour everywhere. The quick edit change is its own small web-only PR.

**Why (owner):** the rounded-up number is only a suggestion. The person knows how many
pieces they want at each location.

**How the design does it** (decisions C29 to C32; the plan's PR E):

| Choice | Picked | Rejected, and why |
|---|---|---|
| Where the editable table is built | once, in PR E, as a part of `ItemSettingsChangeSummary`; PR B reuses it | built in PR B and copied into quick edit later: two copies, and quick edit would wait for the shelf feature |
| PR order | PR E before PR B. PR E needs no server change, so it can be built while PR A waits for its release | PR E after PR B: PR B would build the component inside the shelf code, and PR E would move it |
| Which rows are editable | the Target and Refill cells of a location row in a change that makes the item NOT consumable. Everything else stays text: Opened (always 0), the recipe amount table, the lines above the tables, and the rows of a plain unit switch on the Info tab (measurement ↔ package with Consumable unchanged) | editable unit-switch rows: the owner asked about the non-consumable change only, and a unit switch may give decimals in a measurement unit, which needs another rule |
| Which surfaces | the shelf picks dialog (PR B), the quick edit confirm and the Info tab's "Mark as not consumable?" dialog (PR E). The Info tab uses the same component and the same plan, so leaving it out would break "one behaviour everywhere" | quick edit only |
| Server | PR A checks every stock conversion it writes: each number finite and 0 or more; when the write leaves the item not consumable, Opened 0 and Target and Refill whole numbers (`BAD_USER_INPUT`). The check sits in the shared `lib/stockConversions.ts`, so `applyUnitSwitch` gets it too | no server check: a value typed by a person now reaches the server, and today neither `applyUnitSwitch` nor `upsertItemStock` checks any number |

### Q10. The loading text

**Answer (owner):** EN "Loading data…", TW 「正在讀取資料…」. The key is renamed from
`loadingChanges` to `loadingData`.

### Q11. A location the person can only view

**Answer (owner):** a manager who is only a `viewer` (or has no write role) at a location
where the item is stocked sees that location's row read-only, with the note
`common.locationViewOnly` ("You can view this location, but not change it."), and Add is off
BEFORE any save. Not the server's `FORBIDDEN` after Add. Use the web's location roles
(`Location.myRole`, `usePermissions().canEditLocation`). The same rule in quick edit's confirm
if it has the same gap. The server refusal stays as the guard.

**Checked:** quick edit has the same gap. `useQuickUpdateSave` builds the plan from
`useItemStocks(itemId)`, which lists the item's rows at every location the person has ANY
role on (`itemStocksForItem` uses `locationIdsWithRole(ctx, 'viewer', …)`), and
`applyUnitSwitch` refuses the whole write when one named location is below `participant`.
The Info tab's dialog has it too. PR E fixes both; PR B uses the same rule.

**Related work (planned, not part of this plan):** a "Permissions and read-only" pattern page
in the design guide (`apps/design`), a separate docs PR by another agent.

## Fourth round (owner, 2026-12-02)

### Q12. Is the item Info tab's "Mark as not consumable?" dialog part of PR E?

**Answer (owner): yes.** The editable Target and Refill fields and the view-only rule apply
there too, so the shelf dialog, the quick edit confirm and the Info tab behave the same.

**Why (owner):** one behaviour in all three places.
