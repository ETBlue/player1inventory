import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import { createItem, createLocation, createShelf } from '@/db/operations'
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

const stockItem = (name: string, locationId: string) =>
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
    },
    locationId,
  )

describe('ShelfGroupView location partition', APP_TEST_TIMEOUT, () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.shelves.clear()
    await db.recipes.clear()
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

  const renderShelfGroupView = () => {
    const history = createMemoryHistory({ initialEntries: ['/?groupBy=shelf'] })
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

  it('user sees shelves with nothing stocked here below a divider, still ordered by `order`', async () => {
    // Given four selection shelves — Alpha/Charlie hold an item stocked in the
    // active (default) location, Bravo/Delta hold one stocked ONLY in another
    // location (Cabin). The second pair is the load-bearing fixture: without
    // it a location-blind implementation would pass this test. Selection
    // shelves are deliberate — their `getItemCount` reports the raw itemIds
    // length, so partitioning on that instead of the location-scoped item list
    // would put Bravo/Delta on the wrong side.
    const cabin = await createLocation('Cabin')
    const milk = await stockItem('Milk', DEFAULT_LOCATION_ID)
    const eggs = await stockItem('Eggs', DEFAULT_LOCATION_ID)
    // Nuts is on no shelf, so the "Unsorted" bucket is non-empty here.
    await stockItem('Nuts', DEFAULT_LOCATION_ID)
    const firewood = await stockItem('Firewood', cabin.id)

    // Created in reverse `order` so only the sort can produce Alpha < Charlie
    // and Bravo < Delta in the rendered output.
    await createShelf({
      name: 'Delta',
      type: 'selection',
      order: 3,
      itemIds: [firewood.id],
    })
    await createShelf({
      name: 'Charlie',
      type: 'selection',
      order: 2,
      itemIds: [eggs.id],
    })
    await createShelf({
      name: 'Bravo',
      type: 'selection',
      order: 1,
      itemIds: [firewood.id],
    })
    await createShelf({
      name: 'Alpha',
      type: 'selection',
      order: 0,
      itemIds: [milk.id],
    })

    renderShelfGroupView()
    await screen.findByRole('button', { name: 'Alpha' }, APP_LOAD_WAIT)

    // Then the stocked-here shelves and the non-empty Unsorted bucket sit
    // above the divider...
    expect(
      isBefore(screen.getByRole('button', { name: 'Alpha' }), divider()),
    ).toBe(true)
    expect(
      isBefore(screen.getByRole('button', { name: 'Charlie' }), divider()),
    ).toBe(true)
    expect(
      isBefore(screen.getByRole('button', { name: 'Unsorted' }), divider()),
    ).toBe(true)

    // ...and the shelves whose only item lives in Cabin sit below it
    expect(
      isBefore(divider(), screen.getByRole('button', { name: 'Bravo' })),
    ).toBe(true)
    expect(
      isBefore(divider(), screen.getByRole('button', { name: 'Delta' })),
    ).toBe(true)

    // And the divider counts exactly the below-the-line groups
    expect(divider()).toHaveTextContent('2 not stocked at this location')

    // And the `order` sort still holds within each section
    expect(cardsInDomOrder()).toEqual([
      'Alpha',
      'Charlie',
      'Unsorted',
      'Bravo',
      'Delta',
    ])
  })

  it('user sees no divider when every shelf and the Unsorted bucket are stocked here', async () => {
    // Given two shelves holding items stocked in the active location, plus a
    // shelf-less item so the Unsorted bucket is non-empty too
    const milk = await stockItem('Milk', DEFAULT_LOCATION_ID)
    const eggs = await stockItem('Eggs', DEFAULT_LOCATION_ID)
    await stockItem('Nuts', DEFAULT_LOCATION_ID)
    await createShelf({
      name: 'Alpha',
      type: 'selection',
      order: 0,
      itemIds: [milk.id],
    })
    await createShelf({
      name: 'Charlie',
      type: 'selection',
      order: 1,
      itemIds: [eggs.id],
    })

    renderShelfGroupView()
    await screen.findByRole('button', { name: 'Alpha' }, APP_LOAD_WAIT)

    // Then nothing sinks and no divider is rendered
    expect(
      screen.queryByText(/not stocked at this location/i),
    ).not.toBeInTheDocument()
  })

  it("a selection shelf's item count only counts items stocked in the active location", async () => {
    // Regression: `getItemCount` returned a selection shelf's raw `itemIds`
    // length, which is location-blind. A shelf holding one item stocked here
    // and one stocked only in Cabin therefore advertised "2" while sitting
    // among the location-scoped counts — and a shelf holding nothing here
    // could sit below the "not stocked here" divider still showing a non-zero
    // count, the feature contradicting itself on screen.
    const cabin = await createLocation('Cabin')
    const milk = await stockItem('Milk', DEFAULT_LOCATION_ID)
    const firewood = await stockItem('Firewood', cabin.id)
    const kindling = await stockItem('Kindling', cabin.id)

    await createShelf({
      name: 'Pantry',
      type: 'selection',
      order: 0,
      itemIds: [milk.id, firewood.id],
    })
    await createShelf({
      name: 'Woodpile',
      type: 'selection',
      order: 1,
      itemIds: [firewood.id, kindling.id],
    })

    renderShelfGroupView()
    await screen.findByRole('button', { name: 'Pantry' }, APP_LOAD_WAIT)

    // Then the mixed shelf counts only the item stocked here...
    expect(screen.getByRole('button', { name: 'Pantry' })).toHaveTextContent(
      '1 / 1 active',
    )

    // ...and the shelf with nothing here reads zero, matching its position
    // below the divider rather than contradicting it
    expect(screen.getByRole('button', { name: 'Woodpile' })).toHaveTextContent(
      '0 / 0 active',
    )
    expect(
      isBefore(divider(), screen.getByRole('button', { name: 'Woodpile' })),
    ).toBe(true)
  })

  it('user still sees the Unsorted card when it holds nothing here — it sinks rather than hides', async () => {
    // Given every item stocked here belongs to a shelf, so Unsorted is empty
    // in the active location. It is unconditional (ruling R2) and must remain
    // visible, below the divider.
    const milk = await stockItem('Milk', DEFAULT_LOCATION_ID)
    await createShelf({
      name: 'Alpha',
      type: 'selection',
      order: 0,
      itemIds: [milk.id],
    })

    renderShelfGroupView()
    await screen.findByRole('button', { name: 'Alpha' }, APP_LOAD_WAIT)

    const unsorted = screen.getByRole('button', { name: 'Unsorted' })
    expect(isBefore(divider(), unsorted)).toBe(true)
    expect(divider()).toHaveTextContent('1 not stocked at this location')
  })

  it('user sees an item turned off here add its stock but not its target to a shelf card', async () => {
    // Given two items stocked here: Milk is active (target 2, refill 1), and
    // Oil is turned off here but keeps its target of 5 and refill of 2
    const milk = await createItem(
      {
        name: 'Milk',
        tagIds: [],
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
    await createShelf({
      name: 'Kitchen',
      type: 'selection',
      order: 0,
      itemIds: [milk.id, oil.id],
    })

    renderShelfGroupView()

    // Then the card counts Oil's stock, but not its target: 1 + 1 packed,
    // and only Milk's target of 2. With Oil's target the card would read
    // "2 / 7 pack".
    const card = await screen.findByRole(
      'button',
      { name: 'Kitchen' },
      APP_LOAD_WAIT,
    )
    expect(card).toHaveTextContent('2 / 2 pack')
    expect(card).toHaveTextContent('1 / 2 active')
  })
})
