# Move stock: implementation plan

Status: **M1 built, PR #754 open** (written 2026-12-29). M2 not started.

- Design (approved 2026-12-29): [`2026-12-28-move-stock-design.md`](2026-12-28-move-stock-design.md)
- Brainstorming log: [`2026-12-29-brainstorming-move-stock.md`](2026-12-29-brainstorming-move-stock.md)

Two PRs, two releases (design section 7):

| PR | What | Base | Release |
|---|---|---|---|
| **M1 server** | `moveStock`, the `move` log kind, the purchase date rule that reads it, guards, a cloud E2E spec | `develop` after W2b (#749). Server only, so it runs beside BE-W (web only) | the next release |
| **M2 web** | the dialog, the two buttons, local mode, log texts, design guide | `develop` after BE-W merges | a LATER release, after Railway shows M1 active |

M1 adds only a new mutation, a new input, a new enum and a new result type. No field
changes, so no `CLIENT_API_LEVEL` bump. No migration: `logKey` and `logParams` exist.

---

## Shared rules (packages/types)

The web (M2, local mode and the dialog preview) and the server (M1) use the same pure
functions. They live in `packages/types/src/moveStock.ts`. That package has no test runner,
so M1 tests them in `apps/server/src/lib/moveStock.test.ts` (as `stockStatus.test.ts` does).

| Name | What |
|---|---|
| `MOVE_LOG_KEY = 'move'` | the log kind (design 3.1) |
| `MoveOutLogParams`, `MoveInLogParams` | `{ toLocationId, toLocationName }` and `{ fromLocationId, fromLocationName, purchasedAt }` |
| `MoveDateChoice` | `'EARLIEST' \| 'TARGET' \| 'MOVED'` |
| `purchaseDateOfLog(log)` | design 3.2: a `move` row with `purchasedAt` gives that date; a `move` row without it gives `null`; any other row with `delta > 0` gives `occurredAt`; else `null` |
| `newestPurchaseDate(logs)` | the purchase date of the newest row (by `occurredAt`) whose `purchaseDateOfLog` is not `null`. The one "last purchase" rule for both modes |
| `movedStockDate({ targetHolds, targetDate, movedDate, choice })` | design 2.3: the date the target gets. The target holds 0 → the moved date. Else the choice; `EARLIEST` treats a missing date as later than any date |
| `moveNeedsDateChoice(...)` | true only when the target holds stock and the two dates differ (for the M2 dialog) |

---

## M1: server

Branch `feature/move-stock-server`. One PR into `develop`.

### M1.1 Shared rules

`packages/types/src/moveStock.ts` with the table above, exported from `index.ts`. Tests
first in `apps/server/src/lib/moveStock.test.ts`.

### M1.2 One purchase date read for the server

New `lib/purchaseDates.ts`: `lastPurchaseDatesAt(itemIds, locationIds)`. Two queries sent
together (one round trip):

1. `groupBy` of the newest `occurredAt` per item and location, for rows with `delta > 0`
   that are NOT `move` rows (`OR: [{ logKey: null }, { logKey: { not: 'move' } }]`, so the
   old rows with a NULL key still count);
2. every `move` row with `delta > 0` of those items and locations.

Then `newestPurchaseDate` per item and location decides. Used by:

- `lastPurchaseDates` (until now one `findFirst` per item: N queries, now 2 together);
- `locationWarningsOf` (`lib/locationWarnings.ts`), which had its own `groupBy` with the
  same rule. **The design missed this reader.** Without the change, a "days from purchase"
  item in a bag would get its Expiring warning from the move time, not from the purchase.
- `moveStock` (M1.4).

Tests: a moved row with `purchasedAt` wins over an older checkout; a newer checkout wins
over the move; a `move` row without `purchasedAt` is skipped; an old NULL-key row counts.

### M1.3 One authz helper for two locations

`requireLocationsInOneHousehold(ctx, locationIds, role)` in `lib/authz.ts`:
`requireLocationRole` for each id and one read of the location rows, sent together. A role
refusal wins (`FORBIDDEN`). Two households → `BAD_USER_INPUT`, reason `OTHER_HOUSEHOLD`.
Returns the household id. The comparison of household ids stays inside `authz.ts`.

### M1.4 `moveStock`

Schema as in design section 4 (`apps/server/src/schema/itemStock.graphql`), then
`pnpm codegen`. Codegen also rewrites `apps/web/src/generated/graphql.ts` with the new
types; that generated file is the only web file M1 touches.

Resolver in `resolvers/itemStock.resolver.ts`, body in `lib/moveStock.ts`:

1. Input checks (`BAD_USER_INPUT` + `reason`): amounts finite and `>= 0`
   (`INVALID_AMOUNT`), both 0 (`NOTHING_TO_MOVE`), same place (`SAME_LOCATION`), new
   target or refill below 0 (`INVALID_AMOUNT`), bad `fromBaseUpdatedAt` /
   `toBaseUpdatedAt` time.
2. Round 1: `requireLocationsInOneHousehold(ctx, [from, to], 'participant')`.
3. Round 2, sent together: `requireCatalogIds(ctx, householdId, 'item', [itemId])`, both
   stock rows, the item (`expirationMode`, `amountPerPackage`), `lastPurchaseDatesAt`. The
   catalog refusal wins over the reads.
4. Checks on the read rows: source missing, or its `updatedAt` is not
   `fromBaseUpdatedAt` → `STOCK_CHANGED`. Target: `toBaseUpdatedAt` null but a row exists,
   or given but no row or another `updatedAt` → `STOCK_CHANGED`. Not enough at the source →
   `NOT_ENOUGH_STOCK`.
5. The dates. Date mode: `dueDate` from `movedStockDate`. "Days from purchase": the
   purchase date from `movedStockDate`, written to the target log as `purchasedAt`; the
   `dueDate` columns stay. Disabled: no date changes.
6. One transaction (`STOCK_SAVE_TIMEOUT_MS`), rows written **in `locationId` order**:
   - source: `update` where `itemId_locationId` + `updatedAt = fromBaseUpdatedAt`; new
     amounts, `lastCheckedAt` now;
   - target: the same guarded `update` (amounts up, the date, `isActive: true` when
     `makeActive`, `lastCheckedAt` now), or `create` (amounts, date, `newTargetQuantity`,
     `newRefillThreshold`, `isActive: true`, `lastCheckedAt` now);
   - both logs in one `createMany`, in packages like every log (`getPackedTotal`).
   - P2025 (no row matched) or P2002 (the target row appeared) → `STOCK_CHANGED`, all
     rolled back.
7. After the commit: `publishChange(ctx, ['STOCK', 'LOG'], [{ locationId: from }, { locationId: to }])`.
8. No `recordActivity` (design 3.3: stock writes write no activity row).

Fakes: `stockFake` `itemStock.update` learns the `updatedAt` filter and throws a P2025
shaped error when no row matches.

Tests (`resolvers/itemStock-move.resolver.test.ts`), each with a fixture stocked at a
THIRD location that must not change:

- amounts at both places, the two logs, `lastCheckedAt` at both;
- each refusal above, and that a refusal writes nothing;
- viewer at either place, other household, a sub-location of a top where the person is
  participant (allowed);
- the date rules: target holds 0, each of the three choices, a missing date;
- "days from purchase": the target log carries the chosen purchase date, and
  `lastPurchaseDates` at the target then returns it;
- new target row with the given target and refill; `makeActive`; an inactive target stays
  inactive without it;
- rollback when the target write fails;
- the lock order (the first `itemStock` write is the smaller `locationId`);
- round trips: about 7 in a row (design section 6).

### M1.5 Guards

- `live-publish.guard.test.ts`: `moveStock: { kinds: ['STOCK', 'LOG'] }`.
- `lastCheckedWriters.guard.test.ts`: the new writes are in `setsTheCheck`.
- `stock-live-publish.resolver.test.ts`: one event per place, after the commit.

### M1.6 Cloud E2E on real SQL

`e2e/tests/move-stock-api.spec.ts`, no browser, like `stock-checked-api.spec.ts`. Add it to
`CLOUD_SPECS` and to the `local` project's `testIgnore`. Covers: a move from Home into a
sub-location (new row, target and refill), a move between two top locations with the date
choice, a stale `fromBaseUpdatedAt` (`STOCK_CHANGED`, nothing written), a viewer refused,
the logs and `lastPurchaseDates` at the target.

### M1.7 Docs

As-built section at the end of this plan. `docs/INDEX.md`. Root `CLAUDE.md`: no new rule
expected.

---

## M2: web

Branch from `develop` after BE-W merges. Read the as-built section of M1 first.

### M2.1 Local mode

- `moveStock` in `apps/web/src/db/operations.ts`: one Dexie transaction over `itemStocks`
  and `inventoryLogs`, the same rules and the same shared functions, no roles. No new Dexie
  version.
- `getLastPurchaseDate` uses `newestPurchaseDate` (the Purchased sort follows).
- Tests in `db/operations.test.ts`, with a third location that must not change.

### M2.2 Cloud hook

- `apps/web/src/apollo/operations/` document for `moveStock`; `pnpm codegen`.
- `useMoveStock` in `hooks/` (local or cloud by mode), which refetches the stock and log
  queries of both places. `STOCK_CHANGED` comes back as a typed result for the dialog.
- No new query, so `QUERIES_BY_KIND` does not change.

### M2.3 Log texts

- `logKindOf` learns `'move'`; the label is "Moved {{amount}} to {{location}}" or "Moved
  {{amount}} from {{location}}" (design 5.3), from the name snapshot.
- **Check first** how the bundle before M2 shows a `move` row (`logKindOf` returns `null`
  today). Write the answer in the as-built section.

### M2.4 The dialog

`components/item/MoveStockDialog/` (with `.stories.tsx` and `.stories.test.tsx`):
From, To (tree paths, participant or higher, never the source), Packed / Unpacked with caps
and **Move all**, the date choice (only when `moveNeedsDateChoice`), target and refill (only
for a new row), the inactive line with its checkbox and hint, **Cancel** / **Move**. On
`STOCK_CHANGED`: keep the amounts, show the new amounts and the text from design 5.3.

### M2.5 The two buttons

- `QuickUpdateDialog`: **Move…** under the picked place's fields.
- Item page, Stock tab: **Move…** on each location page of the pager.
- Hidden for a `viewer` at the source and when the source holds 0.

### M2.6 Texts and design guide

- en and TW Mandarin texts of design 5.3 (TW uses 據點 for location).
- Design guide: the dialog in *Patterns › Dialog*, the log texts in *Voice & Tone*.

### M2.7 E2E

- `local` and `cloud`: a move into a bag from quick edit and from the Stock tab; the date
  choice; the logs at both places.
- `a11y`: a `checkDialogA11y` scan of the dialog in light and dark mode.
- Screenshots at 390 px in the PR body.

---

## As-built

### M1 (server), 2026-12-29

Built as planned, with these points:

| Topic | As built |
|---|---|
| Code | `lib/moveStock.ts` (checks, dates, the transaction), `moveStock` in `resolvers/itemStock.resolver.ts` (publish), `lib/purchaseDates.ts`, `requireLocationsInOneHousehold` and `OTHER_HOUSEHOLD` in `lib/authz.ts`, `packages/types/src/moveStock.ts` |
| Refusals | `BAD_USER_INPUT` with reason `INVALID_AMOUNT`, `NOTHING_TO_MOVE`, `SAME_LOCATION`, `NOT_ENOUGH_STOCK`, `STOCK_CHANGED`, `OTHER_HOUSEHOLD`. A missing role or another household's item is `FORBIDDEN` |
| The race guard | `itemStock.update` with the unique key AND `updatedAt` in its `where`. No match is P2025, a target row made by someone else is P2002; both roll back and answer `STOCK_CHANGED`. The source and target times are also checked on the rows read before the transaction, so most lost races never open one |
| Dates | "date" items: `dueDate` by `movedStockDate`. "days from purchase": the chosen purchase date goes to the target log as `purchasedAt`; `dueDate` is not touched. No expiry: no date changes. A new target row gets the moved `dueDate` (null for the other modes) |
| `lastCheckedAt` | now, at both places. The three writes are in `setsTheCheck` of `lastCheckedWriters.guard.test.ts`, which now also reads `lib/moveStock.ts` |
| Round trips | 5 model queries in a row (roles; reads; source or target; the other row; the logs), plus BEGIN and COMMIT, plus the 2 of `publishChange` that every write has. Tested in `itemStock-move.resolver.test.ts` |
| Live updates | one `publishChange(ctx, ['STOCK', 'LOG'], [from, to])` after the commit; `moveStock` is in `publishes` |
| Activity log | none (design 3.3) |
| Migration | none. No `CLIENT_API_LEVEL` bump: only new types and a new mutation |
| Fakes | `stockFake`: `itemStock.update` takes an `updatedAt` filter and throws `RecordNotFoundError` (code P2025) when nothing matches. `inventoryLogFake` already modelled `groupBy` and the `logKey` filters |
| E2E | `e2e/tests/move-stock-api.spec.ts`, cloud only, 3 tests |

**What the plan (and the design) got wrong**

- The design named only `lastPurchaseDates` as the server reader of the purchase date.
  `locationWarningsOf` (`lib/locationWarnings.ts`) had its own `groupBy` with the same
  rule. Without a change, a "days from purchase" item moved into a bag would have counted
  its Expiring warning from the move time. Both now read `lastPurchaseDatesAt`.
- `lastPurchaseDates` made one query per item. It now makes two, sent together, for any
  number of items.
- The design's "about 7" round trips did not count `publishChange` (2 more, as for every
  write).

