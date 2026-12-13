// src/hooks/useAppNavigation.router.test.tsx
//
// The app's Back on a REAL TanStack router with a memory history, with the
// tracker (`useNavigationTracker`) mounted at the root, as in `__root.tsx`.
// The rule itself is tested on plain arrays in `lib/backTarget.test.ts`, and
// the tracker in `useNavigationTracker.test.tsx`. These tests prove the two
// work together: Back saves the cut history when its push lands (before the
// tracker records the new page), and the push updates the target's entry in
// place (rule R6 of `recordVisit`), so the page Back lands on is not added
// again. A push that a blocker holds and Cancel drops saves nothing.

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useBlocker,
} from '@tanstack/react-router'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NavigationEntry } from '@/lib/navigationHistory'
import { useAppNavigation } from './useAppNavigation'
import { useNavigationTracker } from './useNavigationTracker'

const STORAGE_KEY = 'app-navigation-history'

// A stand-in for `NoteDraftGuard`: while `blockState.on` is true, every
// push is held, and two buttons answer it (Cancel and Discard)
const blockState = { on: false }
const shouldBlock = () => blockState.on
function Blocker() {
  const blocker = useBlocker({ shouldBlockFn: shouldBlock, withResolver: true })
  if (blocker.status !== 'blocked') return null
  return (
    <>
      <button type="button" onClick={blocker.reset}>
        Cancel leave
      </button>
      <button type="button" onClick={blocker.proceed}>
        Discard leave
      </button>
    </>
  )
}

function buildRouter(
  history: ReturnType<typeof createMemoryHistory>,
  fallback: string,
) {
  function BackButton() {
    const { goBack } = useAppNavigation(fallback)
    return (
      <button type="button" onClick={goBack}>
        Back
      </button>
    )
  }
  function Root() {
    useNavigationTracker()
    return (
      <>
        <BackButton />
        <Blocker />
        <Outlet />
      </>
    )
  }
  const rootRoute = createRootRoute({ component: Root })
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: '/' }),
    createRoute({ getParentRoute: () => rootRoute, path: '/shopping' }),
    createRoute({ getParentRoute: () => rootRoute, path: '/items/$id/tags' }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/settings/household/tags',
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/settings/household/tags/$id',
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/settings/household/vendors',
    }),
  ])
  return createRouter({ routeTree, history })
}

type TestRouter = ReturnType<typeof buildRouter>

async function openApp(initialEntry: string, fallback = '/') {
  const app = await openDocument(
    createMemoryHistory({ initialEntries: [initialEntry] }),
    fallback,
  )
  return app.router
}

/**
 * Mounts the app on `history`: one page load ("document"). A new memory
 * history is a new document (its index starts again at 0). The same history
 * object again is a reload of that document, or the browser's Back into it.
 */
async function openDocument(
  history: ReturnType<typeof createMemoryHistory>,
  fallback = '/',
) {
  const router = buildRouter(history, fallback)
  const { unmount } = render(<RouterProvider router={router} />)
  await screen.findByRole('button', { name: 'Back' })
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

async function pressBack(router: TestRouter) {
  await userEvent.setup().click(screen.getByRole('button', { name: 'Back' }))
  await settle(router)
}

function shown(router: TestRouter): string {
  return router.state.location.pathname + router.state.location.searchStr
}

function storedUrls(): string[] {
  const list: NavigationEntry[] = JSON.parse(
    sessionStorage.getItem(STORAGE_KEY) ?? '[]',
  )
  return list.map((entry) => entry.url)
}

describe('useAppNavigation (real router, tracker at the root)', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  afterEach(() => {
    cleanup()
    sessionStorage.clear()
  })

  it("user who used the browser's Back from the Tags list and then the app's Back on the item lands on Pantry", async () => {
    // Given Pantry with a search, the item's Tags tab, then the Tags list
    const router = await openApp('/?q=milk')
    await go(router, () => router.history.push('/items/i1/tags'))
    await go(router, () => router.history.push('/settings/household/tags'))

    // And user presses the browser's Back: the item's Tags tab shows again
    await go(router, () => router.history.back())
    expect(shown(router)).toBe('/items/i1/tags')

    // When user presses the app's Back on the item
    await pressBack(router)

    // Then Pantry shows with its search string, not the Tags list
    expect(router.state.location.pathname).toBe('/')
    expect(router.state.location.searchStr).toBe('?q=milk')
    expect(storedUrls()).toEqual(['/?q=milk'])
  })

  it("user who used the browser's Back into an earlier page load and then the app's Back lands on Pantry", async () => {
    // Given page load A: Pantry with a search, then the item's Tags tab
    const historyA = createMemoryHistory({ initialEntries: ['/?q=milk'] })
    const a = await openDocument(historyA)
    await go(a.router, () => a.router.history.push('/items/i1/tags'))
    a.unmount()

    // And page load B (a full load, so its index starts again at 0): the Tags list
    const b = await openDocument(
      createMemoryHistory({ initialEntries: ['/settings/household/tags'] }),
    )
    expect(storedUrls()).toEqual([
      '/?q=milk',
      '/items/i1/tags',
      '/settings/household/tags',
    ])
    b.unmount()

    // And the browser's Back loads A's item page again. Its index (1) is
    // larger than B's (0), so only its key can tell that it is an older page.
    const again = await openDocument(historyA)
    expect(shown(again.router)).toBe('/items/i1/tags')

    // When user presses the app's Back on the item
    await pressBack(again.router)

    // Then Pantry shows with its search string, not the Tags list
    expect(again.router.state.location.pathname).toBe('/')
    expect(again.router.state.location.searchStr).toBe('?q=milk')
  })

  it('user who goes Back twice from a tag lands on the item tab, not in a loop', async () => {
    // Given Pantry, the item's Tags tab, the Tags list, then one tag
    const router = await openApp('/')
    await go(router, () => router.history.push('/items/i1/tags'))
    await go(router, () => router.history.push('/settings/household/tags'))
    await go(router, () => router.history.push('/settings/household/tags/t1'))

    // When user presses Back on the tag
    await pressBack(router)

    // Then the Tags list shows, and it is stored once (the push of Back
    // updated its entry in place; it did not add the list again)
    expect(shown(router)).toBe('/settings/household/tags')
    expect(storedUrls()).toEqual([
      '/',
      '/items/i1/tags',
      '/settings/household/tags',
    ])

    // When user presses Back on the list
    await pressBack(router)

    // Then the item's Tags tab shows, not the tag again
    expect(shown(router)).toBe('/items/i1/tags')
    expect(storedUrls()).toEqual(['/', '/items/i1/tags'])

    // When user presses Back on the item
    await pressBack(router)

    // Then Pantry shows
    expect(shown(router)).toBe('/')
    expect(storedUrls()).toEqual(['/'])
  })

  it('user goes Back from the Vendors list to the item, past the Tags list at the same level', async () => {
    // Given Pantry, the item's Tags tab, the Tags list, then the Vendors list
    const router = await openApp('/')
    await go(router, () => router.history.push('/items/i1/tags'))
    await go(router, () => router.history.push('/settings/household/tags'))
    await go(router, () => router.history.push('/settings/household/vendors'))

    // When user presses Back on the Vendors list
    await pressBack(router)

    // Then the item shows: the Tags list is at the same level, so it is skipped
    expect(shown(router)).toBe('/items/i1/tags')
    expect(storedUrls()).toEqual(['/', '/items/i1/tags'])
  })

  it('user goes to the fallback with its search string when the history is empty', async () => {
    // Given a tag page opened from a link: the history holds only this page
    const router = await openApp(
      '/settings/household/tags/t1',
      '/shopping?sort=recent&dir=desc',
    )
    expect(storedUrls()).toEqual(['/settings/household/tags/t1'])

    // When user presses Back
    await pressBack(router)

    // Then the fallback shows with its search string, and it is the only entry
    expect(router.state.location.pathname).toBe('/shopping')
    expect(router.state.location.searchStr).toBe('?sort=recent&dir=desc')
    expect(storedUrls()).toEqual(['/shopping?sort=recent&dir=desc'])
  })
})

