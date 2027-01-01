// src/routes/items/$id/stock.test.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  addInventoryLog,
  addItemToLocation,
  addToCart,
  createItem,
  createLocation,
  createRecipe,
  getItemStock,
  getRecipes,
  upsertItemStock,
} from '@/db/operations'
import type { GetItemQuery } from '@/generated/graphql'
import { activeLocationStorageKey } from '@/hooks/useActiveLocation'
import { routeTree } from '@/routeTree.gen'
import { cloudLocation, cloudStock, LOC_A } from '@/test/cloudFixtures'
import { elementAt } from '@/test/narrow'
import { cartIdFor, DEFAULT_LOCATION_ID } from '@/types'

// The eight configuration fields that live on the global Item since v16 — no
// ItemStock row may carry them.
const GLOBAL_STOCK_KEYS = [
  'packageUnit',
  'measurementUnit',
  'amountPerPackage',
  'targetUnit',
  'consumeAmount',
  'estimatedDueDays',
  'expirationThreshold',
  'expirationMode',
] as const

// Cloud-mode override for the "Important 1" regression test below: only
// useGetItemQuery and useUpdateItemMutation get test-controlled behavior.
// Every other hook keeps the exact same safe default stub used by the global
// mock in src/test/setup.ts (which this file-level vi.mock replaces for this
// file only) — this avoids letting the real, un-stubbed Apollo hooks run
// when ancestor routes (__root.tsx, $id.tsx) render alongside the stock tab.
//
// THREE THINGS ARE DECLARED HERE ON PURPOSE:
//
// 1. `(..._args: unknown[])`. The `vi.mock` factory below forwards the real
//    hook's arguments (`useGetItemQuery(...args)`), and an implementation with
//    no parameters makes that spread a `TS2556`. The arguments stay recorded
//    on `mock.calls` either way.
// 2. `data: undefined as GetItemQuery | undefined` — the real query result,
//    not the bare `undefined` the initial value infers. That is what pins the
//    four `{ item: cloudItem }` fixtures below to the GetItem selection set:
//    `tagIds` is non-null in it and all four were missing it. `userId` sat
//    beside it until issue #359 dropped that field from every web document.
const mockUseGetItemQuery = vi.fn((..._args: unknown[]) => ({
  data: undefined as GetItemQuery | undefined,
  loading: false,
  error: undefined,
}))
const mockUseUpdateItemMutation = vi.fn((..._args: unknown[]) => [
  vi.fn().mockResolvedValue({ data: undefined }),
  {},
])
// Since Task 9 the cloud branch of `useUpdateItem` splits its input: the five
// per-location state fields go here, not to `updateItem`. This page saves
// NOTHING BUT those fields, so in cloud mode a save now sends this mutation and
// no `updateItem` at all — the cloud assertions below moved onto it.
const mockUseUpsertItemStockMutation = vi.fn((..._args: unknown[]) => [
  vi.fn().mockResolvedValue({ data: undefined }),
  {},
])
// Cloud locations and the item's per-location stock. Since PR 2 the Stock tab
// pages over these in cloud mode too, so the cloud tests below have to supply
// them; in local mode they stay empty and are skipped by their hooks.
const mockUseGetLocationsQuery = vi.fn(() => ({
  data: undefined as unknown,
  loading: false,
  error: undefined,
}))
const mockUseItemStocksForItemQuery = vi.fn(() => ({
  data: undefined as unknown,
  loading: false,
  error: undefined,
}))
// The two cascade counts the remove confirmation names. Since PR 3c they run
// in cloud mode too, so the cloud test below drives them.
const mockUseInventoryLogCountByItemQuery = vi.fn(() => ({
  data: undefined as unknown,
  loading: false,
  error: undefined,
}))
const mockUseCartItemCountByItemQuery = vi.fn(() => ({
  data: undefined as unknown,
  loading: false,
  error: undefined,
}))

vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  const queryStub = () => ({
    data: undefined,
    loading: false,
    error: undefined,
  })
  const mutationStub = () => [
    vi.fn().mockResolvedValue({ data: undefined }),
    {},
  ]
  return {
    ...original,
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
    useGetLocationsQuery: () => mockUseGetLocationsQuery(),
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
    // `usePermissions` (households H5 task F.6) reads the household role. In
    // local mode the hook skips it; in cloud mode no role arrives, so the
    // location roles from `GetLocations` decide alone.
    useGetHouseholdQuery: queryStub,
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
    useGetItemQuery: (...args: unknown[]) => mockUseGetItemQuery(...args),
    // Cloud read paths the pantry hooks moved onto in PR 2. `PantryData` stays
    // inert (no test here reads the pantry); `ItemStocksForItem` is the Stock
    // tab's own cloud read and is driven per test.
    // The total view's choice (sub-locations PR W2), read by `useItems`.
    useLocationViewPreferencesQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useSetLocationViewPreferenceMutation: () => [vi.fn(), {}],
    usePantryDataQuery: queryStub,
    useItemStocksForItemQuery: () => mockUseItemStocksForItemQuery(),
    useUpsertItemStockMutation: (...args: unknown[]) =>
      mockUseUpsertItemStockMutation(...args),
    useAddItemToLocationMutation: mutationStub,
    useRemoveItemFromLocationMutation: mutationStub,
    // The Move button (move stock plan M2.5)
    useMoveStockMutation: mutationStub,
    useCreateItemMutation: mutationStub,
    useUpdateItemMutation: (...args: unknown[]) =>
      mockUseUpdateItemMutation(...args),
    useDeleteItemMutation: mutationStub,
    useGetTagTypesQuery: queryStub,
    useGetTagsQuery: queryStub,
    useGetTagsByTypeQuery: queryStub,
    useCreateTagTypeMutation: mutationStub,
    useUpdateTagTypeMutation: mutationStub,
    useDeleteTagTypeMutation: mutationStub,
    useCreateTagMutation: mutationStub,
    useUpdateTagMutation: mutationStub,
    useDeleteTagMutation: mutationStub,
    useItemCountByTagQuery: queryStub,
    useTagCountByTypeQuery: queryStub,
    useGetVendorsQuery: queryStub,
    useCreateVendorMutation: mutationStub,
    useUpdateVendorMutation: mutationStub,
    useDeleteVendorMutation: mutationStub,
    useItemCountByVendorQuery: queryStub,
    useGetRecipesQuery: queryStub,
    useGetRecipeQuery: queryStub,
    useCreateRecipeMutation: mutationStub,
    useUpdateRecipeMutation: mutationStub,
    useDeleteRecipeMutation: mutationStub,
    useUpdateRecipeLastCookedAtMutation: mutationStub,
    useConsumeRecipesMutation: mutationStub,
    useItemCountByRecipeQuery: queryStub,
    useCartItemsQuery: queryStub,
    useAddToCartMutation: mutationStub,
    useUpdateCartItemMutation: mutationStub,
    useRemoveFromCartMutation: mutationStub,
    useCheckoutMutation: mutationStub,
    useAbandonCartMutation: mutationStub,
    // `ActiveLocationProvider` calls this on every render (Rules of Hooks).
    useBootstrapCartsMutation: mutationStub,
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
    useVendorCartQuery: queryStub,
    useAllCartsQuery: queryStub,
    useAllCartItemsQuery: queryStub,
    useItemLogsQuery: queryStub,
    useInventoryLogCountByItemQuery: () =>
      mockUseInventoryLogCountByItemQuery(),
    useCartItemCountByItemQuery: () => mockUseCartItemCountByItemQuery(),
    useLastPurchaseDatesQuery: queryStub,
    useAddInventoryLogMutation: mutationStub,
    useGetShelvesQuery: queryStub,
    useGetShelfQuery: queryStub,
    useCreateShelfMutation: mutationStub,
    useUpdateShelfMutation: mutationStub,
    useDeleteShelfMutation: mutationStub,
    useReorderShelvesMutation: mutationStub,
    useReorderShelfItemsMutation: mutationStub,
  }
})

