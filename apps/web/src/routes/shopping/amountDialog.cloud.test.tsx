import { useApolloClient } from '@apollo/client/react'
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
import {
  CLOUD_LOCATIONS,
  cloudItem,
  cloudStock,
  cloudVendor,
  LOC_A,
} from '@/test/cloudFixtures'
import {
  cloudServer,
  holdMutation,
  resetCloudServer,
  seedCloudHousehold,
} from '@/test/cloudServerStub'

// The cart amount dialog in CLOUD mode
// (docs/features/shopping/2026-11-25-cart-amount-dialog-design.md): each
// Save sends exactly one mutation, with the amount in the field, and a tick
// sends exactly one add of 1 pack (revision 2026-11-30).
vi.mock('@/generated/graphql', async (importOriginal) => {
  const { stubGeneratedHooks } = await import('@/test/cloudServerStub')
  return stubGeneratedHooks(await importOriginal())
})

const COSTCO = cloudVendor('vendor-costco', 'Costco')
const CART_ID = `${LOC_A}:vendor-costco`
const MILK = cloudItem('item-milk', 'Milk', { vendorIds: ['vendor-costco'] })
const EGGS = cloudItem('item-eggs', 'Eggs', { vendorIds: ['vendor-costco'] })
const stockHere = (itemId: string) =>
  cloudStock(`stock-${itemId}`, itemId, LOC_A, {
    targetQuantity: 4,
    refillThreshold: 1,
    packedQuantity: 1,
    unpackedQuantity: 0,
  })
// Eggs are already in the cart; Milk is not.
const EGGS_IN_CART = {
  __typename: 'CartItem' as const,
  id: 'cart-item-eggs',
  cartId: CART_ID,
  itemId: 'item-eggs',
  quantity: 1,
}