**For M2**

- `getLastPurchaseDate` (local) must use `newestPurchaseDate` from `@p1i/types`, so the two
  modes keep one rule.
- The web reads `STOCK_CHANGED` from `extensions.reason`.

### M2 (web), 2026-12-29

Built as planned, with these points:

| Topic | As built |
|---|---|
| Code | `moveStock` in `db/operations.ts` (local), `lib/moveStock.ts` (`MoveStockError`, `isStockChangedError`, `moveDatePreview`), `hooks/useMoveStock.ts` (`useMoveStock`, `useMovePurchaseDates`), `components/item/MoveStockDialog/`, `components/item/MoveStockAction/` (with `quickEditMoveAction`), `QuantityStepper`'s new `max`, the `moveAction` prop of `QuickUpdateDialog` |
| Where the button is | under the Active switch of the quick edit dialog (the four pantry views), and in the footer of each location page of the Stock tab. Hidden for a viewer at the source, when the source holds 0, and when no other place may take the stock |
| Unsaved edits | **Move…** is off, with the line "Save or discard your changes before you move stock.", while the quick edit dialog or the Stock tab form has edits. After a move the quick edit dialog closes, and the Stock tab form takes the new amounts |
| The date | a radio group (each choice a sentence with its date). In "days from purchase" mode the dialog reads the newest purchase date of both places and shows expiry dates |
| A refused move | `STOCK_CHANGED` reads the rows again before the dialog gets the error; the dialog keeps the amounts and shows the new ones |
| Local mode | one `rw` transaction over `items`, `itemStocks`, `inventoryLogs`, `locations`; the server's checks, the base times included. No `lastCheckedAt` (local mode keeps none). No new Dexie version |
| Log texts | "Moved to {location}" / "Moved from {location}" (TW 移到… / 從…移來), with the location's current name, else the name at the move |
| E2E | `e2e/tests/move-stock.spec.ts` (local and cloud, 2 tests); 2 `a11y.spec.ts` scans of the dialog (light, dark) |

**How a bundle before M2 shows a `move` row.** `logKindOf` returns `null` for an unknown
key, and `logLabelOf` then shows `log.note`. A move row has no note, so an old bundle shows
the row with its signed amount and the date, and no label. Nothing breaks. This is one more
reason M2 ships in a later release than M1: until then the server writes no move rows.

**What the plan got wrong**

- The label "Moved {{amount}} to {{location}}" (design 5.3) repeats the amount: every log
  row already starts with its signed amount. The label has no amount.
- The plan put the tests of local `moveStock` in `operations.test.ts`. They are in their
  own file, `operations.moveStock.test.ts`, like the notes and links tests.
- M2.7 asked for the date choice in E2E. A fixture cannot seed a `dueDate` or an expiration
  mode in both modes, so the date choice is tested in `operations.moveStock.test.ts`, the
  dialog story tests and `move-stock-api.spec.ts` (server). The E2E reads the logs at the
  active location only; the log at the other place is tested in the unit tests.
- `catalogNameReads.guard.test.ts` counts every `.name` read. The location names of the
  move texts needed `NOT_CATALOG` entries.
