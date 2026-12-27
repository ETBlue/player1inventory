import {
  MockedProvider,
  type MockedProviderProps,
} from '@apollo/client/testing/react'
import { isStockActive } from '@p1i/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GetItemDocument,
  GetItemsDocument,
  GetLocationsDocument,
  ItemStocksForItemDocument,
  LocationViewPreferencesDocument,
  PantryDataDocument,
} from '@/generated/graphql'
import { cloudNames } from '@/test/cloudFixtures'
import {
  ActiveLocationProvider,
  activeLocationStorageKey,
  useActiveLocation,
} from './useActiveLocation'
import * as dataModeHooks from './useDataMode'
import { useItem, useItems, useItemsInView, useStockedItems } from './useItems'

// Restore the REAL generated Apollo hooks for this file. `src/test/setup.ts`
// stubs every one of them, and a stubbed `usePantryDataQuery` would hand back
// whatever shape the stub held no matter which `locationId` the hook asked
// for — so "switching the active location re-scopes the pantry" could pass
// against a hook that never sent the variable at all. Everything below runs
// through `MockedProvider` and the real `PantryData` document instead, so the
// variable is matched by Apollo rather than asserted by hand.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())

vi.mock('./useDataMode', () => ({ useDataMode: vi.fn() }))

function mockMode(mode: 'local' | 'cloud') {
  vi.mocked(dataModeHooks.useDataMode).mockReturnValue({
    mode,
    setMode: vi.fn(),
  })
}

// Cloud location ids are server-generated cuids, never the local `'local'`
// sentinel. TWO of them, because with one location "stocked in the active
// location" and "exists at all" are the same set and every assertion below
// would pass against a join that ignored the location entirely.
const LOC_A = 'clw3loc0a0000s9f8h7g6d5e4' // Cloud Kitchen — the default, active first
const LOC_B = 'clw3loc0b0001s9f8h7g6d5e5' // Cloud Garage

const cloudLocation = (id: string, name: string, order: number) => ({
  __typename: 'Location' as const,
  id,
  name,
  order,
  createdAt: '2026-08-01T10:00:00.000Z',
  updatedAt: '2026-08-02T11:00:00.000Z',
  // `GetLocations` selects the caller's role (households H5 task F.1).
  myRole: 'organizer' as const,
  dataUpdatedAt: null,
  lastVisitedAt: null,
  parentId: null,
  topLocationId: id,
  warnExpiring: false,
  warnNotChecked: false,
  notCheckedDays: 180,
  warnLowStock: false,
})

const getLocationsMock = {
  request: { query: GetLocationsDocument },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: {
    data: {
      locations: [
        cloudLocation(LOC_A, 'Cloud Kitchen', 0),
        cloudLocation(LOC_B, 'Cloud Garage', 1),
      ],
    },
  },
}

