import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defined, elementAt } from '@/test/narrow'
import { TagColor } from '@/types'
import {
  useCreateTag,
  useCreateTagType,
  useDeleteTag,
  useDeleteTagType,
  useItemCountByTag,
  useItemCountsByTag,
  useTagCountByType,
  useTags,
  useTagsByType,
  useTagsWithDepth,
  useTagTypes,
  useUpdateTag,
  useUpdateTagType,
} from './useTags'

const mockUseGetTagTypesQuery = vi.fn()
const mockUseGetTagsQuery = vi.fn()
const mockUseGetTagsByTypeQuery = vi.fn()
const mockUseItemCountByTagQuery = vi.fn()
const mockUseItemCountsByTagQuery = vi.fn()
const mockUseTagCountByTypeQuery = vi.fn()
let capturedItemCountByTagOptions: Record<string, unknown> | undefined
const mockCloudCreateTagType = vi.fn()
const mockCloudUpdateTagType = vi.fn()
const mockCloudDeleteTagType = vi.fn()
const mockCloudCreateTag = vi.fn()
const mockCloudUpdateTag = vi.fn()
const mockCloudDeleteTag = vi.fn()

vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  return {
    ...original,
    useGetTagTypesQuery: () => mockUseGetTagTypesQuery(),
    useGetTagsQuery: () => mockUseGetTagsQuery(),
    useGetTagsByTypeQuery: () => mockUseGetTagsByTypeQuery(),
    useItemCountByTagQuery: (options?: Record<string, unknown>) => {
      capturedItemCountByTagOptions = options
      return mockUseItemCountByTagQuery()
    },
    useItemCountsByTagQuery: (options?: Record<string, unknown>) =>
      mockUseItemCountsByTagQuery(options),
    useTagCountByTypeQuery: () => mockUseTagCountByTypeQuery(),
    useCreateTagTypeMutation: () => [mockCloudCreateTagType, {}],
    useUpdateTagTypeMutation: () => [mockCloudUpdateTagType, {}],
    useDeleteTagTypeMutation: () => [mockCloudDeleteTagType, {}],
    useCreateTagMutation: () => [mockCloudCreateTag, {}],
    useUpdateTagMutation: () => [mockCloudUpdateTag, {}],
    useDeleteTagMutation: () => [mockCloudDeleteTag, {}],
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
  capturedItemCountByTagOptions = undefined
})

// ─── useTagTypes ──────────────────────────────────────────────────────────────

describe('useTagTypes (cloud mode)', () => {
  it('user can fetch tag types via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo returns tag types
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetTagTypesQuery.mockReturnValue({
      data: {
        tagTypes: [{ id: 'tt-1', name: 'Category', color: 'teal' }],
      },
      loading: false,
      error: undefined,
    })

    // When the hook is called
    const { result } = renderHook(() => useTagTypes(), {
      wrapper: createWrapper(),
    })

    // Then it returns tag types from Apollo
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data?.[0]?.name).toBe('Category')
  })
})

// ─── useCreateTagType ─────────────────────────────────────────────────────────

describe('useCreateTagType (cloud mode)', () => {
  it('user can create a tag type via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudCreateTagType.mockResolvedValue({
      data: {
        createTagType: {
          id: 'tt-new',
          name: 'Category',
          color: 'teal',
        },
      },
    })
    mockUseGetTagTypesQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })

    // When the mutation is called
    const { result } = renderHook(() => useCreateTagType(), {
      wrapper: createWrapper(),
    })
    const created = await result.current.mutateAsync({
      name: 'Category',
      color: TagColor.teal,
    })

    // Then it delegates to cloudCreate
    expect(mockCloudCreateTagType).toHaveBeenCalledWith({
      variables: { name: 'Category', color: TagColor.teal },
    })
    expect((created as { name: string } | undefined)?.name).toBe('Category')
  })
})

