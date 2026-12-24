// src/hooks/useUrlSearchAndFilters.test.ts

import { act, renderHook } from '@testing-library/react'
import type { Mock } from 'vitest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { callArgs } from '@/test/narrow'
import { useUrlSearchAndFilters } from './useUrlSearchAndFilters'

// The only two slices of TanStack Router this hook touches:
// `useRouterState({ select })` over `state.location.searchStr`
// (src/hooks/useUrlSearchAndFilters.ts:16-18) and
// `router.history.replace(router.state.location.pathname + …)` (lines 57-58).
type RouterStateStub = {
  location: { search: string; searchStr: string; pathname: string }
}
type RouterStub = {
  state: RouterStateStub
  history: { replace: (to: string) => void }
}
type RouterStateOptionsStub = { select: (state: RouterStateStub) => string }

// Mock TanStack Router.
//
// The mocks are these two local `vi.fn`s rather than `vi.mocked(useRouterState)`.
// `vi.mocked` keeps the REAL signature, and `useRouterState`'s real signature
// collapses to `(opts?: UseRouterStateOptions<AnyRouter, unknown, boolean>) =>
// RouterState<any, MakeRouteMatchUnion>` once its generics are erased. An
// implementation that selects off a small stub is not assignable to that, so the
// test would have to build a whole `RouterState` or cast. Local `vi.fn`s with the
// stub signatures need neither, and they also removed the pre-existing
// `as ReturnType<typeof useRouter>` cast.
//
// The factory's arrow bodies reference them, not the factory itself, so they are
// initialised by the time the hook calls them — the same pattern as
// `src/hooks/useTags.test.ts`.
const mockUseRouter = vi.fn<() => RouterStub>()
const mockUseRouterState = vi.fn<(opts: RouterStateOptionsStub) => string>()

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => mockUseRouter(),
  useRouterState: (opts: RouterStateOptionsStub) => mockUseRouterState(opts),
}))

