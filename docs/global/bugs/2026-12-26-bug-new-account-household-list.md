# Bug: a new account sees an empty household list until a reload

Status: fixed (branch `fix/new-account-household-list`).

## Symptom

On a brand-new cloud account, Settings › Account › access tokens shows an
empty Household select, and Create stays disabled, until the page is
reloaded. Found by E2E `e2e/tests/account-tokens.spec.ts:155` (light and
dark) on the Neon test database. The trace shows `myHouseholds` answered `[]`.

## Root cause

- The server makes a new person's first household inside `requireHousehold`
  → `ensureHousehold` (`apps/server/src/lib/authz.ts`, `lib/household.ts`).
  The `GetHousehold` query calls it. `HouseholdChangeGuard` in `__root.tsx`
  sends `GetHousehold` on every cloud page load.
- The `myHouseholds` resolver (`apps/server/src/resolvers/household.resolver.ts`)
  does NOT call `requireHousehold`, on purpose: for a person in no household
  it must answer `[]` and write nothing, and a stale tab must still be able
  to list and switch.
- Both queries go out at page load, at the same time. On a slow database
  (Neon test), `myHouseholds` can read the memberships before
  `ensureHousehold` has written them, and answers `[]`.
- Nothing reads `myHouseholds` again in that page. Its live update kinds are
  `LOCATION` and `CATALOG`, and making a first household publishes neither.

A second cause, found after the first fix, in the token dialog
(`NewAccessTokenDialog`): when the list arrives AFTER the dialog opened (the
select's value was `''`), Radix `Select` calls `onValueChange('')`. The
dialog stored that `''` as the person's pick. So the select still showed no
household, Create was enabled (`''` is not `null`), and Create sent
`householdId: ""`. The server refused it with `FORBIDDEN`. The Neon trace of
the second run shows exactly that request. The E2E helper did not catch the
empty select: `not.toBeEmpty()` passes because the chevron icon is a child.

## Who was affected

Every reader of `useMyHouseholds()` on a brand-new account, until a reload:

| Place | What the person saw |
|---|---|
| Settings › Account › access tokens | empty Household select, Create disabled |
| Household switcher (sidebar, mobile /settings) | no household listed |
| Copy of offline data after sign-in (`usePostLoginMigration`) | it reads the same list |

## Fix

`useMyHouseholds` (`apps/web/src/hooks/useMyHouseholds.ts`) watches the
`GetHousehold` answer in the Apollo cache (`fetchPolicy: 'cache-only'`, so it
sends no request of its own). When that answer names a household that the
list does not hold, the hook reads the list again, once per household id.
So a list that still lacks it cannot start a loop.

Why this fix, and not the others:

- **The server resolver ensures the household itself:** this changes a
  rule on purpose in the resolver (a person in no household must get `[]`
  and no write). It would also add a third place that may create a
  household.
- **Refetch in `HouseholdChangeGuard`:** it works, but only for the first id
  a device sees. The hook fix sits next to the read, covers every caller,
  and also heals any other list that misses the active household.

`NewAccessTokenDialog` counts the person's pick only while the list holds
it. Else it uses the active household, as before.

The E2E helper `createInUi` now checks that the Household select has text.

No server change, no GraphQL change, no visible UI change.

## Tests

- `apps/web/src/hooks/useMyHouseholds.test.tsx`, *user with a brand-new
  account sees their first household without a reload*: the first
  `MyHouseholds` answer is `[]`, `GetHousehold` answers later, and the list
  must then show the household. Mutation: the `refetch()` call replaced with
  a no-op → the test goes red; restored → green.
- `NewAccessTokenDialog.test.tsx`, *user with an empty list / no list yet
  at first creates the token for the household that arrives*. Mutation: the
  pick used even when it is not listed → both cases red; restored → green.
- E2E `e2e/tests/account-tokens.spec.ts`: `cloud` 4 passed. `cloud-neon`
  (`E2E_NEON_FULL=1`): before, the axe tests at line 155 (light and dark)
  failed; with only the list fix they still failed at line 176 (the
  `FORBIDDEN` create above); with both fixes 4 passed.
