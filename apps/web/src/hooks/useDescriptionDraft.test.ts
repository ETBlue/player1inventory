import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useDescriptionDraft } from './useDescriptionDraft'

// The description draft of a catalog Info form (notes plan PR 6; review of
// #569, finding 2). The stored text can change after the form mounted: a
// live CATALOG event, or the network answer after a stale cache row.

describe('useDescriptionDraft', () => {
  it('follows a new stored text while the draft is clean', () => {
    const { result, rerender } = renderHook(
      ({ stored }) => useDescriptionDraft(stored),
      { initialProps: { stored: 'Old text' as string | undefined } },
    )
    expect(result.current.value).toBe('Old text')

    // Another person saved a newer text; the form has no edit
    rerender({ stored: 'Newer text' })

    expect(result.current.value).toBe('Newer text')
    expect(result.current.changed).toBe(false)
    // A save now sends nothing: the field holds the stored text
    expect(result.current.beginSave().patch).toEqual({})
  })

  it('follows the first load (undefined, then the row)', () => {
    const { result, rerender } = renderHook(
      ({ stored }) => useDescriptionDraft(stored),
      { initialProps: { stored: undefined as string | undefined } },
    )
    expect(result.current.value).toBe('')
    rerender({ stored: 'Loaded' })
    expect(result.current.value).toBe('Loaded')
    expect(result.current.changed).toBe(false)
  })

  it('keeps the draft while it is dirty, when the stored text changes', () => {
    const { result, rerender } = renderHook(
      ({ stored }) => useDescriptionDraft(stored),
      { initialProps: { stored: 'Old text' as string | undefined } },
    )
    act(() => result.current.setValue('My edit'))

    rerender({ stored: 'Newer text' })

    // The person's typing is not thrown away
    expect(result.current.value).toBe('My edit')
    expect(result.current.changed).toBe(true)
  })

  it('a failed save puts the baseline back, so the edit is unsaved again', () => {
    const { result } = renderHook(() => useDescriptionDraft('Old text'))
    act(() => result.current.setValue('New text'))
    let revert = () => {}
    act(() => {
      const save = result.current.beginSave()
      expect(save.patch).toEqual({ description: 'New text' })
      revert = save.revert
    })
    expect(result.current.changed).toBe(false)

    act(() => revert())

    expect(result.current.value).toBe('New text')
    expect(result.current.changed).toBe(true)
  })
})
