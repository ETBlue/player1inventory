import { ApolloProvider } from '@apollo/client/react'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  LocationWarningStockQuery,
  LocationWarningStockQueryVariables,
} from '@/generated/graphql'
import { noopApolloClient } from '@/test/apolloStub'
import type { Location } from '@/types'
import { useLocationWarningItems } from './useLocationWarningItems'

// The warning panel's list in cloud mode (owner request 2027-01-02: "when
// Include sub-locations is on, show sub-location warnings in the warning
// panel"). The stub of `LocationWarningStock` models the server: with
// `includeSubLocations` it returns the rows of the whole subtree, without it
// only the location's own rows.

const stockQuery = vi.fn()
// The real `useApolloClient` (one stable client): `setup.ts` stubs it with a
// new object on every render, which reruns the hook's purchase-date effect
// without end.
vi.mock('@apollo/client/react', async (importOriginal) => ({
  ...(await importOriginal<object>()),
}))
vi.mock('@/generated/graphql', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useLocationWarningStockQuery: (options: {
    variables: LocationWarningStockQueryVariables
    skip: boolean
  }) => stockQuery(options),
  // No saved cloud choice: the default (sub-locations included)
  useLocationViewPreferencesQuery: () => ({ data: undefined }),
  useLocationWarningsQuery: () => ({ data: undefined }),
}))

vi.mock('./useDataMode', () => ({
  useDataMode: () => ({ mode: 'cloud', setMode: vi.fn() }),
}))

let rows: Location[] = []
vi.mock('./useLocations', () => ({
  useLocations: () => ({ data: rows, tree: [] }),
}))

const HOME = 'clw3home0000s9f8h7g6d5e4'
const BAG = 'clw3bag00001s9f8h7g6d5e5'

const location = (
  id: string,
  name: string,
  extra: Partial<Location> = {},
): Location =>
  ({
    id,
    name,
    order: 0,
    createdAt: new Date('2026-08-01T10:00:00.000Z'),
    updatedAt: new Date('2026-08-01T10:00:00.000Z'),
    parentId: null,
    warnExpiring: false,
    warnNotChecked: false,
    notCheckedDays: 180,
    warnLowStock: false,
    ...extra,
  }) as Location

const item = (id: string, name: string) => ({
  __typename: 'Item' as const,
  id,
  name,
  names: [{ __typename: 'LocalizedName' as const, lang: 'en', value: name }],
  targetUnit: 'package',
  measurementUnit: null,
  amountPerPackage: null,
  consumable: true,
  expirationMode: null,
  estimatedDueDays: null,
  expirationThreshold: null,
})

// Milk at My Home: checked today, stocked well: never a warning.
// Water in the Go bag: 1 of 4, refill at 2: low.
const stockRow = (
  id: string,
  itemId: string,
  locationId: string,
  packedQuantity: number,
) => ({
  __typename: 'ItemStock' as const,
  id,
  itemId,
  locationId,
  targetQuantity: 4,
  refillThreshold: 2,
  packedQuantity,
  unpackedQuantity: 0,
  dueDate: null,
  isActive: true,
  lastCheckedAt: new Date().toISOString(),
})

const allRows = [
  stockRow('s1', 'milk', HOME, 4),
  stockRow('s2', 'water', BAG, 1),
]

// One answer object per variables, like Apollo's cache: a new object on
// every render would run the hook's effects again and again
const answers = new Map<string, LocationWarningStockQuery>()
function serverAnswer(variables: LocationWarningStockQueryVariables) {
  const key = JSON.stringify(variables)
  const known = answers.get(key)
  if (known) return known
  const data: LocationWarningStockQuery = {
    items: [item('milk', 'Milk'), item('water', 'Water')],
    itemStocks: allRows.filter((row) =>
      variables.includeSubLocations
        ? row.locationId === HOME || row.locationId === BAG
        : row.locationId === variables.locationId,
    ),
  }
  answers.set(key, data)
  return data
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <ApolloProvider client={noopApolloClient}>{children}</ApolloProvider>
)

beforeEach(() => {
  localStorage.clear()
  answers.clear()
  stockQuery.mockReset()
  stockQuery.mockImplementation(
    (options: {
      variables: LocationWarningStockQueryVariables
      skip: boolean
    }) =>
      options.skip
        ? { data: undefined }
        : { data: serverAnswer(options.variables) },
  )
})

describe('useLocationWarningItems (cloud)', () => {
  it('user sees the Go bag warnings at My Home when My Home has no warning switch on', async () => {
    // Given My Home has every warning off, and its Go bag warns on low stock
    rows = [
      location(HOME, 'My Home'),
      location(BAG, 'Go bag', { parentId: HOME, warnLowStock: true }),
    ]

    // When the warning panel of My Home reads its items
    const { result } = renderHook(() => useLocationWarningItems(HOME, true), {
      wrapper,
    })

    // Then Water in the Go bag is listed, with its low mark
    await waitFor(() =>
      expect(result.current.entries).toEqual([
        expect.objectContaining({
          itemId: 'water',
          locationId: BAG,
          kinds: ['low'],
        }),
      ]),
    )
    expect(result.current.kinds).toEqual(['low'])
  })

  it('user sees the Go bag warnings at My Home when My Home has a switch on but no warning', async () => {
    // Given My Home warns on low stock, but Milk is stocked well
    rows = [
      location(HOME, 'My Home', { warnLowStock: true }),
      location(BAG, 'Go bag', { parentId: HOME, warnLowStock: true }),
    ]
    const { result } = renderHook(() => useLocationWarningItems(HOME, true), {
      wrapper,
    })
    // Then only Water in the Go bag is listed
    await waitFor(() =>
      expect(result.current.entries.map((e) => e.itemId)).toEqual(['water']),
    )
  })

  it('user sees no Go bag warnings when the Go bag has its own warnings off', async () => {
    // Given My Home warns on low stock, the Go bag has every warning off
    rows = [
      location(HOME, 'My Home', { warnLowStock: true }),
      location(BAG, 'Go bag', { parentId: HOME }),
    ]
    const { result } = renderHook(() => useLocationWarningItems(HOME, true), {
      wrapper,
    })
    // Then the list loads and is empty: Water is low but its place does not warn
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.entries).toEqual([])
  })
})
