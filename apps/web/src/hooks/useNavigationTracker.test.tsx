// src/hooks/useNavigationTracker.test.tsx
//
// The tracker on a REAL TanStack router with a memory history. A stub of
// `useRouterState` cannot carry TanStack's `__TSR_index` and `__TSR_key`, so
// these tests are the only proof that the tracker reads those two fields.
// The rules themselves (R1–R7) are tested on plain arrays in
// `lib/navigationHistory.test.ts`.
//
// A "new document" (a new tab, a typed URL, a full redirect) is a new router
// on a new memory history: its index starts again at 0 and its keys are new.
// A "reload" is a new router on the SAME history object: the entry keeps its
// index and key, as the browser keeps `history.state` on a reload.

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NavigationEntry } from '@/lib/navigationHistory'
import { useNavigationTracker } from './useNavigationTracker'

const STORAGE_KEY = 'app-navigation-history'

function Root() {
  useNavigationTracker()
  return <Outlet />
}

function buildRouter(history: ReturnType<typeof createMemoryHistory>) {
  const rootRoute = createRootRoute({ component: Root })
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: '/' }),
    createRoute({ getParentRoute: () => rootRoute, path: '/items/$id' }),
    createRoute({ getParentRoute: () => rootRoute, path: '/items/$id/tags' }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/settings/household/tags',
    }),
  ])
  return createRouter({ routeTree, history })
}

type TestRouter = ReturnType<typeof buildRouter>

/** Mounts a router on `history` (one "document") and waits for its first page. */
async function openDocument(
  history: ReturnType<typeof createMemoryHistory>,
): Promise<{ router: TestRouter; unmount: () => void }> {
  const router = buildRouter(history)
  const { unmount } = render(<RouterProvider router={router} />)
  await settle(router)
  return { router, unmount }
}

/** Waits until the router shows the history's current entry, then for the tracker's effect. */
async function settle(router: TestRouter) {
  await waitFor(() => {
    expect(router.state.location.state.__TSR_key).toBe(
      router.history.location.state.__TSR_key,
    )
    expect(router.state.status).toBe('idle')
  })
  await act(async () => {})
}

async function go(router: TestRouter, action: () => void) {
  await act(async () => {
    action()
  })
  await settle(router)
}

function stored(): NavigationEntry[] {
  return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]')
}

/** What the tracker should store for the page the history shows now. */
function current(router: TestRouter): NavigationEntry {
  const { state } = router.history.location
  return {
    url: router.state.location.pathname + router.state.location.searchStr,
    index: state.__TSR_index,
    key: state.__TSR_key ?? null,
  }
}

