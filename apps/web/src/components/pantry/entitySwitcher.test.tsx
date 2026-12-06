import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import {
  createItem,
  createLocation,
  createRecipe,
  createShelf,
  createVendor,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// The entity switcher in the title of the Pantry shelf, vendor and recipe
// views (design docs/global/navigation/2026-12-05-entity-switcher-design.md,
// plan task E.4). The lists must copy the Pantry group lists: the rows
// stocked at the ACTIVE location first, each half in the list's own order.
// Every fixture has a row stocked only at ANOTHER location and a list order
// that is not the name order, so a name sort or a location-blind list fails.

const stockItem = (
  name: string,
  locationId: string,
  extra: { vendorIds?: string[] } = {},
) =>
  createItem(
    {
      name,
      tagIds: [],
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
      ...extra,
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

describe('Pantry view entity switcher', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.shelves.clear(),
      db.recipes.clear(),
      db.vendors.clear(),
      db.locations.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
      db.inventoryLogs.clear(),
    ])
    await ensureDefaultLocationRow()
    sessionStorage.clear()
    localStorage.clear()
  })

  async function seedShelves() {
    const cabin = await createLocation('Cabin')
    const milk = await stockItem('Milk', DEFAULT_LOCATION_ID)
    const eggs = await stockItem('Eggs', DEFAULT_LOCATION_ID)
    // On no shelf and stocked here: "Unsorted" stays above the divider
    await stockItem('Nuts', DEFAULT_LOCATION_ID)
    const firewood = await stockItem('Firewood', cabin.id)
    // `order` is not the name order, and Alpha is stocked only at the Cabin
    const zeta = await createShelf({
      name: 'Zeta',
      type: 'selection',
      order: 0,
      itemIds: [milk.id],
    })
    const alpha = await createShelf({
      name: 'Alpha',
      type: 'selection',
      order: 1,
      itemIds: [firewood.id],
    })
    const mid = await createShelf({
      name: 'Mid',
      type: 'selection',
      order: 2,
      itemIds: [eggs.id],
    })
    return { zeta, alpha, mid }
  }

  it('user sees the other shelves in the Pantry shelf list order, the current one marked', async () => {
    const user = userEvent.setup()
    const { zeta } = await seedShelves()
    renderAt(['/?groupBy=shelf', `/?groupBy=shelf&id=${zeta.id}`])

    const trigger = await screen.findByRole(
      'button',
      { name: 'Zeta' },
      APP_LOAD_WAIT,
    )
    // The title is still the one page h1, named by the shelf
    expect(screen.getByRole('heading', { level: 1, name: 'Zeta' })).toBe(
      trigger.closest('h1'),
    )
    await user.click(trigger)

    // Stocked here by `order` (Zeta, Mid), then Unsorted (stocked here),
    // then Alpha (only at the Cabin). Not by name, and not location-blind.
    expect(optionNames()).toEqual(['Zeta', 'Mid', 'Unsorted', 'Alpha'])
    expect(
      screen
        .getByRole('option', { name: /Zeta/ })
        .querySelector('[data-current="true"]'),
    ).not.toBeNull()
  })

  it('user switches to another shelf and Back history still holds the list, not the first shelf', async () => {
    const user = userEvent.setup()
    const { zeta, mid } = await seedShelves()
    const router = renderAt([
      '/?groupBy=shelf',
      `/?groupBy=shelf&id=${zeta.id}`,
    ])

    await user.click(
      await screen.findByRole('button', { name: 'Zeta' }, APP_LOAD_WAIT),
    )
    await user.click(screen.getByRole('option', { name: 'Mid' }))

    await screen.findByRole('button', { name: 'Mid' })
    expect(router.state.location.search).toEqual({
      groupBy: 'shelf',
      id: mid.id,
    })

    // The switch REPLACED the entry: one step back is the list, not Zeta
    router.history.back()
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ groupBy: 'shelf' }),
    )
  })

  it('user who switches shelves loses the search text', async () => {
    const user = userEvent.setup()
    const { zeta } = await seedShelves()
    const router = renderAt([
      '/?groupBy=shelf',
      `/?groupBy=shelf&id=${zeta.id}&q=mi`,
    ])

    await screen.findByRole('button', { name: 'Zeta' }, APP_LOAD_WAIT)
    await user.click(screen.getByRole('button', { name: 'Zeta' }))
    await user.click(screen.getByRole('option', { name: 'Mid' }))

    await screen.findByRole('button', { name: 'Mid' })
    expect(router.state.location.search).not.toHaveProperty('q')
  })

  it('the view starts clean after a switch: Select mode does not carry over', async () => {
    const user = userEvent.setup()
    const { zeta, mid } = await seedShelves()
    const router = renderAt([
      '/?groupBy=shelf',
      `/?groupBy=shelf&id=${zeta.id}`,
    ])
    await screen.findByRole('button', { name: 'Zeta' }, APP_LOAD_WAIT)

    // Start Select mode, then move to another shelf by URL replace, the same
    // navigation the switcher makes
    await user.click(screen.getByRole('button', { name: 'Select' }))
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    await router.navigate({
      to: '/',
      search: { groupBy: 'shelf', id: mid.id },
      replace: true,
    })

    await screen.findByRole('button', { name: 'Mid' })
    expect(
      screen.queryByRole('button', { name: 'Cancel' }),
    ).not.toBeInTheDocument()
  })

  it('user sees the vendors in the Pantry vendor list order, names as stored', async () => {
    const user = userEvent.setup()
    const cabin = await createLocation('Cabin')
    const zest = await createVendor('zest Market')
    const acme = await createVendor('Acme')
    const iherb = await createVendor('iHerb')
    await stockItem('Milk', DEFAULT_LOCATION_ID, { vendorIds: [zest.id] })
    // Acme sells only what is stocked at the Cabin
    await stockItem('Wood', cabin.id, { vendorIds: [acme.id] })
    await stockItem('Tea', DEFAULT_LOCATION_ID, { vendorIds: [iherb.id] })
    await stockItem('Salt', DEFAULT_LOCATION_ID)

    renderAt(['/?groupBy=vendor', `/?groupBy=vendor&id=${iherb.id}`])
    const trigger = await screen.findByRole(
      'button',
      { name: 'iHerb' },
      APP_LOAD_WAIT,
    )
    expect(within(trigger).getByText('iHerb')).toHaveClass('normal-case')
    await user.click(trigger)

    // The stocked vendors in the order `useVendors` gives (Dexie's key
    // order), then "No vendor", then Acme (only at the Cabin)
    const stockedHere = (await db.vendors.toArray())
      .filter((v) => v.id !== acme.id)
      .map((v) => v.name)
    expect(optionNames()).toEqual([...stockedHere, 'No vendor', 'Acme'])
  })

  it('user sees "Not added to recipe" in the recipe switcher where the list shows it', async () => {
    const user = userEvent.setup()
    const milk = await stockItem('Milk', DEFAULT_LOCATION_ID)
    await stockItem('Salt', DEFAULT_LOCATION_ID)
    const pancakes = await createRecipe({
      name: 'Pancakes',
      items: [{ itemId: milk.id, defaultAmount: 1 }],
    })

    renderAt(['/?groupBy=recipe', `/?groupBy=recipe&id=${pancakes.id}`])
    await user.click(
      await screen.findByRole('button', { name: 'Pancakes' }, APP_LOAD_WAIT),
    )

    expect(optionNames()).toEqual(['Pancakes', 'Not added to recipe'])
  })
})
