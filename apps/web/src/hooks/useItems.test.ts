import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GetItemsDocument,
  GetRecipesDocument,
  ItemCountByVendorDocument,
  ItemCountsByTagDocument,
} from '@/generated/graphql'
import { callArgs } from '@/test/narrow'
import type { Item, Link, StockFields } from '@/types'
import {
  toCreateStockInput,
  toStockInput,
  toUpdateItemInput,
  useDeleteItem,
} from './useItems'

// `toUpdateItemInput` accepts `Partial<Item> & Partial<StockFields>` — the
// joined shape a `PantryItem` edit produces (src/hooks/useItems.ts:165-167).
type ItemUpdate = Partial<Item> & Partial<StockFields>

// Add clearable keys with the value `undefined`, as own enumerable properties.
//
// `buildInfoUpdates` (src/routes/items/$id/index.tsx:112-134) sets a clearable
// key to `undefined` rather than deleting it, because `toUpdateItemInput` tests
// `'packageUnit' in rest` (src/hooks/useItems.ts:184-201) and sends `null` only
// when the key is PRESENT. Omitting the key would test the opposite branch.
//
// `exactOptionalPropertyTypes: true` makes the literal `{ packageUnit:
// undefined }` unassignable to `Partial<Item>`, which is why the production
// call site casts (`buildInfoUpdates(values) as Partial<Item>`,
// src/routes/items/$id/index.tsx:227). `Object.assign` produces the same
// runtime shape with no cast: it sets each key through [[Set]], so the key
// exists and its value is `undefined`.
function withClearedKeys<T extends ItemUpdate>(
  base: T,
  keys: readonly (keyof Item)[],
): T {
  return Object.assign(
    base,
    Object.fromEntries(keys.map((key) => [key, undefined])),
  )
}

const mockCloudDeleteItem = vi.fn()

vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  return {
    ...original,
    useGetItemsQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useGetItemQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useCreateItemMutation: () => [vi.fn(), {}],
    useUpdateItemMutation: () => [vi.fn(), {}],
    useDeleteItemMutation: () => [mockCloudDeleteItem, {}],
  }
})

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children)
}

afterEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

// ─── useDeleteItem ─────────────────────────────────────────────────────────────

