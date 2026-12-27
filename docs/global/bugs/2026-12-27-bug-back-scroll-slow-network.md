# Bug: Back to the Shopping list loses the scroll position on a slow network

**Date:** 2026-12-27
**Issue:** #723
**Branch:** `fix/back-scroll-slow-network` (from `develop` at `e79842827`)
**Area:** `useScrollRestoration` (`apps/web/src/hooks/useScrollRestoration.ts`). Seen on
the Shopping list. Earlier fix of the same lists:
`docs/global/bugs/2026-12-06-bug-back-scroll-position.md`.

## Bug description

`e2e/tests/back-scroll-position.spec.ts`, test `user can go back from a cart to the shopping
list on a phone at the same scroll position`, failed on the Neon test database (release R1
and release R2 runs). The list came back at the top (`scrollTop` 0). It passed on the local
database.

## Root cause

The Shopping list restores its position only when its data is `ready`
(`useListScrollRestoration`). On a slow network, coming back from a cart, the list is not
ready yet when it mounts.

The E2E web app runs on the Vite dev server, so React StrictMode is on. StrictMode mounts
each component, unmounts it at once as a test, and mounts it again. The unmount saved the
position: `max(scrollTop, pending restore target)`. The restore had not started (the list
was not ready), so both were 0, and the hook wrote **0 over the stored 381**. When the data
arrived, the restore read 0 and did nothing.

On the local database the data is ready at the first mount, so the restore starts before the
test unmount, and the "pending restore target" floor already kept the right value.

Shown with debug logs and every GraphQL answer delayed by 2 s (Playwright route delay, local
cloud project): `save shopping-list 0` came right after the list mounted again, then
`restore start … 0`. The test failed the same way as on Neon.

**Production:** StrictMode does not run this test unmount in a production build. The same
path is real in production only when the list unmounts again before its data arrives (the
person goes back and leaves at once). So in production the bug is smaller than the Neon
failure suggests. The hook still had a real flaw: an unmount saved a position the list never
had.

## Fix

An unmount saves nothing when the list is at the top (0) and, in this mount, no restore
started and no scroll event came. Then the stored position stays. A list the person scrolled
back to the top still saves 0, because the scroll event counts.

## Tests

`apps/web/src/hooks/useScrollRestoration.test.ts`:

| Test | Guards |
|---|---|
| `keeps the stored position when the list unmounts before its restore starts` | the fix |
| `saves the top when the person scrolled back to the top` | a real 0 is still saved |
| `does not throw when the scroll ref is not attached` | changed: it expected a saved 0 with no element; now nothing is saved |

Mutation: the new `if (!hasOwnPositionRef.current && y === 0) return` line removed. Two tests
went red (the first one above and the changed one), and green again after restore.
