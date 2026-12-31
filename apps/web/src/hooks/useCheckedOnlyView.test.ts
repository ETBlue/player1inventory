import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useCheckedOnlyView } from './useCheckedOnlyView'

const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

describe('useCheckedOnlyView', () => {
  it('shows every row while off', () => {
    const { result } = renderHook(() =>
      useCheckedOnlyView(['a'], (id) => id === 'a'),
    )
    expect(result.current.on).toBe(false)
    expect(result.current.filter(rows).map((r) => r.id)).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('shows the ticked rows while on, and keeps a row unticked later', () => {
    let ticked = ['a', 'b']
    const { result, rerender } = renderHook(() =>
      useCheckedOnlyView(ticked, (id) => ticked.includes(id)),
    )
    act(() => result.current.toggle())
    expect(result.current.on).toBe(true)
    expect(result.current.filter(rows).map((r) => r.id)).toEqual(['a', 'b'])
    expect(result.current.shows('c')).toBe(false)

    // When b is unticked, it stays; when c is ticked, it shows too
    ticked = ['a', 'c']
    rerender()
    expect(result.current.filter(rows).map((r) => r.id)).toEqual([
      'a',
      'b',
      'c',
    ])

    // "Clear filter" turns it off: every row shows
    act(() => result.current.off())
    expect(result.current.on).toBe(false)
    expect(result.current.filter(rows)).toHaveLength(3)
    act(() => result.current.toggle())

    // Turned off and on again: only the rows ticked now
    act(() => result.current.toggle())
    act(() => result.current.toggle())
    expect(result.current.filter(rows).map((r) => r.id)).toEqual(['a', 'c'])
  })
})