describe('useDeleteItem (cloud mode)', () => {
  it('user can delete an item via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudDeleteItem.mockResolvedValue({ data: { deleteItem: true } })

    // When the mutation is called
    const { result } = renderHook(() => useDeleteItem(), {
      wrapper: createWrapper(),
    })
    const deleted = await result.current.mutateAsync({ id: 'item-1' })

    // Then it delegates to cloudDelete with the correct variables
    expect(mockCloudDeleteItem).toHaveBeenCalledWith(
      expect.objectContaining({ variables: { id: 'item-1' } }),
    )
    expect(deleted).toBe(true)
  })

  it('refetches ItemCountByVendorDocument for each vendorId when deleting in cloud mode', async () => {
    // Given cloud mode and an item that belongs to two vendors
    localStorage.setItem('data-mode', 'cloud')
    mockCloudDeleteItem.mockResolvedValue({ data: { deleteItem: true } })

    // When deleteItem.mutate is called with vendorIds
    const { result } = renderHook(() => useDeleteItem(), {
      wrapper: createWrapper(),
    })

    await result.current.mutate({
      id: 'item-1',
      vendorIds: ['vendor-a', 'vendor-b'],
    })

    // Then cloudDelete is called with refetchQueries that include
    // ItemCountByVendorDocument for each vendor
    expect(mockCloudDeleteItem).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: { id: 'item-1' },
        refetchQueries: expect.arrayContaining([
          { query: GetItemsDocument },
          { query: GetRecipesDocument },
          {
            query: ItemCountByVendorDocument,
            variables: { vendorId: 'vendor-a' },
          },
          {
            query: ItemCountByVendorDocument,
            variables: { vendorId: 'vendor-b' },
          },
        ]),
      }),
    )
  })

  it('refetches ItemCountsByTag once, not one count per tag, when deleting in cloud mode', async () => {
    // Given cloud mode and an item that belongs to two tags
    localStorage.setItem('data-mode', 'cloud')
    mockCloudDeleteItem.mockResolvedValue({ data: { deleteItem: true } })

    // When deleteItem.mutate is called with tagIds
    const { result } = renderHook(() => useDeleteItem(), {
      wrapper: createWrapper(),
    })

    await result.current.mutate({
      id: 'item-1',
      tagIds: ['tag-a', 'tag-b'],
    })

    // Then cloudDelete refetches the items, the recipes and the ONE list
    // of tag counts, and nothing else (no per-tag count)
    const callArg = callArgs(mockCloudDeleteItem.mock, 0)[0]
    expect(callArg?.variables).toEqual({ id: 'item-1' })
    expect(callArg?.refetchQueries).toEqual([
      { query: GetItemsDocument },
      { query: GetRecipesDocument },
      { query: ItemCountsByTagDocument },
    ])
  })

  it('does not refetch the tag counts when the item has no tag', async () => {
    // Given cloud mode and an item with no tag
    localStorage.setItem('data-mode', 'cloud')
    mockCloudDeleteItem.mockResolvedValue({ data: { deleteItem: true } })
    const { result } = renderHook(() => useDeleteItem(), {
      wrapper: createWrapper(),
    })

    // When it is deleted
    await result.current.mutate({ id: 'item-3', tagIds: [] })

    // Then only the items and the recipes are refetched
    expect(callArgs(mockCloudDeleteItem.mock, 0)[0]?.refetchQueries).toEqual([
      { query: GetItemsDocument },
      { query: GetRecipesDocument },
    ])
  })

  it('does not include ItemCountByVendorDocument when no vendorIds provided', async () => {
    // Given cloud mode and an item with no vendors
    localStorage.setItem('data-mode', 'cloud')
    mockCloudDeleteItem.mockResolvedValue({ data: { deleteItem: true } })

    const { result } = renderHook(() => useDeleteItem(), {
      wrapper: createWrapper(),
    })

    // When deleteItem.mutate is called without vendorIds
    await result.current.mutate({ id: 'item-2', vendorIds: [] })

    // Then cloudDelete refetchQueries only includes GetItemsDocument and GetRecipesDocument
    const callArg = callArgs(mockCloudDeleteItem.mock, 0)[0]
    const refetchQueries = callArg?.refetchQueries ?? []
    expect(
      refetchQueries.some(
        (q: { query: unknown }) => q.query === ItemCountByVendorDocument,
      ),
    ).toBe(false)
    expect(
      refetchQueries.some(
        (q: { query: unknown }) => q.query === GetItemsDocument,
      ),
    ).toBe(true)
    expect(
      refetchQueries.some(
        (q: { query: unknown }) => q.query === GetRecipesDocument,
      ),
    ).toBe(true)
  })
})

// ─── toUpdateItemInput ─────────────────────────────────────────────────────────