// ─── useUpdateTagType ─────────────────────────────────────────────────────────

describe('useUpdateTagType (cloud mode)', () => {
  it('user can update a tag type via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudUpdateTagType.mockResolvedValue({
      data: {
        updateTagType: { id: 'tt-1', name: 'New Name', color: TagColor.rose },
      },
    })
    mockUseGetTagTypesQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })

    // When the mutation is called
    const { result } = renderHook(() => useUpdateTagType(), {
      wrapper: createWrapper(),
    })
    const updated = await result.current.mutateAsync({
      id: 'tt-1',
      updates: { name: 'New Name', color: TagColor.rose },
    })

    // Then it delegates to cloudUpdate
    expect(mockCloudUpdateTagType).toHaveBeenCalledWith({
      variables: { id: 'tt-1', name: 'New Name', color: TagColor.rose },
    })
    expect((updated as { name: string } | undefined)?.name).toBe('New Name')
  })
})

// ─── useDeleteTagType ─────────────────────────────────────────────────────────

describe('useDeleteTagType (cloud mode)', () => {
  it('user can delete a tag type via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudDeleteTagType.mockResolvedValue({ data: { deleteTagType: true } })
    mockUseGetTagTypesQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })
    mockUseGetTagsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })

    // When the mutation is called
    const { result } = renderHook(() => useDeleteTagType(), {
      wrapper: createWrapper(),
    })
    const deleted = await result.current.mutateAsync('tt-1')

    // Then it delegates to cloudDelete
    expect(mockCloudDeleteTagType).toHaveBeenCalledWith({
      variables: { id: 'tt-1' },
    })
    expect(deleted).toBe(true)
  })
})

// ─── useTags ──────────────────────────────────────────────────────────────────

describe('useTags (cloud mode)', () => {
  it('user can fetch tags via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo returns tags
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetTagsQuery.mockReturnValue({
      data: {
        tags: [{ id: 'tag-1', name: 'Dairy', typeId: 'tt-1' }],
      },
      loading: false,
      error: undefined,
    })

    // When the hook is called
    const { result } = renderHook(() => useTags(), { wrapper: createWrapper() })

    // Then it returns tags from Apollo
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data?.[0]?.name).toBe('Dairy')
  })
})

// ─── useTagsByType ────────────────────────────────────────────────────────────

describe('useTagsByType (cloud mode)', () => {
  it('user can fetch tags filtered by type via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo returns tags for the given type
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetTagsByTypeQuery.mockReturnValue({
      data: {
        tagsByType: [{ id: 'tag-1', name: 'Dairy', typeId: 'tt-1' }],
      },
      loading: false,
      error: undefined,
    })

    // When the hook is called with a typeId
    const { result } = renderHook(() => useTagsByType('tt-1'), {
      wrapper: createWrapper(),
    })

    // Then it returns filtered tags from Apollo
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data?.[0]?.name).toBe('Dairy')
  })
})

// ─── useCreateTag ─────────────────────────────────────────────────────────────

describe('useCreateTag (cloud mode)', () => {
  it('user can create a tag via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudCreateTag.mockResolvedValue({
      data: {
        createTag: {
          id: 'tag-new',
          name: 'Dairy',
          typeId: 'tt-1',
        },
      },
    })
    mockUseGetTagsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })

    // When the mutation is called
    const { result } = renderHook(() => useCreateTag(), {
      wrapper: createWrapper(),
    })
    const created = await result.current.mutateAsync({
      name: 'Dairy',
      typeId: 'tt-1',
    })

    // Then it delegates to cloudCreate
    expect(mockCloudCreateTag).toHaveBeenCalledWith({
      variables: { name: 'Dairy', typeId: 'tt-1' },
    })
    expect((created as { name: string } | undefined)?.name).toBe('Dairy')
  })
})

// ─── useUpdateTag ─────────────────────────────────────────────────────────────

