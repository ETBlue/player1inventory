import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConsumeRecipesMutationVariables } from '@/generated/graphql'
import { activeLocationStorageKey } from '@/hooks/useActiveLocation'
import { routeTree } from '@/routeTree.gen'
import { CLOUD_LOCATIONS, LOC_A } from '@/test/cloudFixtures'
import { callArgs, elementAt } from '@/test/narrow'
import { asPantryDataResult } from '@/test/pantryData'

// The cooking page in CLOUD mode, after PR 3b gave the cook its own location.
//
// Cloud used to bypass the location gate here — not because a cloud item had no
// `stockId` (it has carried one since PR 2) but because `consumeRecipes` wrote
// the caller's DEFAULT location, so the list was scoped to one location and the
// cook took stock out of another. Task 3 added `ConsumeRecipesInput.locationId`
// and Task 4 made it required, so both halves name the same location and the
// gate — with its "not stocked here" divider — runs in cloud too.
//
// THE FIXTURE IS THE TEST. Flour is stocked at LOC_A, the active location.
// "Cold Brew" needs Coffee, which is stocked NOWHERE the active location can
// see, so it must sink. Without an item the gate can exclude, every assertion
// below would pass against the old bypass.

const emptyQuery = { data: undefined, loading: false, error: undefined }

const mockUseGetItemsQuery = vi.fn()
const mockUseGetRecipesQuery = vi.fn()
// Typed with the Apollo mutate signature, not a bare `vi.fn()`. A bare one
// gives `mock.calls` the element type `any[]`, so the three assertions on
// `variables.input` below would pass against any shape at all.
const mockConsumeRecipes =
  vi.fn<
    (options: {
      variables: ConsumeRecipesMutationVariables
    }) => Promise<{ data: undefined }>
  >()

vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  return {
    ...original,
    // The location `!` marks (sub-locations PR W3): this factory replaces
    // `src/test/setup.ts`'s, so they are stubbed here too.
    useLocationWarningsQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    // `PostLoginMigrationDialog` in `__root.tsx` offers the copy into another
    // household (households H7 task L.5), so in cloud mode it calls these.
    // This factory replaces `src/test/setup.ts`'s, so they are stubbed here
    // too: the real hooks need an ApolloProvider.
    useMyHouseholdsQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useSetActiveHouseholdMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    useCreateHouseholdMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    // The ownership offer banner in `__root.tsx` (households H6b, task K.6)
    // calls these in cloud mode. This factory replaces `src/test/setup.ts`'s,
    // so they are stubbed here too: the real hooks need an ApolloProvider.
    useMyOwnershipOffersQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
      refetch: () => Promise.resolve(),
    }),
    useAcceptOwnershipOfferMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    useDeclineOwnershipOfferMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    useDismissOwnershipOfferMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    // `useItems` reads the catalog from `GetItems` in a household with no
    // location (households H5, review of task F.7). This factory replaces
    // setup.ts's, so it must stub that hook too: the real one needs an
    // ApolloProvider even when skipped.
    useGetItemsQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
      networkStatus: 7,
      refetch: () => Promise.resolve(),
    }),
    // `useLocations` is dual-mode, so it calls `useGetLocationsQuery` in BOTH
    // modes (skipped in local). This per-file factory REPLACES the one in
    // `src/test/setup.ts` rather than layering on it, so the location stubs
    // have to be repeated here or the real Apollo hook runs and demands a
    // provider. Placed right after `...original` so this file's own overrides
    // below still win.
    // The REAL two-location list, so `useCloudLocationKnown` accepts LOC_A and
    // the location-scoped cloud reads are not skipped.
    useGetLocationsQuery: () => ({
      ...emptyQuery,
      data: { locations: CLOUD_LOCATIONS },
    }),
    useCreateLocationMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    useUpdateLocationMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    useDeleteLocationMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    useReorderLocationsMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    // `ActiveLocationProvider` calls this on every render (Rules of Hooks).
    useBootstrapCartsMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    // Households H7b task M.4: the switcher's sort and the visit.
    useMyLocationSortQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useSetLocationSortMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    useMarkLocationVisitedMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    // The pantry hooks read `PantryData` now, not `GetItems`. The fixture
    // below is still written as an item list; `asPantryDataResult` lifts each
    // item's inline stock values into the ItemStock row the join reads.
    // The total view's choice (sub-locations PR W2), read by `useItems`.
    useLocationViewPreferencesQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useSetLocationViewPreferenceMutation: () => [vi.fn(), {}],
    usePantryDataQuery: () => asPantryDataResult(mockUseGetItemsQuery(), LOC_A),
    useGetRecipesQuery: () => mockUseGetRecipesQuery(),
    useConsumeRecipesMutation: () => [mockConsumeRecipes, {}],
    useGetTagsQuery: () => emptyQuery,
    useGetTagTypesQuery: () => emptyQuery,
    useGetVendorsQuery: () => emptyQuery,
    useLastPurchaseDatesQuery: () => emptyQuery,
    useCreateRecipeMutation: () => [vi.fn(), {}],
    // The sidebar's 🏠 entry reads the household name (`HouseholdLabel`).
    useGetHouseholdQuery: () => emptyQuery,
    // The notes panel (notes plan PR 7) reads the location notes
    useLocationNotesQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useSetLocationNoteMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
  }
})