describe('toUpdateItemInput', () => {
  it('does not include optional fields absent from the payload', () => {
    // Given a partial update that only sets quantity fields
    const input = { packedQuantity: 3, unpackedQuantity: 0 }

    // When converted to GraphQL input
    const result = toUpdateItemInput(input)

    // Then the 9 optional clearable fields must be absent from the output
    expect(result).not.toHaveProperty('wikidataUrl')
    expect(result).not.toHaveProperty('note')
    expect(result).not.toHaveProperty('packageUnit')
    expect(result).not.toHaveProperty('measurementUnit')
    expect(result).not.toHaveProperty('amountPerPackage')
    expect(result).not.toHaveProperty('estimatedDueDays')
    expect(result).not.toHaveProperty('expirationThreshold')
    expect(result).not.toHaveProperty('expirationMode')
    expect(result).not.toHaveProperty('dueDate')
  })

  it('passes consumable through, and leaves it out when absent', () => {
    // `consumable` is a plain boolean: `false` must reach the server, and an
    // update that does not mention it must not send it (the server then keeps
    // the stored value)
    expect(toUpdateItemInput({ consumable: false })).toEqual({
      consumable: false,
    })
    expect(toUpdateItemInput({ name: 'Cups' })).not.toHaveProperty('consumable')
  })

  it('sends null for an optional field explicitly set to undefined', () => {
    // Given an update that deliberately includes packageUnit as undefined
    // (meaning: clear this field in the DB)
    const input = withClearedKeys<ItemUpdate>({ packedQuantity: 3 }, [
      'packageUnit',
    ])

    // When converted to GraphQL input
    const result = toUpdateItemInput(input)

    // Then packageUnit is present with value null
    expect(result).toHaveProperty('packageUnit', null)
  })

  // Issue #335. `buildInfoUpdates` (routes/items/$id/index.tsx) sets the key to
  // `undefined` when the user empties the Info-tab field. Apollo DROPS an
  // undefined-valued key from its JSON variables, so without a `?? null` guard
  // the server reads the field as absent and keeps the old text.
  it('user can clear a saved description in cloud mode', () => {
    // Given an Info-tab save where the user emptied the description
    const input = withClearedKeys<ItemUpdate>({ name: 'Oat Milk' }, [
      'description',
    ])

    // When converted to GraphQL input
    const result = toUpdateItemInput(input)

    // Then it is sent as null, which is the server's instruction to clear
    // the column. `undefined` would be dropped and change nothing.
    expect(result).toHaveProperty('description', null)
  })

  it('passes a filled description straight through', () => {
    const result = toUpdateItemInput({ description: 'Buy the 1L carton.' })
    expect(result.description).toBe('Buy the 1L carton.')
  })

  // Links (catalog templates plan task L2.3). The web sends `links` only. The
  // server writes the `wikidataUrl` mirror itself, and plan PR L3 removes
  // the `wikidataUrl` input field, so a `wikidataUrl` key is never sent.
  it('user can save item links in cloud mode, without the old wikidataUrl', () => {
    // Given an Info-tab save with two links, and a stray `wikidataUrl` (a
    // stored row spread into the update)
    const input: ItemUpdate = {
      links: [
        { url: 'https://fdc.nal.usda.gov/food-details/1/nutrients' },
        { url: 'https://www.wikidata.org/wiki/Q8495', kind: 'wikidata' },
      ],
      wikidataUrl: 'https://www.wikidata.org/wiki/Q8495',
    }

    // When converted to GraphQL input
    const result = toUpdateItemInput(input)

    // Then the list is sent as it is, and the old field is not
    expect(result.links).toEqual(input.links)
    expect(Object.keys(result)).not.toContain('wikidataUrl')
  })

  it('an empty list is sent as [], which clears the links', () => {
    expect(toUpdateItemInput({ links: [] }).links).toEqual([])
  })

  it('a link from the cache is sent without __typename or a null kind', () => {
    // Given links as Apollo's cache holds them
    const cached = [
      { __typename: 'Link', url: 'https://example.com/a', kind: null },
    ] as unknown as Link[]

    // When converted to GraphQL input
    const result = toUpdateItemInput({ links: cached })

    // Then only `url` is sent (an extra key fails GraphQL validation)
    expect(result.links).toEqual([{ url: 'https://example.com/a' }])
  })

  it('a link title is sent with its link (plan PR L2c)', () => {
    // Given a cached link with a title, and one with a null title
    const cached = [
      {
        __typename: 'Link',
        url: 'https://example.com/a',
        kind: null,
        title: 'Label photo',
      },
      { __typename: 'Link', url: 'https://example.com/b', title: null },
    ] as unknown as Link[]

    // When converted to GraphQL input
    const result = toUpdateItemInput({ links: cached })

    // Then the title goes with its link, and a null title is left out
    expect(result.links).toEqual([
      { url: 'https://example.com/a', title: 'Label photo' },
      { url: 'https://example.com/b' },
    ])
  })

  it('serializes a full payload including all optional fields', () => {
    // Given a complete update payload from the full ItemForm
    const dueDate = new Date('2026-12-01')
    const input: ItemUpdate = {
      packedQuantity: 2,
      unpackedQuantity: 0,
      packageUnit: 'pack',
      measurementUnit: 'g',
      amountPerPackage: 500,
      estimatedDueDays: 7,
      expirationThreshold: 3,
      expirationMode: 'date',
      dueDate,
    }

    // When converted to GraphQL input
    const result = toUpdateItemInput(input)

    // Then all optional fields are present with correct values
    expect(result.packageUnit).toBe('pack')
    expect(result.measurementUnit).toBe('g')
    expect(result.amountPerPackage).toBe(500)
    expect(result.estimatedDueDays).toBe(7)
    expect(result.expirationThreshold).toBe(3)
    expect(result.expirationMode).toBe('date')
    // `UpdateItemInput` declares no `dueDate` (src/generated/graphql.ts:1078)
    // even though `toUpdateItemInput` writes one — `toConfigInput` strips it
    // again before the mutation (src/hooks/useItems.ts:308-312). So the read
    // goes through `toHaveProperty`, which checks the same exact value and
    // matches the sibling test at line 195.
    expect(result).toHaveProperty('dueDate', dueDate.toISOString())
  })
})

