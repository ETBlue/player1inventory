// The draft of a Settings Items tab (location items tab plan, task W2.3).
// Design: docs/features/locations/2026-12-18-location-items-tab-design.md,
// sections 3 and 5 (the role table).
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  type ItemTickDraftOptions,
  idsToPress,
  useItemTickDraft,
} from './useItemTickDraft'

const ALL = ['a', 'b', 'c', 'd']

function render(saved: string[], options: ItemTickDraftOptions = {}) {
  return renderHook(({ saved }) => useItemTickDraft(saved, ALL, options), {
    initialProps: { saved },
  })
}

describe('idsToPress', () => {
  it('presses only the rows that differ and may be pressed', () => {
    const ticked = new Set(['a'])
    expect(
      idsToPress(
        ['a', 'b', 'c'],
        true,
        (id) => ticked.has(id),
        (id) => id !== 'c',
      ),
    ).toEqual(['b'])
  })
})

describe('useItemTickDraft', () => {
  it('a participant cannot untick a saved tick', () => {
    // Given 'a' is saved and saved ticks may not be removed
    const { result } = render(['a'], { canRemoveSaved: false })

    // When the person presses 'a'
    act(() => result.current.press('a'))

    // Then 'a' stays ticked and the draft is clean
    expect(result.current.isTicked('a')).toBe(true)
    expect(result.current.canPress('a')).toBe(false)
    expect(result.current.dirty).toBe(false)
  })

  it('a participant can untick a tick of their own draft', () => {
    const { result } = render(['a'], { canRemoveSaved: false })
    act(() => result.current.press('b'))
    expect(result.current.isTicked('b')).toBe(true)
    act(() => result.current.press('b'))
    expect(result.current.isTicked('b')).toBe(false)
    expect(result.current.dirty).toBe(false)
  })

  it('select all ticks every given row, and unticks them again', () => {
    // Given 'a' saved, the search shows a, b, c
    const { result } = render(['a'])

    act(() => result.current.setMany(['a', 'b', 'c'], true))
    expect(result.current.added).toEqual(['b', 'c'])
    expect(result.current.isTicked('d')).toBe(false)

    act(() => result.current.setMany(['a', 'b', 'c'], false))
    expect(result.current.added).toEqual([])
    expect(result.current.removed).toEqual(['a'])
  })

  it('select all leaves a saved tick on for a participant', () => {
    const { result } = render(['a'], { canRemoveSaved: false })
    act(() => result.current.setMany(['a', 'b'], true))
    act(() => result.current.setMany(['a', 'b'], false))
    expect(result.current.isTicked('a')).toBe(true)
    expect(result.current.removed).toEqual([])
  })

  it('a read-only draft changes nothing', () => {
    const { result } = render(['a'], { canEdit: false })
    act(() => result.current.setMany(ALL, true))
    act(() => result.current.press('a'))
    expect(result.current.dirty).toBe(false)
  })

  it('a new saved list takes the saved ids out of the draft', () => {
    const { result, rerender } = render(['a'])
    act(() => result.current.setMany(['b', 'c'], true))
    rerender({ saved: ['a', 'b'] })
    expect(result.current.added).toEqual(['c'])
  })
})