// The cloud `Item` is CONFIGURATION ONLY since cloud locations PR 5. No stock
// state can be put on one, so there is no `inline` override here.
const cloudItem = (
  id: string,
  name: string,
  overrides: Record<string, unknown> = {},
) => ({
  __typename: 'Item' as const,
  id,
  name,
  // The catalog name maps (catalog names task W.4), following the name and
  // the units also when `overrides` changes them
  names: cloudNames(overrides.name ?? name),
  packageUnitNames: cloudNames(overrides.packageUnit),
  measurementUnitNames: cloudNames(overrides.measurementUnit),
  // Both selected by `GetItem` and by `PantryData`'s `items` (`links` since
  // catalog templates plan PR L2, `description` since issue #335). A fixture
  // without them makes Apollo write a partial `Item` and warn.
  links: [],
  description: null,
  tagIds: [],
  vendorIds: [],
  packageUnit: null,
  measurementUnit: null,
  amountPerPackage: null,
  targetUnit: 'package',
  consumeAmount: 1,
  expirationMode: null,
  estimatedDueDays: null,
  expirationThreshold: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const cloudStock = (
  id: string,
  itemId: string,
  locationId: string,
  fields: {
    targetQuantity: number
    refillThreshold: number
    packedQuantity: number
    unpackedQuantity: number
    dueDate?: string | null
  },
) => ({
  __typename: 'ItemStock' as const,
  id,
  itemId,
  locationId,
  dueDate: null,
  // Selected since the "Active here" switch. The old meaning of the target,
  // like `cloudStock` in `@/test/cloudFixtures`.
  isActive: isStockActive({ targetQuantity: fields.targetQuantity }),
  ...fields,
  createdAt: '2026-02-01T00:00:00.000Z',
  updatedAt: '2026-02-02T00:00:00.000Z',
})

// THE FIXTURE IS THE TEST. Rice is stocked ONLY in Cloud Garage, with real
// quantities there. Read from Cloud Kitchen it must come back with no stock
// row, zeroed quantities and no due date — so a join that ignored the location
// and took whatever row it found would be visible.
//
// Until cloud locations PR 5 the `Item` itself also carried inline stock values
// including a `dueDate`, and `stripStockFields` had to remove them. The cloud
// `Item` has no such fields now, so the fixture cannot set them.
// Milk is the ONLY one of the three carrying a description and links. Rice
// and Flour keep none, so an assertion on Milk's text cannot pass against a
// read that handed the same text to every item. Issue #335; links since
// catalog templates plan PR L2 (the GraphQL `Link` carries `__typename` and a
// `null` kind, which the read must drop). The FDC link has a title (plan PR
// L2c) and the Wikidata link a `null` one, so a read that dropped every
// title, or kept the `null`, would fail.
const MILK_WIKIDATA_URL = 'https://www.wikidata.org/wiki/Q8495'
const MILK_FDC_URL = 'https://fdc.nal.usda.gov/food-details/1/nutrients'
const MILK_LINKS = [
  { url: MILK_FDC_URL, title: 'Whole milk, per 100 g' },
  { url: MILK_WIKIDATA_URL, kind: 'wikidata' },
]
const MILK_NOTE = 'Buy the 1L carton; lactose-free preferred.'
const MILK = cloudItem('item-milk', 'Milk', {
  links: [
    {
      __typename: 'Link',
      url: MILK_FDC_URL,
      kind: null,
      title: 'Whole milk, per 100 g',
    },
    {
      __typename: 'Link',
      url: MILK_WIKIDATA_URL,
      kind: 'wikidata',
      title: null,
    },
  ],
  description: MILK_NOTE,
})
const RICE = cloudItem('item-rice', 'Rice')
const FLOUR = cloudItem('item-flour', 'Flour')
const CATALOG = [MILK, RICE, FLOUR]

const MILK_STOCK_A = cloudStock('stock-milk-a', 'item-milk', LOC_A, {
  targetQuantity: 4,
  refillThreshold: 1,
  packedQuantity: 2,
  unpackedQuantity: 0,
  dueDate: '2026-09-10T00:00:00.000Z',
})
const FLOUR_STOCK_A = cloudStock('stock-flour-a', 'item-flour', LOC_A, {
  targetQuantity: 3,
  refillThreshold: 1,
  packedQuantity: 1,
  unpackedQuantity: 0,
})
const MILK_STOCK_B = cloudStock('stock-milk-b', 'item-milk', LOC_B, {
  targetQuantity: 7,
  refillThreshold: 2,
  packedQuantity: 6,
  unpackedQuantity: 0,
  dueDate: '2026-10-05T00:00:00.000Z',
})
const RICE_STOCK_B = cloudStock('stock-rice-b', 'item-rice', LOC_B, {
  targetQuantity: 5,
  refillThreshold: 2,
  packedQuantity: 4,
  unpackedQuantity: 1,
})

const STOCKS_BY_LOCATION: Record<string, ReturnType<typeof cloudStock>[]> = {
  [LOC_A]: [MILK_STOCK_A, FLOUR_STOCK_A],
  [LOC_B]: [MILK_STOCK_B, RICE_STOCK_B],
}

// Counts the requests the mock LINK actually served, per location — the only
// honest way to check the design's "one round trip" claim, since Apollo's
// deduplication happens below the hooks.
const pantryRequests: Record<string, number> = {}

const pantryMock = (locationId: string) => ({
  request: { query: PantryDataDocument, variables: { locationId } },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: () => {
    pantryRequests[locationId] = (pantryRequests[locationId] ?? 0) + 1
    return {
      data: {
        items: CATALOG,
        itemStocks: STOCKS_BY_LOCATION[locationId] ?? [],
      },
    }
  },
})

const getItemMock = {
  request: { query: GetItemDocument, variables: { id: 'item-milk' } },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { item: MILK } },
}

const getRiceMock = {
  request: { query: GetItemDocument, variables: { id: 'item-rice' } },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { item: RICE } },
}