describe('Item stock tab', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.inventoryLogs.clear()
    await db.cartItems.clear()
    await db.shoppingCarts.clear()
    // Keep the undeletable default location ('My Home'); drop any extras a
    // previous test added.
    await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
    sessionStorage.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    // Reset the cloud-mode Apollo overrides to safe defaults before every
    // test; the cloud-mode test below overrides them further for itself.
    mockUseGetItemQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })
    mockUseUpdateItemMutation.mockReturnValue([
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ])
    mockUseUpsertItemStockMutation.mockReturnValue([
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ])
    mockUseGetLocationsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })
    mockUseItemStocksForItemQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })
    mockUseInventoryLogCountByItemQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })
    mockUseCartItemCountByItemQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    })
  })

  afterEach(() => {
    for (const undo of undoGates.splice(0)) undo()
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('cloud'))
  })

  // One cloud location holding one stock row for `itemId` — the minimum the
  // cloud Stock tab needs to render a page. `stock: false` leaves the item
  // unstocked there instead.
  const seedCloud = (
    itemId: string,
    fields: {
      targetQuantity: number
      refillThreshold: number
      packedQuantity: number
      unpackedQuantity: number
      dueDate?: string | null
      isActive?: boolean
    },
  ) => {
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_A)
    mockUseGetLocationsQuery.mockReturnValue({
      data: { locations: [cloudLocation(LOC_A, 'Cloud Kitchen', 0)] },
      loading: false,
      error: undefined,
    })
    mockUseItemStocksForItemQuery.mockReturnValue({
      data: {
        itemStocksForItem: [
          cloudStock(`stock-${itemId}`, itemId, LOC_A, fields),
        ],
      },
      loading: false,
      error: undefined,
    })
  }

  // Holds every `db.itemStocks.add` until the test calls `release()`, then
  // runs the real write. This keeps the "Add to location" write pending for as
  // long as the test needs. `Dexie.Promise`, not a native promise, because
  // `Table.add` is typed to return Dexie's `PromiseExtended`.
  const undoGates: (() => void)[] = []
  const gateItemStockAdd = () => {
    const realAdd = db.itemStocks.add.bind(db.itemStocks)
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const addSpy = vi
      .spyOn(db.itemStocks, 'add')
      .mockImplementation((...args: Parameters<typeof realAdd>) =>
        Dexie.Promise.resolve(gate).then(() => realAdd(...args)),
      )
    // Undone in `afterEach` too, so a test that fails before its own
    // `mockRestore()` cannot leave the gate on `add` for the next test.
    undoGates.push(() => {
      release()
      addSpy.mockRestore()
    })
    return { addSpy, release }
  }

  const renderStockTab = (itemId: string) => {
    const history = createMemoryHistory({
      initialEntries: [`/items/${itemId}/stock`],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('user can edit and save stock fields on the stock tab', async () => {
    const user = userEvent.setup()

    // Given an item
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'bottle',
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })

    renderStockTab(item.id)

    // When the user changes the packed quantity and saves
    await waitFor(() => {
      expect(screen.getByLabelText(/^packed/i)).toBeInTheDocument()
    })
    const packedInput = screen.getByLabelText(/^packed/i)
    await user.clear(packedInput)
    await user.type(packedInput, '5')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the stock field is persisted on the active-location ItemStock
    await waitFor(async () => {
      const stock = await getItemStock(item.id)
      expect(stock?.packedQuantity).toBe(5)
    })
  })

  it('user sees one square per piece on the stock tab for a non-consumable item', async () => {
    const user = userEvent.setup()

    // Given cups, not consumable: 3 of 5, refill below 2
    const item = await createItem({
      name: 'Cups',
      packageUnit: 'cup',
      targetUnit: 'package',
      targetQuantity: 5,
      refillThreshold: 2,
      packedQuantity: 3,
      unpackedQuantity: 0,
      consumeAmount: 1,
      consumable: false,
      tagIds: [],
    })

    renderStockTab(item.id)

    // Then the stock row draws 5 squares, 3 filled
    const filled = () =>
      screen
        .getAllByTestId('count-square')
        .filter((s) => s.dataset.filled === 'true')
    await waitFor(() => {
      expect(screen.getAllByTestId('count-square')).toHaveLength(5)
    })
    expect(filled()).toHaveLength(3)

    // When the user presses Fill to Full, before saving, the squares follow
    await user.click(screen.getByRole('button', { name: /fill to full/i }))
    expect(filled()).toHaveLength(5)
  })

  it('user sees the progress bar, not squares, on the stock tab for a consumable item', async () => {
    // Given milk, consumable
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'bottle',
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
      consumable: true,
      tagIds: [],
    })

    renderStockTab(item.id)

    // Then the progress bar draws its refill tick and there are no squares
    await waitFor(() => {
      expect(screen.getByTestId('refill-marker')).toBeInTheDocument()
    })
    expect(screen.queryAllByTestId('count-square')).toHaveLength(0)
  })

  // The regression guard for commit 2fe372a1: `hasFieldError` gated the Stock
  // tab's Save on info-only fields this tab never renders, so an item whose
  // consumeAmount is 0 could not have its stock saved at all — no error text,
  // no field to fix it in. Independent of what `createItem` defaults to: 0 was
  // the create default when the bug was found (6302ee97) and is merely one way
  // to reach it, so the fixture now sets 0 EXPLICITLY. It must keep doing so —
  // dropping it would make this test create a consumeAmount-1 item and pin
  // nothing at all.
  it('user can save stock for an item whose consume amount is 0', async () => {
    const user = userEvent.setup()

    // Given an item whose consumeAmount is 0 — explicitly set here, but equally
    // reachable via an import or an item created while 0 was the default
    const item = await createItem({
      name: 'Milk',
      tagIds: [],
      consumeAmount: 0,
    })
    expect((await db.items.get(item.id))?.consumeAmount).toBe(0)

    renderStockTab(item.id)

    // When the user types a new packed quantity (no clear first — a
    // per-keystroke reset or blur would swallow the second character)
    const packedInput = await screen.findByLabelText(/^packed/i)
    await user.type(packedInput, '12')
    expect(packedInput).toHaveFocus()

    // Then the input is not blurred and Save is live
    const saveButton = screen.getByRole('button', { name: /save/i })
    expect(saveButton).not.toBeDisabled()

    // When the user saves
    await user.click(saveButton)

    // Then the change is actually persisted — the user's complaint was that it
    // was not
    await waitFor(async () => {
      expect((await getItemStock(item.id))?.packedQuantity).toBe(12)
    })
  })

  // A SHAPE guard for the number-input rewrite, not a guard for the focus bug
  // itself: the fields now hold the user's raw TEXT while being edited, so the
  // risk this pins is a string leaking into the payload. Mutation-checked — it
  // goes red ("expected '7' to be 7") when the form stops resolving that text
  // back to a number, and it stays green under the plain revert to the old
  // per-keystroke Number() coercion, because userEvent keeps its own value
  // buffer and so cannot reproduce the caret jump a real browser shows. The
  // caret/empty-field behaviour is pinned in ItemForm.test.tsx instead.
  it('user can retype every stock number from scratch and have them all persist', async () => {
    const user = userEvent.setup()

    // Given an item stocked with numbers the user wants to replace outright
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'bottle',
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })

    renderStockTab(item.id)
    const packedInput = await screen.findByLabelText(/^packed/i)

    // When the user backspaces each field empty and types a new value — the
    // exact sequence that used to lose the first keystroke on a field showing 0
    await user.click(packedInput)
    await user.keyboard('{Backspace}7')
    expect(packedInput).toHaveValue(7)

    const unpackedInput = screen.getByLabelText(/^unpacked/i)
    await user.click(unpackedInput)
    await user.keyboard('{Backspace}3')

    // getByRole('spinbutton', …), not getByLabelText: the stepper buttons'
    // aria-labels ("Increase/Decrease target quantity") now contain "target
    // quantity" too (Minor 6), so an unanchored getByLabelText would match
    // three elements. getByRole('spinbutton') excludes the buttons by role.
    const targetInput = screen.getByRole('spinbutton', {
      name: /target quantity/i,
    })
    await user.click(targetInput)
    await user.keyboard('{Backspace}9')

    const refillInput = screen.getByLabelText(/refill when below/i)
    await user.click(refillInput)
    await user.keyboard('{Backspace}5')

    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then every one of them is persisted as a number on this location's row
    await waitFor(async () => {
      const stock = await getItemStock(item.id)
      expect(stock?.packedQuantity).toBe(7)
      expect(stock?.unpackedQuantity).toBe(3)
      expect(stock?.targetQuantity).toBe(9)
      expect(stock?.refillThreshold).toBe(5)
    })
  })
  // The recipe-adjust dialog moved to the Info tab with the global fields that
  // trigger it. Editing one location's numbers must not rescale every recipe —
  // that coupling was the defect the field move fixes.
  it('user editing a per-location quantity is not asked to rescale recipes', async () => {
    const user = userEvent.setup()

    // Given an item used by a recipe, with a consume amount that a rescale
    // would visibly change
    const item = await createItem({
      name: 'Flour',
      packageUnit: 'bag',
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 2,
      tagIds: [],
    })
    await createRecipe({
      name: 'Bread',
      items: [{ itemId: item.id, defaultAmount: 5 }],
    })

    renderStockTab(item.id)
    await screen.findByRole('spinbutton', { name: /target quantity/i })

    // When the user changes this location's target quantity and saves
    const targetInput = screen.getByRole('spinbutton', {
      name: /target quantity/i,
    })
    await user.clear(targetInput)
    await user.type(targetInput, '9')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then no rescale dialog appears and the recipe amount is untouched
    await waitFor(async () => {
      expect((await getItemStock(item.id))?.targetQuantity).toBe(9)
    })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    const recipes = await getRecipes()
    expect(recipes[0]?.items[0]?.defaultAmount).toBe(5)
  })

  it('saving stock does not clear existing info fields (name/note/wikidata)', async () => {
    const user = userEvent.setup()

    // Given an item with info fields populated
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'bottle',
      wikidataUrl: 'https://www.wikidata.org/wiki/Q8495',
      description: 'Lactose-free preferred',
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })

    renderStockTab(item.id)

    // When the user edits a stock field and saves (the stock tab payload omits
    // name/wikidataUrl/note, so they must survive untouched)
    await waitFor(() => {
      expect(screen.getByLabelText(/^packed/i)).toBeInTheDocument()
    })
    const packedInput = screen.getByLabelText(/^packed/i)
    await user.clear(packedInput)
    await user.type(packedInput, '3')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the stock change persists and the global info fields remain intact
    await waitFor(async () => {
      const stock = await getItemStock(item.id)
      expect(stock?.packedQuantity).toBe(3)
    })
    const updated = await db.items.get(item.id)
    expect(updated?.name).toBe('Milk')
    expect(updated?.wikidataUrl).toBe('https://www.wikidata.org/wiki/Q8495')
    expect(updated?.description).toBe('Lactose-free preferred')
  })

  it('renders no pager chrome when there is only one location', async () => {
    // Given a single (default) location and an item stocked in it
    const item = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })

    renderStockTab(item.id)

    // When the stock tab loads
    await screen.findByLabelText(/^packed/i)

    // Then there is no pager to page with — a lone dot next to two dead
    // chevrons would just look like a broken carousel
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /next location/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /previous location/i }),
    ).not.toBeInTheDocument()
  })

  it('user can page from the active location to another location stock', async () => {
    const user = userEvent.setup()

    // Given an item stocked in two locations with different quantities
    const cabin = await createLocation('Cabin')
    const item = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })
    await addItemToLocation(item.id, cabin.id)
    await upsertItemStock(item.id, cabin.id, { packedQuantity: 7 })

    renderStockTab(item.id)

    // Then the pager opens on the active location's stock
    await waitFor(() => {
      expect(screen.getByLabelText(/^packed/i)).toHaveValue(2)
    })
    expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName(
      /my home/i,
    )

    // When the user pages to the other location
    await user.click(screen.getByRole('button', { name: /next location/i }))

    // Then that location's own stock is shown
    await waitFor(() => {
      expect(screen.getByLabelText(/^packed/i)).toHaveValue(7)
    })
    expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName(
      /cabin/i,
    )
  })

  // Owner request 2026-12-06: the pager above the form names the location,
  // so the form has no "At {location} only" heading.
  it('user sees the location named by the pager, with no location heading in the form', async () => {
    const user = userEvent.setup()

    // Given an item stocked at My Home (the active location) and at Cabin
    const cabin = await createLocation('Cabin')
    const item = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      targetQuantity: 4,
      packedQuantity: 2,
      consumeAmount: 1,
      tagIds: [],
    })
    await addItemToLocation(item.id, cabin.id)

    renderStockTab(item.id)

    // Then the form shows, the pager marks My Home, and no "At …" heading
    // names it again
    expect(await screen.findByLabelText(/^packed/i)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'My Home' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.queryByRole('heading', { name: /^At / })).toBeNull()

    // When the user pages to Cabin
    await user.click(screen.getByRole('button', { name: /next location/i }))

    // Then the pager marks Cabin, and still no "At …" heading
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Cabin' })).toHaveAttribute(
        'aria-selected',
        'true',
      ),
    )
    expect(screen.getByLabelText(/^packed/i)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /^At / })).toBeNull()
  })

  it('saving on another location page writes to that location, not the active one', async () => {
    const user = userEvent.setup()

    // Given an item stocked in two locations with different quantities
    const cabin = await createLocation('Cabin')
    const item = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })
    await addItemToLocation(item.id, cabin.id)
    await upsertItemStock(item.id, cabin.id, { packedQuantity: 7 })

    renderStockTab(item.id)
    await screen.findByLabelText(/^packed/i)

    // When the user pages to the other location, edits its stock and saves
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))
    await waitFor(() => {
      expect(screen.getByLabelText(/^packed/i)).toHaveValue(7)
    })
    const packedInput = screen.getByLabelText(/^packed/i)
    await user.clear(packedInput)
    await user.type(packedInput, '9')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the change lands on that location's ItemStock and the active
    // location's own stock is untouched
    await waitFor(async () => {
      expect((await getItemStock(item.id, cabin.id))?.packedQuantity).toBe(9)
    })
    expect(
      (await getItemStock(item.id, DEFAULT_LOCATION_ID))?.packedQuantity,
    ).toBe(2)
  })

  // Regression guard for the cross-location field bleed: `useItem()` hands the
  // tab a PantryItem ALREADY joined with the ACTIVE location's stock, so a page
  // built by spreading another location's row over it inherits the active
  // location's value for every optional key that row happens to omit — and Save
  // then writes it into the other location's ItemStock.
  it('user sees the same global settings on every location page, but each location’s own due date', async () => {
    const user = userEvent.setup()

    // Given an item whose GLOBAL configuration is fully set…
    const cabin = await createLocation('Cabin')
    const office = await createLocation('Office')
    const item = await createItem({
      name: 'Milk',
      tagIds: [],
      packageUnit: 'bottle',
      measurementUnit: 'ml',
      amountPerPackage: 500,
      targetUnit: 'package',
      consumeAmount: 1,
      expirationMode: 'date',
      estimatedDueDays: 30,
      expirationThreshold: 5,
    })
    // …and whose ACTIVE-location row carries its own per-location state
    await upsertItemStock(item.id, DEFAULT_LOCATION_ID, {
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      dueDate: new Date('2030-01-02T00:00:00.000Z'),
    })

    // …and two other locations whose rows carry only the required state —
    // the normal shape of any row created before a field was first set
    const baseRow = {
      itemId: item.id,
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 1,
      unpackedQuantity: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
    await db.itemStocks.add({
      ...baseRow,
      id: crypto.randomUUID(),
      locationId: cabin.id,
    })
    // The office row sets its own expiration date.
    await db.itemStocks.add({
      ...baseRow,
      id: crypto.randomUUID(),
      locationId: office.id,
      dueDate: new Date('2031-06-07T00:00:00.000Z'),
    })

    renderStockTab(item.id)
    await screen.findByLabelText(/^packed/i)

    // When the user pages to the location with the bare row
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))
    await waitFor(() => {
      expect(screen.getByLabelText(/^packed/i)).toHaveValue(1)
    })

    // Then the item's GLOBAL package unit still labels this location's
    // quantities — it belongs to the item, not to the location, even though
    // this location's row carries nothing but numbers
    expect(screen.getByLabelText(/^packed \(bottle\)$/i)).toBeInTheDocument()
    expect(
      screen.getByLabelText(/^target quantity \(bottle\)$/i),
    ).toBeInTheDocument()
    // …and the global settings themselves are not editable from here
    expect(screen.queryByLabelText(/^package unit$/i)).not.toBeInTheDocument()
    expect(
      screen.queryByLabelText(/^measurement unit$/i),
    ).not.toBeInTheDocument()
    // …while the due date is genuinely this location's own, and unset here
    expect(screen.getByLabelText(/expires on/i)).toHaveValue('')

    // And saving this page writes only per-location state into this
    // location's ItemStock — never the configuration
    const targetInput = screen.getByRole('spinbutton', {
      name: /target quantity/i,
    })
    await user.clear(targetInput)
    await user.type(targetInput, '6')
    await user.click(screen.getByRole('button', { name: /save/i }))

    await waitFor(async () => {
      expect((await getItemStock(item.id, cabin.id))?.targetQuantity).toBe(6)
    })
    const cabinStock = (await getItemStock(item.id, cabin.id)) as unknown as
      | Record<string, unknown>
      | undefined
    expect(cabinStock?.dueDate).toBeFalsy()
    for (const key of GLOBAL_STOCK_KEYS) {
      expect(cabinStock).not.toHaveProperty(key)
    }
    // The active location keeps its own due date
    const homeStock = await getItemStock(item.id, DEFAULT_LOCATION_ID)
    expect(homeStock?.dueDate).toBeInstanceOf(Date)
  })

  it('shows the viewed location’s own expiry date', async () => {
    const user = userEvent.setup()

    // Given an item with a global expiry warning threshold, stocked in two
    // locations that each carry their own expiry date
    const office = await createLocation('Office')
    const item = await createItem({
      name: 'Milk',
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
      expirationMode: 'date',
      expirationThreshold: 5,
    })
    await upsertItemStock(item.id, DEFAULT_LOCATION_ID, {
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      dueDate: new Date('2030-01-02T00:00:00.000Z'),
    })
    await db.itemStocks.add({
      id: crypto.randomUUID(),
      itemId: item.id,
      locationId: office.id,
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 1,
      unpackedQuantity: 0,
      dueDate: new Date('2031-06-07T00:00:00.000Z'),
      createdAt: new Date(),
      updatedAt: new Date(),
    })

    renderStockTab(item.id)
    await screen.findByLabelText(/^packed/i)

    // When the user pages to that location
    await user.click(screen.getByRole('tab', { name: 'Office' }))

    // Then it shows its own due date
    await waitFor(() => {
      expect(screen.getByLabelText(/expires on/i)).toHaveValue('2031-06-07')
    })
    // …and the warning threshold, being global, is not editable from here
    expect(screen.queryByLabelText(/warning in/i)).not.toBeInTheDocument()
  })

  it('user sees which page is the current location while viewing another one', async () => {
    const user = userEvent.setup()

    // Given two locations, the default one active
    const cabin = await createLocation('Cabin')
    const item = await createItem({ name: 'Milk', tagIds: [] })
    await addItemToLocation(item.id, cabin.id)

    renderStockTab(item.id)

    // Then the pager opens on it, and its caption says so. The dot is
    // named by the location only (since 2026-12-04)
    const activeTab = await screen.findByRole('tab', { name: 'My Home' })
    expect(activeTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Current location')).toBeInTheDocument()

    // When the user pages away from it
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))

    // Then Cabin is the page being viewed, and its caption says it is not
    // the current location
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Cabin' })).toHaveAttribute(
        'aria-selected',
        'true',
      )
    })
    expect(screen.getByRole('tab', { name: 'My Home' })).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByText('Not current location')).toBeInTheDocument()
  })

  it('asks before paging away from unsaved edits, and clears the tab dirty guard', async () => {
    const user = userEvent.setup()

    // Given an item stocked in two locations
    const cabin = await createLocation('Cabin')
    const item = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })
    await addItemToLocation(item.id, cabin.id)
    await upsertItemStock(item.id, cabin.id, { packedQuantity: 7 })

    renderStockTab(item.id)
    await screen.findByLabelText(/^packed/i)

    // When the user edits the form and then tries to page to another location
    const packedInput = screen.getByLabelText(/^packed/i)
    await user.clear(packedInput)
    await user.type(packedInput, '5')
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))

    // Then the edits are not dropped silently — the discard dialog asks first
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Unsaved changes')).toBeInTheDocument()
    expect(screen.getByLabelText(/^packed/i)).toHaveValue(5)

    // And discarding turns the page…
    await user.click(within(dialog).getByRole('button', { name: /discard/i }))
    await waitFor(() => {
      expect(screen.getByLabelText(/^packed/i)).toHaveValue(7)
    })

    // …and clears the layout dirty flag with it: leaving the tab afterwards
    // must not re-raise a discard prompt for edits that no longer exist
    await user.click(screen.getByRole('link', { name: /^info$/i }))
    await waitFor(() => {
      expect(screen.queryByLabelText(/^packed/i)).not.toBeInTheDocument()
    })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('leaves no phantom unsaved-changes prompt after removing a location with a dirty form', async () => {
    const user = userEvent.setup()

    // Given an item stocked in two locations
    const cabin = await createLocation('Cabin')
    const item = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })
    await addItemToLocation(item.id, cabin.id)

    renderStockTab(item.id)
    await screen.findByLabelText(/^packed/i)

    // When the user edits the form and then removes this location — the form
    // is replaced by the not-stocked empty state, so nothing remounts to
    // report the dirty state back down
    const packedInput = screen.getByLabelText(/^packed/i)
    await user.clear(packedInput)
    await user.type(packedInput, '5')
    await user.click(screen.getByRole('button', { name: /^remove from /i }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: /remove/i }))
    await screen.findByRole('button', { name: /^add to /i })

    // Then leaving the tab is not blocked by edits that no longer exist
    await user.click(screen.getByRole('link', { name: /^info$/i }))
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: /^add to /i }),
      ).not.toBeInTheDocument()
    })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('user sees "Not current location" in the pager while another page is viewed', async () => {
    const user = userEvent.setup()

    // Given two locations, the default one active
    const cabin = await createLocation('Cabin')
    const item = await createItem({ name: 'Milk', tagIds: [] })
    await addItemToLocation(item.id, cabin.id)

    renderStockTab(item.id)

    // Then standing on the active location says so
    expect(await screen.findByText('Current location')).toBeInTheDocument()

    // When the user pages away from it
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))

    // Then the caption says this page is not the current location
    expect(await screen.findByText('Not current location')).toBeInTheDocument()
    expect(screen.queryByText(/^Current location/)).not.toBeInTheDocument()
  })

  it('user hears the location and its caption in a live region when the page turns', async () => {
    const user = userEvent.setup()

    // Given two locations
    const cabin = await createLocation('Cabin')
    const item = await createItem({ name: 'Milk', tagIds: [] })
    await addItemToLocation(item.id, cabin.id)

    renderStockTab(item.id)
    await screen.findByLabelText(/^packed/i)
    expect(
      screen.getByText('My Home: Current location', {
        selector: '[aria-live]',
      }),
    ).toBeInTheDocument()

    // When the user turns the page
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))

    // Then the live region says the new location and the same caption the
    // page shows
    const live = await screen.findByText('Cabin: Not current location')
    expect(live).toBeInTheDocument()
    expect(live).toHaveAttribute('aria-live', 'polite')
  })

  it('user can jump to the first and last location with Home and End', async () => {
    const user = userEvent.setup()

    // Given three locations
    await createLocation('Cabin')
    await createLocation('Office')
    const item = await createItem({ name: 'Milk', tagIds: [] })

    renderStockTab(item.id)
    const firstTab = await screen.findByRole('tab', { name: /my home/i })
    firstTab.focus()

    // When the user presses End
    await user.keyboard('{End}')

    // Then the last location is selected and focused
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Office' })).toHaveAttribute(
        'aria-selected',
        'true',
      )
    })
    expect(screen.getByRole('tab', { name: 'Office' })).toHaveFocus()

    // And Home returns to the first
    await user.keyboard('{Home}')
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'My Home' })).toHaveAttribute(
        'aria-selected',
        'true',
      )
    })
  })

  it('disables the chevron at each end of the pager', async () => {
    const user = userEvent.setup()

    // Given two locations, opening on the first
    await createLocation('Cabin')
    const item = await createItem({ name: 'Milk', tagIds: [] })

    renderStockTab(item.id)
    await screen.findByRole('tablist')

    // Then the previous chevron is dead and the next one is live — paging
    // clamps rather than wraps, and the boundary has to be visible
    expect(
      screen.getByRole('button', { name: /previous location/i }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: /next location/i })).toBeEnabled()

    // When the user reaches the last page
    await user.click(screen.getByRole('button', { name: /next location/i }))

    // Then the ends swap
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /next location/i }),
      ).toBeDisabled()
    })
    expect(
      screen.getByRole('button', { name: /previous location/i }),
    ).toBeEnabled()
  })

  it('user can move between location pages with the arrow keys', async () => {
    const user = userEvent.setup()

    // Given an item stocked in two locations
    const cabin = await createLocation('Cabin')
    const item = await createItem({ name: 'Milk', tagIds: [] })
    await addItemToLocation(item.id, cabin.id)

    renderStockTab(item.id)

    // When the user focuses the selected dot and presses ArrowRight
    const firstTab = await screen.findByRole('tab', { name: /my home/i })
    firstTab.focus()
    await user.keyboard('{ArrowRight}')

    // Then the next location is selected and focused
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Cabin' })).toHaveAttribute(
        'aria-selected',
        'true',
      )
    })
    expect(screen.getByRole('tab', { name: 'Cabin' })).toHaveFocus()

    // And ArrowLeft brings the user back
    await user.keyboard('{ArrowLeft}')
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'My Home' })).toHaveAttribute(
        'aria-selected',
        'true',
      )
    })
  })

  it('user can add the item to a location it is not stocked in', async () => {
    const user = userEvent.setup()

    // Given an item stocked only in the active location
    const cabin = await createLocation('Cabin')
    const item = await createItem({
      name: 'Butter',
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })

    renderStockTab(item.id)
    await screen.findByLabelText(/^packed/i)

    // When the user pages to the location it is not stocked in
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))

    // Then there is no stock form to edit — an empty state and an explicit
    // "Add to location" call to action instead
    const addButton = await screen.findByRole('button', {
      name: /^add to /i,
    })
    expect(screen.queryByLabelText(/^packed/i)).not.toBeInTheDocument()
    expect(await getItemStock(item.id, cabin.id)).toBeUndefined()

    // And using it stocks the item there via copy-on-add (settings inherited,
    // quantities zeroed) and the page turns into the stock form
    await user.click(addButton)
    await waitFor(async () => {
      const stock = await getItemStock(item.id, cabin.id)
      expect(stock?.targetQuantity).toBe(4)
      expect(stock?.packedQuantity).toBe(0)
    })
    expect(await screen.findByLabelText(/^packed/i)).toHaveValue(0)
  })

  // The literal state the PR D implicit stock-add dialog guarded: the item is
  // not stocked in the ACTIVE location when the tab opens. There is no form to
  // save here at all, which is why that dialog is gone.
  it('opens on the empty state when the item is not stocked in the active location', async () => {
    // Given an item stocked only somewhere else
    const cabin = await createLocation('Cabin')
    const item = await createItem({ name: 'Butter', tagIds: [] }, cabin.id)

    renderStockTab(item.id)

    // Then the active location's page offers to add it, with no stock form
    // that Save could silently create a row from
    expect(
      await screen.findByRole('button', { name: /^add to /i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/not stocked at My Home/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/^packed/i)).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /save/i }),
    ).not.toBeInTheDocument()
    expect(await getItemStock(item.id, DEFAULT_LOCATION_ID)).toBeUndefined()
  })

  it('never runs the remove-dialog counts unscoped', async () => {
    // Given an item stocked in the active location
    await createLocation('Cabin')
    const item = await createItem({ name: 'Milk', tagIds: [] })

    renderStockTab(item.id)
    await screen.findByLabelText(/^packed/i)
    await screen.findByRole('button', { name: /^remove from /i })

    // Then every count query the tab ran names a location. Declared before
    // `useLocations()` resolves they would each fire once with
    // `locationId: undefined` — an item-global scan whose result is wrong for
    // a dialog that names one location, thrown away a tick later.
    const countKeys = queryClient
      .getQueryCache()
      .getAll()
      .map((q) => q.queryKey)
      .filter((key) => key[1] === 'countByItem')
    expect(countKeys.length).toBeGreaterThan(0)
    for (const key of countKeys) {
      expect((key[3] as { locationId?: string }).locationId).toBeDefined()
    }
  })

  it('user sees a spinner on "Add to location" while the add is saving', async () => {
    const user = userEvent.setup()

    // Given an item not stocked in the active location, and a write that
    // waits for a promise this test controls
    const cabin = await createLocation('Cabin')
    const item = await createItem({ name: 'Butter', tagIds: [] }, cabin.id)
    const { addSpy, release } = gateItemStockAdd()

    renderStockTab(item.id)
    const addButton = await screen.findByRole('button', {
      name: /^add to /i,
    })
    expect(addButton).toBeEnabled()
    expect(addButton.querySelector('.animate-spin')).toBeNull()

    // When the user presses it and the write has not finished yet
    await user.click(addButton)

    // Then the button shows a spinner, keeps its name, and is disabled
    await waitFor(() => expect(addSpy).toHaveBeenCalledTimes(1))
    const pending = screen.getByRole('button', { name: /^add to /i })
    expect(pending).toBeDisabled()
    expect(pending.querySelector('.animate-spin')).not.toBeNull()

    // And once the write lands, the page turns into the stock form
    release()
    expect(await screen.findByLabelText(/^packed/i)).toHaveValue(0)
    expect(
      screen.queryByRole('button', { name: /^add to /i }),
    ).not.toBeInTheDocument()
    addSpy.mockRestore()
  })

  it('a second click on "Add to location" while saving sends no second write', async () => {
    const user = userEvent.setup()

    // Given an item not stocked in the active location, and a write that
    // waits for a promise this test controls
    const cabin = await createLocation('Cabin')
    const item = await createItem({ name: 'Butter', tagIds: [] }, cabin.id)
    const { addSpy, release } = gateItemStockAdd()

    renderStockTab(item.id)
    const addButton = await screen.findByRole('button', {
      name: /^add to /i,
    })

    // When the user clicks twice before the first write finishes
    await user.click(addButton)
    await waitFor(() => expect(addSpy).toHaveBeenCalledTimes(1))
    await user.click(screen.getByRole('button', { name: /^add to /i }))

    // Then only one row is written
    release()
    expect(await screen.findByLabelText(/^packed/i)).toHaveValue(0)
    expect(addSpy).toHaveBeenCalledTimes(1)
    expect(
      await db.itemStocks
        .where('itemId')
        .equals(item.id)
        .filter((s) => s.locationId === DEFAULT_LOCATION_ID)
        .count(),
    ).toBe(1)
    addSpy.mockRestore()
  })

  it('tells the user when adding to a location fails', async () => {
    const user = userEvent.setup()

    // Given an item not stocked in the active location, and a write that fails
    const cabin = await createLocation('Cabin')
    const item = await createItem({ name: 'Butter', tagIds: [] }, cabin.id)
    const addSpy = vi
      .spyOn(db.itemStocks, 'add')
      .mockRejectedValueOnce(new Error('disk on fire'))

    renderStockTab(item.id)
    const addButton = await screen.findByRole('button', {
      name: /^add to /i,
    })

    // When the user tries to add it
    await user.click(addButton)

    // Then the failure is reported instead of vanishing into an unhandled
    // rejection, and the page still offers to try again
    expect(
      await screen.findByText(/could not add butter to my home/i),
    ).toBeInTheDocument()
    const retry = screen.getByRole('button', { name: /^add to /i })
    expect(retry).toBeEnabled()
    expect(retry.querySelector('.animate-spin')).toBeNull()
    addSpy.mockRestore()
  })

  it('user can remove the item from the location being viewed after confirming', async () => {
    const user = userEvent.setup()

    // Given an item stocked in two locations, with a log and a cart entry in
    // the one the user is about to remove
    const cabin = await createLocation('Cabin')
    const item = await createItem({ name: 'Milk', tagIds: [] })
    await addItemToLocation(item.id, cabin.id)
    await addInventoryLog({
      itemId: item.id,
      locationId: cabin.id,
      delta: 1,
      quantity: 1,
      occurredAt: new Date(),
    })
    const cartId = cartIdFor(cabin.id, null)
    await db.shoppingCarts.put({ id: cartId })
    await addToCart(cartId, item.id, 1)
    // Noise in the OTHER location: two logs and a cart entry that this removal
    // must not claim (an item-global count would say 3 and 2).
    for (const delta of [1, 2]) {
      await addInventoryLog({
        itemId: item.id,
        locationId: DEFAULT_LOCATION_ID,
        delta,
        quantity: delta,
        occurredAt: new Date(),
      })
    }
    const homeCartId = cartIdFor(DEFAULT_LOCATION_ID, null)
    await db.shoppingCarts.put({ id: homeCartId })
    await addToCart(homeCartId, item.id, 1)

    renderStockTab(item.id)
    await screen.findByLabelText(/^packed/i)

    // When the user pages to that location and asks to remove it
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))
    await user.click(
      await screen.findByRole('button', { name: /^remove from /i }),
    )

    // Then a confirmation names the item and the location, and spells out what
    // else is deleted — nothing has been deleted yet
    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByText('Remove Milk from Cabin?'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText(/inventory logs: 1/i)).toBeInTheDocument()
    expect(within(dialog).getByText(/cart entries: 1/i)).toBeInTheDocument()
    expect(await getItemStock(item.id, cabin.id)).toBeDefined()

    // And confirming removes that location's stock and its cascade, leaving
    // the other location untouched
    await user.click(within(dialog).getByRole('button', { name: /remove/i }))
    await waitFor(async () => {
      expect(await getItemStock(item.id, cabin.id)).toBeUndefined()
    })
    expect(await getItemStock(item.id, DEFAULT_LOCATION_ID)).toBeDefined()
    expect(await db.items.get(item.id)).toBeDefined()
    // The page it was removed from turns into the not-stocked empty state
    expect(
      await screen.findByRole('button', { name: /^add to /i }),
    ).toBeInTheDocument()
  })

  it('cloud mode: the remove confirmation names the cascade the cloud resolver deletes', async () => {
    const user = userEvent.setup()

    // Given cloud mode, with LOCAL logs and cart entries that must NOT be the
    // numbers shown. Local says 5 logs and 2 cart entries at the default
    // location; cloud says 3 and 1 for the cloud location. Different numbers,
    // so "read the cloud count" and "read the Dexie count" are distinguishable.
    localStorage.setItem('data-mode', 'cloud')
    const localItem = await createItem({ name: 'Cloud Milk', tagIds: [] })
    for (const delta of [1, 2, 3, 4, 5]) {
      await addInventoryLog({
        itemId: localItem.id,
        locationId: DEFAULT_LOCATION_ID,
        delta,
        quantity: delta,
        occurredAt: new Date(),
      })
    }
    const localCartId = cartIdFor(DEFAULT_LOCATION_ID, null)
    await db.shoppingCarts.put({ id: localCartId })
    await addToCart(localCartId, localItem.id, 1)

    const cloudItem = {
      id: 'item-cloud-cascade',
      name: 'Cloud Milk',
      names: [{ lang: 'en', value: 'Cloud Milk' }],
      packageUnitNames: [],
      measurementUnitNames: [],
      // Non-null in the GetItem selection set (generated/graphql.ts,
      // `GetItemQuery`), and it was missing from this fixture. No assertion
      // here reads it: the item carries no tags. `userId` sat beside it until
      // issue #359 dropped that field from every web document.
      tagIds: [],
      links: [],
      targetUnit: 'package',
      consumeAmount: 1,
      consumable: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
      updatedAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
    }
    mockUseGetItemQuery.mockReturnValue({
      data: { item: cloudItem },
      loading: false,
      error: undefined,
    })
    seedCloud(cloudItem.id, {
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
    })
    mockUseInventoryLogCountByItemQuery.mockReturnValue({
      data: { inventoryLogCountByItem: 3 },
      loading: false,
      error: undefined,
    })
    mockUseCartItemCountByItemQuery.mockReturnValue({
      data: { cartItemCountByItem: 1 },
      loading: false,
      error: undefined,
    })

    renderStockTab(cloudItem.id)

    // Local data in cloud mode would open the copy question, but it waits for
    // the household (docs/global/bugs/2026-11-19-bug-manual-import-names-no-household.md),
    // and `GetHousehold` answers nothing in this file. So no dialog covers the
    // page. The local rows only exist here so the numbers below can be told
    // apart from the cloud ones.
    await screen.findByLabelText(/^packed/i)

    // When the user asks to remove the item from the cloud location
    await user.click(
      await screen.findByRole('button', { name: /^remove from /i }),
    )

    // Then the confirmation shows the CLOUD numbers. Before PR 3c this line
    // was hidden in cloud mode entirely.
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(/inventory logs: 3/i)).toBeInTheDocument()
    expect(within(dialog).getByText(/cart entries: 1/i)).toBeInTheDocument()
  })

  it('cloud mode: pages over the CLOUD locations, not the local ones', async () => {
    // Given cloud mode with a second LOCAL location that must be ignored, and
    // one cloud location holding this item's stock
    await createLocation('Cabin')
    localStorage.setItem('data-mode', 'cloud')
    const cloudItem = {
      id: 'item-cloud-2',
      name: 'Cloud Milk',
      names: [{ lang: 'en', value: 'Cloud Milk' }],
      packageUnitNames: [],
      measurementUnitNames: [],
      // Non-null in the GetItem selection set (generated/graphql.ts,
      // `GetItemQuery`), and it was missing from this fixture. No assertion
      // here reads it: the item carries no tags. `userId` sat beside it until
      // issue #359 dropped that field from every web document.
      tagIds: [],
      links: [],
      targetUnit: 'package',
      consumeAmount: 1,
      consumable: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
      updatedAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
    }
    mockUseGetItemQuery.mockReturnValue({
      data: { item: cloudItem },
      loading: false,
      error: undefined,
    })
    seedCloud(cloudItem.id, {
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
    })

    renderStockTab(cloudItem.id)

    // Then there is no pager chrome — the CLOUD list holds a single location,
    // and the two local ones ('My Home' + 'Cabin') are not paged over — while
    // the un-stock action IS offered: cloud reached parity in Task 8
    await screen.findByLabelText(/^packed/i)
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /next location/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /^remove from /i }),
    ).toBeInTheDocument()
    // ...and no "add" action, because the item IS stocked in the page's location
    expect(
      screen.queryByRole('button', { name: /^add to /i }),
    ).not.toBeInTheDocument()
  })

  it('cloud mode: saving persists directly without any location confirmation', async () => {
    const user = userEvent.setup()

    // Given cloud mode is active and the item comes back from the cloud API
    // (cloud items never carry a stockId — ItemStock has no cloud backend
    // yet — so reading item.stockId === undefined must not be interpreted
    // as "not yet stocked in this location" while in cloud mode)
    localStorage.setItem('data-mode', 'cloud')
    const cloudItem = {
      id: 'item-cloud-1',
      name: 'Cloud Milk',
      names: [{ lang: 'en', value: 'Cloud Milk' }],
      packageUnitNames: [{ lang: 'en', value: 'bottle' }],
      measurementUnitNames: [],
      // Non-null in the GetItem selection set (generated/graphql.ts,
      // `GetItemQuery`), and it was missing from this fixture. No assertion
      // here reads it: the item carries no tags. `userId` sat beside it until
      // issue #359 dropped that field from every web document.
      tagIds: [],
      links: [],
      packageUnit: 'bottle',
      targetUnit: 'package',
      consumeAmount: 1,
      consumable: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
      updatedAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
    }
    mockUseGetItemQuery.mockReturnValue({
      data: { item: cloudItem },
      loading: false,
      error: undefined,
    })
    seedCloud(cloudItem.id, {
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
    })
    const mockCloudUpdate = vi.fn().mockResolvedValue({
      // `updateItem` returns the Item — CONFIGURATION only since cloud
      // locations PR 5. The new packed quantity comes back from
      // `upsertItemStock`, not from here.
      data: { updateItem: cloudItem },
    })
    mockUseUpdateItemMutation.mockReturnValue([mockCloudUpdate, {}])
    const mockCloudUpsertStock = vi.fn().mockResolvedValue({
      data: { upsertItemStock: null },
    })
    mockUseUpsertItemStockMutation.mockReturnValue([mockCloudUpsertStock, {}])

    renderStockTab(cloudItem.id)

    // When the user edits a stock field and clicks Save
    await waitFor(() => {
      expect(screen.getByLabelText(/^packed/i)).toBeInTheDocument()
    })
    const packedInput = screen.getByLabelText(/^packed/i)
    await user.clear(packedInput)
    await user.type(packedInput, '5')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the write is sent directly — no local-only "not yet stocked
    // here" confirmation dialog ever appears in cloud mode. It goes to
    // `upsertItemStock`, NOT `updateItem`: this page edits nothing but the five
    // per-location state fields, and since PR 2 Task 9 those no longer travel
    // inline on the global Item. Two reasons, and the second replaced the first
    // in cloud locations PR 5: sending both would give one value two writers,
    // and `updateItem`'s own dual-write targeted the DEFAULT location rather
    // than the one being viewed. PR 5 dropped those columns and that mirror,
    // so the live reason is now simpler and louder — `UpdateItemInput` does not
    // declare the five at all, and sending one fails GraphQL validation.
    await waitFor(() => {
      expect(mockCloudUpsertStock).toHaveBeenCalled()
    })
    expect(mockCloudUpdate).not.toHaveBeenCalled()
    expect(elementAt(mockCloudUpsertStock.mock.calls)[0].variables.itemId).toBe(
      cloudItem.id,
    )
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  // The "Active here" switch (design 2026-11-26, *The switch*). Every
  // fixture keeps a target of 4, so "off" and "target 0" give different
  // answers: a test that passed by reading the target would fail here.
  describe('the Active here switch', () => {
    const activeSwitch = () =>
      screen.getByRole('switch', { name: /^Active at / })
    const barIsInactive = () =>
      document.body.querySelector(
        '.bg-status-inactive-background-emphasized',
      ) !== null

    const makeMilk = () =>
      createItem({
        name: 'Milk',
        packageUnit: 'bottle',
        targetUnit: 'package',
        targetQuantity: 4,
        refillThreshold: 2,
        packedQuantity: 2,
        unpackedQuantity: 0,
        consumeAmount: 1,
        tagIds: [],
      })

    it('user can turn an item off on the Stock tab and keep its target and refill', async () => {
      const user = userEvent.setup()

      // Given an active item with target 4 and refill 2
      const item = await makeMilk()
      renderStockTab(item.id)
      await screen.findByLabelText(/^packed/i)
      expect(activeSwitch()).toBeChecked()
      expect(barIsInactive()).toBe(false)
      const save = screen.getByRole('button', { name: /save/i })
      expect(save).toBeDisabled()

      // When the user turns the switch off and changes nothing else
      await user.click(activeSwitch())

      // Then the bar is grey before Save, Target and Refill stay editable,
      // and Save is enabled by the switch alone
      expect(barIsInactive()).toBe(true)
      expect(screen.getByLabelText(/^target quantity/i)).not.toHaveAttribute(
        'readonly',
      )
      expect(screen.getByLabelText(/^refill when below/i)).toHaveValue(2)
      expect(save).toBeEnabled()

      // When the user saves
      await user.click(save)

      // Then the row is off here, with its target and refill kept
      await waitFor(async () => {
        expect((await getItemStock(item.id))?.isActive).toBe(false)
      })
      const stock = await getItemStock(item.id)
      expect(stock?.targetQuantity).toBe(4)
      expect(stock?.refillThreshold).toBe(2)
    })

    it('user can turn an inactive item on again on the Stock tab', async () => {
      const user = userEvent.setup()

      // Given an item turned off here that kept its target of 4
      const item = await makeMilk()
      await upsertItemStock(item.id, DEFAULT_LOCATION_ID, { isActive: false })
      renderStockTab(item.id)
      await screen.findByLabelText(/^packed/i)
      expect(activeSwitch()).not.toBeChecked()
      expect(barIsInactive()).toBe(true)
      expect(screen.getByLabelText(/^target quantity/i)).toHaveValue(4)

      // When the user turns the switch on and saves
      await user.click(activeSwitch())
      expect(barIsInactive()).toBe(false)
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then the row is active again, with the same target
      await waitFor(async () => {
        expect((await getItemStock(item.id))?.isActive).toBe(true)
      })
      expect((await getItemStock(item.id))?.targetQuantity).toBe(4)
    })

    it('user can turn an item off at one location and keep it active at another', async () => {
      const user = userEvent.setup()

      // Given an item stocked here and at the Cabin, active in both
      const cabin = await createLocation('Cabin')
      const item = await makeMilk()
      await addItemToLocation(item.id, cabin.id)
      renderStockTab(item.id)
      await screen.findByLabelText(/^packed/i)

      // When the user pages to the Cabin, turns the switch off and saves
      await user.click(screen.getByRole('tab', { name: 'Cabin' }))
      await waitFor(() => expect(activeSwitch()).toBeChecked())
      await user.click(activeSwitch())
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then only the Cabin is off
      await waitFor(async () => {
        expect((await getItemStock(item.id, cabin.id))?.isActive).toBe(false)
      })
      expect((await getItemStock(item.id, DEFAULT_LOCATION_ID))?.isActive).toBe(
        true,
      )
    })

    it('user can turn an item off in cloud mode, and the save sends the switch', async () => {
      const user = userEvent.setup()

      // Given a cloud item, active, with target 4 and refill 2
      localStorage.setItem('data-mode', 'cloud')
      const cloudItem = {
        id: 'item-cloud-active',
        name: 'Cloud Milk',
        names: [{ lang: 'en', value: 'Cloud Milk' }],
        packageUnitNames: [{ lang: 'en', value: 'bottle' }],
        measurementUnitNames: [],
        tagIds: [],
        links: [],
        packageUnit: 'bottle',
        targetUnit: 'package',
        consumeAmount: 1,
        consumable: true,
        createdAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
        updatedAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
      }
      mockUseGetItemQuery.mockReturnValue({
        data: { item: cloudItem },
        loading: false,
        error: undefined,
      })
      seedCloud(cloudItem.id, {
        targetQuantity: 4,
        refillThreshold: 2,
        packedQuantity: 2,
        unpackedQuantity: 0,
        isActive: true,
      })
      const mockCloudUpsertStock = vi.fn().mockResolvedValue({
        data: { upsertItemStock: null },
      })
      mockUseUpsertItemStockMutation.mockReturnValue([mockCloudUpsertStock, {}])
      renderStockTab(cloudItem.id)
      await screen.findByLabelText(/^packed/i)
      expect(activeSwitch()).toBeChecked()

      // When the user turns the switch off and saves
      await user.click(activeSwitch())
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then `upsertItemStock` carries `isActive: false`, and the target and
      // refill as they were
      await waitFor(() => expect(mockCloudUpsertStock).toHaveBeenCalled())
      expect(
        elementAt(mockCloudUpsertStock.mock.calls)[0].variables.input,
      ).toMatchObject({
        isActive: false,
        targetQuantity: 4,
        refillThreshold: 2,
      })
    })

    it('user sees an inactive cloud item with its switch off', async () => {
      // Given a cloud row turned off that kept a target of 4
      localStorage.setItem('data-mode', 'cloud')
      const cloudItem = {
        id: 'item-cloud-inactive',
        name: 'Cloud Milk',
        names: [{ lang: 'en', value: 'Cloud Milk' }],
        packageUnitNames: [{ lang: 'en', value: 'bottle' }],
        measurementUnitNames: [],
        tagIds: [],
        links: [],
        packageUnit: 'bottle',
        targetUnit: 'package',
        consumeAmount: 1,
        consumable: true,
        createdAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
        updatedAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
      }
      mockUseGetItemQuery.mockReturnValue({
        data: { item: cloudItem },
        loading: false,
        error: undefined,
      })
      seedCloud(cloudItem.id, {
        targetQuantity: 4,
        refillThreshold: 2,
        packedQuantity: 2,
        unpackedQuantity: 0,
        isActive: false,
      })
      renderStockTab(cloudItem.id)

      // Then the switch is off, the target is shown, and the bar is grey
      await screen.findByLabelText(/^packed/i)
      expect(activeSwitch()).not.toBeChecked()
      expect(screen.getByLabelText(/^target quantity/i)).toHaveValue(4)
      expect(barIsInactive()).toBe(true)
    })
  })

  // Issue #261. The Stock tab renders the "Expires on" field ONLY when the
  // item's global expirationMode is 'date' (same gate as QuickUpdateDialog).
  // `buildStockUpdates` used to emit the `dueDate` key unconditionally, and
  // BOTH persistence paths read a present-but-undefined key as "clear it"
  // (`upsertItemStock` spreads it over the existing row; `toUpdateItemInput`
  // turns it into an explicit null) — so saving quantities in any other mode
  // silently discarded that location's stored date. A form must not clear a
  // field it never showed.
  describe('a save must not clear a due date the form never rendered', () => {
    it('user can save a quantity in "days from purchase" mode without losing this location’s due date', async () => {
      const user = userEvent.setup()

      // Given an item whose expiration mode is NOT 'date' — so the tab never
      // renders the "Expires on" field — stocked here WITH a due date. A
      // fixture without one could not detect a clear.
      const stored = new Date('2026-12-24T00:00:00.000Z')
      const item = await createItem({
        name: 'Milk',
        tagIds: [],
        packageUnit: 'bottle',
        targetUnit: 'package',
        consumeAmount: 1,
        expirationMode: 'days from purchase',
        estimatedDueDays: 7,
        targetQuantity: 4,
        refillThreshold: 2,
        packedQuantity: 2,
        unpackedQuantity: 0,
        dueDate: stored,
      })
      expect((await getItemStock(item.id))?.dueDate).toEqual(stored)

      renderStockTab(item.id)

      // The field really is absent — the premise of the whole test
      const packedInput = await screen.findByLabelText(/^packed/i)
      expect(screen.queryByLabelText(/expires on/i)).not.toBeInTheDocument()

      // When the user changes a quantity and saves
      await user.clear(packedInput)
      await user.type(packedInput, '5')
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then the quantity is persisted and the stored due date is untouched
      await waitFor(async () => {
        expect((await getItemStock(item.id))?.packedQuantity).toBe(5)
      })
      expect((await getItemStock(item.id))?.dueDate).toEqual(stored)
    })

    it('user can save a quantity in "disabled" expiration mode without losing this location’s due date', async () => {
      const user = userEvent.setup()

      // Given the same setup in the third mode — 'disabled' reaches the same
      // branch as 'days from purchase' but is what an item lands in after the
      // user turns expiration off, which is the likelier way to hit this
      const stored = new Date('2026-11-11T00:00:00.000Z')
      const item = await createItem({
        name: 'Rice',
        tagIds: [],
        packageUnit: 'bag',
        targetUnit: 'package',
        consumeAmount: 1,
        expirationMode: 'disabled',
        targetQuantity: 4,
        refillThreshold: 2,
        packedQuantity: 1,
        unpackedQuantity: 0,
        dueDate: stored,
      })

      renderStockTab(item.id)

      // When the user changes a quantity and saves
      const packedInput = await screen.findByLabelText(/^packed/i)
      await user.clear(packedInput)
      await user.type(packedInput, '3')
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then the stored due date survives
      await waitFor(async () => {
        expect((await getItemStock(item.id))?.packedQuantity).toBe(3)
      })
      expect((await getItemStock(item.id))?.dueDate).toEqual(stored)
    })

    it('user can save a quantity of a non-consumable item in "date" mode without losing this location’s due date', async () => {
      const user = userEvent.setup()

      // Given a non-consumable item in 'date' mode: the mode alone would
      // render "Expires on", but a non-consumable hides it
      const stored = new Date('2026-10-10T00:00:00.000Z')
      const item = await createItem({
        name: 'Cups',
        tagIds: [],
        packageUnit: 'cup',
        targetUnit: 'package',
        consumeAmount: 1,
        consumable: false,
        expirationMode: 'date',
        targetQuantity: 6,
        refillThreshold: 2,
        packedQuantity: 4,
        // Opened stock left from before the Amount field: the save drops it
        unpackedQuantity: 1.5,
        dueDate: stored,
      })

      renderStockTab(item.id)

      // The one stock field is "Amount", not "Packed"
      const packedInput = await screen.findByLabelText(/^amount \(/i)
      expect(screen.queryByLabelText(/expires on/i)).not.toBeInTheDocument()

      // When the user changes a quantity and saves
      await user.clear(packedInput)
      await user.type(packedInput, '5')
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then the stored due date survives
      await waitFor(async () => {
        expect((await getItemStock(item.id))?.packedQuantity).toBe(5)
      })
      expect((await getItemStock(item.id))?.dueDate).toEqual(stored)
      // And the opened stock is saved as 0 (owner decision 2026-11-26)
      expect((await getItemStock(item.id))?.unpackedQuantity).toBe(0)
    })

    // The other half of the fix: in 'date' mode the field IS rendered, so the
    // key is still emitted and an emptied field still clears the stored date.
    // Without this the fix could over-correct into "never clear".
    it('user can clear the due date in "date" mode and have it cleared on this location', async () => {
      const user = userEvent.setup()

      // Given an item in 'date' mode stocked here with a due date
      const item = await createItem({
        name: 'Yogurt',
        tagIds: [],
        packageUnit: 'cup',
        targetUnit: 'package',
        consumeAmount: 1,
        expirationMode: 'date',
        targetQuantity: 4,
        refillThreshold: 2,
        packedQuantity: 2,
        unpackedQuantity: 0,
        dueDate: new Date('2026-12-24T00:00:00.000Z'),
      })

      renderStockTab(item.id)

      // When the user empties the rendered "Expires on" field and saves
      const dueDateInput = await screen.findByLabelText(/expires on/i)
      expect(dueDateInput).toHaveValue('2026-12-24')
      await user.clear(dueDateInput)
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then this location's stored due date is gone
      await waitFor(async () => {
        expect((await getItemStock(item.id))?.dueDate).toBeUndefined()
      })
    })

    it('cloud mode: saving a quantity in "days from purchase" mode sends no dueDate key at all', async () => {
      const user = userEvent.setup()

      // Given cloud mode and a cloud item in a non-'date' expiration mode that
      // carries a due date the server holds
      localStorage.setItem('data-mode', 'cloud')
      const cloudItem = {
        id: 'item-cloud-3',
        name: 'Cloud Milk',
        names: [{ lang: 'en', value: 'Cloud Milk' }],
        packageUnitNames: [{ lang: 'en', value: 'bottle' }],
        measurementUnitNames: [],
        // Non-null in the GetItem selection set (generated/graphql.ts,
        // `GetItemQuery`), and it was missing from this fixture. No assertion
        // here reads it: the item carries no tags. `userId` sat beside it until
        // issue #359 dropped that field from every web document.
        tagIds: [],
        links: [],
        packageUnit: 'bottle',
        targetUnit: 'package',
        consumeAmount: 1,
        consumable: true,
        expirationMode: 'days from purchase',
        estimatedDueDays: 7,
        createdAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
        updatedAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
      }
      mockUseGetItemQuery.mockReturnValue({
        data: { item: cloudItem },
        loading: false,
        error: undefined,
      })
      seedCloud(cloudItem.id, {
        targetQuantity: 4,
        refillThreshold: 2,
        packedQuantity: 2,
        unpackedQuantity: 0,
        dueDate: '2026-12-24T00:00:00.000Z',
      })
      const mockCloudUpdate = vi.fn().mockResolvedValue({
        // `updateItem` returns the Item — CONFIGURATION only since cloud
        // locations PR 5. The new packed quantity comes back from
        // `upsertItemStock`, not from here.
        data: { updateItem: cloudItem },
      })
      mockUseUpdateItemMutation.mockReturnValue([mockCloudUpdate, {}])
      const mockCloudUpsertStock = vi.fn().mockResolvedValue({
        data: { upsertItemStock: null },
      })
      mockUseUpsertItemStockMutation.mockReturnValue([mockCloudUpsertStock, {}])

      renderStockTab(cloudItem.id)

      // When the user changes a quantity and saves
      const packedInput = await screen.findByLabelText(/^packed/i)
      await user.clear(packedInput)
      await user.type(packedInput, '5')
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then the GraphQL input carries no `dueDate` KEY — its mere presence,
      // whatever the value, is what makes `toStockInput` send an explicit null
      // and the server clear the date. Since Task 9 the key is asserted on
      // `upsertItemStock`'s input, which is where the five state fields go.
      await waitFor(() => {
        expect(mockCloudUpsertStock).toHaveBeenCalled()
      })
      const input = elementAt(mockCloudUpsertStock.mock.calls)[0].variables
        .input
      expect(input.packedQuantity).toBe(5)
      expect('dueDate' in input).toBe(false)
    })
  })
})
