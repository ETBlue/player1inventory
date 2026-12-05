import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useSelectMode } from './useSelectMode'

describe('useSelectMode (bulk edit items, design B5 to B7)', () => {
  it('starts off, with nothing picked', () => {
    const { result } = renderHook(() => useSelectMode(['a', 'b']))
    expect(result.current.active).toBe(false)
    expect(result.current.pickedIds).toEqual([])
  })

  it('toggles a pick on and off', () => {
    const { result } = renderHook(() => useSelectMode(['a', 'b']))
    act(() => result.current.start())
    act(() => result.current.toggle('a'))
    expect(result.current.isPicked('a')).toBe(true)
    act(() => result.current.toggle('a'))
    expect(result.current.isPicked('a')).toBe(false)
  })

  it('Select all shown adds the shown ids and keeps hidden picks (owner answer O3)', () => {
    const { result } = renderHook(() => useSelectMode(['a', 'b', 'c']))
    act(() => result.current.start())
    // Given c picked, then hidden by a filter
    act(() => result.current.toggle('c'))
    // When Select all shown is pressed with a and b shown
    act(() => result.current.selectAllShown(['a', 'b']))
    // Then a, b and c are picked
    expect([...result.current.pickedIds].sort()).toEqual(['a', 'b', 'c'])
  })

  it('deselectShown removes the shown ids and keeps hidden picks', () => {
    const { result } = renderHook(() => useSelectMode(['a', 'b', 'c']))
    act(() => result.current.start())
    // Given a, b and c picked, then c hidden by a filter
    act(() => result.current.selectAllShown(['a', 'b', 'c']))
    // When the checked select-all box is pressed with a and b shown
    act(() => result.current.deselectShown(['a', 'b']))
    // Then only c stays picked
    expect(result.current.pickedIds).toEqual(['c'])
  })

  it('a deleted item leaves the picks', () => {
    const { result, rerender } = renderHook(({ ids }) => useSelectMode(ids), {
      initialProps: { ids: ['a', 'b'] },
    })
    act(() => result.current.start())
    act(() => result.current.selectAllShown(['a', 'b']))
    // When b is deleted (another tab, a live update)
    rerender({ ids: ['a'] })
    expect(result.current.pickedIds).toEqual(['a'])
  })

  it('Cancel ends Select mode and clears the picks', () => {
    const { result } = renderHook(() => useSelectMode(['a']))
    act(() => result.current.start())
    act(() => result.current.toggle('a'))
    act(() => result.current.end())
    expect(result.current.active).toBe(false)
    expect(result.current.pickedIds).toEqual([])
    // Starting again starts with nothing picked
    act(() => result.current.start())
    expect(result.current.pickedIds).toEqual([])
  })
})