const riceStocksForItemMock = {
  request: {
    query: ItemStocksForItemDocument,
    variables: { itemId: 'item-rice' },
  },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { itemStocksForItem: [RICE_STOCK_B] } },
}

// Every location's row for Milk, in ONE result — `useItem` picks the active
// location's row out of this set rather than asking again per location.
const itemStocksForItemMock = {
  request: {
    query: ItemStocksForItemDocument,
    variables: { itemId: 'item-milk' },
  },
  maxUsageCount: 1,
  result: {
    data: { itemStocksForItem: [MILK_STOCK_A, MILK_STOCK_B] },
  },
}

const ALL_MOCKS = [
  getLocationsMock,
  pantryMock(LOC_A),
  pantryMock(LOC_B),
  getItemMock,
  itemStocksForItemMock,
  getRiceMock,
  riceStocksForItemMock,
]

function makeWrapper(mocks: MockedProviderProps['mocks'] = ALL_MOCKS) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return ({ children }: { children: ReactNode }) => (
    <MockedProvider mocks={mocks} mockLinkDefaultOptions={{ delay: 0 }}>
      <QueryClientProvider client={queryClient}>
        <ActiveLocationProvider>{children}</ActiveLocationProvider>
      </QueryClientProvider>
    </MockedProvider>
  )
}

// Both pantry hooks plus the switch, in one render — the pantry mounts them
// together, and the round-trip count below only means something that way.
function usePantry() {
  const items = useItems()
  const stocked = useStockedItems()
  const { activeLocationId, setActiveLocationId } = useActiveLocation()
  return { items, stocked, activeLocationId, setActiveLocationId }
}

// Generic over the row type, so `byName` hands back the caller's own row and
// not a `{ name: string }` stripped of every other field. Both helpers used to
// be typed `{ name: string }[]`, which made each `?.stockId` / `?.note` /
// `?.targetUnit` read below a `TS2339` the moment this file was type-checked.
const names = <T extends { name: string }>(list: T[] | undefined) =>
  list?.map((i) => i.name)
const byName = <T extends { name: string }>(
  list: T[] | undefined,
  name: string,
) => list?.find((i) => i.name === name)

