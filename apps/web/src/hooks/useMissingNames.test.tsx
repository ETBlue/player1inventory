import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MissingName } from '@/lib/missingNames'
import {
  approveBatch,
  CLOUD_BULK_LIMIT,
  useApproveMissingName,
  useApproveMissingNames,
} from './useMissingNames'

// The write of one missing name (catalog templates design 8): each kind
// goes to its own update hook, with the stored map plus the ONE new
// language in `newNames`, so the existing language is never changed. The
// six update hooks are replaced by spies; their own both-mode behaviour is
// pinned in `catalogNameWrites.local.test.tsx` and
// `catalogNameWrites.cloud.test.tsx`.
const spies = vi.hoisted(() => ({
  item: vi.fn(),
  tag: vi.fn(),
  tagType: vi.fn(),
  vendor: vi.fn(),
  recipe: vi.fn(),
  shelf: vi.fn(),
  apply: vi.fn(),
  mode: { value: 'local' as 'local' | 'cloud' },
}))

vi.mock('@/hooks/useDataMode', () => ({
  useDataMode: () => ({ mode: spies.mode.value }),
}))
vi.mock('./useNameSuggestions', () => ({
  NAME_WRITE_LIMIT: 500,
  useNameSuggestionWrites: () => ({ apply: spies.apply }),
}))

vi.mock('@/hooks/useItems', () => ({
  useItems: () => ({ data: [] }),
  useUpdateItem: () => ({ mutateAsync: spies.item }),
}))
vi.mock('@/hooks/useTags', () => ({
  useTags: () => ({ data: [] }),
  useTagTypes: () => ({ data: [] }),
  useUpdateTag: () => ({ mutateAsync: spies.tag }),
  useUpdateTagType: () => ({ mutateAsync: spies.tagType }),
}))
vi.mock('@/hooks/useVendors', () => ({
  useVendors: () => ({ data: [] }),
  useUpdateVendor: () => ({ mutateAsync: spies.vendor }),
}))
vi.mock('@/hooks/useRecipes', () => ({
  useRecipes: () => ({ data: [] }),
  useUpdateRecipe: () => ({ mutateAsync: spies.recipe }),
}))
vi.mock('@/hooks/useShelves', () => ({
  useShelvesQuery: () => ({ data: [] }),
  useUpdateShelfMutation: () => ({ mutateAsync: spies.shelf }),
}))

function line(over: Partial<MissingName>): MissingName {
  return {
    key: 'k',
    kind: 'item',
    rowId: 'row-1',
    field: 'names',
    names: { en: 'Milk' },
    existing: 'Milk',
    missing: 'tw',
    ...over,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  spies.mode.value = 'local'
})

describe('useApproveMissingName', () => {
  it('sends an item the stored map with the new language added', async () => {
    const { result } = renderHook(() => useApproveMissingName())

    await result.current(line({}), '  牛奶 ')

    expect(spies.item).toHaveBeenCalledWith({
      id: 'row-1',
      updates: {},
      newNames: { names: { en: 'Milk', tw: '牛奶' } },
    })
  })

  it('sends a unit as its own map, never the item names', async () => {
    const { result } = renderHook(() => useApproveMissingName())

    await result.current(
      line({
        kind: 'unit',
        field: 'measurementUnitNames',
        names: { tw: '毫升' },
        existing: '毫升',
        missing: 'en',
      }),
      'mL',
    )

    expect(spies.item).toHaveBeenCalledWith({
      id: 'row-1',
      updates: {},
      newNames: { measurementUnitNames: { en: 'mL', tw: '毫升' } },
    })
  })

  it.each([
    ['tag', spies.tag, { updates: {} }],
    ['tagType', spies.tagType, { updates: {} }],
    ['vendor', spies.vendor, { updates: {} }],
    ['recipe', spies.recipe, { updates: {} }],
    ['shelf', spies.shelf, { data: {} }],
  ] as const)('sends a %s to its own update hook', async (kind, spy, rest) => {
    const { result } = renderHook(() => useApproveMissingName())

    await result.current(line({ kind }), '名稱')

    expect(spy).toHaveBeenCalledWith({
      id: 'row-1',
      ...rest,
      newNames: { en: 'Milk', tw: '名稱' },
    })
    expect(spies.item).not.toHaveBeenCalled()
  })

  it('sends nothing for a blank text', async () => {
    const { result } = renderHook(() => useApproveMissingName())
    await result.current(line({}), '   ')
    expect(spies.item).not.toHaveBeenCalled()
  })
})

