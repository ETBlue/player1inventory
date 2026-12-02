// How long a test waits for the FIRST thing it looks for after it renders the
// whole app (`routeTree` in a `RouterProvider`).
//
// Why the default is not enough: Testing Library's `findBy*` waits 1000 ms.
// Before a pantry card shows, the app does a chain of steps, one after the
// other: the first React render of the whole app shell, a Dexie read of the
// locations (to check the active location), the pantry reads, and then the
// view itself. The first such render in a test worker is the slowest, because
// no code is warm yet. Measured 2026-11-30 with 6 runs at once on a loaded
// machine: 957 to 1135 ms for the first test of a file, 354 to 513 ms later.
// See docs/features/pantry/2026-11-30-bug-group-view-divider-test-flake.md.
//
// A longer wait costs nothing when the code is right: `findBy*` returns as
// soon as the element shows. Only a real failure waits the full time.
//
// Use it ONLY for the first wait after a full-app render. Later waits in the
// same test start after the data has loaded, so the default is fine there.
export const APP_LOAD_WAIT = { timeout: 10_000 } as const

// The Vitest timeout for a describe block whose tests render the whole app.
// It must be longer than APP_LOAD_WAIT, or Vitest stops the test first.
export const APP_TEST_TIMEOUT = { timeout: 20_000 } as const