describe('cloud pantry data (PantryData join)', () => {
  beforeEach(() => {
    mockMode('cloud')
    localStorage.clear()
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_A)
    for (const key of Object.keys(pantryRequests)) delete pantryRequests[key]
  })

  it('user in cloud mode sees every catalog item, stocked here or not', async () => {
    // Given a cloud catalog of three items, only two of them stocked in the
    // active location (Rice is stocked only in Cloud Garage)
    const { result } = renderHook(() => usePantry(), { wrapper: makeWrapper() })

    // When the pantry data loads
    await waitFor(() => expect(result.current.items.data).toHaveLength(3))

    // Then the whole catalog is present, and only the items with a row in THIS
    // location carry a stockId — the difference is the search tail's third bucket
    expect(names(result.current.items.data)).toEqual(['Milk', 'Rice', 'Flour'])
    expect(byName(result.current.items.data, 'Milk')?.stockId).toBe(
      'stock-milk-a',
    )
    expect(byName(result.current.items.data, 'Flour')?.stockId).toBe(
      'stock-flour-a',
    )
    expect(byName(result.current.items.data, 'Rice')?.stockId).toBeUndefined()
  })

  // Issue #335. `PantryData`'s `items` selection set must stay identical to
  // `GetItems`', which its own comment in `itemStocks.graphql` promises — and
  // `GetItems` is what `exportData.ts` reads to build a cloud backup. Drop
  // either field from `PantryData` and this goes red.
  it("user in cloud mode sees each catalog item's description and links", async () => {
    // Given the same catalog, where only Milk carries both fields
    const { result } = renderHook(() => usePantry(), { wrapper: makeWrapper() })

    // When the pantry data loads
    await waitFor(() => expect(result.current.items.data).toHaveLength(3))

    // Then Milk's own text comes through, and the other two stay empty
    expect(byName(result.current.items.data, 'Milk')?.description).toBe(
      MILK_NOTE,
    )
    expect(byName(result.current.items.data, 'Milk')?.links).toEqual(MILK_LINKS)
    expect(byName(result.current.items.data, 'Rice')?.links).toEqual([])
    expect(
      byName(result.current.items.data, 'Rice')?.description,
    ).toBeUndefined()
    expect(
      byName(result.current.items.data, 'Flour')?.description,
    ).toBeUndefined()
  })

  it('user in cloud mode sees only the items stocked here in the pantry', async () => {
    // Given the same catalog, with Rice stocked only in the other location
    const { result } = renderHook(() => usePantry(), { wrapper: makeWrapper() })

    // When the pantry list loads
    await waitFor(() => expect(result.current.stocked.data).toBeDefined())

    // Then the item stocked elsewhere is absent, and the active location's own
    // stock values are joined onto the ones that remain
    expect(names(result.current.stocked.data)).toEqual(['Milk', 'Flour'])
    expect(byName(result.current.stocked.data, 'Milk')).toMatchObject({
      stockId: 'stock-milk-a',
      locationId: LOC_A,
      targetQuantity: 4,
      packedQuantity: 2,
    })
  })

  it('user switching the active location re-scopes both lists', async () => {
    // Given the pantry loaded for Cloud Kitchen
    const { result } = renderHook(() => usePantry(), { wrapper: makeWrapper() })
    await waitFor(() => expect(result.current.stocked.data).toHaveLength(2))
    expect(names(result.current.stocked.data)).toEqual(['Milk', 'Flour'])

    // When the user switches to Cloud Garage
    act(() => result.current.setActiveLocationId(LOC_B))

    // Then the pantry shows THAT location's items, and the catalog's stockIds
    // move with it — Flour is now the item stocked somewhere else
    await waitFor(() =>
      expect(names(result.current.stocked.data)).toEqual(['Milk', 'Rice']),
    )
    expect(byName(result.current.stocked.data, 'Milk')).toMatchObject({
      stockId: 'stock-milk-b',
      locationId: LOC_B,
      targetQuantity: 7,
      packedQuantity: 6,
    })
    expect(names(result.current.items.data)).toEqual(['Milk', 'Rice', 'Flour'])
    expect(byName(result.current.items.data, 'Rice')?.stockId).toBe(
      'stock-rice-b',
    )
    expect(byName(result.current.items.data, 'Flour')?.stockId).toBeUndefined()
  })

  it('user sees no stock state at all on an item stocked only elsewhere', async () => {
    // Given Rice, stocked only in Cloud Garage, with real quantities and no
    // row at all in Cloud Kitchen
    const { result } = renderHook(() => usePantry(), { wrapper: makeWrapper() })
    await waitFor(() => expect(result.current.items.data).toHaveLength(3))

    // When it is read from Cloud Kitchen, where it has no row
    const rice = byName(result.current.items.data, 'Rice')

    // Then it reads as unstocked here: no row id, zeroed quantities, and NO due
    // date. Rice's Cloud Garage row carries 5/2/4/1, so a join that ignored
    // the location would show those numbers here instead of the zeroes.
    expect(rice?.stockId).toBeUndefined()
    expect(rice).toMatchObject({
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
      locationId: LOC_A,
    })
    expect(rice?.dueDate).toBeUndefined()
    // and its global configuration still arrives
    expect(rice?.consumeAmount).toBe(1)
    expect(rice?.targetUnit).toBe('package')
  })

  it('user opening an item sees the active location’s stock row', async () => {
    // Given Milk, stocked in both locations with different quantities and
    // different expiry dates
    const { result } = renderHook(
      () => ({ item: useItem('item-milk'), active: useActiveLocation() }),
      { wrapper: makeWrapper() },
    )

    // When the item page loads while Cloud Kitchen is active
    await waitFor(() => expect(result.current.item.data).toBeDefined())

    // Then it shows THIS location's row
    expect(result.current.item.data).toMatchObject({
      name: 'Milk',
      stockId: 'stock-milk-a',
      locationId: LOC_A,
      targetQuantity: 4,
      packedQuantity: 2,
    })
    expect(result.current.item.data?.dueDate).toEqual(
      new Date('2026-09-10T00:00:00.000Z'),
    )

    // When the user switches location
    act(() => result.current.active.setActiveLocationId(LOC_B))

    // Then the other location's row is picked out of the SAME result — the
    // ItemStocksForItem mock is capped at one use, so a second request would
    // fail the test rather than silently cost a round trip
    await waitFor(() =>
      expect(result.current.item.data?.stockId).toBe('stock-milk-b'),
    )
    expect(result.current.item.data).toMatchObject({
      locationId: LOC_B,
      targetQuantity: 7,
      packedQuantity: 6,
    })
    expect(result.current.item.data?.dueDate).toEqual(
      new Date('2026-10-05T00:00:00.000Z'),
    )
  })

  // Issue #335. `GetItem` is the Info tab's own read — `itemToFormValues`
  // (routes/items/$id/index.tsx) fills the Links and Description fields from
  // exactly these two keys. Drop either from `GetItem`'s selection set and
  // Apollo returns the item without it, so this test goes red.
  it('user opening an item sees its description and links', async () => {
    // Given Milk, the only one of the three fixtures carrying both
    const { result } = renderHook(() => useItem('item-milk'), {
      wrapper: makeWrapper(),
    })

    // When its detail page loads
    await waitFor(() => expect(result.current.data).toBeDefined())

    // Then both fields arrive, so the Info tab can show them
    expect(result.current.data?.links).toEqual(MILK_LINKS)
    expect(result.current.data?.description).toBe(MILK_NOTE)
  })

  it('user opening an item sees no description when it has none', async () => {
    // Given Rice, which carries neither field — the shape of every item
    // created before issue #335
    const { result } = renderHook(() => useItem('item-rice'), {
      wrapper: makeWrapper(),
    })

    // When its detail page loads
    await waitFor(() => expect(result.current.data).toBeDefined())

    // Then neither field carries Milk's text. This is the negative half: with
    // only Milk in the fixture, "the note arrives" and "some note arrives"
    // would be the same assertion.
    expect(result.current.data?.links).toEqual([])
    expect(result.current.data?.description).toBeUndefined()
  })

  it('user opening an item not stocked here sees no stock state on it', async () => {
    // Given Rice — stocked only in Cloud Garage, with leftover inline stock
    // values (including a due date) on the cloud Item itself
    const { result } = renderHook(() => useItem('item-rice'), {
      wrapper: makeWrapper(),
    })

    // When its page is opened from Cloud Kitchen
    await waitFor(() => expect(result.current.data).toBeDefined())

    // Then the detail page agrees with the pantry: no row here, zeroed
    // quantities, and no expiry borrowed from the Item's inline fields
    expect(result.current.data?.stockId).toBeUndefined()
    expect(result.current.data).toMatchObject({
      name: 'Rice',
      locationId: LOC_A,
      targetQuantity: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
    })
    expect(result.current.data?.dueDate).toBeUndefined()
  })

  it('the catalog and the pantry list together cost ONE request', async () => {
    // Given both pantry hooks mounted in the same render
    const { result } = renderHook(() => usePantry(), { wrapper: makeWrapper() })

    // When both have resolved
    await waitFor(() => expect(result.current.items.data).toHaveLength(3))
    await waitFor(() => expect(result.current.stocked.data).toHaveLength(2))

    // Then the link served exactly one PantryData request for that location —
    // `useStockedItems` derives from the same result rather than asking again
    expect(pantryRequests[LOC_A]).toBe(1)
    expect(pantryRequests[LOC_B]).toBeUndefined()
  })
})