describe('useNavigationTracker (real router)', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  afterEach(() => {
    cleanup()
    sessionStorage.clear()
  })

  it("user's push adds the page with its index and key", async () => {
    // Given the app opened on Pantry
    const { router } = await openDocument(
      createMemoryHistory({ initialEntries: ['/'] }),
    )
    const pantry = current(router)

    // When user opens an item
    await go(router, () => router.history.push('/items/i1'))

    // Then both pages are stored, each with TanStack's own index and key
    const item = current(router)
    expect(item.index).toBe(1)
    expect(item.key).toEqual(expect.any(String))
    expect(stored()).toEqual([pantry, item])
    expect(pantry).toEqual({ url: '/', index: 0, key: expect.any(String) })
  })

  it('a replace replaces the last entry', async () => {
    // Given Pantry, then an item
    const { router } = await openDocument(
      createMemoryHistory({ initialEntries: ['/'] }),
    )
    const pantry = current(router)
    await go(router, () => router.history.push('/items/i1'))

    // When the app replaces the item with another page (a new key, the same index)
    await go(router, () => router.history.replace('/settings/household/tags'))

    // Then the item's entry is gone, and only the new page follows Pantry
    expect(stored()).toEqual([pantry, current(router)])
    expect(current(router).index).toBe(1)
  })

  it("user's browser Back cuts the list after the page it lands on", async () => {
    // Given Pantry, an item, its Tags tab, then the Tags list
    const { router } = await openDocument(
      createMemoryHistory({ initialEntries: ['/'] }),
    )
    const pantry = current(router)
    await go(router, () => router.history.push('/items/i1'))
    const item = current(router)
    await go(router, () => router.history.push('/settings/household/tags'))
    expect(stored()).toHaveLength(3)

    // When user presses the browser's Back
    await go(router, () => router.history.back())

    // Then the list ends at the item: the Tags list is cut off
    expect(stored()).toEqual([pantry, item])
  })

  it('a search change on the same page updates the entry in place', async () => {
    // Given Pantry, then Pantry with a search (a push)
    const { router } = await openDocument(
      createMemoryHistory({ initialEntries: ['/'] }),
    )
    await go(router, () => router.history.push('/?q=milk'))

    // Then one entry, with the new search, index and key
    expect(stored()).toEqual([current(router)])
    expect(current(router)).toEqual({
      url: '/?q=milk',
      index: 1,
      key: expect.any(String),
    })
  })

  it('an old list of plain URLs is kept and the new page is appended', async () => {
    // Given an old list of plain URLs from before this change
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(['/cooking', '/?q=a']))

    // When the app opens an item page (the first page of this document)
    const { router } = await openDocument(
      createMemoryHistory({ initialEntries: ['/items/i1'] }),
    )

    // Then the old URLs stay, read as entries with no index and no key
    expect(stored()).toEqual([
      { url: '/cooking', index: null, key: null },
      { url: '/?q=a', index: null, key: null },
      current(router),
    ])
  })

  it('a reload of the same page adds nothing', async () => {
    // Given Pantry, then an item
    const history = createMemoryHistory({ initialEntries: ['/'] })
    const first = await openDocument(history)
    await go(first.router, () => first.router.history.push('/items/i1'))
    const before = stored()
    first.unmount()

    // When the page reloads (a new router, the same entry with the same key)
    await openDocument(history)

    // Then the list is the same
    expect(stored()).toEqual(before)
  })

  it("a new document's first page is appended, even with index 0", async () => {
    // Given Pantry, then an item, in one document
    const first = await openDocument(
      createMemoryHistory({ initialEntries: ['/'] }),
    )
    await go(first.router, () => first.router.history.push('/items/i1'))
    const before = stored()
    first.unmount()

    // When a new document opens the Tags list (index 0 again, a new key)
    const second = await openDocument(
      createMemoryHistory({ initialEntries: ['/settings/household/tags'] }),
    )

    // Then the list keeps both pages and appends the Tags list
    expect(current(second.router).index).toBe(0)
    expect(stored()).toEqual([...before, current(second.router)])
  })

  it("user's browser Back into an earlier document finds the page by its key", async () => {
    // Given document A: Pantry, then an item
    const historyA = createMemoryHistory({ initialEntries: ['/'] })
    const a = await openDocument(historyA)
    await go(a.router, () => a.router.history.push('/items/i1'))
    const [pantry, item] = stored()
    a.unmount()

    // And document B: the Tags list (index 0), then one more page (index 1)
    const b = await openDocument(
      createMemoryHistory({ initialEntries: ['/settings/household/tags'] }),
    )
    await go(b.router, () => b.router.history.push('/items/i2'))
    expect(stored()).toHaveLength(4)
    b.unmount()

    // When the browser's Back returns to document A and loads it again
    await openDocument(historyA)

    // Then the list is cut after the item: B's pages are gone
    expect(stored()).toEqual([pantry, item])
  })

  it('a page restored from the back/forward cache cuts the list', async () => {
    // Given document A: Pantry, then an item. It stays mounted, as a page
    // kept in the back/forward cache keeps its JavaScript.
    const a = await openDocument(createMemoryHistory({ initialEntries: ['/'] }))
    await go(a.router, () => a.router.history.push('/items/i1'))
    const [pantry, item] = stored()

    // And document B added its pages to the same tab's list
    const b = await openDocument(
      createMemoryHistory({ initialEntries: ['/settings/household/tags'] }),
    )
    expect(stored()).toHaveLength(3)
    b.unmount()

    // When the browser restores A from the cache (no new location, no new effect)
    await act(async () => {
      window.dispatchEvent(pageShow({ persisted: true }))
    })

    // Then the list is cut after A's page
    expect(stored()).toEqual([pantry, item])
  })

  it("user's browser Forward to a cached page of a later document keeps the earlier pages", async () => {
    // Given document A: Pantry (index 0), then an item (index 1)
    const a = await openDocument(createMemoryHistory({ initialEntries: ['/'] }))
    await go(a.router, () => a.router.history.push('/items/i1'))
    const [pantry, item] = stored()

    // In a real browser only the RESTORED document hears its pageshow; the
    // other one is frozen. jsdom has one window, so a listener added after
    // A's and before B's stops B's listener while A is the one restored.
    // Listeners on one target run in the order they were added.
    let restoring: 'A' | 'B' = 'A'
    const onlyA = (event: Event) => {
      if (restoring === 'A') event.stopImmediatePropagation()
    }
    window.addEventListener('pageshow', onlyA)

    // And a full load opens document B (index 0 again); A stays in the cache
    const b = await openDocument(
      createMemoryHistory({ initialEntries: ['/settings/household/tags'] }),
    )
    const tags = current(b.router)
    expect(stored()).toEqual([pantry, item, tags])

    // And the browser's Back restores A from the cache: B's page is cut
    await act(async () => {
      window.dispatchEvent(pageShow({ persisted: true }))
    })
    expect(stored()).toEqual([pantry, item])

    // When the browser's Forward restores B from the cache. (A's listener
    // runs too, first; it finds the item last in the list and changes nothing.)
    restoring = 'B'
    await act(async () => {
      window.dispatchEvent(pageShow({ persisted: true }))
    })
    window.removeEventListener('pageshow', onlyA)

    // Then B's page is added after A's pages. B's index 0 says nothing about
    // A's entries, so it must not cut Pantry and the item away.
    expect(stored()).toEqual([pantry, item, tags])
  })

  it('a push of the URL already shown stores the newest key', async () => {
    // Given Pantry, then an item
    const { router } = await openDocument(
      createMemoryHistory({ initialEntries: ['/'] }),
    )
    const pantry = current(router)
    await go(router, () => router.history.push('/items/i1'))
    const firstKey = current(router).key

    // When the same URL is pushed again (a new entry: new index, new key)
    await go(router, () => router.history.push('/items/i1'))

    // Then the item is stored once, with the newest index and key
    expect(current(router).key).not.toBe(firstKey)
    expect(stored()).toEqual([pantry, current(router)])
  })

  it('a replace of the URL already shown stores the newest key', async () => {
    // Given Pantry, then an item
    const { router } = await openDocument(
      createMemoryHistory({ initialEntries: ['/'] }),
    )
    const pantry = current(router)
    await go(router, () => router.history.push('/items/i1'))
    const before = current(router)

    // When the same URL replaces the entry (the same index, a new key)
    await go(router, () => router.history.replace('/items/i1'))

    // Then the item is stored once, with the new key
    expect(current(router).index).toBe(before.index)
    expect(current(router).key).not.toBe(before.key)
    expect(stored()).toEqual([pantry, current(router)])
  })

  it('a pageshow that is not from the cache changes nothing', async () => {
    // Given document A, then document B added a page to the list
    const a = await openDocument(createMemoryHistory({ initialEntries: ['/'] }))
    await go(a.router, () => a.router.history.push('/items/i1'))
    const b = await openDocument(
      createMemoryHistory({ initialEntries: ['/settings/household/tags'] }),
    )
    b.unmount()
    const before = stored()

    // When a normal page load fires pageshow (persisted is false)
    await act(async () => {
      window.dispatchEvent(pageShow({ persisted: false }))
    })

    // Then the list is the same (a negative control for the persisted check)
    expect(stored()).toEqual(before)
  })
})

/** A `pageshow` event. jsdom has no `PageTransitionEvent`, so `persisted` is set by hand. */
function pageShow({ persisted }: { persisted: boolean }): Event {
  const event = new Event('pageshow')
  Object.defineProperty(event, 'persisted', { value: persisted })
  return event
}
