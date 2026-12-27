# Bug: a location move counts deleted accounts

**Status:** fixed (2026-12-26, branch `feature/bulk-edit-tags-vendors-server`, in the bulk
edit server PR).

## Symptom

A person deletes their account. Their role rows at a location can stay (the pre-H6 shape,
decision T61). After that, moving a location out of that tree, or into it, can fail with
`LOCATION_MOVE_CHANGED` ("The people who gain or lose access changed") every time. Looking
again does not help: the dialog shows the same people, and the server refuses again.

## Root cause

`moveLocation` (`apps/server/src/resolvers/location.resolver.ts`) compares who gains and who
loses access with `expectedGain` and `expectedLoss`, which the web builds from
`locationPeople`.

| Reader | Leaves out a deleted account |
|---|---|
| `peopleOfLocation` (`locationPeople`) | yes (`user: { deletedAt: null, … }`) |
| `peopleOfTop` (`moveLocation`) | **no** |

So the server counted a person the dialog never showed. The two lists could never match.

A second effect: a promotion that keeps the old top's people (no `members` argument) wrote a
new role row for the deleted account too.

## Fix

One helper, `countedPersonWhere(householdId)`, in `location.resolver.ts`. Both readers use it:
a household member whose account is not deleted.

## Tests

`apps/server/src/resolvers/location-tree.resolver.test.ts`, `moveLocation`:

- *a deleted account with a role row does not count as gaining or losing access*: ben (House
  participant) is deleted; moving Go bag to Car with the loss `[dan]` now passes. Before the
  fix: `LOCATION_MOVE_CHANGED`.
- *a promotion does not give a deleted account a role row at the new top*. Before the fix:
  ben got a `participant` row.

The fixture now gives every person a `User` row, because the fake refuses a `deletedAt`
filter on a role row whose person has no `User` row.

Mutation check: removing `deletedAt: null` from `countedPersonWhere` turns 3 tests red (the
two above and the `locationPeople` deleted-account test).