// Sub-locations plan PR W2. Cloud Garage is a sub-location of Cloud Kitchen
// here, so Cloud Kitchen opens on the total view. Each place has its own
// Milk row, so a join that took the sub-location's row would show 6, not 2.
describe('cloud pantry total view (a location with a sub-location)', () => {
  const totalRequests = { count: 0 }
  const treeLocationsMock = {
    request: { query: GetLocationsDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: {
        locations: [
          cloudLocation(LOC_A, 'Cloud Kitchen', 0),
          {
            ...cloudLocation(LOC_B, 'Cloud Garage', 1),
            parentId: LOC_A,
            topLocationId: LOC_A,
          },
        ],
      },
    },
  }
  const preferencesMock = {
    request: { query: LocationViewPreferencesDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: {
        locations: [LOC_A, LOC_B].map((id) => ({
          __typename: 'Location' as const,
          id,
          includeSubLocations: true,
          includeSubLocationWarnings: true,
        })),
      },
    },
  }
  const totalPantryMock = {
    request: {
      query: PantryDataDocument,
      variables: { locationId: LOC_A, includeSubLocations: true },
    },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: () => {
      totalRequests.count += 1
      return {
        data: {
          items: CATALOG,
          itemStocks: [
            ...(STOCKS_BY_LOCATION[LOC_A] ?? []),
            ...(STOCKS_BY_LOCATION[LOC_B] ?? []),
          ],
        },
      }
    },
  }

  beforeEach(() => {
    mockMode('cloud')
    localStorage.clear()
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_A)
    for (const key of Object.keys(pantryRequests)) delete pantryRequests[key]
    totalRequests.count = 0
  })

  it('the catalog and the total pantry list together cost ONE request', async () => {
    // Given both pantry hooks mounted at a location with a sub-location
    const { result } = renderHook(() => usePantry(), {
      wrapper: makeWrapper([
        treeLocationsMock,
        preferencesMock,
        totalPantryMock,
        pantryMock(LOC_A),
        pantryMock(LOC_B),
      ]),
    })

    // When the total view has resolved (Rice is stocked only in the garage)
    await waitFor(() =>
      expect(names(result.current.stocked.data)?.sort()).toEqual([
        'Flour',
        'Milk',
        'Rice',
      ]),
    )
    await waitFor(() => expect(result.current.items.data).toHaveLength(3))

    // Then the link served ONE PantryData request, the total one, and no
    // own-view request for the catalog
    expect(totalRequests.count).toBe(1)
    expect(pantryRequests[LOC_A]).toBeUndefined()

    // And the catalog is joined with the kitchen's own rows only: Milk 2,
    // not the garage's 6; Rice is not stocked in the kitchen itself
    expect(byName(result.current.items.data, 'Milk')?.packedQuantity).toBe(2)
    expect(byName(result.current.items.data, 'Rice')?.stockId).toBeUndefined()
    // And the pantry line of Milk is the total of both places
    expect(byName(result.current.stocked.data, 'Milk')?.packedQuantity).toBe(8)
  })

  it('Shopping and Cooking see the tree in ONE request (useItemsInView)', async () => {
    // Given the catalog, the pantry list and the Shopping / Cooking list
    // mounted together at a location with a sub-location
    const { result } = renderHook(
      () => ({ ...usePantry(), inView: useItemsInView() }),
      {
        wrapper: makeWrapper([
          treeLocationsMock,
          preferencesMock,
          totalPantryMock,
          pantryMock(LOC_A),
          pantryMock(LOC_B),
        ]),
      },
    )

    // When the list has resolved: every catalog item, Rice stocked (only in
    // the garage, the sub-location), Milk as the total of both places
    await waitFor(() => expect(result.current.inView.data).toHaveLength(3))
    const rice = byName(result.current.inView.data, 'Rice')
    expect(rice?.stockId).toBeDefined()
    expect(rice?.places?.map((p) => p.locationId)).toEqual([LOC_B])
    expect(byName(result.current.inView.data, 'Milk')?.packedQuantity).toBe(8)

    // Then the link still served ONE PantryData request, the total one
    expect(totalRequests.count).toBe(1)
    expect(pantryRequests[LOC_A]).toBeUndefined()
  })
})

