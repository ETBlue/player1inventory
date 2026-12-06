import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import { createItem, createLocation, createVendor } from '@/db/operations'
import { entriesFromUrls } from '@/lib/navigationHistory'
import { saveNavigationHistory } from '@/lib/sessionStorage'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { cartIdFor, DEFAULT_LOCATION_ID, type Vendor } from '@/types'

// The cart page's title is an entity switcher (design
// docs/global/navigation/2026-12-05-entity-switcher-design.md, plan task
// E.5). It lists the carts the way the Shopping list that Back goes to lists
// them: that list's sort, the carts with items stocked here first.

const stockItem = (name: string, locationId: string, vendorIds: string[]) =>
  createItem(
    {
      name,
      tagIds: [],
      vendorIds,
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    },
    locationId,
  )

function renderAt(entries: string[]) {
  const history = createMemoryHistory({
    initialEntries: entries,
    initialIndex: entries.length - 1,
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({ routeTree, history, context: { queryClient } })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

const optionNames = () =>
  screen
    .getAllByRole('option')
    .map((o) => o.textContent?.replace('(current)', '').trim())

describe('cart page entity switcher', APP_TEST_TIMEOUT, () => {
  let zed: Vendor
  let bee: Vendor
  let ace: Vendor

  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.shoppingCarts.clear(),
      db.cartItems.clear(),
      db.vendors.clear(),
      db.locations.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
      db.inventoryLogs.clear(),
    ])
    await ensureDefaultLocationRow()
    sessionStorage.clear()
    localStorage.clear()

    // Created Zed, Bee, Ace: the order `useVendors` gives, not the name order.
    // Ace sells only what is stocked at the Cabin, so it sinks below.
    const cabin = await createLocation('Cabin')
    zed = await createVendor('Zed')
    bee = await createVendor('Bee')
    ace = await createVendor('Ace')
    await stockItem('Milk', DEFAULT_LOCATION_ID, [zed.id])
    await stockItem('Tea', DEFAULT_LOCATION_ID, [bee.id])
    await stockItem('Wood', cabin.id, [ace.id])
    await stockItem('Salt', DEFAULT_LOCATION_ID, [])
  })

  it('user sees the carts in the name order of the Shopping list they came from', async () => {
    const user = userEvent.setup()
    saveNavigationHistory(
      entriesFromUrls(['/shopping?sort=alpha&dir=desc', `/shopping/${zed.id}`]),
    )
    renderAt([`/shopping/${zed.id}`])

    await user.click(
      await screen.findByRole('button', { name: 'Zed' }, APP_LOAD_WAIT),
    )

    // A to Z among the carts stocked here, then "No vendor", then Ace
    expect(optionNames()).toEqual(['Bee', 'Zed', 'No vendor', 'Ace'])
  })

  it('user who opened a cart from a link sees the carts sorted by recent', async () => {
    const user = userEvent.setup()
    // Zed was bought from last, Bee before it: newest first is not A to Z
    await db.shoppingCarts.put({
      id: cartIdFor(DEFAULT_LOCATION_ID, zed.id),
      lastPurchasedAt: new Date('2026-12-02'),
    })
    await db.shoppingCarts.put({
      id: cartIdFor(DEFAULT_LOCATION_ID, bee.id),
      lastPurchasedAt: new Date('2026-12-01'),
    })
    renderAt([`/shopping/${zed.id}`])

    await user.click(
      await screen.findByRole('button', { name: 'Zed' }, APP_LOAD_WAIT),
    )

    // Most recent first (the cart's Back fallback), not the name order
    expect(optionNames()).toEqual(['Zed', 'Bee', 'No vendor', 'Ace'])
  })

  it('user switches carts, and Back still opens the Shopping list with its sort', async () => {
    const user = userEvent.setup()
    saveNavigationHistory(
      entriesFromUrls(['/shopping?sort=alpha&dir=desc', `/shopping/${zed.id}`]),
    )
    const router = renderAt([`/shopping/${zed.id}`])

    await user.click(
      await screen.findByRole('button', { name: 'Zed' }, APP_LOAD_WAIT),
    )
    await user.click(screen.getByRole('option', { name: 'No vendor' }))
    await screen.findByRole('button', { name: 'No vendor' })
    expect(router.state.location.pathname).toBe('/shopping/no-vendor')

    await user.click(screen.getByRole('button', { name: 'No vendor' }))
    await user.click(screen.getByRole('option', { name: 'Bee' }))
    await screen.findByRole('button', { name: 'Bee' })

    // Two switches, one Back: the list, with the sort it had
    await user.click(screen.getByRole('button', { name: 'Go back' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/shopping'),
    )
    expect(router.state.location.searchStr).toBe('?sort=alpha&dir=desc')
  })

  it('a switch replaces the cart entry in the browser history', async () => {
    const user = userEvent.setup()
    const router = renderAt([
      '/shopping?sort=alpha&dir=desc',
      `/shopping/${zed.id}`,
    ])

    await user.click(
      await screen.findByRole('button', { name: 'Zed' }, APP_LOAD_WAIT),
    )
    await user.click(screen.getByRole('option', { name: 'Bee' }))
    await screen.findByRole('button', { name: 'Bee' })

    router.history.back()
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/shopping'),
    )
  })
})
