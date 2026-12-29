# Bug: opening a location moves it up in "Last updated"

- **Date:** 2026-12-30
- **Environment:** cloud mode (server). Local mode has no "Last updated" date.
- **Found by:** the full Neon E2E run of release R3 (commit `1da5d7570`)
- **Status:** ✅ Fixed on `fix/last-updated-order`

## Bug description

`e2e/tests/location-sort.spec.ts`, test *user sees the location they just stocked first
under last updated*, failed once on Neon. It passed alone and in the normal `cloud` run.

| | |
|---|---|
| **Test steps** | Three locations (shared order Cellar, Attic, Dock). Stock is saved at Cellar, then at Dock. Then the test opens Settings › Locations and picks the sort **Last updated**. |
| **Expected** | Dock, Cellar, Attic |
| **Actual (once)** | Cellar, Dock, Attic |

Cellar had a NEWER date than Dock, but nobody changed Cellar after Dock.

## Root cause

The app itself wrote to Cellar when the page loaded.

1. On a page load, the first location in the list (Cellar) becomes the active location.
2. `ActiveLocationProvider` (`apps/web/src/hooks/useActiveLocation.tsx`) then calls the
   `bootstrapCarts` mutation for it.
3. A new location has no carts. `bootstrapCarts` (`apps/server/src/resolvers/cart.resolver.ts`)
   makes the empty "no vendor" cart, and calls `publishChange(ctx, ['CART'], …)`.
4. `publishChange` sets `Location.dataUpdatedAt = now` for every `STOCK`, `CART` or `LOG`
   event (decision T79). So Cellar's date became newer than Dock's.

The test is flaky, not always red, because of timing. Settings › Locations reads its list
(`GetHouseholdLocations`) at the same time as the bootstrap runs. On the fast local database
the list is read first, so it still has the old dates. On Neon the bootstrap can finish
first.

`createVendor` had the same problem: it makes one empty cart at the location the person is
looking at, and published `CART` the same way.

**What people saw:** under **Last updated**, a location went to the top when a person only
opened it for the first time, or opened it after someone created a vendor. No stock, cart
row or log had changed there.

## Fix

`publishChange` takes a new option, `{ marksDataUpdated: false }`. `bootstrapCarts` and
`createVendor` pass it for their empty carts. The `CART` event still goes out, so other tabs
still see the new carts. Only the date does not move.

Every other `CART` writer (a person adds, changes or removes a cart row, checkout, abandon,
imports) still moves the date.

## What was ruled out

| Idea | Why not |
|---|---|
| Dock's date failed to save | Then Dock would have no date and be LAST (Cellar, Attic, Dock), not second |
| `upsertItemStock` answers before `publishChange` | It awaits `publishChange`, and `publishChange` awaits `markDataUpdated` in `finally` |
| `markLocationVisited` | It writes only `LocationPreference.lastVisitedAt`, and publishes nothing |

## Tests

- `apps/server/src/resolvers/cart-live-publish.resolver.test.ts`: `bootstrapCarts` makes a
  cart and sends `CART`, but `dataUpdatedAt` stays the same. A control test: a person's
  `addToCart` still moves it.
- `apps/server/src/resolvers/cartBootstrap.test.ts`: the empty cart of `createVendor` does not
  move the date.
- `apps/server/src/lib/publishChange.test.ts`: the option sends the event and writes nothing.
- `e2e/tests/location-sort.spec.ts`, new test *user sees that opening a location does not
  count as an update under last updated*: it opens the pantry and WAITS for the
  `BootstrapCarts` answer, then opens Settings › Locations. So it does not depend on timing.
