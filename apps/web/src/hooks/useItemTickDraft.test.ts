// The draft of a Settings Items tab (location items tab plan, task W2.3).
// Design: docs/features/locations/2026-12-18-location-items-tab-design.md,
// sections 3 and 5 (the role table).
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  cleanUpAmounts,
  type ItemTickDraftOptions,
  idsToPress,
  useItemTickDraft,
} from './useItemTickDraft'

const ALL = ['a', 'b', 'c', 'd']

function renderAmounts(
  saved: string[],
  savedAmounts: Record<string, number>,
  options: ItemTickDraftOptions = {},
) {
  return renderHook(
    ({ saved, savedAmounts }) =>
      useItemTickDraft(saved, ALL, { ...options, savedAmounts }),
    { initialProps: { saved, savedAmounts } },
  )
}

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

describe('cleanUpAmounts', () => {
  it('keeps only changed amounts of ticked ids', () => {
    const ticked = new Set(['a', 'b', 'c'])
    expect(
      cleanUpAmounts({ a: 2, b: 1, c: 5, d: 9 }, { a: 1, b: 1 }, (id) =>
        ticked.has(id),
      ),
    ).toEqual({ a: 2, c: 5 })
  })
})

describe('useItemTickDraft with canAddId', () => {
  it('a row that may not be added cannot be ticked on', () => {
    // Given 'b' may not be added
    const { result } = render([], { canAddId: (id) => id !== 'b' })

    // When the person presses 'b' and selects all
    act(() => result.current.press('b'))
    act(() => result.current.setMany(['b', 'c'], true))

    // Then only 'c' is ticked
    expect(result.current.isTicked('b')).toBe(false)
    expect(result.current.added).toEqual(['c'])
  })

  it('a saved tick of such a row can be taken off and put back', () => {
    const { result } = render(['b'], { canAddId: (id) => id !== 'b' })
    act(() => result.current.press('b'))
    expect(result.current.removed).toEqual(['b'])
    act(() => result.current.press('b'))
    expect(result.current.isTicked('b')).toBe(true)
    expect(result.current.dirty).toBe(false)
  })
})

describe('useItemTickDraft amounts', () => {
  it('a changed amount makes the draft dirty, and the saved amount again cleans it', () => {
    // Given 'a' is saved with amount 1
    const { result } = renderAmounts(['a'], { a: 1 })

    // When the person sets it to 3
    act(() => result.current.setAmount('a', 3))

    // Then the draft holds the amount and is dirty
    expect(result.current.amounts).toEqual({ a: 3 })
    expect(result.current.dirty).toBe(true)

    // When the person sets it back to 1
    act(() => result.current.setAmount('a', 1))

    // Then the draft is clean
    expect(result.current.amounts).toEqual({})
    expect(result.current.dirty).toBe(false)
  })

  it('an amount of a row that is not ticked is not kept', () => {
    const { result } = renderAmounts(['a'], { a: 1 })
    act(() => result.current.setAmount('b', 3))
    expect(result.current.amounts).toEqual({})
    act(() => result.current.setAmount('a', 3))
    act(() => result.current.press('a'))
    expect(result.current.amounts).toEqual({})
    // Ticked again, the row has its saved amount
    act(() => result.current.press('a'))
    expect(result.current.amounts).toEqual({})
    expect(result.current.dirty).toBe(false)
  })

  it('a new saved amount equal to the draft takes it out of the draft', () => {
    const { result, rerender } = renderAmounts(['a'], { a: 1 })
    act(() => result.current.setAmount('a', 3))
    rerender({ saved: ['a'], savedAmounts: { a: 3 } })
    expect(result.current.dirty).toBe(false)
    // It does not come back when the saved amount moves again
    rerender({ saved: ['a'], savedAmounts: { a: 4 } })
    expect(result.current.amounts).toEqual({})
  })

  it('reset takes the sent amounts out', () => {
    const { result } = renderAmounts(['a'], { a: 1 })
    act(() => result.current.setAmount('a', 3))
    act(() => result.current.reset(['a']))
    expect(result.current.amounts).toEqual({})
  })

  it('a read-only draft keeps no amount', () => {
    const { result } = renderAmounts(['a'], { a: 1 }, { canEdit: false })
    act(() => result.current.setAmount('a', 3))
    expect(result.current.dirty).toBe(false)
  })
})