// Gap G4 follow-up (docs/global/bugs/2026-12-13-bug-goback-after-cancel.md):
// a blocker (the unsaved note dialog) holds the push of Back, and Cancel
// drops it. The stored history must stay as it was.
describe('useAppNavigation when a blocker holds the push (Cancel)', () => {
  beforeEach(() => {
    sessionStorage.clear()
    blockState.on = false
  })

  afterEach(() => {
    cleanup()
    sessionStorage.clear()
    blockState.on = false
  })

  async function cancelHeldBack(router: TestRouter) {
    blockState.on = true
    await userEvent.setup().click(screen.getByRole('button', { name: 'Back' }))
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Cancel leave' }))
    await settle(router)
    blockState.on = false
  }

  it('user who cancels Back keeps the page history, and Back from the next page returns to it', async () => {
    // Given the Tags list, then one tag
    const router = await openApp('/settings/household/tags')
    await go(router, () => router.history.push('/settings/household/tags/t1'))

    // When user presses Back, and Cancel in the dialog
    await cancelHeldBack(router)

    // Then the tag still shows, and the history still holds it
    expect(shown(router)).toBe('/settings/household/tags/t1')
    expect(storedUrls()).toEqual([
      '/settings/household/tags',
      '/settings/household/tags/t1',
    ])

    // When user opens an item from the tag, then presses Back on the item
    await go(router, () => router.history.push('/items/i1/tags'))
    await pressBack(router)

    // Then the tag shows again (the item's opener), not the Tags list
    expect(shown(router)).toBe('/settings/household/tags/t1')
  })

  it('user who cancels a Back that would go to the fallback still returns to the page from the next one', async () => {
    // Given a tag opened straight from a link (nothing before it)
    const router = await openApp('/settings/household/tags/t1', '/shopping')

    // When user presses Back (it would go to the fallback), and Cancel
    await cancelHeldBack(router)

    // Then the history still holds the tag
    expect(storedUrls()).toEqual(['/settings/household/tags/t1'])

    // When user opens an item from the tag, then presses Back on the item
    await go(router, () => router.history.push('/items/i1/tags'))
    await pressBack(router)

    // Then the tag shows again, not the fallback
    expect(shown(router)).toBe('/settings/household/tags/t1')
  })

  it('user who presses Discard after Back lands on the target, and the history is cut', async () => {
    // Given the Tags list, then one tag
    const router = await openApp('/settings/household/tags')
    await go(router, () => router.history.push('/settings/household/tags/t1'))

    // When user presses Back, and Discard in the dialog
    blockState.on = true
    await userEvent.setup().click(screen.getByRole('button', { name: 'Back' }))
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Discard leave' }))
    await settle(router)
    blockState.on = false

    // Then the Tags list shows, stored once
    expect(shown(router)).toBe('/settings/household/tags')
    expect(storedUrls()).toEqual(['/settings/household/tags'])
  })
})
