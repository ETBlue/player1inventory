import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { callArgs } from '@/test/narrow'
import {
  useCreateVendor,
  useDeleteVendor,
  useItemCountByVendor,
  useUpdateVendor,
  useVendors,
} from './useVendors'

const mockUseGetVendorsQuery = vi.fn()
const mockUseItemCountByVendorQuery = vi.fn()
let capturedItemCountByVendorOptions: Record<string, unknown> | undefined
const mockCloudCreateVendor = vi.fn()
const mockCloudUpdateVendor = vi.fn()
const mockCloudDeleteVendor = vi.fn()

vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  return {
    ...original,
    useGetVendorsQuery: () => mockUseGetVendorsQuery(),
    useItemCountByVendorQuery: (options?: Record<string, unknown>) => {
      capturedItemCountByVendorOptions = options
      return mockUseItemCountByVendorQuery()
    },
    useCreateVendorMutation: () => [mockCloudCreateVendor, {}],
    useUpdateVendorMutation: () => [mockCloudUpdateVendor, {}],
    useDeleteVendorMutation: () => [mockCloudDeleteVendor, {}],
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
  capturedItemCountByVendorOptions = undefined
})

// ─── useVendors ───────────────────────────────────────────────────────────────

describe('useVendors (cloud mode)', () => {
  it('user can fetch vendors via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo returns vendors
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetVendorsQuery.mockReturnValue({
      data: {
        vendors: [{ id: 'v-1', name: 'Costco' }],
      },
      loading: false,
      error: undefined,
    })

    // When the hook is called
    const { result } = renderHook(() => useVendors(), {
      wrapper: createWrapper(),
    })

    // Then it returns vendors from Apollo
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data?.[0]?.name).toBe('Costco')
  })

  it('deserializes ISO date strings to Date objects in cloud mode', async () => {
    // Given cloud mode and Apollo returns vendors with ISO date strings
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetVendorsQuery.mockReturnValue({
      data: {
        vendors: [
          {
            id: 'v-1',
            name: 'Costco',
            createdAt: '2026-01-15T10:00:00.000Z',
          },
        ],
      },
      loading: false,
      error: undefined,
    })

    // When the hook is called
    const { result } = renderHook(() => useVendors(), {
      wrapper: createWrapper(),
    })

    // Then createdAt is a Date instance, not a string
    await waitFor(() => expect(result.current.data).toBeDefined())
    const vendor = result.current.data?.[0] as
      | { createdAt: unknown }
      | undefined
    expect(vendor?.createdAt).toBeInstanceOf(Date)
    expect((vendor?.createdAt as Date).getTime()).toBe(
      new Date('2026-01-15T10:00:00.000Z').getTime(),
    )
  })
})

// ─── useCreateVendor ──────────────────────────────────────────────────────────

describe('useCreateVendor (cloud mode)', () => {
  it('user can create a vendor in a household with no location, and no location is sent', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudCreateVendor.mockResolvedValue({
      data: { createVendor: { id: 'v-new', name: 'Costco' } },
    })
    mockUseGetVendorsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })

    // When the mutation is called
    const { result } = renderHook(() => useCreateVendor(), {
      wrapper: createWrapper(),
    })
    const created = await result.current.mutateAsync('Costco')

    // Then it delegates to cloudCreate with NO `locationId`.
    //
    // No provider is mounted, so the active id is the `'local'` sentinel, and
    // setup.ts's `useApolloClient` stub returns no locations: the same answer
    // as a household with no location (households H5 task F.7). Until the
    // review of F.7 this sent `locationId: 'local'`, and the server refused
    // the owner with FORBIDDEN. `createVendor(locationId:)` is optional since
    // then. The resolver's own rules are pinned in `useCloudLocationId.test.tsx`;
    // the fresh-session proof with a location is in
    // `useShoppingCart.cloud.test.tsx`.
    expect(mockCloudCreateVendor).toHaveBeenCalledWith({
      variables: { name: 'Costco' },
    })
    // `toHaveBeenCalledWith` treats `{ locationId: undefined }` as equal to
    // no key at all, so the line above passes either way. This line checks
    // that the KEY is absent, which is what the hook does. Measured: with
    // `variables: { name, locationId }` the line above stays green and this
    // one goes red. Review of task F.8, finding N2.
    const [options] = callArgs(mockCloudCreateVendor.mock)
    expect(Object.keys(options.variables)).toEqual(['name'])
    expect((created as { name: string } | undefined)?.name).toBe('Costco')
  })
})

// ─── useUpdateVendor ──────────────────────────────────────────────────────────

