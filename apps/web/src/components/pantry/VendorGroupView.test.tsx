import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import { createItem, createLocation, createVendor } from '@/db/operations'
import { activeLocationStorageKey } from '@/hooks/useActiveLocation'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// Every group card is an explicit role="button" named by its title through
// `aria-labelledby` (GroupCard). Toolbar controls are native <button>/<a>, which
// carry no role attribute, so this selector matches group cards only.
const cardsInDomOrder = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>('[role="button"][aria-labelledby]'),
  ).map(
    (el) =>
      document.getElementById(el.getAttribute('aria-labelledby') ?? '')
        ?.textContent ?? '',
  )

const divider = () => screen.getByText(/not stocked at this location/i)

const isBefore = (a: Element, b: Element) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

const stockItem = (name: string, vendorIds: string[], locationId: string) =>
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

describe('VendorGroupView location partition', APP_TEST_TIMEOUT, () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.vendors.clear()
    await db.shoppingCarts.clear()
    await db.cartItems.clear()
    await db.locations.clear()
    // Re-seed the row Dexie's `populate` hook creates on a real first open.
    // The active location is now validated against the loaded list (no id is
    // special-cased as always-valid any more), so with the default row missing
    // the provider corrects the active id to the only location present — this
    // test's OTHER location — which inverts the partition asserted below.
    await ensureDefaultLocationRow()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.inventoryLogs.clear()
    sessionStorage.clear()
    localStorage.clear()
    localStorage.removeItem(activeLocationStorageKey('local'))

    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  const renderVendorGroupView = () => {
    const history = createMemoryHistory({
      initialEntries: ['/?groupBy=vendor'],
    })
    const router = createRouter({
      routeTree,
      history,
      context: { queryClient },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('user sees vendors with nothing stocked here below a divider', async () => {
    // Given four vendors — two whose only item is stocked in the active
    // (default) location, and two whose only item is stocked ONLY in another
    // location (Cabin). The second pair is the load-bearing fixture: without
    // it a location-blind implementation would pass this test.
    const cabin = await createLocation('Cabin')
    const alpine = await createVendor('Alpine Mart')
    const costco = await createVendor('Costco')
    const bodega = await createVendor('Bodega')
    const depot = await createVendor('Depot')

    await stockItem('Trail Mix', [alpine.id], DEFAULT_LOCATION_ID)
    await stockItem('Bread', [bodega.id], DEFAULT_LOCATION_ID)
    await stockItem('Firewood', [costco.id], cabin.id)
    await stockItem('Nails', [depot.id], cabin.id)

    // When the vendor group view renders
    renderVendorGroupView()
    await screen.findByRole('button', { name: 'Alpine Mart' }, APP_LOAD_WAIT)

    // Then the two stocked-here vendors sit above the divider...
    expect(
      isBefore(screen.getByRole('button', { name: 'Alpine Mart' }), divider()),
    ).toBe(true)
    expect(
      isBefore(screen.getByRole('button', { name: 'Bodega' }), divider()),
    ).toBe(true)

    // ...and the two stocked-only-elsewhere vendors sit below it
    expect(
      isBefore(divider(), screen.getByRole('button', { name: 'Costco' })),
    ).toBe(true)
    expect(
      isBefore(divider(), screen.getByRole('button', { name: 'Depot' })),
    ).toBe(true)

    // And the divider counts exactly the below-the-line groups
    expect(divider()).toHaveTextContent('2 not stocked at this location')

    // And the view's incidental vendor order is preserved within each section
    // (filtering groups, it never re-sorts — see ruling R3)
    const dbOrder = (await db.vendors.toArray()).map((v) => v.name)
    const rendered = cardsInDomOrder()
    expect(
      rendered.filter((n) => n === 'Alpine Mart' || n === 'Bodega'),
    ).toEqual(dbOrder.filter((n) => n === 'Alpine Mart' || n === 'Bodega'))
    expect(rendered.filter((n) => n === 'Costco' || n === 'Depot')).toEqual(
      dbOrder.filter((n) => n === 'Costco' || n === 'Depot'),
    )
  })

  it('user sees no divider when every vendor is stocked here', async () => {
    // Given two vendors, both with an item stocked in the active location
    const alpine = await createVendor('Alpine Mart')
    const bodega = await createVendor('Bodega')
    await stockItem('Trail Mix', [alpine.id], DEFAULT_LOCATION_ID)
    await stockItem('Bread', [bodega.id], DEFAULT_LOCATION_ID)

    renderVendorGroupView()
    await screen.findByRole('button', { name: 'Alpine Mart' }, APP_LOAD_WAIT)

    // Then nothing sinks and no divider is rendered
    expect(
      screen.queryByText(/not stocked at this location/i),
    ).not.toBeInTheDocument()
  })

  it('user sees the no-vendor card below the divider when its items are stocked only elsewhere', async () => {
    // Given an unfiled item that exists but is stocked only in Cabin, plus a
    // vendor stocked here so the list has a populated top section
    const cabin = await createLocation('Cabin')
    const alpine = await createVendor('Alpine Mart')
    await stockItem('Trail Mix', [alpine.id], DEFAULT_LOCATION_ID)
    await stockItem('Firewood', [], cabin.id)

    renderVendorGroupView()
    await screen.findByRole('button', { name: 'Alpine Mart' }, APP_LOAD_WAIT)

    // Then the no-vendor bucket is not hidden — it sinks below the divider
    const noVendor = await screen.findByRole('button', { name: 'No vendor' })
    expect(isBefore(divider(), noVendor)).toBe(true)
    expect(divider()).toHaveTextContent('1 not stocked at this location')
  })

  it('user sees no no-vendor card when nothing is unfiled anywhere', async () => {
    // Given every item — here and elsewhere — is assigned to a vendor
    const cabin = await createLocation('Cabin')
    const alpine = await createVendor('Alpine Mart')
    const costco = await createVendor('Costco')
    await stockItem('Trail Mix', [alpine.id], DEFAULT_LOCATION_ID)
    await stockItem('Firewood', [costco.id], cabin.id)

    renderVendorGroupView()
    await screen.findByRole('button', { name: 'Alpine Mart' }, APP_LOAD_WAIT)

    // Then the bucket is genuinely empty and stays hidden
    expect(
      screen.queryByRole('button', { name: 'No vendor' }),
    ).not.toBeInTheDocument()
    // ...and only Costco sinks
    expect(divider()).toHaveTextContent('1 not stocked at this location')
  })

  it('user sees an item turned off here add its stock but not its target to a vendor card', async () => {
    const alpine = await createVendor('Alpine Mart')
    // Given two items stocked here: Milk is active (target 2, refill 1), and
    // Oil is turned off here but keeps its target of 5 and refill of 2
    const milk = await createItem(
      {
        name: 'Milk',
        tagIds: [],
        vendorIds: [alpine.id],
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 1,
        unpackedQuantity: 0,
        consumeAmount: 1,
      },
      DEFAULT_LOCATION_ID,
    )
    const oil = await createItem(
      {
        name: 'Oil',
        tagIds: [],
        vendorIds: [alpine.id],
        targetUnit: 'package',
        targetQuantity: 5,
        refillThreshold: 2,
        packedQuantity: 1,
        unpackedQuantity: 0,
        consumeAmount: 1,
        isActive: false,
      },
      DEFAULT_LOCATION_ID,
    )
    void milk
    void oil

    renderVendorGroupView()

    // Then the card counts Oil's stock, but not its target: 1 + 1 packed,
    // and only Milk's target of 2. With Oil's target the card would read
    // "2 / 7 pack".
    const card = await screen.findByRole(
      'button',
      { name: 'Alpine Mart' },
      APP_LOAD_WAIT,
    )
    expect(card).toHaveTextContent('2 / 2 pack')
    expect(card).toHaveTextContent('1 / 2 active')
  })
})
