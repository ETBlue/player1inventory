import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { entriesFromUrls, type NavigationEntry } from '@/lib/navigationHistory'
import { useAppNavigation } from './useAppNavigation'

// The subset of the router `useAppNavigation` actually reads:
// `router.state.location.pathname` and `.searchStr`, and
// `router.history.push` and `.subscribe`. The real `useRouter()` returns the whole
// `AnyRouter` instance, so a two-field fake is not assignable to it. Declaring
// the subset lets the fake be TYPED instead of cast — and nothing below calls
// `vi.mocked(useRouter)`, which is what would pull the full type back in.
type Listener = (args: {
  location: { pathname: string; search: string }
}) => void
interface HistoryStub {
  push: (url: string) => void
  subscribe: (listener: Listener) => () => void
}
interface RouterStub {
  history: HistoryStub
  state: { location: { pathname: string; searchStr?: string } }
}

/**
 * A history whose push calls `mocks.historyPush` and then tells its
 * listeners, like `@tanstack/history` after a push that landed. With
 * `blocked`, the push is recorded but never lands (a blocker held it, and
 * the person pressed Cancel), so no listener is told.
 */
function fakeHistory({ blocked = false } = {}): HistoryStub {
  const listeners = new Set<Listener>()
  return {
    push: (url) => {
      mocks.historyPush(url)
      if (blocked) return
      const [pathname = url, query] = url.split('?')
      for (const listener of [...listeners]) {
        listener({ location: { pathname, search: query ? `?${query}` : '' } })
      }
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

// `vi.mock` factories are hoisted above every import, so the mocks they hand
// out have to be created in a `vi.hoisted` block. Each one carries its REAL
// implementation signature, which is what makes the assertions below type-check
// (a bare `vi.fn()` is `Mock<Procedure | Constructable>` and matches nothing).
const mocks = vi.hoisted(() => ({
  historyPush: vi.fn<(url: string) => void>(),
  useRouter: vi.fn<() => RouterStub>(),
  loadNavigationHistory: vi.fn<() => NavigationEntry[]>(),
  saveNavigationHistory: vi.fn<(history: NavigationEntry[]) => void>(),
}))

vi.mock('@/lib/sessionStorage', () => ({
  loadNavigationHistory: mocks.loadNavigationHistory,
  saveNavigationHistory: mocks.saveNavigationHistory,
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: mocks.useRouter,
}))

describe('useAppNavigation', () => {
  const mockHistoryPush = mocks.historyPush
  const mockUseRouter = mocks.useRouter
  const mockLoadNavigationHistory = mocks.loadNavigationHistory
  const mockSaveNavigationHistory = mocks.saveNavigationHistory

  beforeEach(() => {
    // `clearAllMocks` drops call records but KEEPS a `mockReturnValue` set by a
    // previous test, so both defaults are re-armed here. Every test below
    // overrides both anyway.
    vi.clearAllMocks()

    mockUseRouter.mockReturnValue({
      history: fakeHistory(),
      state: { location: { pathname: '/current-page' } },
    })
    mockLoadNavigationHistory.mockReturnValue([])
  })

  it('user can navigate back skipping /new pages in history', () => {
    // Given history has a /new page before the list page
    mockLoadNavigationHistory.mockReturnValue(
      entriesFromUrls([
        '/settings/household/recipes',
        '/settings/household/recipes/new',
      ]),
    )
    mockUseRouter.mockReturnValue({
      history: fakeHistory(),
      state: { location: { pathname: '/settings/household/recipes/abc' } },
    })

    // When user calls goBack
    const { result } = renderHook(() =>
      useAppNavigation('/settings/household/recipes'),
    )
    result.current.goBack()

    // Then navigates to the list page using history.push to preserve full URL
    expect(mockHistoryPush).toHaveBeenCalledWith('/settings/household/recipes')
  })

  it('user can navigate back when only /new pages are in history', () => {
    // Given history only has a /new page
    mockLoadNavigationHistory.mockReturnValue(
      entriesFromUrls(['/settings/household/recipes/new']),
    )
    mockUseRouter.mockReturnValue({
      history: fakeHistory(),
      state: { location: { pathname: '/settings/household/recipes/abc' } },
    })

    // When user calls goBack with fallback
    const { result } = renderHook(() =>
      useAppNavigation('/settings/household/recipes'),
    )
    result.current.goBack()

    // Then pushes the fallback path, and the history is emptied
    expect(mockHistoryPush).toHaveBeenCalledWith('/settings/household/recipes')
    expect(mockSaveNavigationHistory).toHaveBeenCalledWith([])
  })

  it('user can navigate back when history is empty and fallback provided', () => {
    // Given empty history and a fallback path
    mockLoadNavigationHistory.mockReturnValue([])
    mockUseRouter.mockReturnValue({
      history: fakeHistory(),
      state: { location: { pathname: '/settings/household/recipes/abc' } },
    })

    // When user calls goBack with fallback
    const { result } = renderHook(() => useAppNavigation('/settings'))
    result.current.goBack()

    // Then pushes the fallback path
    expect(mockHistoryPush).toHaveBeenCalledWith('/settings')
  })

  it('user can navigate back when history is empty and no fallback provided', () => {
    // Given empty history and no fallback
    mockLoadNavigationHistory.mockReturnValue([])
    mockUseRouter.mockReturnValue({
      history: fakeHistory(),
      state: { location: { pathname: '/settings/household/recipes/abc' } },
    })

    // When user calls goBack without fallback
    const { result } = renderHook(() => useAppNavigation())
    result.current.goBack()

    // Then pushes the default home path
    expect(mockHistoryPush).toHaveBeenCalledWith('/')
  })

  it('user can navigate back to full URL including search params', () => {
    // Given history has a full URL with search params
    mockLoadNavigationHistory.mockReturnValue(
      entriesFromUrls(['/?q=milk&f_tag1=abc', '/items/123']),
    )
    mockUseRouter.mockReturnValue({
      history: fakeHistory(),
      state: { location: { pathname: '/items/123' } },
    })

    // When user calls goBack
    const { result } = renderHook(() => useAppNavigation())
    result.current.goBack()

    // Then navigates to full URL preserving search params
    expect(mockHistoryPush).toHaveBeenCalledWith('/?q=milk&f_tag1=abc')
  })
  it('saves the cut history when the push lands', () => {
    // Given Pantry, then the item, then the Tags list
    mockLoadNavigationHistory.mockReturnValue(
      entriesFromUrls([
        '/?q=milk',
        '/items/i1/tags',
        '/settings/household/tags',
      ]),
    )
    mockUseRouter.mockReturnValue({
      history: fakeHistory(),
      state: {
        location: { pathname: '/settings/household/tags', searchStr: '' },
      },
    })

    // When user goes back from the Tags list
    const { result } = renderHook(() => useAppNavigation('/settings'))
    result.current.goBack()

    // Then the item is pushed, and the history is cut after it
    expect(mockHistoryPush).toHaveBeenCalledWith('/items/i1/tags')
    expect(mockSaveNavigationHistory).toHaveBeenCalledWith(
      entriesFromUrls(['/?q=milk', '/items/i1/tags']),
    )
  })

  it('user who cancels a held Back keeps the stored history', () => {
    // Given the Tags list, then one tag, and a blocker that holds the push
    // (an unsaved note: the person presses Cancel in the dialog)
    mockLoadNavigationHistory.mockReturnValue(
      entriesFromUrls([
        '/settings/household/tags',
        '/settings/household/tags/t1',
      ]),
    )
    mockUseRouter.mockReturnValue({
      history: fakeHistory({ blocked: true }),
      state: {
        location: { pathname: '/settings/household/tags/t1', searchStr: '' },
      },
    })

    // When user presses Back
    const { result } = renderHook(() =>
      useAppNavigation('/settings/household/tags'),
    )
    result.current.goBack()

    // Then the push was tried, and the history was not cut
    expect(mockHistoryPush).toHaveBeenCalledWith('/settings/household/tags')
    expect(mockSaveNavigationHistory).not.toHaveBeenCalled()
  })

  it('pushes a fallback with its search string', () => {
    // Given an empty history on a cart page
    mockLoadNavigationHistory.mockReturnValue([])
    mockUseRouter.mockReturnValue({
      history: fakeHistory(),
      state: { location: { pathname: '/shopping/v1', searchStr: '' } },
    })

    // When user goes back with a fallback that has a search string
    const { result } = renderHook(() =>
      useAppNavigation('/shopping?sort=recent&dir=desc'),
    )
    result.current.goBack()

    // Then the whole URL is pushed, search string included
    expect(mockHistoryPush).toHaveBeenCalledWith(
      '/shopping?sort=recent&dir=desc',
    )
  })
})
