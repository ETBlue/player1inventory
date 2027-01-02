import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import {
  createItem,
  createLocation,
  getItemStocks,
  setLocationNote,
  upsertItemStock,
} from '@/db/operations'
import { activeLocationStorageKey } from '@/hooks/useActiveLocation'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// The total view of the Pantry (sub-locations plan PR W2, tasks W2.1, W2.2,
// W2.3 and W2.6), through the whole app and the real Dexie database, in
// LOCAL mode. The fixture of the plan: My Home › Go bag, and a second top
// location, Car, with its own stock of the same item. A total that read
// every location would show Car's 5 too.

const renderApp = (path: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const water = {
  name: 'Water',
  tagIds: [],
  targetUnit: 'package' as const,
  packageUnit: 'bottle',
  consumeAmount: 1,
  unpackedQuantity: 0,
}

// Water: My Home 1 of 2, Go bag 3 of 2, Car 5 of 2. Torch: Go bag only.
async function seedTree() {
  const bag = await createLocation('Go bag', { parentId: DEFAULT_LOCATION_ID })
  const car = await createLocation('Car')
  const item = await createItem(
    { ...water, packedQuantity: 1, targetQuantity: 2, refillThreshold: 1 },
    DEFAULT_LOCATION_ID,
  )
  await upsertItemStock(item.id, bag.id, {
    isActive: true,
    packedQuantity: 3,
    unpackedQuantity: 0,
    targetQuantity: 2,
    refillThreshold: 1,
  })
  await upsertItemStock(item.id, car.id, {
    isActive: true,
    packedQuantity: 5,
    unpackedQuantity: 0,
    targetQuantity: 2,
    refillThreshold: 1,
  })
  await createItem(
    {
      name: 'Torch',
      tagIds: [],
      targetUnit: 'package',
      packageUnit: 'piece',
      consumeAmount: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      targetQuantity: 1,
      refillThreshold: 0,
    },
    bag.id,
  )
  return { bag, car, waterId: item.id }
}

// A card's link, read by its accessible name (the name, then the quantity
// text). Scoped to the card: the dialog shows the same numbers.
const card = (name: string, quantity: RegExp) =>
  screen.findByRole(
    'link',
    { name: new RegExp(`^${name} ${quantity.source}`) },
    APP_LOAD_WAIT,
  )

const main = () => within(screen.getByRole('main'))

describe('Pantry total view, local', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.locations.clear()
    await ensureDefaultLocationRow()
    await db.inventoryLogs.clear()
    await db.locationNotes.clear()
    sessionStorage.clear()
    localStorage.clear()
    localStorage.setItem('pantryViewPreference', 'list')
  })

  it('user sees one line per item with the total of the location and its sub-locations', async () => {
    // Given the tree, with Water in My Home, Go bag and Car
    await seedTree()

    // When the user opens the Pantry of My Home
    renderApp('/')

    // Then Water shows 1 + 3 of 2 + 2, never Car's 5, and names its places
    expect(await card('Water', /4 \/ 4 bottle/)).toBeInTheDocument()
    expect(await main().findByText('In My Home, Go bag')).toBeInTheDocument()
    // And Torch, stocked only in Go bag, has a line too
    expect(await card('Torch', /1 \/ 1 piece/)).toBeInTheDocument()
    expect(main().getByText('In Go bag')).toBeInTheDocument()
  })

  it('user can turn "Include sub-locations" off and sees the own stock only', async () => {
    // Given the tree, on the total view
    await seedTree()
    const user = userEvent.setup()
    renderApp('/')
    expect(await card('Torch', /1 \/ 1 piece/)).toBeInTheDocument()

    // When the user presses the "Include sub-locations" toggle button
    const toggle = main().getByRole('button', { name: 'Include sub-locations' })
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'false')

    // Then Water shows My Home's own 1 of 2, and Torch is gone
    expect(await card('Water', /1 \/ 2 bottle/)).toBeInTheDocument()
    await waitFor(() =>
      expect(
        main().queryByRole('link', { name: /^Torch/ }),
      ).not.toBeInTheDocument(),
    )
    // And the choice is kept on the device
    expect(localStorage.getItem('sub-location-view')).toContain(
      '"includeSubLocations":false',
    )
  })

  it('user sees no Include sub-locations button on a location with no sub-locations', async () => {
    // Given the tree, and Car (no sub-locations) is the active location
    const { car } = await seedTree()
    localStorage.setItem(activeLocationStorageKey('local'), car.id)
    renderApp('/')

    // When the Pantry of Car shows Water (present first)
    expect(await card('Water', /5 \/ 2 bottle/)).toBeInTheDocument()

    // Then there is no Include sub-locations button
    expect(
      main().queryByRole('button', { name: 'Include sub-locations' }),
    ).not.toBeInTheDocument()
  })

  it('user can change the stock of one place from the total view', async () => {
    // Given the tree, on the total view
    const { bag, waterId } = await seedTree()
    const user = userEvent.setup()
    renderApp('/')
    expect(await card('Water', /4 \/ 4 bottle/)).toBeInTheDocument()

    // When the user opens Water's quick edit, picks Go bag and adds one
    await user.click(
      main().getByRole('button', { name: 'Update quantity of Water' }),
    )
    const dialog = await screen.findByRole('dialog')
    // My Home's own row is first and picked
    const home = within(dialog).getByRole('button', { name: /^My Home/ })
    expect(home).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(dialog).getByRole('button', { name: /^Go bag/ }))
    expect(
      within(dialog).getByRole('heading', { name: /^At Go bag/ }),
    ).toBeInTheDocument()
    await user.click(
      within(dialog).getByRole('button', { name: 'Increase packed' }),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Update' }))

    // Then only Go bag's row changed
    await waitFor(async () => {
      const rows = new Map(
        (await getItemStocks(waterId)).map((r) => [r.locationId, r]),
      )
      expect(rows.get(bag.id)?.packedQuantity).toBe(4)
      expect(rows.get(DEFAULT_LOCATION_ID)?.packedQuantity).toBe(1)
    })
    // And the line shows the new total
    expect(await card('Water', /5 \/ 4 bottle/)).toBeInTheDocument()
  })

  it('user sees only the notes of the location itself on the total view', async () => {
    // Given a note on My Home and a note on Go bag
    const { bag } = await seedTree()
    await setLocationNote(
      DEFAULT_LOCATION_ID,
      { kind: 'location' },
      'Check the fridge',
      null,
    )
    await setLocationNote(bag.id, { kind: 'location' }, 'Bag note', null)
    const user = userEvent.setup()
    renderApp('/')
    expect(await card('Torch', /1 \/ 1 piece/)).toBeInTheDocument()

    // When the user opens the notes of My Home's total view
    await user.click(main().getByRole('button', { name: /^Notes/ }))
    const panel = await screen.findByRole('region', { name: 'Notes' })

    // Then My Home's note shows (present first), and Go bag's does not
    expect(
      await within(panel).findByText('Check the fridge'),
    ).toBeInTheDocument()
    expect(within(panel).queryByText('Bag note')).not.toBeInTheDocument()
  })
})
