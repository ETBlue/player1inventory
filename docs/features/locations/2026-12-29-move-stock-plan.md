# Move stock: implementation plan

Status: **M1 in progress** (written 2026-12-29).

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

(Filled in when M1 and M2 are merged.)
