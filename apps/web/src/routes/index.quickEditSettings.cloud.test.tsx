import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activeLocationStorageKey } from '@/hooks/useActiveLocation'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import {
  CLOUD_LOCATIONS,
  cloudItem,
  cloudLocation,
  cloudStock,
  LOC_A,
  LOC_B,
} from '@/test/cloudFixtures'
import {
  cloudServer,
  resetCloudServer,
  seedCloudHousehold,
} from '@/test/cloudServerStub'

// The stock settings of the quick edit dialog, through the whole app, in
// CLOUD mode (plan
// `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`, task
// Q.8). The generated Apollo hooks are replaced by `cloudServerStub`, so the
// pantry view, `useQuickUpdateSave` and the app hooks under it run their real
// cloud branch, and every request is recorded with its variables and order.
vi.mock('@/generated/graphql', async (importOriginal) => {
  const { stubGeneratedHooks } = await import('@/test/cloudServerStub')
  return stubGeneratedHooks(await importOriginal())
})

const FLOUR = cloudItem('item-flour', 'Flour', { packageUnit: 'pack' })

// Flour with FRACTIONAL numbers at both locations, so turning Consumable off
// moves the numbers at both, and the other location (LOC_B) can be told
// apart from the active one (LOC_A).
const FLOUR_A = cloudStock('stock-flour-a', 'item-flour', LOC_A, {
  packedQuantity: 2,
  unpackedQuantity: 0.5,
  targetQuantity: 2.5,
  refillThreshold: 1.5,
})
const FLOUR_B = cloudStock('stock-flour-b', 'item-flour', LOC_B, {
  packedQuantity: 1,
  unpackedQuantity: 0,
  targetQuantity: 3.5,
  refillThreshold: 1,
})

// Every write in the order the server got it.
let order: string[] = []