// ─── the "Active here" switch in the two stock input builders ─────────────────

describe('toUpdateItemInput and the catalog name maps (plan task W.4)', () => {
  it('never sends a map that came in with the update, only the old fields', () => {
    // Given an update built from a row read through `deserializeItem`, which
    // fills `names`, `packageUnitNames` and `measurementUnitNames` as maps,
    // and a TW user's save of the TW name and unit
    const updates: ItemUpdate = {
      name: '牛奶',
      packageUnit: '瓶',
      names: { en: 'Milk', tw: '牛奶' },
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      measurementUnitNames: {},
    }

    // When it is turned into the GraphQL input with no `newNames`
    const input = toUpdateItemInput(updates)

    // Then no map is sent. With `names` the stored map would win over the
    // edit, and the mirror an old bundle shows would be "Milk". With only
    // `name` the server keeps the stored EN name and mirrors 牛奶.
    expect(Object.keys(input)).not.toContain('names')
    expect(Object.keys(input)).not.toContain('packageUnitNames')
    expect(Object.keys(input)).not.toContain('measurementUnitNames')
    expect(input.name).toBe('牛奶')
    expect(input.packageUnit).toBe('瓶')
  })

  it('sends the maps passed in `newNames` as pairs', () => {
    const input = toUpdateItemInput(
      { name: 'Milk' },
      {
        names: { tw: '牛奶', en: 'Milk' },
        packageUnitNames: { en: 'bottle' },
        measurementUnitNames: {},
      },
    )

    // In NAME_LANGUAGES order; an empty unit map is `[]`, which clears it
    expect(input.names).toEqual([
      { lang: 'en', value: 'Milk' },
      { lang: 'tw', value: '牛奶' },
    ])
    expect(input.packageUnitNames).toEqual([{ lang: 'en', value: 'bottle' }])
    expect(input.measurementUnitNames).toEqual([])
  })
})

describe('toStockInput and the "Active here" switch', () => {
  it('sends isActive false, and keeps the target the person set', () => {
    // Given a save that turns the item off here and keeps target 5
    const result = toStockInput({ isActive: false, targetQuantity: 5 })

    // Then both reach the server
    expect(result).toEqual({ isActive: false, targetQuantity: 5 })
  })

  it('sends isActive true', () => {
    expect(toStockInput({ isActive: true })).toEqual({ isActive: true })
  })

  it('leaves isActive out when the update does not set it', () => {
    // A quantity save must not touch the switch: the server keeps the stored
    // value only when the key is missing
    expect(Object.keys(toStockInput({ packedQuantity: 3 }))).not.toContain(
      'isActive',
    )
  })
})

describe('toCreateStockInput and the "Active here" switch', () => {
  const newItem = {
    name: 'Milk',
    tagIds: [],
    targetUnit: 'package' as const,
  }

  it('user creates a new item that is active with no target', () => {
    // Given a new item from the Add dialog: no target, no switch set
    const result = toCreateStockInput(newItem)

    // Then its first stock row is sent active, with target 0 ("no target")
    expect(result.isActive).toBe(true)
    expect(result.targetQuantity).toBe(0)
  })

  it('sends the switch the caller gave', () => {
    expect(toCreateStockInput({ ...newItem, isActive: false }).isActive).toBe(
      false,
    )
  })
})