describe('approveBatch', () => {
  const many = Array.from({ length: CLOUD_BULK_LIMIT + 7 }, (_, i) => i)

  it('saves at most 500 lines per click in cloud: one applyNames call', () => {
    expect(CLOUD_BULK_LIMIT).toBe(500)
    expect(approveBatch(many, 'cloud')).toHaveLength(500)
    expect(approveBatch(many, 'cloud')[0]).toBe(0)
  })

  it('saves every line in local mode', () => {
    expect(approveBatch(many, 'local')).toHaveLength(507)
  })
})

// Catalog templates plan PR M2 (design 9.4, 9.6): in cloud every approve is
// ONE `applyNames` call, template proposals included; local keeps the
// update hooks.
describe('useApproveMissingNames', () => {
  it('sends a cloud template proposal and an AI suggestion in ONE applyNames call', async () => {
    // Given cloud mode, a template line for Milk and an AI line for a unit
    spies.mode.value = 'cloud'
    spies.apply.mockResolvedValue({ filled: 1, skipped: ['sug-1'] })
    const { result } = renderHook(() => useApproveMissingNames())

    // When both are approved
    const answer = await result.current([
      { line: line({ proposal: '牛奶', source: 'template' }), text: ' 牛奶 ' },
      {
        line: line({
          key: 'u',
          kind: 'unit',
          field: 'packageUnitNames',
          names: { en: 'bottle' },
          existing: 'bottle',
          suggestion: { id: 'sug-1', text: '瓶', by: 'Bea' },
        }),
        text: '瓶',
      },
      // A blank text is left out
      { line: line({ key: 'x', rowId: 'row-x' }), text: '  ' },
    ])

    // Then one call carries both fills; the unit goes as a field of its item
    expect(spies.apply).toHaveBeenCalledTimes(1)
    expect(spies.apply).toHaveBeenCalledWith([
      {
        kind: 'item',
        targetId: 'row-1',
        field: 'names',
        lang: 'tw',
        text: '牛奶',
      },
      {
        kind: 'item',
        targetId: 'row-1',
        field: 'packageUnitNames',
        lang: 'tw',
        text: '瓶',
        suggestionId: 'sug-1',
      },
    ])
    // And no update hook was used
    expect(spies.item).not.toHaveBeenCalled()
    expect(answer).toEqual({ saved: 1, skipped: 1 })
  })

  it('answers a cloud failure in `error` and does not reject', async () => {
    spies.mode.value = 'cloud'
    const failure = new Error('FORBIDDEN')
    spies.apply.mockRejectedValue(failure)
    const { result } = renderHook(() => useApproveMissingNames())

    const answer = await result.current([{ line: line({}), text: '牛奶' }])

    expect(answer).toEqual({ saved: 0, skipped: 0, error: failure })
  })

  it('uses the update hooks in local mode, and never applyNames', async () => {
    const { result } = renderHook(() => useApproveMissingNames())

    const answer = await result.current([
      { line: line({}), text: '牛奶' },
      { line: line({ kind: 'vendor', rowId: 'v1' }), text: '好市多' },
    ])

    expect(spies.apply).not.toHaveBeenCalled()
    expect(spies.item).toHaveBeenCalledTimes(1)
    expect(spies.vendor).toHaveBeenCalledTimes(1)
    expect(answer).toEqual({ saved: 2, skipped: 0 })
  })

  it('stops at the first local failure and counts what was saved', async () => {
    spies.vendor.mockRejectedValue(new Error('no'))
    const { result } = renderHook(() => useApproveMissingNames())

    const answer = await result.current([
      { line: line({}), text: '牛奶' },
      { line: line({ kind: 'vendor', rowId: 'v1' }), text: '好市多' },
      { line: line({ kind: 'tag', rowId: 't1' }), text: '乳製品' },
    ])

    expect(answer.saved).toBe(1)
    expect(answer.error).toBeInstanceOf(Error)
    expect(spies.tag).not.toHaveBeenCalled()
  })
})