describe('Cart page - the cart amount dialog in cloud mode', () => {
  beforeEach(() => {
    localStorage.setItem('data-mode', 'cloud')
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_A)
    sessionStorage.clear()
    resetCloudServer()
    seedCloudHousehold(CLOUD_LOCATIONS)
    cloudServer.queries.useGetItemsQuery = { items: [MILK, EGGS] }
    cloudServer.queries.usePantryDataQuery = {
      items: [MILK, EGGS],
      itemStocks: [stockHere('item-milk'), stockHere('item-eggs')],
    }
    cloudServer.queries.useGetVendorsQuery = { vendors: [COSTCO] }
    cloudServer.queries.useGetTagsQuery = { tags: [] }
    cloudServer.queries.useGetTagTypesQuery = { tagTypes: [] }
    cloudServer.queries.useGetRecipesQuery = { recipes: [] }
    cloudServer.queries.useVendorCartQuery = {
      vendorCart: { __typename: 'Cart', id: CART_ID, lastPurchasedAt: null },
    }
    cloudServer.queries.useCartItemsQuery = { cartItems: [EGGS_IN_CART] }
  })

  afterEach(() => {
    // Back to the stub from `src/test/setup.ts` (one test replaces it)
    vi.mocked(useApolloClient).mockReset()
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('cloud'))
  })

  function renderCart() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({
        initialEntries: ['/shopping/vendor-costco'],
      }),
      context: { queryClient },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('user can set a cart amount to 10 and the server gets one update', async () => {
    const user = userEvent.setup()
    // Given Eggs in the cart with 1 pack
    renderCart()

    // When the user opens the amount, steps up twice, types 10 and saves
    await user.click(
      await screen.findByRole('button', { name: /^Edit amount of Eggs/ }),
    )
    const dialog = await screen.findByRole('dialog')
    const increase = within(dialog).getByRole('button', {
      name: 'Increase amount',
    })
    await user.click(increase)
    await user.click(increase)
    const field = within(dialog).getByRole('spinbutton', { name: /^Buy/ })
    await user.clear(field)
    await user.type(field, '10')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    // Then ONE update with 10 was sent, and the dialog closed
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(cloudServer.calls.useUpdateCartItemMutation).toEqual([
      { id: 'cart-item-eggs', quantity: 10 },
    ])
  })

  it('user can tick an item and the server gets one add with 1 pack, with no dialog', async () => {
    const user = userEvent.setup()
    // Given Milk not in the cart (target 4, 1 in stock, so 3 packs are
    // missing: an add of the missing packs would send 3, not 1)
    renderCart()

    // When the user ticks it
    await user.click(await screen.findByRole('checkbox', { name: 'Add Milk' }))

    // Then ONE add with 1 pack was sent, and no dialog opened
    await waitFor(() =>
      expect(cloudServer.calls.useAddToCartMutation).toEqual([
        { cartId: CART_ID, itemId: 'item-milk', quantity: 1 },
      ]),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('user sees a tick stay pending while the add has not answered, and a second tap sends nothing', async () => {
    const user = userEvent.setup()
    // Given Milk not in the cart, and an add the server has not answered
    const held = holdMutation('useAddToCartMutation')
    renderCart()

    // When the user ticks it
    await user.click(await screen.findByRole('checkbox', { name: 'Add Milk' }))

    // Then the row is pending: a spinner holds the checkbox's place, so a
    // second tap reaches nothing
    await user.click(await screen.findByLabelText('Adding Milk'))
    expect(screen.queryByRole('checkbox', { name: /Milk/ })).toBeNull()
    expect(cloudServer.calls.useAddToCartMutation).toHaveLength(1)
    held.release()
  })

  it('user sees an untick stay pending while the remove has not answered, and a second tap sends nothing', async () => {
    const user = userEvent.setup()
    // Given Eggs in the cart, and a remove the server has not answered
    const held = holdMutation('useRemoveFromCartMutation')
    renderCart()

    // When the user unticks it
    await user.click(
      await screen.findByRole('checkbox', { name: 'Remove Eggs' }),
    )

    // Then the row is pending: a spinner holds the checkbox's place, so a
    // second tap reaches nothing
    await user.click(await screen.findByLabelText('Removing Eggs'))
    expect(screen.queryByRole('checkbox', { name: /Eggs/ })).toBeNull()
    expect(cloudServer.calls.useRemoveFromCartMutation).toHaveLength(1)
    held.release()
  })

  it('user cannot add a row twice with a fast double tap: it stays pending until the cart is read again', async () => {
    const user = userEvent.setup()
    // Given Milk not in the cart, and a read of the cart after the add that
    // has not landed yet
    let releaseRead = () => {}
    const read = new Promise<{ data: object }>((resolve) => {
      releaseRead = () => resolve({ data: {} })
    })
    const query = vi.fn(() => read)
    const refetchQueries = vi.fn(() =>
      Object.assign(Promise.resolve([]), { queries: [], results: [read] }),
    )
    const original = vi.mocked(useApolloClient).getMockImplementation()
    vi.mocked(useApolloClient).mockImplementation(
      (...args: Parameters<typeof useApolloClient>) =>
        ({
          ...(original?.(...args) as object),
          query,
          refetchQueries,
        }) as unknown as ReturnType<typeof useApolloClient>,
    )
    renderCart()

    // When the user ticks it, and the server has answered the add
    await user.click(await screen.findByRole('checkbox', { name: 'Add Milk' }))
    await waitFor(() => expect(refetchQueries).toHaveBeenCalled())

    // Then, while the read is open, the row is pending: a spinner holds the
    // checkbox's place, so a second tap reaches nothing
    await user.click(screen.getByLabelText('Adding Milk'))
    expect(screen.queryByRole('checkbox', { name: /Milk/ })).toBeNull()
    expect(cloudServer.calls.useAddToCartMutation).toHaveLength(1)

    // And the read is the cart rows and the two lists the shopping index uses.
    // The app-start template nutrient update (`useTemplateNutrientSyncRun`,
    // plan PR N3b) reads through the same client: its three reads are left out
    const templateSyncReads = ['GetItems', 'AllItemNutrients', 'Nutrients']
    expect(refetchQueries).toHaveBeenCalledWith({ include: ['CartItems'] })
    expect(
      query.mock.calls
        .map(
          (call) =>
            (
              call as unknown as [
                { query: { definitions: { name?: { value: string } }[] } },
              ]
            )[0].query.definitions[0]?.name?.value,
        )
        .filter((name) => !templateSyncReads.includes(name ?? '')),
    ).toEqual(['AllCartItems', 'AllCarts'])

    // When the read lands, the row is usable again
    releaseRead()
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'Add Milk' })).toBeEnabled(),
    )
  })
})
