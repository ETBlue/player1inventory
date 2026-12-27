import {
  MockedProvider,
  type MockedProviderProps,
} from '@apollo/client/testing/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  CreateLocationDocument,
  GetLocationsDocument,
  MoveLocationDocument,
} from '@/generated/graphql'
import { LOCAL_LOCATION_DEPTH_KEY } from '@/lib/locationDepth'
import { DEFAULT_LOCATION_ID } from '@/types'
import * as dataModeHooks from './useDataMode'
import {
  LocalLocationDepthError,
  useCreateLocation,
  useLocations,
  useMaxLocationDepth,
  useMoveLocation,
  useSetMaxLocationDepth,
} from './useLocations'

// The tree in the location hooks (sub-locations plan PR W1a, task W1a.4).
// Fixture (plan, *Fixtures*): House › Go bag › Power and a second top
// location Car. The local and cloud names differ, so a hook that read the
// wrong mode fails.

vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock('./useDataMode', () => ({ useDataMode: vi.fn() }))

function mockMode(mode: 'local' | 'cloud') {
  vi.mocked(dataModeHooks.useDataMode).mockReturnValue({
    mode,
    setMode: vi.fn(),
  })
}

const NOW = new Date('2026-12-26T00:00:00.000Z')

async function seedLocal() {
  await db.locations.clear()
  localStorage.removeItem(LOCAL_LOCATION_DEPTH_KEY)
  const row = (id: string, name: string, order: number, parentId?: string) => ({
    id,
    name,
    order,
    isDefault: id === DEFAULT_LOCATION_ID,
    ...(parentId ? { parentId } : {}),
    createdAt: NOW,
    updatedAt: NOW,
  })
  await db.locations.bulkPut([
    row(DEFAULT_LOCATION_ID, 'My Home', 0),
    row('house', 'House', 1),
    row('bag', 'Go bag', 2, 'house'),
    row('power', 'Power', 3, 'bag'),
    row('car', 'Car', 4),
  ])
}

const cloudRow = (
  id: string,
  name: string,
  order: number,
  parentId: string | null,
  topLocationId: string,
) => ({
  __typename: 'Location' as const,
  id,
  name,
  description: null,
  order,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  myRole: 'organizer' as const,
  hasOrganizer: true,
  dataUpdatedAt: null,
  lastVisitedAt: null,
  parentId,
  topLocationId,
  warnExpiring: false,
  warnNotChecked: false,
  notCheckedDays: 180,
  warnLowStock: false,
})

const CLOUD_ROWS = [
  cloudRow('c-house', 'Cloud House', 0, null, 'c-house'),
  cloudRow('c-bag', 'Cloud Bag', 1, 'c-house', 'c-house'),
  cloudRow('c-car', 'Cloud Car', 2, null, 'c-car'),
]

function stripHousehold<T extends Record<string, unknown>>(row: T) {
  const { hasOrganizer: _h, ...rest } = row
  return rest
}

const getLocationsMock = {
  request: { query: GetLocationsDocument },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { locations: CLOUD_ROWS.map(stripHousehold) } },
}

function makeWrapper(mocks: NonNullable<MockedProviderProps['mocks']>) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return ({ children }: { children: ReactNode }) => (
    <MockedProvider mocks={mocks} mockLinkDefaultOptions={{ delay: 0 }}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </MockedProvider>
  )
}

beforeEach(seedLocal)

describe('useLocations: the tree', () => {
  it('user sees the local tree and the path of a sub-location', async () => {
    mockMode('local')
    const { result } = renderHook(() => useLocations(), {
      wrapper: makeWrapper([]),
    })
    await waitFor(() => expect(result.current.data).toHaveLength(5))

    expect(result.current.tree.map((n) => n.row.name)).toEqual([
      'My Home',
      'House',
      'Car',
    ])
    expect(result.current.pathOf('power')).toBe('House › Go bag › Power')
    expect(result.current.pathOf('car')).toBe('Car')
    expect(result.current.pathOf('gone')).toBe('')
  })

  it('user sees the cloud tree, not the local one', async () => {
    mockMode('cloud')
    const { result } = renderHook(() => useLocations(), {
      wrapper: makeWrapper([getLocationsMock]),
    })
    await waitFor(() => expect(result.current.data).toHaveLength(3))

    expect(result.current.tree.map((n) => n.row.name)).toEqual([
      'Cloud House',
      'Cloud Car',
    ])
    expect(result.current.pathOf('c-bag')).toBe('Cloud House › Cloud Bag')
  })
})