const memberHousehold = {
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

describe('Quick edit stock settings, cloud', APP_TEST_TIMEOUT, () => {
  beforeEach(() => {
    localStorage.setItem('data-mode', 'cloud')
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_A)
    sessionStorage.clear()
    resetCloudServer()
    seedCloudHousehold(CLOUD_LOCATIONS)
    cloudServer.queries.useGetItemsQuery = { items: [FLOUR] }
    cloudServer.queries.usePantryDataQuery = {
      items: [FLOUR],
      itemStocks: [FLOUR_A],
    }
    cloudServer.queries.useItemStocksForItemQuery = {
      itemStocksForItem: [FLOUR_A, FLOUR_B],
    }
    cloudServer.queries.useGetTagsQuery = { tags: [] }
    cloudServer.queries.useGetTagTypesQuery = { tagTypes: [] }
    cloudServer.queries.useGetVendorsQuery = { vendors: [] }
    cloudServer.queries.useGetRecipesQuery = { recipes: [] }
    cloudServer.queries.useGetShelvesQuery = { shelves: [] }
    order = []
    for (const hook of [
      'useUpdateItemMutation',
      'useUpsertItemStockMutation',
      'useApplyUnitSwitchMutation',
    ]) {
      cloudServer.results[hook] = () => {
        order.push(hook)
        return {}
      }
    }
  })

  afterEach(() => {
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('cloud'))
  })

  function renderPantry() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/'] }),
      context: { queryClient },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  async function openSettings() {
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole(
        'button',
        { name: 'Update quantity of Flour' },
        APP_LOAD_WAIT,
      ),
    )
    const dialog = await screen.findByRole('dialog')
    await user.click(
      within(dialog).getByRole('button', {
        name: 'Stock settings (applies to every location)',
      }),
    )
    return { user, dialog }
  }

  async function updateAndApply(
    user: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
  ) {
    await user.click(within(dialog).getByRole('button', { name: 'Update' }))
    const confirm = await screen.findByRole('alertdialog', {
      name: 'Change settings for all locations?',
    })
    await user.click(within(confirm).getByRole('button', { name: 'Apply' }))
  }

  it('user sends updateItem with the package unit and upsertItemStock with the numbers', async () => {
    // Given Flour in packs, 2 packed at the active location
    renderPantry()

    // When the user changes the unit to bag, adds a pack, Update, Apply
    const { user, dialog } = await openSettings()
    const unit = within(dialog).getByLabelText('Package Unit')
    await user.clear(unit)
    await user.type(unit, 'bag')
    await user.click(
      within(dialog).getByRole('button', { name: 'Increase packed' }),
    )
    await updateAndApply(user, dialog)

    // Then the setting went first, then the stock, and no unit switch
    await waitFor(() =>
      expect(order).toEqual([
        'useUpdateItemMutation',
        'useUpsertItemStockMutation',
      ]),
    )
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
    // And the stock went to the active location with the typed numbers
    expect(cloudServer.calls.useUpsertItemStockMutation).toEqual([
      {
        itemId: 'item-flour',
        locationId: LOC_A,
        input: {
          packedQuantity: 3,
          unpackedQuantity: 0.5,
          targetQuantity: 2.5,
          refillThreshold: 1.5,
          isActive: true,
        },
      },
    ])
    // And both dialogs closed (`hidden: true`: while the confirm is open,
    // Radix marks the quick edit dialog `aria-hidden`)
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { hidden: true }),
      ).not.toBeInTheDocument(),
    )
  })

  it('user sends applyUnitSwitch then upsertItemStock when Consumable goes off', async () => {
    // Given Flour with fractional numbers at both locations
    renderPantry()

    // When the user turns Consumable off, Update, Apply
    const { user, dialog } = await openSettings()
    await user.click(within(dialog).getByRole('switch', { name: 'Consumable' }))
    await updateAndApply(user, dialog)

    // Then the unit switch went first, then the stock write
    await waitFor(() =>
      expect(order).toEqual([
        'useApplyUnitSwitchMutation',
        'useUpsertItemStockMutation',
      ]),
    )
    // And the unit switch rounded BOTH locations up from their stored rows
    expect(cloudServer.calls.useApplyUnitSwitchMutation).toEqual([
      {
        input: {
          itemId: 'item-flour',
          updates: { consumable: false },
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
          recipeUpdates: [],
        },
      },
    ])
    // And the stock write set the numbers the dialog showed, at LOC_A only
    expect(cloudServer.calls.useUpsertItemStockMutation).toEqual([
      {
        itemId: 'item-flour',
        locationId: LOC_A,
        input: {
          packedQuantity: 2,
          unpackedQuantity: 0,
          targetQuantity: 3,
          refillThreshold: 2,
          isActive: true,
        },
      },
    ])
  })

  // Review finding 1 of 2026-12-04: the switch moved first, the unit and
  // the package size typed after it. Both writes must hold grams for the
  // active location, the same as for LOC_B.
  it('user sends grams for the active location too when the unit and the package size are typed after the switch', async () => {
    // Given Flour in packs with no measurement unit, at both locations
    renderPantry()

    // When the user turns Track in measurement on, types g and 1000, Update,
    // Apply
    const { user, dialog } = await openSettings()
    await user.click(
      within(dialog).getByRole('switch', { name: /Track in measurement/ }),
    )
    await user.type(
      within(dialog).getByLabelText('Measurement Unit', { exact: true }),
      'g',
    )
    await user.keyboard('{Escape}')
    await user.type(
      within(dialog).getByLabelText(/^Amount per Package/),
      '1000',
    )
    await updateAndApply(user, dialog)

    // Then the unit switch converts BOTH locations to grams
    await waitFor(() =>
      expect(order).toEqual([
        'useApplyUnitSwitchMutation',
        'useUpsertItemStockMutation',
      ]),
    )
    const input = cloudServer.calls.useApplyUnitSwitchMutation?.[0]?.input as
      | { stockConversions?: unknown }
      | undefined
    const conversions = input?.stockConversions
    expect(conversions).toEqual([
      {
        locationId: LOC_A,
        quantities: {
          unpackedQuantity: 500,
          targetQuantity: 2500,
          refillThreshold: 1500,
        },
      },
      {
        locationId: LOC_B,
        quantities: {
          unpackedQuantity: 0,
          targetQuantity: 3500,
          refillThreshold: 1000,
        },
      },
    ])
    // And the stock write of the active location holds the same grams
    expect(cloudServer.calls.useUpsertItemStockMutation).toEqual([
      {
        itemId: 'item-flour',
        locationId: LOC_A,
        input: {
          packedQuantity: 2,
          unpackedQuantity: 500,
          targetQuantity: 2500,
          refillThreshold: 1500,
          isActive: true,
        },
      },
    ])
  })

  // Quick edit settings UX (design
  // `docs/features/items/2026-12-04-quick-edit-settings-ux-design.md`,
  // decisions Q3 and Q4): until 2026-12-04 Consumable was locked for an item
  // tracked in a measurement unit.
  it('user sends applyUnitSwitch with packages and the divided consume amount when Consumable goes off on an item tracked in ml', async () => {
    // Given Milk tracked in ml, 500 ml per bottle, at both locations
    const milk = cloudItem('item-milk', 'Milk', {
      packageUnit: 'bottle',
      measurementUnit: 'ml',
      amountPerPackage: 500,
      targetUnit: 'measurement',
      consumeAmount: 100,
    })
    const milkA = cloudStock('stock-milk-a', 'item-milk', LOC_A, {
      packedQuantity: 2,
      unpackedQuantity: 250,
      targetQuantity: 1000,
      refillThreshold: 500,
    })
    const milkB = cloudStock('stock-milk-b', 'item-milk', LOC_B, {
      packedQuantity: 1,
      unpackedQuantity: 0,
      targetQuantity: 1500,
      refillThreshold: 400,
    })
    cloudServer.queries.useGetItemsQuery = { items: [milk] }
    cloudServer.queries.usePantryDataQuery = {
      items: [milk],
      itemStocks: [milkA],
    }
    cloudServer.queries.useItemStocksForItemQuery = {
      itemStocksForItem: [milkA, milkB],
    }
    renderPantry()

    // When the user turns Consumable off, Update, Apply
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole(
        'button',
        { name: 'Update quantity of Milk' },
        APP_LOAD_WAIT,
      ),
    )
    const dialog = await screen.findByRole('dialog')
    await user.click(
      within(dialog).getByRole('button', {
        name: 'Stock settings (applies to every location)',
      }),
    )
    await user.click(within(dialog).getByRole('switch', { name: 'Consumable' }))
    await updateAndApply(user, dialog)

    // Then the unit switch moves the item to packages, 100 ml → 0.2 bottle,
    // and both locations to whole bottles
    await waitFor(() =>
      expect(order).toEqual([
        'useApplyUnitSwitchMutation',
        'useUpsertItemStockMutation',
      ]),
    )
    expect(cloudServer.calls.useApplyUnitSwitchMutation).toEqual([
      {
        input: {
          itemId: 'item-milk',
          updates: {
            consumable: false,
            targetUnit: 'package',
            consumeAmount: 0.2,
          },
          stockConversions: [
            {
              locationId: LOC_A,
              quantities: {
                unpackedQuantity: 0,
                targetQuantity: 2,
                refillThreshold: 1,
              },
            },
            {
              locationId: LOC_B,
              quantities: {
                unpackedQuantity: 0,
                targetQuantity: 3,
                refillThreshold: 1,
              },
            },
          ],
          recipeUpdates: [],
        },
      },
    ])
  })

  it('a household member who participates here sees the settings read only', async () => {
    // Given a household member who is a participant at the active location
    cloudServer.queries.useGetHouseholdQuery = memberHousehold
    cloudServer.queries.useGetLocationsQuery = {
      locations: [
        { ...cloudLocation(LOC_A, 'Cloud Kitchen', 0), myRole: 'participant' },
        { ...cloudLocation(LOC_B, 'Cloud Garage', 1), myRole: 'participant' },
      ],
    }
    renderPantry()

    // When the member opens the quick edit dialog and its settings
    const { user, dialog } = await openSettings()

    // Then the note says why, and the three settings cannot be changed
    expect(
      within(dialog).getByText(
        'Only a household owner or manager can change this.',
      ),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('switch', { name: 'Consumable' }),
    ).toBeDisabled()
    expect(within(dialog).getByLabelText('Package Unit')).toHaveAttribute(
      'readonly',
    )
    expect(
      within(dialog).getByLabelText(/amount per consume/i),
    ).toHaveAttribute('readonly')

    // And the stock can still be saved, with no setting sent
    await user.click(
      within(dialog).getByRole('button', { name: 'Increase packed' }),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(order).toEqual(['useUpsertItemStockMutation']))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(cloudServer.calls.useUpdateItemMutation).toBeUndefined()
  })
})
