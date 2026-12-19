// The draft of the shelf Filters tab (design
// docs/features/shelf/2026-12-19-shelf-filters-save-design.md).
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { FilterConfig } from '@/types'
import {
  type FilterConfigDraftOptions,
  useFilterConfigDraft,
} from './useFilterConfigDraft'

const EXISTING = {
  tagIds: ['t1', 't2'],
  vendorIds: ['v1', 'v2'],
  recipeIds: ['r1', 'r2'],
}

function render(
  saved: FilterConfig | undefined,
  options: FilterConfigDraftOptions = {},
) {
  return renderHook(
    ({ saved }) => useFilterConfigDraft(saved, EXISTING, options),
    { initialProps: { saved } },
  )
}

describe('useFilterConfigDraft', () => {
  it('is clean and shows the saved config at first', () => {
    const { result } = render({ tagIds: ['t1'], consumable: 'consumable' })

    expect(result.current.dirty).toBe(false)
    expect(result.current.rule).toBe('consumable')
    expect(result.current.tags.shown).toEqual(['t1'])
    expect(result.current.config).toEqual({
      tagIds: ['t1'],
      consumable: 'consumable',
    })
  })

  it('a press changes only the draft, and a second press undoes it', () => {
    const { result } = render({})

    act(() => result.current.tags.press('t2'))
    expect(result.current.dirty).toBe(true)
    expect(result.current.config).toEqual({ tagIds: ['t2'] })

    act(() => result.current.tags.press('t2'))
    expect(result.current.dirty).toBe(false)
  })

  it('a rule choice is a draft; choosing the saved rule again is clean', () => {
    const { result } = render({ consumable: 'consumable' })

    act(() => result.current.setRule('all'))
    expect(result.current.dirty).toBe(true)
    expect(result.current.rule).toBeUndefined()
    expect(result.current.config).toEqual({})

    act(() => result.current.setRule('consumable'))
    expect(result.current.dirty).toBe(false)
  })

  it('the config is built from the LATEST saved config plus the draft', () => {
    // Given the person turned on vendor v1
    const { result, rerender } = render({ tagIds: ['t1'] })
    act(() => result.current.vendors.press('v1'))

    // When another tab saves tag t2 and the rule
    rerender({ saved: { tagIds: ['t1', 't2'], consumable: 'consumable' } })

    // Then the config keeps both changes
    expect(result.current.config).toEqual({
      tagIds: ['t1', 't2'],
      vendorIds: ['v1'],
      consumable: 'consumable',
    })
  })

  it('a Not consumable draft cannot add a recipe, but can remove one', () => {
    const { result } = render({ recipeIds: ['r1'] })
    act(() => result.current.clearRecipes())
    act(() => result.current.setRule('notConsumable'))

    act(() => result.current.recipes.press('r2'))
    expect(result.current.recipes.shown).toEqual([])
    expect(result.current.config).toEqual({ consumable: 'notConsumable' })
  })

  it('clearRecipes takes out saved and drafted recipes', () => {
    const { result } = render({ recipeIds: ['r1'] })
    act(() => result.current.recipes.press('r2'))
    expect(result.current.recipes.shown).toEqual(['r1', 'r2'])

    act(() => result.current.clearRecipes())
    expect(result.current.recipes.shown).toEqual([])
    expect(result.current.dirty).toBe(true)
  })

  it('reset(sent) after a Save leaves the draft clean once the saved config arrives', () => {
    const { result, rerender } = render({})
    act(() => {
      result.current.tags.press('t1')
      result.current.setRule('notConsumable')
    })
    const sent = result.current.config

    act(() => result.current.reset(sent))
    rerender({ saved: sent })

    expect(result.current.dirty).toBe(false)
    expect(result.current.config).toEqual(sent)
  })

  it('read only: a press does nothing and the draft stays clean', () => {
    const { result } = render({}, { canEdit: false })

    act(() => {
      result.current.tags.press('t1')
      result.current.setRule('consumable')
    })

    expect(result.current.dirty).toBe(false)
    expect(result.current.rule).toBeUndefined()
  })
})
