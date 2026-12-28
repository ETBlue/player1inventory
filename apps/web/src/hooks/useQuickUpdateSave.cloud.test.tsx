// `useQuickUpdateSave` in CLOUD mode (plan
// `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`, task
// Q.5). The generated Apollo hooks are replaced by `cloudServerStub`, so the
// app hooks above them (`useUpdateItem`, `useApplyUnitSwitch`) run their real
// cloud branch, and every request is recorded with its variables.
//
// The item is stocked at TWO locations, with numbers that move at BOTH when
// Consumable goes off. So the test can tell "the active location is in the
// unit switch" from "only the other location is".
import { useApolloClient } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PantryDataDocument } from '@/generated/graphql'
import {
  changedStockSettings,
  conversionsWithEdits,
  type QuickUpdateSettingsAccess,
  type QuickUpdateStockValues,
  storedStockSettings,
} from '@/lib/itemSettingsChange'
import {
  CLOUD_LOCATIONS,
  cloudLocation,
  cloudRecipe,
  cloudStock,
  LOC_A,
  LOC_B,
} from '@/test/cloudFixtures'
import {
  cloudServer,
  resetCloudServer,
  seedCloudHousehold,
} from '@/test/cloudServerStub'
import { defined } from '@/test/narrow'
import type { PantryItem } from '@/types'
import {
  ActiveLocationProvider,
  activeLocationStorageKey,
} from './useActiveLocation'
import { useQuickUpdateSave } from './useQuickUpdateSave'

vi.mock('@/generated/graphql', async (importOriginal) => {
  const { stubGeneratedHooks } = await import('@/test/cloudServerStub')
  return stubGeneratedHooks(await importOriginal())
})

// The plan builder, or a failure when the reads have not landed yet.
function planOf(access: QuickUpdateSettingsAccess) {
  const { plan } = access
  if (!plan) throw new Error('expected the settings plan to be ready')
  return plan
}

// Flour as the pantry hands it to the dialog: the item joined with its row
// at the active location (LOC_A).
const FLOUR: PantryItem = {
  id: 'item-flour',
  name: 'Flour',
  tagIds: [],
  packageUnit: 'pack',
  targetUnit: 'package',
  consumeAmount: 1,
  consumable: true,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  stockId: 'stock-flour-a',
  locationId: LOC_A,
  packedQuantity: 2,
  unpackedQuantity: 0.5,
  targetQuantity: 2.5,
  refillThreshold: 1.5,
  isActive: true,
}

// What the person typed in the dialog. The target and refill differ from
// what the unit switch makes of LOC_A's STORED row (3 and 2), so a test can
// tell the stored row's conversion from the typed numbers.
const STOCK: QuickUpdateStockValues = {
  packedQuantity: 3,
  unpackedQuantity: 0,
  targetQuantity: 5,
  refillThreshold: 4,
  isActive: true,
}

// Every write in the order the server got it.
let order: string[] = []

function recordOrder(...hooks: string[]) {
  for (const hook of hooks) {
    cloudServer.results[hook] = () => {
      order.push(hook)
      return {}
    }
  }
}

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return (
    <QueryClientProvider client={queryClient}>
      <ActiveLocationProvider>{children}</ActiveLocationProvider>
    </QueryClientProvider>
  )
}

async function renderWithPlan() {
  const view = renderHook(() => useQuickUpdateSave(FLOUR), { wrapper })
  await waitFor(() =>
    expect(view.result.current.settingsAccess.plan).not.toBeNull(),
  )
  return view
}

