import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MissingName } from '@/lib/missingNames'
import {
  approveBatch,
  CLOUD_BULK_LIMIT,
  useApproveMissingName,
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

  it('saves at most 50 lines per click in cloud', () => {
    expect(approveBatch(many, 'cloud')).toHaveLength(50)
    expect(approveBatch(many, 'cloud')[0]).toBe(0)
  })

  it('saves every line in local mode', () => {
    expect(approveBatch(many, 'local')).toHaveLength(57)
  })
})