describe('useUrlSearchAndFilters', () => {
  let mockHistoryReplace: Mock<(to: string) => void>
  let mockRouterState: RouterStateStub

  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()

    mockHistoryReplace = vi.fn<(to: string) => void>()
    mockRouterState = {
      location: {
        search: '',
        get searchStr() {
          return this.search
        },
        pathname: '/',
      },
    }

    mockUseRouter.mockReturnValue({
      state: mockRouterState,
      history: { replace: mockHistoryReplace },
    })

    mockUseRouterState.mockImplementation(({ select }) =>
      select(mockRouterState),
    )
  })

  it('returns empty defaults when URL has no params', () => {
    // Given no URL params
    const { result } = renderHook(() => useUrlSearchAndFilters())

    // Then defaults are empty
    expect(result.current.search).toBe('')
    expect(result.current.filterState).toEqual({})
    expect(result.current.isFiltersVisible).toBe(false)
    expect(result.current.isTagsVisible).toBe(false)
  })

  it('reads search query from URL', () => {
    // Given ?q=apple in the URL
    mockRouterState.location.search = '?q=apple'

    const { result } = renderHook(() => useUrlSearchAndFilters())

    expect(result.current.search).toBe('apple')
  })

  it('reads isFiltersVisible from URL', () => {
    // Given ?filters=1 in the URL
    mockRouterState.location.search = '?filters=1'

    const { result } = renderHook(() => useUrlSearchAndFilters())

    expect(result.current.isFiltersVisible).toBe(true)
  })

  it('reads isTagsVisible from URL', () => {
    // Given ?tags=1 in the URL
    mockRouterState.location.search = '?tags=1'

    const { result } = renderHook(() => useUrlSearchAndFilters())

    expect(result.current.isTagsVisible).toBe(true)
  })

  it('reads filterState from URL', () => {
    // Given ?f_type-1=tag-a,tag-b in the URL
    mockRouterState.location.search = '?f_type-1=tag-a%2Ctag-b'

    const { result } = renderHook(() => useUrlSearchAndFilters())

    expect(result.current.filterState).toEqual({
      'type-1': ['tag-a', 'tag-b'],
    })
  })

  it('reads multiple filter params from URL', () => {
    // Given multiple filter params
    mockRouterState.location.search = '?f_type-1=tag-a&f_type-2=tag-c'

    const { result } = renderHook(() => useUrlSearchAndFilters())

    expect(result.current.filterState).toEqual({
      'type-1': ['tag-a'],
      'type-2': ['tag-c'],
    })
  })

  it('setSearch updates URL', () => {
    // Given no URL params
    const { result } = renderHook(() => useUrlSearchAndFilters())

    // When setSearch is called
    act(() => {
      result.current.setSearch('apple')
    })

    // Then URL is updated
    expect(mockHistoryReplace).toHaveBeenCalledWith('/?q=apple')
  })

  it('setSearch removes q param when empty', () => {
    // Given ?q=apple in the URL
    mockRouterState.location.search = '?q=apple'

    const { result } = renderHook(() => useUrlSearchAndFilters())

    // When setSearch is called with empty string
    act(() => {
      result.current.setSearch('')
    })

    // Then URL param is removed
    expect(mockHistoryReplace).toHaveBeenCalledWith('/')
  })

  it('setFilterState updates URL with filter params', () => {
    // Given no URL params
    const { result } = renderHook(() => useUrlSearchAndFilters())

    // When setFilterState is called
    act(() => {
      result.current.setFilterState({
        'type-1': ['tag-a', 'tag-b'],
      })
    })

    // Then URL includes filter params
    expect(mockHistoryReplace).toHaveBeenCalledWith(
      expect.stringContaining('f_type-1='),
    )
  })

  it('setFilterState replaces existing filter params', () => {
    // Given ?f_type-1=tag-a in the URL
    mockRouterState.location.search = '?f_type-1=tag-a'

    const { result } = renderHook(() => useUrlSearchAndFilters())

    // When setFilterState is called with new state
    act(() => {
      result.current.setFilterState({ 'type-2': ['tag-c'] })
    })

    const callArg = callArgs(mockHistoryReplace.mock, 0)[0]
    // Old param is removed, new param is added
    expect(callArg).not.toContain('f_type-1')
    expect(callArg).toContain('f_type-2')
  })

  it('setFilterState removes filter params when state is empty', () => {
    // Given filter params in URL
    mockRouterState.location.search = '?f_type-1=tag-a'

    const { result } = renderHook(() => useUrlSearchAndFilters())

    // When setFilterState is called with empty state
    act(() => {
      result.current.setFilterState({})
    })

    expect(mockHistoryReplace).toHaveBeenCalledWith('/')
  })

  it('setIsFiltersVisible adds filters param', () => {
    const { result } = renderHook(() => useUrlSearchAndFilters())

    act(() => {
      result.current.setIsFiltersVisible(true)
    })

    expect(mockHistoryReplace).toHaveBeenCalledWith('/?filters=1')
  })

  it('setIsFiltersVisible removes filters param when false', () => {
    mockRouterState.location.search = '?filters=1'

    const { result } = renderHook(() => useUrlSearchAndFilters())

    act(() => {
      result.current.setIsFiltersVisible(false)
    })

    expect(mockHistoryReplace).toHaveBeenCalledWith('/')
  })

  it('setIsTagsVisible adds tags param', () => {
    const { result } = renderHook(() => useUrlSearchAndFilters())

    act(() => {
      result.current.setIsTagsVisible(true)
    })

    expect(mockHistoryReplace).toHaveBeenCalledWith('/?tags=1')
  })

  it('setIsTagsVisible removes tags param when false', () => {
    mockRouterState.location.search = '?tags=1'

    const { result } = renderHook(() => useUrlSearchAndFilters())

    act(() => {
      result.current.setIsTagsVisible(false)
    })

    expect(mockHistoryReplace).toHaveBeenCalledWith('/')
  })

  it('preserves existing URL params when updating one param', () => {
    // Given ?q=apple&filters=1 in the URL
    mockRouterState.location.search = '?q=apple&filters=1'

    const { result } = renderHook(() => useUrlSearchAndFilters())

    // When tags param is added
    act(() => {
      result.current.setIsTagsVisible(true)
    })

    const callArg = callArgs(mockHistoryReplace.mock, 0)[0]
    // Both existing params and new param are present
    expect(callArg).toContain('q=apple')
    expect(callArg).toContain('filters=1')
    expect(callArg).toContain('tags=1')
  })

  it('selectedVendorIds reads from ?f_vendor= param', () => {
    mockRouterState.location.search = '?f_vendor=v1%2Cv2'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    expect(result.current.selectedVendorIds).toEqual(['v1', 'v2'])
  })

  it('selectedVendorIds is empty when no f_vendor param', () => {
    const { result } = renderHook(() => useUrlSearchAndFilters())
    expect(result.current.selectedVendorIds).toEqual([])
  })

  it('filterState does NOT include vendor key', () => {
    mockRouterState.location.search = '?f_vendor=v1&f_type-1=tag-a'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    expect(result.current.filterState).toEqual({ 'type-1': ['tag-a'] })
    expect(result.current.filterState.vendor).toBeUndefined()
  })

  it('selectedRecipeIds reads from ?f_recipe= param', () => {
    mockRouterState.location.search = '?f_recipe=r1'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    expect(result.current.selectedRecipeIds).toEqual(['r1'])
  })

  it('filterState does NOT include recipe key', () => {
    mockRouterState.location.search = '?f_recipe=r1&f_type-1=tag-a'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    expect(result.current.filterState).toEqual({ 'type-1': ['tag-a'] })
    expect(result.current.filterState.recipe).toBeUndefined()
  })

  it('toggleVendorId adds vendor to f_vendor param', () => {
    const { result } = renderHook(() => useUrlSearchAndFilters())
    act(() => {
      result.current.toggleVendorId('v1')
    })
    expect(mockHistoryReplace).toHaveBeenCalledWith(
      expect.stringContaining('f_vendor=v1'),
    )
  })

  it('toggleVendorId removes vendor when already selected', () => {
    mockRouterState.location.search = '?f_vendor=v1%2Cv2'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    act(() => {
      result.current.toggleVendorId('v1')
    })
    const callArg = callArgs(mockHistoryReplace.mock, 0)[0]
    expect(callArg).not.toContain('v1')
    expect(callArg).toContain('v2')
  })

  it('toggleVendorId removes f_vendor param when last vendor deselected', () => {
    mockRouterState.location.search = '?f_vendor=v1'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    act(() => {
      result.current.toggleVendorId('v1')
    })
    expect(mockHistoryReplace).toHaveBeenCalledWith('/')
  })

  it('clearVendorIds removes f_vendor param', () => {
    mockRouterState.location.search = '?f_vendor=v1%2Cv2'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    act(() => {
      result.current.clearVendorIds()
    })
    expect(mockHistoryReplace).toHaveBeenCalledWith('/')
  })

  it('toggleRecipeId adds recipe to f_recipe param', () => {
    const { result } = renderHook(() => useUrlSearchAndFilters())
    act(() => {
      result.current.toggleRecipeId('r1')
    })
    expect(mockHistoryReplace).toHaveBeenCalledWith(
      expect.stringContaining('f_recipe=r1'),
    )
  })

  it('clearRecipeIds removes f_recipe param', () => {
    mockRouterState.location.search = '?f_recipe=r1'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    act(() => {
      result.current.clearRecipeIds()
    })
    expect(mockHistoryReplace).toHaveBeenCalledWith('/')
  })

  it('reads the Effects axis from f_effects, f_evidence and f_strongest', () => {
    mockRouterState.location.search =
      '?f_effects=b%3Ainflammation%3Alowers&f_evidence=review&f_strongest=mixed&f_type-1=tag-a'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    expect(result.current.effectPicks).toEqual([
      { effectRef: 'b:inflammation', direction: 'lowers' },
    ])
    expect(result.current.minEvidence).toBe('review')
    expect(result.current.strongestLevel).toBe('mixed')
    // The Effects params are not tag types
    expect(result.current.filterState).toEqual({ 'type-1': ['tag-a'] })
  })

  it('toggleEffectPick adds a pick and lets the level button go', () => {
    mockRouterState.location.search = '?f_strongest=mixed'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    act(() => {
      result.current.toggleEffectPick({
        effectRef: 'b:sleep',
        direction: 'raises',
      })
    })
    const url = callArgs(mockHistoryReplace.mock, 0)[0]
    expect(decodeURIComponent(url)).toContain('f_effects=b:sleep:raises')
    expect(url).not.toContain('f_strongest')
  })

  it('toggleEffectPick on the last pick removes the evidence choice too', () => {
    mockRouterState.location.search =
      '?f_effects=b%3Asleep%3Araises&f_evidence=authorised'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    act(() => {
      result.current.toggleEffectPick({
        effectRef: 'b:sleep',
        direction: 'raises',
      })
    })
    expect(mockHistoryReplace).toHaveBeenCalledWith('/')
  })

  it('setFilterState keeps the Effects params', () => {
    mockRouterState.location.search = '?f_effects=b%3Asleep%3Araises'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    act(() => {
      result.current.setFilterState({})
    })
    expect(callArgs(mockHistoryReplace.mock, 0)[0]).toContain('f_effects=')
  })

  it('clearAllFilters removes the Effects params', () => {
    mockRouterState.location.search =
      '?f_effects=b%3Asleep%3Araises&f_evidence=review&f_strongest=review'
    const { result } = renderHook(() => useUrlSearchAndFilters())
    act(() => {
      result.current.clearAllFilters()
    })
    expect(mockHistoryReplace).toHaveBeenCalledWith('/')
  })

  it('setSearch does NOT write to sessionStorage', () => {
    // Given no URL params
    const { result } = renderHook(() => useUrlSearchAndFilters())

    // When setSearch is called
    act(() => {
      result.current.setSearch('apple')
    })

    // Then sessionStorage is NOT written (no cross-page carry-over)
    expect(sessionStorage.getItem('item-list-search-prefs')).toBeNull()
  })

  it('does NOT seed URL from sessionStorage on mount', () => {
    // Given sessionStorage has old prefs from another page
    sessionStorage.setItem('item-list-search-prefs', 'q=old')
    // And URL has no params

    const { result } = renderHook(() => useUrlSearchAndFilters())

    // Then URL is NOT seeded from sessionStorage (pages are independent)
    expect(result.current.search).toBe('')
    expect(mockHistoryReplace).not.toHaveBeenCalled()
  })

  it('clearAllFilters removes all f_ params but preserves q, filters, tags params', () => {
    mockRouterState.location.search =
      '?q=apple&filters=1&f_vendor=v1&f_recipe=r1&f_type-1=tag-a'
    const { result } = renderHook(() => useUrlSearchAndFilters())

    act(() => {
      result.current.clearAllFilters()
    })

    expect(mockHistoryReplace).toHaveBeenCalledTimes(1)
    const callArg = callArgs(mockHistoryReplace.mock, 0)[0]
    expect(callArg).not.toContain('f_vendor')
    expect(callArg).not.toContain('f_recipe')
    expect(callArg).not.toContain('f_type-1')
    expect(callArg).toContain('q=apple')
    expect(callArg).toContain('filters=1')
  })

  describe('the Consumable filter', () => {
    it('is All when the URL has no param, or an unknown value', () => {
      const { result, rerender } = renderHook(() => useUrlSearchAndFilters())
      expect(result.current.consumableFilter).toBe('all')

      mockRouterState.location.search = '?f_consumable=maybe'
      rerender()
      expect(result.current.consumableFilter).toBe('all')
    })

    it('reads yes and no from the URL', () => {
      mockRouterState.location.search = '?f_consumable=yes'
      const { result, rerender } = renderHook(() => useUrlSearchAndFilters())
      expect(result.current.consumableFilter).toBe('consumable')

      mockRouterState.location.search = '?f_consumable=no'
      rerender()
      expect(result.current.consumableFilter).toBe('notConsumable')
    })

    it('is not read as a tag type filter', () => {
      mockRouterState.location.search = '?f_consumable=no&f_type-1=tag-a'
      const { result } = renderHook(() => useUrlSearchAndFilters())
      expect(result.current.filterState).toEqual({ 'type-1': ['tag-a'] })
    })

    it('setConsumableFilter writes the param and All removes it', () => {
      mockRouterState.location.search = '?q=apple'
      const { result } = renderHook(() => useUrlSearchAndFilters())

      act(() => {
        result.current.setConsumableFilter('notConsumable')
      })
      expect(callArgs(mockHistoryReplace.mock, 0)[0]).toBe(
        '/?q=apple&f_consumable=no',
      )

      mockRouterState.location.search = '?q=apple&f_consumable=no'
      const { result: second } = renderHook(() => useUrlSearchAndFilters())
      act(() => {
        second.current.setConsumableFilter('all')
      })
      expect(callArgs(mockHistoryReplace.mock, 1)[0]).toBe('/?q=apple')
    })

    it('a tag filter change keeps the Consumable param', () => {
      mockRouterState.location.search = '?f_consumable=yes&f_type-1=tag-a'
      const { result } = renderHook(() => useUrlSearchAndFilters())

      act(() => {
        result.current.setFilterState({ 'type-2': ['tag-b'] })
      })
      const url = callArgs(mockHistoryReplace.mock, 0)[0]
      expect(url).toContain('f_consumable=yes')
      expect(url).not.toContain('f_type-1')
    })
  })

  describe('the Unit filter', () => {
    it('is All with no param or a broken one', () => {
      const { result, rerender } = renderHook(() => useUrlSearchAndFilters())
      expect(result.current.trackingUnitFilter).toEqual({ kind: 'all' })

      mockRouterState.location.search = '?f_unit=fr%3Ag'
      rerender()
      expect(result.current.trackingUnitFilter).toEqual({ kind: 'all' })
    })

    it('user can keep a unit choice in the URL and read it back', () => {
      // Given a list URL with a search
      mockRouterState.location.search = '?q=rice'
      const { result } = renderHook(() => useUrlSearchAndFilters())

      // When the user picks the unit { en: 'g', tw: '克' }
      act(() => {
        result.current.setTrackingUnitFilter({
          kind: 'measurement',
          unit: { en: 'g', tw: '克' },
        })
      })

      // Then the URL holds the whole name map
      const url = callArgs(mockHistoryReplace.mock, 0)[0]
      const search = url.slice(url.indexOf('?'))
      expect(new URLSearchParams(search).get('f_unit')).toBe('en:g|tw:克')

      // And reading that URL gives the same choice back
      mockRouterState.location.search = search
      const { result: second } = renderHook(() => useUrlSearchAndFilters())
      expect(second.current.trackingUnitFilter).toEqual({
        kind: 'measurement',
        unit: { en: 'g', tw: '克' },
      })
      // It is not read as a tag type filter
      expect(second.current.filterState).toEqual({})

      // When the user picks All, the param goes
      act(() => {
        second.current.setTrackingUnitFilter({ kind: 'all' })
      })
      expect(callArgs(mockHistoryReplace.mock, 1)[0]).toBe('/?q=rice')
    })

    it('reads package, and keeps it across a tag filter change', () => {
      mockRouterState.location.search = '?f_unit=package&f_type-1=tag-a'
      const { result } = renderHook(() => useUrlSearchAndFilters())
      expect(result.current.trackingUnitFilter).toEqual({ kind: 'package' })

      act(() => {
        result.current.setFilterState({})
      })
      expect(callArgs(mockHistoryReplace.mock, 0)[0]).toBe('/?f_unit=package')
    })

    it('clearAllFilters removes it', () => {
      mockRouterState.location.search = '?q=a&f_unit=package'
      const { result } = renderHook(() => useUrlSearchAndFilters())
      act(() => {
        result.current.clearAllFilters()
      })
      expect(callArgs(mockHistoryReplace.mock, 0)[0]).toBe('/?q=a')
    })
  })
})