describe('useUpdateVendor (cloud mode)', () => {
  it('user can update a vendor via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudUpdateVendor.mockResolvedValue({
      data: { updateVendor: { id: 'v-1', name: 'Walmart' } },
    })
    mockUseGetVendorsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })

    // When the mutation is called
    const { result } = renderHook(() => useUpdateVendor(), {
      wrapper: createWrapper(),
    })
    const updated = await result.current.mutateAsync({
      id: 'v-1',
      updates: { name: 'Walmart' },
    })

    // Then it delegates to cloudUpdate
    expect(mockCloudUpdateVendor).toHaveBeenCalledWith({
      variables: { id: 'v-1', name: 'Walmart' },
    })
    expect((updated as { name: string } | undefined)?.name).toBe('Walmart')
  })

  it('user can save a vendor description in cloud mode (notes plan PR 5)', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudUpdateVendor.mockResolvedValue({
      data: { updateVendor: { id: 'v-1', name: 'Walmart' } },
    })
    mockUseGetVendorsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })

    // When the update names a description
    const { result } = renderHook(() => useUpdateVendor(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({
      id: 'v-1',
      updates: { description: 'Bulk store' },
    })

    // Then the description goes with the update
    expect(mockCloudUpdateVendor).toHaveBeenCalledWith({
      variables: { id: 'v-1', description: 'Bulk store' },
    })
  })

  it('user can save vendor links in cloud mode (catalog templates plan PR L2)', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudUpdateVendor.mockResolvedValue({
      data: {
        updateVendor: {
          id: 'v-1',
          name: 'Costco',
          links: [
            {
              __typename: 'Link',
              url: 'https://www.costco.com.tw/',
              kind: 'website',
              title: 'Taiwan site',
            },
          ],
        },
      },
    })
    mockUseGetVendorsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })

    // When the update names the links
    const { result } = renderHook(() => useUpdateVendor(), {
      wrapper: createWrapper(),
    })
    const updated = await result.current.mutateAsync({
      id: 'v-1',
      updates: {
        links: [
          {
            url: 'https://www.costco.com.tw/',
            kind: 'website',
            title: 'Taiwan site',
          },
        ],
      },
    })

    // Then the links go with the update, the title too (plan PR L2c)
    expect(mockCloudUpdateVendor).toHaveBeenCalledWith({
      variables: {
        id: 'v-1',
        links: [
          {
            url: 'https://www.costco.com.tw/',
            kind: 'website',
            title: 'Taiwan site',
          },
        ],
      },
    })
    // And the answer reads them back without `__typename`, title kept
    expect(updated?.links).toEqual([
      {
        url: 'https://www.costco.com.tw/',
        kind: 'website',
        title: 'Taiwan site',
      },
    ])
  })

  it('a rename sends no links, so the stored links stay', async () => {
    localStorage.setItem('data-mode', 'cloud')
    mockCloudUpdateVendor.mockResolvedValue({
      data: { updateVendor: { id: 'v-1', name: 'Costco TW' } },
    })
    mockUseGetVendorsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })
    const { result } = renderHook(() => useUpdateVendor(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({
      id: 'v-1',
      updates: { name: 'Costco TW' },
    })
    const variables = callArgs(mockCloudUpdateVendor.mock)[0].variables
    expect(Object.keys(variables)).not.toContain('links')
  })
})

// ─── useDeleteVendor ──────────────────────────────────────────────────────────

describe('useDeleteVendor (cloud mode)', () => {
  it('user can delete a vendor via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudDeleteVendor.mockResolvedValue({ data: { deleteVendor: true } })
    mockUseGetVendorsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })

    // When the mutation is called
    const { result } = renderHook(() => useDeleteVendor(), {
      wrapper: createWrapper(),
    })
    const deleted = await result.current.mutateAsync('v-1')

    // Then it delegates to cloudDelete
    expect(mockCloudDeleteVendor).toHaveBeenCalledWith({
      variables: { id: 'v-1' },
    })
    expect(deleted).toBe(true)
  })
})

// ─── useItemCountByVendor ─────────────────────────────────────────────────────

describe('useItemCountByVendor (cloud mode)', () => {
  it('user can get item count for a vendor via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo returns item count
    localStorage.setItem('data-mode', 'cloud')
    mockUseItemCountByVendorQuery.mockReturnValue({
      data: { itemCountByVendor: 4 },
      loading: false,
      error: undefined,
    })

    // When the hook is called with a vendorId
    const { result } = renderHook(() => useItemCountByVendor('v-1'), {
      wrapper: createWrapper(),
    })

    // Then it returns the count from Apollo
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data).toBe(4)
  })

  it('useItemCountByVendorQuery is called with fetchPolicy cache-and-network to avoid stale counts after item update', () => {
    // Given cloud mode — item counts can go stale after useUpdateItem because
    // the previous cache.modify() DELETE approach has been replaced by
    // cache-and-network to fetch fresh counts on mount
    localStorage.setItem('data-mode', 'cloud')
    mockUseItemCountByVendorQuery.mockReturnValue({
      data: { itemCountByVendor: 4 },
      loading: false,
      error: undefined,
    })

    // When the hook is rendered
    renderHook(() => useItemCountByVendor('v-1'), {
      wrapper: createWrapper(),
    })

    // Then Apollo is called with fetchPolicy: 'cache-and-network'
    expect(capturedItemCountByVendorOptions).toMatchObject({
      fetchPolicy: 'cache-and-network',
    })
  })
})