const CLOUD_ITEM = {
  id: 'item-flour',
  name: 'Flour',
  tagIds: [],
  targetUnit: 'package',
  targetQuantity: 10,
  refillThreshold: 2,
  packedQuantity: 5,
  unpackedQuantity: 0,
  consumeAmount: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const CLOUD_RECIPE = {
  id: 'recipe-pasta',
  name: 'Pasta',
  items: [{ itemId: CLOUD_ITEM.id, defaultAmount: 2 }],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  lastCookedAt: null,
}

describe('Use (Cooking) Page — cloud mode', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    localStorage.setItem('data-mode', 'cloud')
    // LOC_A is the active location. Without this the provider starts on the
    // `'local'` sentinel and corrects itself a render later, which every
    // location-scoped read would have to wait out.
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_A)
    mockUseGetItemsQuery.mockReturnValue({
      ...emptyQuery,
      data: { items: [CLOUD_ITEM] },
      networkStatus: 7,
      refetch: vi.fn(),
    })
    mockUseGetRecipesQuery.mockReturnValue({
      ...emptyQuery,
      data: { recipes: [CLOUD_RECIPE] },
    })
    mockConsumeRecipes.mockResolvedValue({ data: undefined })
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    sessionStorage.clear()
  })

  afterEach(() => {
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('cloud'))
    vi.clearAllMocks()
  })

  const renderPage = () => {
    const history = createMemoryHistory({ initialEntries: ['/cooking'] })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('user can check a recipe item in cloud mode', async () => {
    // Given a cloud recipe whose item IS stocked in the active location
    renderPage()
    const user = userEvent.setup()

    // When the user expands the recipe
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument(),
    )
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))

    // Then the item is shown as available (no "not stocked" note)
    await waitFor(() => expect(screen.getByText('Flour')).toBeInTheDocument())
    expect(
      screen.queryByText(/not stocked at Cloud Kitchen/i),
    ).not.toBeInTheDocument()

    // And checking the recipe checks its item, enabling Done
    await user.click(screen.getByLabelText('Pasta'))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /done/i })).toBeEnabled(),
    )
  })

  it('cloud recipe card counts the items stocked here and stays checkable', async () => {
    // Given a cloud recipe whose single item has an `ItemStock` row at LOC_A
    renderPage()

    // Then the availability line counts it as stocked here
    await waitFor(() =>
      expect(screen.getByText('1 / 1 at Cloud Kitchen')).toBeInTheDocument(),
    )

    // And the recipe checkbox is never disabled in cloud mode
    expect(screen.getByLabelText('Pasta')).toBeEnabled()
  })

  it('a recipe with nothing stocked here sinks below the divider in cloud mode', async () => {
    // Given Pasta, whose Flour IS stocked at the active LOC_A, and Cold Brew,
    // whose Coffee is a global item with no stock row here at all.
    //
    // Cloud used to skip this partition entirely, so BOTH recipes rendered in
    // the top section and no divider existed. `asPantryDataResult` gives every
    // item in the list a row, so Coffee is left OUT of the item list and fed to
    // the recipe by id only — which is exactly the shape of an item stocked at
    // another location: present in the catalog, absent from this location's
    // `itemStocks`.
    const COLD_BREW = {
      ...CLOUD_RECIPE,
      id: 'recipe-cold-brew',
      name: 'Cold Brew',
      items: [{ itemId: 'item-coffee', defaultAmount: 1 }],
    }
    mockUseGetRecipesQuery.mockReturnValue({
      ...emptyQuery,
      data: { recipes: [CLOUD_RECIPE, COLD_BREW] },
    })

    renderPage()

    // Then both recipes still render — sinking is not hiding
    await waitFor(() =>
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument(),
    )
    const pasta = screen.getByLabelText('Pasta')
    const coldBrew = screen.getByLabelText('Cold Brew')

    // And the divider counts exactly the one that sank
    const divider = screen.getByText(/1 not stocked at Cloud Kitchen/i)

    // And Pasta is above it while Cold Brew is below
    expect(pasta.compareDocumentPosition(divider)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(divider.compareDocumentPosition(coldBrew)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )

    // And sinking it did not make it cookable
    expect(coldBrew).toBeDisabled()
    expect(pasta).toBeEnabled()
  })

  it('user can consume a recipe in cloud mode', async () => {
    // Given a cloud recipe with one item at defaultAmount 2
    renderPage()
    const user = userEvent.setup()

    // When the user checks the recipe and confirms Done
    await waitFor(() =>
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument(),
    )
    await user.click(screen.getByLabelText('Pasta'))
    await user.click(screen.getByRole('button', { name: /done/i }))
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /confirm/i }),
      ).toBeInTheDocument(),
    )
    await user.click(screen.getByRole('button', { name: /confirm/i }))

    // Then the consume mutation is sent with the ACTIVE location — LOC_A, not
    // the `'local'` sentinel and not the caller's default resolved
    // server-side. `ConsumeRecipesInput.locationId` is `ID!` since PR 3b Task 4.
    await waitFor(() => expect(mockConsumeRecipes).toHaveBeenCalled())
    const { variables } = callArgs(mockConsumeRecipes.mock, 0)[0]
    expect(variables.input.locationId).toBe(LOC_A)
    expect(variables.input.recipeIds).toEqual([CLOUD_RECIPE.id])
    expect(variables.input.items).toHaveLength(1)
    // And the item carries the amount used and nothing else (households H3b
    // task B.6): `delta` is minus the 2 used, and there is NO
    // `packedQuantity`, `unpackedQuantity` or `quantity`. The server computes
    // those from its own stock row. `toEqual`, not `toMatchObject`, so an
    // extra key the client still computed fails here — this mock is typed,
    // but an extra key in a mock's recorded call is not a type error.
    expect(elementAt(variables.input.items, 0)).toEqual({
      itemId: CLOUD_ITEM.id,
      delta: -2,
      // Data, not text (design 2026-11-25, inventory log layout): no note.
      logKey: 'cooking',
      logParams: {
        recipes: [
          { id: CLOUD_RECIPE.id, name: 'Pasta', names: { en: 'Pasta' } },
        ],
      },
    })
  })

  // Catalog names (plan task W.6): the log keeps the recipe's whole names
  // map, and `name` is the name the screen SHOWED: the name in the app
  // language (task D.3), here "Pasta" in an EN app, not the TW mirror.
  it('user cooking a recipe with two names logs the shown name and the whole map', async () => {
    // Given a recipe stored as { en: 'Pasta', tw: '義大利麵' }, mirror 義大利麵
    mockUseGetRecipesQuery.mockReturnValue({
      ...emptyQuery,
      data: {
        recipes: [
          {
            ...CLOUD_RECIPE,
            name: '義大利麵',
            names: [
              { lang: 'en', value: 'Pasta' },
              { lang: 'tw', value: '義大利麵' },
            ],
          },
        ],
      },
    })
    renderPage()
    const user = userEvent.setup()

    // When the user checks the recipe (shown as Pasta) and confirms Done
    await user.click(await screen.findByLabelText('Pasta'))
    await user.click(screen.getByRole('button', { name: /done/i }))
    await user.click(await screen.findByRole('button', { name: /confirm/i }))

    // Then the log snapshot has the shown name and both names
    await waitFor(() => expect(mockConsumeRecipes).toHaveBeenCalled())
    const { variables } = callArgs(mockConsumeRecipes.mock, 0)[0]
    expect(elementAt(variables.input.items, 0).logParams).toEqual({
      recipes: [
        {
          id: CLOUD_RECIPE.id,
          name: 'Pasta',
          names: { en: 'Pasta', tw: '義大利麵' },
        },
      ],
    })
  })

  it('user cooks a recipe with a non-consumable item in cloud mode and only the consumable item is sent', async () => {
    // Given a recipe with Flour and a non-consumable Cup, both stocked at the
    // active location (owner decision 2026-11-26: cooking is only for
    // consumable items)
    const cup = {
      ...CLOUD_ITEM,
      id: 'item-cup',
      name: 'Cup',
      consumable: false,
    }
    mockUseGetItemsQuery.mockReturnValue({
      ...emptyQuery,
      data: { items: [CLOUD_ITEM, cup] },
      networkStatus: 7,
      refetch: vi.fn(),
    })
    mockUseGetRecipesQuery.mockReturnValue({
      ...emptyQuery,
      data: {
        recipes: [
          {
            ...CLOUD_RECIPE,
            items: [
              { itemId: CLOUD_ITEM.id, defaultAmount: 2 },
              { itemId: cup.id, defaultAmount: 1 },
            ],
          },
        ],
      },
    })
    renderPage()
    const user = userEvent.setup()

    // When the user checks the recipe and confirms Done
    await user.click(await screen.findByLabelText('Pasta'))
    await user.click(screen.getByRole('button', { name: /done/i }))
    await user.click(await screen.findByRole('button', { name: /confirm/i }))

    // Then the mutation carries the consumable item only
    await waitFor(() => expect(mockConsumeRecipes).toHaveBeenCalled())
    const { variables } = callArgs(mockConsumeRecipes.mock, 0)[0]
    expect(variables.input.items.map((i) => i.itemId)).toEqual([CLOUD_ITEM.id])
  })

  it('user sees one error message when cooking fails, and the dialog stays open', async () => {
    // Given the server refuses the cook (any cause: a lost connection, a
    // refused role, a rolled-back transaction)
    mockConsumeRecipes.mockRejectedValue(new Error('boom'))
    const errorToast = vi.spyOn(toast, 'error')
    renderPage()
    const user = userEvent.setup()

    // When the user checks the recipe and confirms Done
    await waitFor(() =>
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument(),
    )
    await user.click(screen.getByLabelText('Pasta'))
    await user.click(screen.getByRole('button', { name: /done/i }))
    await user.click(await screen.findByRole('button', { name: /confirm/i }))

    // Then one error toast is shown, with the cooking failure message
    await waitFor(() =>
      expect(errorToast).toHaveBeenCalledWith(
        'Could not finish cooking. Please try again.',
      ),
    )
    expect(errorToast).toHaveBeenCalledTimes(1)
    // And the dialog stays open so the user can retry
    expect(screen.getByRole('button', { name: /confirm/i })).toBeInTheDocument()
    errorToast.mockRestore()
  })
})