describe('useQuickUpdateSave — cloud mode', () => {
  beforeEach(() => {
    localStorage.setItem('data-mode', 'cloud')
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_A)
    resetCloudServer()
    seedCloudHousehold(CLOUD_LOCATIONS)
    cloudServer.queries.useGetRecipesQuery = {
      recipes: [
        cloudRecipe('recipe-bread', 'Bread', [
          { itemId: 'item-flour', defaultAmount: 2 },
        ]),
      ],
    }
    cloudServer.queries.useItemStocksForItemQuery = {
      itemStocksForItem: [
        cloudStock('stock-flour-a', 'item-flour', LOC_A, {
          packedQuantity: 2,
          unpackedQuantity: 0.5,
          targetQuantity: 2.5,
          refillThreshold: 1.5,
        }),
        cloudStock('stock-flour-b', 'item-flour', LOC_B, {
          packedQuantity: 1,
          unpackedQuantity: 0,
          targetQuantity: 3.5,
          refillThreshold: 1,
        }),
      ],
    }
    order = []
    recordOrder(
      'useUpdateItemMutation',
      'useUpsertItemStockMutation',
      'useApplyUnitSwitchMutation',
    )
  })

  afterEach(() => {
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('cloud'))
  })

  it('user sends updateItem with only the changed setting, then upsertItemStock', async () => {
    // Given Flour in packs
    const { result } = await renderWithPlan()

    // When the user changes only the package unit, and the stock
    const local = {
      ...storedStockSettings(FLOUR),
      packageUnitNames: { en: 'bag' },
    }
    const plan = planOf(result.current.settingsAccess)(local)
    await act(() =>
      result.current.save(STOCK, {
        updates: changedStockSettings(FLOUR, local),
        plan,
        stockConversions: plan.conversions,
      }),
    )

    // Then the settings went first, then the stock, and nothing else
    expect(order).toEqual([
      'useUpdateItemMutation',
      'useUpsertItemStockMutation',
    ])
    // And `updateItem` carried only the package unit
    expect(cloudServer.calls.useUpdateItemMutation).toEqual([
      {
        id: 'item-flour',
        // The map is sent on purpose, with the unit as the old field too
        // (catalog names, D.5)
        input: {
          packageUnit: 'bag',
          packageUnitNames: [{ lang: 'en', value: 'bag' }],
        },
      },
    ])
    // And the stock went to the active location
    expect(cloudServer.calls.useUpsertItemStockMutation).toEqual([
      {
        itemId: 'item-flour',
        locationId: LOC_A,
        input: {
          packedQuantity: 3,
          unpackedQuantity: 0,
          targetQuantity: 5,
          refillThreshold: 4,
          isActive: true,
        },
      },
    ])
  })

  it('user sends applyUnitSwitch, then upsertItemStock, when Consumable goes off', async () => {
    // Given Flour in a recipe, stocked at both locations
    const { result } = await renderWithPlan()

    // When the user turns Consumable off and saves
    const local = { ...storedStockSettings(FLOUR), consumable: false }
    const plan = planOf(result.current.settingsAccess)(local)
    await act(() =>
      result.current.save(STOCK, {
        updates: changedStockSettings(FLOUR, local),
        plan,
        stockConversions: plan.conversions,
      }),
    )

    // Then the unit switch went first, then the stock write, and no plain
    // item update
    expect(order).toEqual([
      'useApplyUnitSwitchMutation',
      'useUpsertItemStockMutation',
    ])
    const sent = defined(
      cloudServer.calls.useApplyUnitSwitchMutation?.[0],
      'applyUnitSwitch call',
    )
    expect(sent).toEqual({
      input: {
        itemId: 'item-flour',
        updates: { consumable: false },
        // BOTH locations, the active one (LOC_A) included, from their
        // STORED rows, rounded up to whole packs
        stockConversions: [
          {
            locationId: LOC_A,
            quantities: {
              unpackedQuantity: 0,
              targetQuantity: 3,
              refillThreshold: 2,
            },
          },
          {
            locationId: LOC_B,
            quantities: {
              unpackedQuantity: 0,
              targetQuantity: 4,
              refillThreshold: 1,
            },
          },
        ],
        // The item leaves the recipe; no amount is adjusted
        recipeUpdates: [],
      },
    })
    // And the second write sets the numbers the person typed, at LOC_A
    expect(cloudServer.calls.useUpsertItemStockMutation).toEqual([
      expect.objectContaining({
        locationId: LOC_A,
        input: expect.objectContaining({
          targetQuantity: 5,
          refillThreshold: 4,
        }),
      }),
    ])
  })

  it('user sends the target edited in the confirm for another location', async () => {
    // Given Flour stocked at both locations
    const { result } = await renderWithPlan()

    // When the user turns Consumable off and types 7 as the garage target in
    // the confirm (the dialog hands over the edited conversions)
    const local = { ...storedStockSettings(FLOUR), consumable: false }
    const plan = planOf(result.current.settingsAccess)(local)
    await act(() =>
      result.current.save(STOCK, {
        updates: changedStockSettings(FLOUR, local),
        plan,
        stockConversions: conversionsWithEdits(plan, {
          [LOC_B]: { targetQuantity: '7', refillThreshold: '1' },
        }),
      }),
    )

    // Then the unit switch carries 7 for the garage, not the suggested 4
    const sent = defined(
      cloudServer.calls.useApplyUnitSwitchMutation?.[0],
      'applyUnitSwitch call',
    )
    expect(sent).toMatchObject({
      input: {
        stockConversions: expect.arrayContaining([
          {
            locationId: LOC_B,
            quantities: {
              unpackedQuantity: 0,
              targetQuantity: 7,
              refillThreshold: 1,
            },
          },
        ]),
      },
    })
  })

  it('location roles: loading until GetLocations has answered, then ready', async () => {
    // Given GetLocations has not answered (the stub gives no data)
    delete cloudServer.queries.useGetLocationsQuery
    const { result, rerender } = await renderWithPlan()

    // Then the confirm learns the roles are not known yet: a locked row will
    // say "Loading data…", not "view only" (shelf design C33)
    expect(result.current.settingsAccess.locationRoles).toBe('loading')
    expect(result.current.settingsAccess.canEditLocation(LOC_B)).toBe(false)

    // When the locations arrive
    seedCloudHousehold(CLOUD_LOCATIONS)
    rerender()

    // Then the roles are known
    await waitFor(() =>
      expect(result.current.settingsAccess.locationRoles).toBe('ready'),
    )
  })

  it('location viewer: canEditLocation is false at that location only', async () => {
    // Given the caller is a viewer at the garage
    seedCloudHousehold([
      cloudLocation(LOC_A, 'Cloud Kitchen', 0),
      { ...cloudLocation(LOC_B, 'Cloud Garage', 1), myRole: 'viewer' },
    ])
    const { result } = await renderWithPlan()

    // Then the confirm learns the garage is view only (shelf design C33)
    await waitFor(() =>
      expect(result.current.settingsAccess.canEditLocation(LOC_A)).toBe(true),
    )
    expect(result.current.settingsAccess.canEditLocation(LOC_B)).toBe(false)
  })

  it('a household member gets canEdit false and the read-only note', async () => {
    // Given the caller is a household member
    cloudServer.queries.useGetHouseholdQuery = {
      household: {
        __typename: 'Household',
        id: 'hh-1',
        name: 'Home',
        role: 'member',
        hasOwner: true,
        maxLocationDepth: 4,
        pendingTransfer: null,
      },
    }

    // When the hook reads the role
    const { result } = renderHook(() => useQuickUpdateSave(FLOUR), {
      wrapper,
    })

    // Then the settings are read only, with the note, for the household
    expect(result.current.settingsAccess.canEdit).toBe(false)
    expect(result.current.settingsAccess.showReadOnlyNote).toBe(true)
    expect(result.current.settingsAccess.scope).toBe('household')
  })

  it('a household member saves the stock, and no setting is sent', async () => {
    // Given the caller is a household member, and a dialog that hands over a
    // setting anyway (it should not: the fields are read only)
    cloudServer.queries.useGetHouseholdQuery = {
      household: {
        __typename: 'Household',
        id: 'hh-1',
        name: 'Home',
        role: 'member',
        hasOwner: true,
        maxLocationDepth: 4,
        pendingTransfer: null,
      },
    }
    const { result } = await renderWithPlan()
    const local = {
      ...storedStockSettings(FLOUR),
      packageUnitNames: { en: 'bag' },
    }
    const plan = planOf(result.current.settingsAccess)(local)

    // When the member presses Update
    await act(() =>
      result.current.save(STOCK, {
        updates: changedStockSettings(FLOUR, local),
        plan,
        stockConversions: plan.conversions,
      }),
    )

    // Then only the stock write is sent: the server would refuse the
    // setting, and the stock change would fail with it
    expect(order).toEqual(['useUpsertItemStockMutation'])
    expect(cloudServer.calls.useUpdateItemMutation).toBeUndefined()
  })

  it('while the role loads, canEdit is false and there is no note', async () => {
    // Given GetHousehold has not answered
    delete cloudServer.queries.useGetHouseholdQuery

    // When the hook renders
    const { result } = renderHook(() => useQuickUpdateSave(FLOUR), {
      wrapper,
    })

    // Then nothing can be changed, and no note blames the role
    expect(result.current.settingsAccess.canEdit).toBe(false)
    expect(result.current.settingsAccess.showReadOnlyNote).toBe(false)
  })

  it('an owner gets canEdit true and no note', async () => {
    // Control for the two tests above: the household from
    // `seedCloudHousehold` has the role owner
    const { result } = renderHook(() => useQuickUpdateSave(FLOUR), {
      wrapper,
    })
    expect(result.current.settingsAccess.canEdit).toBe(true)
    expect(result.current.settingsAccess.showReadOnlyNote).toBe(false)
  })

  it('a failed applyUnitSwitch sends no stock write', async () => {
    // Given the server refuses the unit switch
    cloudServer.failing.add('useApplyUnitSwitchMutation')
    const { result } = await renderWithPlan()

    // When the user turns Consumable off and saves
    const local = { ...storedStockSettings(FLOUR), consumable: false }
    const plan = planOf(result.current.settingsAccess)(local)
    let error: unknown
    await act(async () => {
      try {
        await result.current.save(STOCK, {
          updates: changedStockSettings(FLOUR, local),
          plan,
          stockConversions: plan.conversions,
        })
      } catch (err) {
        error = err
      }
    })

    // Then the save rejects, the unit switch was sent, and no stock write
    expect(error).toBeDefined()
    expect(cloudServer.calls.useApplyUnitSwitchMutation).toHaveLength(1)
    expect(cloudServer.calls.useUpsertItemStockMutation).toBeUndefined()
    expect(cloudServer.calls.useUpdateItemMutation).toBeUndefined()
  })
})