describe('useCreateLocation inside a parent', () => {
  it('user can add a local location inside another', async () => {
    mockMode('local')
    const { result } = renderHook(() => useCreateLocation(), {
      wrapper: makeWrapper([]),
    })
    await act(async () => {
      await result.current.mutateAsync({ name: 'Mini bag', parentId: 'bag' })
    })
    const mini = (await db.locations.toArray()).find(
      (l) => l.name === 'Mini bag',
    )
    expect(mini?.parentId).toBe('bag')
  })

  it('user can add a cloud location inside another: parentId is sent', async () => {
    mockMode('cloud')
    const created = cloudRow('c-mini', 'Mini', 3, 'c-bag', 'c-house')
    const { result } = renderHook(() => useCreateLocation(), {
      wrapper: makeWrapper([
        getLocationsMock,
        {
          request: {
            query: CreateLocationDocument,
            variables: { name: 'Mini', parentId: 'c-bag' },
          },
          result: { data: { createLocation: created } },
        },
      ]),
    })
    let returned: { parentId?: string | null } | undefined
    await act(async () => {
      returned = (await result.current.mutateAsync({
        name: 'Mini',
        parentId: 'c-bag',
      })) as { parentId?: string | null } | undefined
    })
    expect(returned?.parentId).toBe('c-bag')
    expect(await db.locations.count()).toBe(5)
  })
})

describe('useMoveLocation', () => {
  it('user can move a local location into another tree', async () => {
    mockMode('local')
    const { result } = renderHook(() => useMoveLocation(), {
      wrapper: makeWrapper([]),
    })
    await act(async () => {
      await result.current.mutateAsync({ id: 'bag', parentId: 'car' })
    })
    expect((await db.locations.get('bag'))?.parentId).toBe('car')
  })

  it('a cloud move sends empty expected lists when the caller gives none', async () => {
    mockMode('cloud')
    const moved = cloudRow('c-bag', 'Cloud Bag', 1, 'c-car', 'c-car')
    const { result } = renderHook(() => useMoveLocation(), {
      wrapper: makeWrapper([
        getLocationsMock,
        {
          request: {
            query: MoveLocationDocument,
            variables: {
              id: 'c-bag',
              parentId: 'c-car',
              expectedGain: [],
              expectedLoss: [],
            },
          },
          result: { data: { moveLocation: moved } },
        },
      ]),
    })
    let returned: { parentId?: string | null } | undefined
    await act(async () => {
      returned = (await result.current.mutateAsync({
        id: 'c-bag',
        parentId: 'c-car',
      })) as { parentId?: string | null } | undefined
    })
    expect(returned?.parentId).toBe('c-car')
    // Dexie is untouched
    expect((await db.locations.get('bag'))?.parentId).toBe('house')
  })
})

describe('the local depth setting', () => {
  it('user sees the default depth 4, then the saved one', async () => {
    mockMode('local')
    const { result } = renderHook(
      () => ({ depth: useMaxLocationDepth(), set: useSetMaxLocationDepth() }),
      { wrapper: makeWrapper([]) },
    )
    await waitFor(() => expect(result.current.depth).toBe(4))
    await act(async () => {
      await result.current.set.mutateAsync(3)
    })
    await waitFor(() => expect(result.current.depth).toBe(3))
  })

  it('a depth below the deepest tree is refused, naming it', async () => {
    mockMode('local')
    const { result } = renderHook(() => useSetMaxLocationDepth(), {
      wrapper: makeWrapper([]),
    })
    let error: unknown
    await act(async () => {
      try {
        await result.current.mutateAsync(1)
      } catch (err) {
        error = err
      }
    })
    expect(error).toBeInstanceOf(LocalLocationDepthError)
    expect(error).toMatchObject({ locationName: 'House', depth: 2 })
    expect(localStorage.getItem(LOCAL_LOCATION_DEPTH_KEY)).toBeNull()
  })
})