// Households H5, review of task F.7. A household can have NO location, and
// `PantryData` needs a `locationId: ID!`. The catalog does not depend on a
// location, so `useItems` reads it from `GetItems` then. Before this it stayed
// `isLoading` with no data, and the four Settings Items tabs showed "no
// items" and offered Create for an item that already existed.
describe('cloud catalog in a household with no location', () => {
  beforeEach(() => {
    mockMode('cloud')
    localStorage.clear()
  })

  const emptyLocations = {
    request: { query: GetLocationsDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data: { locations: [] } },
  }
  const getItemsMock = {
    request: { query: GetItemsDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data: { items: CATALOG } },
  }

  it('user with no location still sees the whole catalog, with no stock', async () => {
    // Given the location list has loaded and is empty, and the household has
    // three items
    const { result } = renderHook(() => useItems(), {
      wrapper: makeWrapper([emptyLocations, getItemsMock]),
    })

    // When the catalog loads
    await waitFor(() => expect(result.current.data).toHaveLength(3))

    // Then every item is there, and none is stocked anywhere
    expect(result.current.isLoading).toBe(false)
    expect(names(result.current.data)).toEqual(['Milk', 'Rice', 'Flour'])
    expect(result.current.data?.every((i) => i.stockId === undefined)).toBe(
      true,
    )
  })

  it('sends no GetItems request while the location list is still loading', async () => {
    // Given GetLocations has not answered yet (it waits 10 s), and a GetItems
    // answer that counts every request the link serves. Review of task F.8,
    // finding S1: with `(locations.length ?? 0) === 0` a list that has not
    // loaded reads as "no location", and the hook asks GetItems for nothing.
    let getItemsRequests = 0
    const slowLocations = {
      request: { query: GetLocationsDocument },
      delay: 10_000,
      result: { data: { locations: [] } },
    }
    const countingGetItems = {
      request: { query: GetItemsDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: () => {
        getItemsRequests += 1
        return { data: { items: CATALOG } }
      },
    }
    const { result } = renderHook(() => useItems(), {
      wrapper: makeWrapper([slowLocations, countingGetItems]),
    })

    // When the hook has had time to send any request it would send
    await new Promise((resolve) => setTimeout(resolve, 100))

    // Then it is still loading, and no GetItems request was sent
    expect(result.current.isLoading).toBe(true)
    expect(result.current.data).toBeUndefined()
    expect(getItemsRequests).toBe(0)
  })

  it('user with locations still gets the catalog from PantryData, not GetItems', async () => {
    // Guard: with a location, `GetItems` is never asked. The mocks hold no
    // `GetItems` answer, so a request for it would leave the hook loading.
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_A)
    const { result } = renderHook(() => useItems(), {
      wrapper: makeWrapper([getLocationsMock, pantryMock(LOC_A)]),
    })

    await waitFor(() => expect(result.current.data).toHaveLength(3))
    expect(byName(result.current.data, 'Milk')?.stockId).toBe('stock-milk-a')
  })
})