// Sub-locations plan PR W2: the total view. Cloud Garage is a sub-location
// of Cloud Kitchen, so Cloud Kitchen shows the total view. After a save, the
// tab reads the pantry again ONCE: the total list on screen. Before the fix
// it read the place's own list too, a request for a list nobody shows.
describe('useQuickUpdateSave — cloud mode, total view', () => {
  const query = vi.fn()

  beforeEach(() => {
    localStorage.setItem('data-mode', 'cloud')
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_A)
    resetCloudServer()
    seedCloudHousehold([
      cloudLocation(LOC_A, 'Cloud Kitchen', 0),
      {
        ...cloudLocation(LOC_B, 'Cloud Garage', 1),
        parentId: LOC_A,
        topLocationId: LOC_A,
      },
    ])
    cloudServer.queries.useGetRecipesQuery = { recipes: [] }
    cloudServer.queries.useItemStocksForItemQuery = { itemStocksForItem: [] }
    query.mockReset()
    query.mockResolvedValue({ data: {} })
    vi.mocked(useApolloClient).mockReturnValue({
      cache: { evict: vi.fn(), gc: vi.fn() },
      query,
      mutate: vi.fn().mockResolvedValue({ data: {} }),
      refetchQueries: vi.fn(() =>
        Object.assign(Promise.resolve([]), { queries: [], results: [] }),
      ),
    } as unknown as ReturnType<typeof useApolloClient>)
  })

  afterEach(() => {
    vi.mocked(useApolloClient).mockReset()
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('cloud'))
  })

  it('a save of the garage row reads the pantry once: the total list', async () => {
    // Given Flour's row in Cloud Garage, picked in the dialog's Places list
    const garageFlour: PantryItem = {
      ...FLOUR,
      stockId: 'stock-flour-b',
      locationId: LOC_B,
    }
    const { result } = renderHook(() => useQuickUpdateSave(garageFlour), {
      wrapper,
    })

    // When the user saves only the stock
    await act(() => result.current.save(STOCK))

    // Then the stock went to Cloud Garage
    expect(cloudServer.calls.useUpsertItemStockMutation).toEqual([
      expect.objectContaining({ locationId: LOC_B }),
    ])
    // And the pantry was read again once, with the total view's variables
    const pantryReads = query.mock.calls
      .map(([options]) => options as { query: unknown; variables: unknown })
      .filter((options) => options.query === PantryDataDocument)
    expect(pantryReads.map((options) => options.variables)).toEqual([
      { locationId: LOC_A, includeSubLocations: true },
    ])
  })
})