describe('useUpdateTag (cloud mode)', () => {
  it('user can update a tag via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudUpdateTag.mockResolvedValue({
      data: { updateTag: { id: 'tag-1', name: 'Meat', typeId: 'tt-1' } },
    })
    mockUseGetTagsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })

    // When the mutation is called
    const { result } = renderHook(() => useUpdateTag(), {
      wrapper: createWrapper(),
    })
    const updated = await result.current.mutateAsync({
      id: 'tag-1',
      updates: { name: 'Meat' },
    })

    // Then it delegates to cloudUpdate
    expect(mockCloudUpdateTag).toHaveBeenCalledWith({
      variables: { id: 'tag-1', name: 'Meat' },
    })
    expect((updated as { name: string } | undefined)?.name).toBe('Meat')
  })
})

// ─── useDeleteTag ─────────────────────────────────────────────────────────────

describe('useDeleteTag (cloud mode)', () => {
  it('user can delete a tag via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudDeleteTag.mockResolvedValue({ data: { deleteTag: true } })
    mockUseGetTagsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })

    // When the mutation is called
    const { result } = renderHook(() => useDeleteTag(), {
      wrapper: createWrapper(),
    })
    const deleted = await result.current.mutateAsync({ id: 'tag-1' })

    // Then it delegates to cloudDelete with deleteChildren defaulting to false
    expect(mockCloudDeleteTag).toHaveBeenCalledWith({
      variables: { id: 'tag-1', deleteChildren: false },
    })
    expect(deleted).toBe(true)
  })
})

// ─── useItemCountByTag ────────────────────────────────────────────────────────

describe('useItemCountByTag (cloud mode)', () => {
  it('user can get item count for a tag via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo returns item count
    localStorage.setItem('data-mode', 'cloud')
    mockUseItemCountByTagQuery.mockReturnValue({
      data: { itemCountByTag: 3 },
      loading: false,
      error: undefined,
    })

    // When the hook is called with a tagId
    const { result } = renderHook(() => useItemCountByTag('tag-1'), {
      wrapper: createWrapper(),
    })

    // Then it returns the count from Apollo
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data).toBe(3)
  })

  it('useItemCountByTagQuery is called with fetchPolicy cache-and-network to avoid stale counts after item update', () => {
    // Given cloud mode — item counts can go stale after useUpdateItem because
    // the previous cache.modify() DELETE approach has been replaced by
    // cache-and-network to fetch fresh counts on mount
    localStorage.setItem('data-mode', 'cloud')
    mockUseItemCountByTagQuery.mockReturnValue({
      data: { itemCountByTag: 3 },
      loading: false,
      error: undefined,
    })

    // When the hook is rendered
    renderHook(() => useItemCountByTag('tag-1'), {
      wrapper: createWrapper(),
    })

    // Then Apollo is called with fetchPolicy: 'cache-and-network'
    expect(capturedItemCountByTagOptions).toMatchObject({
      fetchPolicy: 'cache-and-network',
    })
  })
})

// ─── useItemCountsByTag ───────────────────────────────────────────────────────

describe('useItemCountsByTag (cloud mode)', () => {
  it('user gets every tag count from one Apollo query, as a map', () => {
    // Given cloud mode and the server answers two tags
    localStorage.setItem('data-mode', 'cloud')
    mockUseItemCountsByTagQuery.mockReturnValue({
      data: {
        itemCountsByTag: [
          { tagId: 'tag-1', count: 3 },
          { tagId: 'tag-2', count: 1 },
        ],
      },
      loading: false,
      error: undefined,
    })

    // When the hook is rendered
    const { result } = renderHook(() => useItemCountsByTag(), {
      wrapper: createWrapper(),
    })

    // Then the counts are a map by tag id, and a tag not listed is absent
    expect(Object.fromEntries(result.current.data)).toEqual({
      'tag-1': 3,
      'tag-2': 1,
    })
    expect(result.current.data.get('tag-3')).toBeUndefined()
    // And the query runs with cache-and-network, like the one-tag count
    expect(mockUseItemCountsByTagQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        fetchPolicy: 'cache-and-network',
        skip: false,
      }),
    )
  })

  it('skips the Apollo query in local mode', () => {
    // Given local mode
    mockUseItemCountsByTagQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })

    // When the hook is rendered
    renderHook(() => useItemCountsByTag(), { wrapper: createWrapper() })

    // Then the cloud query is skipped
    expect(mockUseItemCountsByTagQuery).toHaveBeenCalledWith(
      expect.objectContaining({ skip: true }),
    )
  })
})

