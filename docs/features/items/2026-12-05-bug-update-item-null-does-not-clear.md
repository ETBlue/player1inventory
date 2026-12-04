# Bug: `updateItem` with `null` does not clear a number setting (cloud)

Date: 2026-12-05. Found in the review of bulk edit items PR A, tasks A.1 to A.3
(plan [`2026-12-05-bulk-edit-items-plan.md`](2026-12-05-bulk-edit-items-plan.md)).
Fixed on `feature/bulk-edit-items`.

## Bug

In cloud mode a person cannot clear three item settings:

| Setting | Where the person clears it |
|---|---|
| Amount per Package (`amountPerPackage`) | item Info tab, quick edit dialog (Advanced) |
| Expires in (`estimatedDueDays`) | item Info tab, quick edit dialog; also cleared when the mode leaves "days from purchase" |
| Warn before (`expirationThreshold`) | item Info tab, quick edit dialog |

The person empties the field and saves. The save answers with no error, but the
old value stays in the database. Example: empty "Expires in", save, switch the
mode to "date" and back to "days from purchase": the old number is back.

Local mode is not affected: the local `updateItem` writes `undefined`, which
removes the value.

## Root cause

The web sends `null` to clear each of the three (`toUpdateItemInput` in
`apps/web/src/hooks/useItems.ts`, the `'amountPerPackage' in rest && …` lines).
The server's `buildItemUpdateData` (`apps/server/src/resolvers/item.resolver.ts`)
ran each number through `numOr` (`v ?? undefined`). So `null` became
`undefined`, and Prisma reads `undefined` as "leave this column alone".

The function's own comment said the opposite: "a key present with null means
clear it". It was true for `note` and `wikidataUrl` (issue #335) and for the
unit names (`unitNamesForWrite`), but not for the three numbers.

## Fix applied

`buildItemUpdateData` passes `null` through for the three nullable number
columns, so Prisma clears them. An absent key still leaves them. The function's
comment now says which columns `null` clears and which it leaves.

Every column the function writes, checked:

| Column | Nullable? | `null` now means |
|---|---|---|
| `amountPerPackage`, `estimatedDueDays`, `expirationThreshold` | yes | clear (this fix) |
| `note`, `wikidataUrl` | yes | clear (since issue #335) |
| `packageUnit` / `packageUnitNames`, `measurementUnit` / `measurementUnitNames` | mirror yes, map `NOT NULL DEFAULT '{}'` | clear the unit (`unitNamesForWrite`, catalog names PR 2) |
| `consumeAmount`, `targetUnit`, `expirationMode`, `consumable` | no | leave it. Prisma would refuse a `null`, and "no expiration" is the value `'disabled'`, not `NULL`. The web always sends a real mode |
| `name` / `names` | no | leave it (`namesForWrite`) |

The fix also reaches `applyUnitSwitch`, which builds its item write with the
same function. Bulk edit (`bulkUpdateItems`) uses the same rule for its two
nullable settings, `estimatedDueDays` and `expirationThreshold`.

Not changed: `createItem` still maps `null` to "no value" with `numOr`. On a
create that is the same thing: the column is written as `NULL`.

## Test added

`apps/server/src/resolvers/item.resolver.test.ts`, three tests:

| Test | Red before the fix? |
|---|---|
| user can clear Amount per Package, Expires in and Warn before by sending null | yes: `expected undefined to be null` |
| updateItem leaves the three number settings alone when the input omits them | no: a control (an absent key was already left alone) |
| updateItem reads null as "leave it" for the NOT NULL settings | no: a control (pins that the fix did not widen to the NOT NULL columns) |

Mutation check: putting `numOr` back on `estimatedDueDays` turns the first test
red with `AssertionError: expected undefined to be null`.

## PR / commit

Fix: `1155b1c9` on `feature/bulk-edit-items` (bulk edit items PR A).
