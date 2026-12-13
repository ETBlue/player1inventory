# Bug: a new cloud account is never sent to onboarding

Found 2026-12-12 in catalog templates plan PR T2, task T2.4, the first cloud run of
`e2e/tests/onboarding.spec.ts`.

## Bug

In cloud mode, a household with no item, tag or vendor opened `/` and stayed on the
empty pantry. The redirect to `/onboarding` never came. In local mode it worked.

The E2E test *user sees onboarding when app data is empty* failed in `cloud`:
`TimeoutError: page.waitForURL: Timeout 10000ms exceeded`, waiting for `**/onboarding`.
The page's GraphQL answers were all empty (`GetTags`, `GetVendors`, `PantryData`), and
`localStorage` held no `onboarding-dismissed` and no `e2e-skip-onboarding`.

## Root cause

The redirect lived in `RootComponent` (`apps/web/src/routes/__root.tsx`). It read
`useItems()`, which reads the active location from `useActiveLocation()`. But
`ActiveLocationProvider` is rendered INSIDE `RootComponent`, so the root itself got the
provider's fallback: the `'local'` sentinel.

- Local mode: `'local'` is the real default location, so `useItems()` loaded.
- Cloud mode: `'local'` names no cloud location, so `useCloudLocationKnown` stayed
  false, `PantryData` stayed skipped, `useItems().data` stayed `undefined`, and
  `allLoaded` never became true.

Design 7.3.1 of the catalog templates design read "onboarding opens when items, tags and
vendors are all empty" from the code. That was true in local mode only. Before T2 the
spec ran in `local` only (issue #347), so nothing showed it.

## Fix applied

The redirect moved into its own component, `OnboardingRedirect`, rendered as the first
child of `ActiveLocationProvider`. It reads the same three hooks and the same
`shouldRedirectToOnboarding` rule. Now `useItems()` sees the real active location in both
modes.

**Not on Settings pages.** The first fix mounted the redirect on every page. In the
full `cloud` run that made `settings/import-households.spec.ts`, *user restoring a cloud
backup with Clear & import gets no extra empty Home*, fail: the import showed "Some rows
in this file belong to another household, so the import was refused." With the redirect
mounted, `useItems()` kept a `PantryData` query active on the General page, and the
restore's read-again refetched it for a location the clear had just deleted. So
`OnboardingRedirect` is not mounted on `/settings` or below (`isSettingsPath` in
`__root.tsx`), and `shouldRedirectToOnboarding` returns `false` there too (a restore or
a purge empties the catalog for a moment, and must finish on its page). The spec passed
again (7 of 7), and failed with the redirect mounted everywhere.

Behaviour change in cloud: a household with an empty catalog is now sent to
`/onboarding`, as the design says, unless `onboarding-dismissed` (Start from scratch,
Continue, or a finished onboarding on this device) or `e2e-skip-onboarding` is set.

## Test added

`e2e/tests/onboarding.spec.ts`, *user sees onboarding when app data is empty*, now runs in
`cloud` (it is in `CLOUD_SPECS`). Mutation check: `<OnboardingRedirect />` moved back above
`ActiveLocationProvider` → the cloud test goes red (`1 failed, 3 passed`); restored → green.
No unit test: the unit tests stub the Apollo hooks, so they cannot see a skipped
`PantryData`.

## PR / commit

Catalog templates plan PR T2 (`feature/templates-t2-add-from-template`).