// ─── useTagsWithDepth ─────────────────────────────────────────────────────────

describe('useTagsWithDepth (cloud mode)', () => {
  it('user can fetch tags in depth-first hierarchical order via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo returns hierarchical tags
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetTagsQuery.mockReturnValue({
      data: {
        tags: [
          { id: 'parent', name: 'Produce', typeId: 'tt-1' },
          {
            id: 'child',
            name: 'Fruit',
            typeId: 'tt-1',
            parentId: 'parent',
          },
          { id: 'sibling', name: 'Dairy', typeId: 'tt-1' },
        ],
      },
      loading: false,
      error: undefined,
    })

    // When the hook is called
    const { result } = renderHook(() => useTagsWithDepth(), {
      wrapper: createWrapper(),
    })

    // Then tags are returned in depth-first order with depth annotations
    await waitFor(() => expect(result.current.data).toBeDefined())
    const data = result.current.data ?? []
    // parent should appear before child
    const parentIdx = data.findIndex((t) => t.id === 'parent')
    const childIdx = data.findIndex((t) => t.id === 'child')
    expect(parentIdx).toBeLessThan(childIdx)
    // parent has depth 0, child has depth 1
    expect(data[parentIdx]?.depth).toBe(0)
    expect(data[childIdx]?.depth).toBe(1)
    // sibling has depth 0
    const siblingIdx = data.findIndex((t) => t.id === 'sibling')
    expect(data[siblingIdx]?.depth).toBe(0)
  })

  it('user can filter tags by typeId in depth-first order', async () => {
    // Given cloud mode and Apollo returns tags of two different types
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetTagsQuery.mockReturnValue({
      data: {
        tags: [
          { id: 'a', name: 'Fruit', typeId: 'tt-1' },
          { id: 'b', name: 'Pantry', typeId: 'tt-2' },
        ],
      },
      loading: false,
      error: undefined,
    })

    // When the hook is called with a typeId filter
    const { result } = renderHook(() => useTagsWithDepth('tt-1'), {
      wrapper: createWrapper(),
    })

    // Then only tags of the specified type are returned
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data).toHaveLength(1)
    const firstTag = elementAt(defined(result.current.data, 'the tag list'), 0)
    expect(firstTag.id).toBe('a')
    expect(firstTag.depth).toBe(0)
  })
})

// ─── useTagCountByType ────────────────────────────────────────────────────────

describe('useTagCountByType (cloud mode)', () => {
  it('user can get tag count for a type via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo returns tag count
    localStorage.setItem('data-mode', 'cloud')
    mockUseTagCountByTypeQuery.mockReturnValue({
      data: { tagCountByType: 5 },
      loading: false,
      error: undefined,
    })

    // When the hook is called with a typeId
    const { result } = renderHook(() => useTagCountByType('tt-1'), {
      wrapper: createWrapper(),
    })

    // Then it returns the count from Apollo
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data).toBe(5)
  })
})

// ─── Catalog names (plan task W.1) ────────────────────────────────────────────

// GraphQL answers a names map as `{ lang, value }` pairs. The three cloud tag
// reads must turn them into a map. The documents select `names` since task
// W.4, so a real result carries these pairs.
describe('cloud tag reads give a names map, not GraphQL pairs', () => {
  const pairs = [
    { __typename: 'LocalizedName', lang: 'en', value: 'Dairy' },
    { __typename: 'LocalizedName', lang: 'tw', value: '乳製品' },
  ]

  it('useTagTypes', async () => {
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetTagTypesQuery.mockReturnValue({
      data: {
        tagTypes: [{ id: 'tt-1', name: 'Dairy', names: pairs, color: 'teal' }],
      },
      loading: false,
      error: undefined,
    })
    const { result } = renderHook(() => useTagTypes(), {
      wrapper: createWrapper(),
    })
    expect(result.current.data?.[0]?.names?.tw).toBe('乳製品')
  })

  it('useTags', async () => {
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetTagsQuery.mockReturnValue({
      data: {
        tags: [{ id: 'tag-1', name: 'Dairy', names: pairs, typeId: 'tt-1' }],
      },
      loading: false,
      error: undefined,
    })
    const { result } = renderHook(() => useTags(), { wrapper: createWrapper() })
    expect(result.current.data?.[0]?.names?.tw).toBe('乳製品')
  })

  it('useTagsByType', async () => {
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetTagsByTypeQuery.mockReturnValue({
      data: {
        tagsByType: [
          { id: 'tag-1', name: 'Dairy', names: pairs, typeId: 'tt-1' },
        ],
      },
      loading: false,
      error: undefined,
    })
    const { result } = renderHook(() => useTagsByType('tt-1'), {
      wrapper: createWrapper(),
    })
    expect(result.current.data?.[0]?.names?.tw).toBe('乳製品')
  })

  it('a result without pairs gets a map from the old name', async () => {
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetTagsQuery.mockReturnValue({
      data: { tags: [{ id: 'tag-1', name: '乳製品', typeId: 'tt-1' }] },
      loading: false,
      error: undefined,
    })
    const { result } = renderHook(() => useTags(), { wrapper: createWrapper() })
    expect(result.current.data?.[0]?.names).toEqual({ tw: '乳製品' })
  })

  it('useTagTypes keeps the same list object while the Apollo result is the same', async () => {
    localStorage.setItem('data-mode', 'cloud')
    const data = { tagTypes: [{ id: 'tt-1', name: 'Dairy', color: 'teal' }] }
    mockUseGetTagTypesQuery.mockReturnValue({
      data,
      loading: false,
      error: undefined,
    })
    const { result, rerender } = renderHook(() => useTagTypes(), {
      wrapper: createWrapper(),
    })
    const first = result.current.data
    rerender()
    expect(result.current.data).toBe(first)
  })

  it('useTagsByType keeps the same list object while the Apollo result is the same', async () => {
    localStorage.setItem('data-mode', 'cloud')
    const data = {
      tagsByType: [{ id: 'tag-1', name: 'Dairy', typeId: 'tt-1' }],
    }
    mockUseGetTagsByTypeQuery.mockReturnValue({
      data,
      loading: false,
      error: undefined,
    })
    const { result, rerender } = renderHook(() => useTagsByType('tt-1'), {
      wrapper: createWrapper(),
    })
    const first = result.current.data
    rerender()
    expect(result.current.data).toBe(first)
  })

  it('useTags keeps the same list object while the Apollo result is the same', async () => {
    // Before the map, the hook returned Apollo's own array, which keeps its
    // identity across renders. A new array on every render would re-run each
    // effect that lists the tags as a dependency.
    localStorage.setItem('data-mode', 'cloud')
    const data = { tags: [{ id: 'tag-1', name: 'Dairy', typeId: 'tt-1' }] }
    mockUseGetTagsQuery.mockReturnValue({
      data,
      loading: false,
      error: undefined,
    })
    const { result, rerender } = renderHook(() => useTags(), {
      wrapper: createWrapper(),
    })
    const first = result.current.data
    rerender()
    expect(result.current.data).toBe(first)
  })
})
