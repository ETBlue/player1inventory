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
  createVendor,
  setLocationNote,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// Notes on the Shopping list and the cart page (notes design 10.3, L2, L3;
// plan task 7.3). Local mode, real Dexie. Each fixture has a note with the
// same target at ANOTHER location (Cabin) (T17).

const HOME = DEFAULT_LOCATION_ID

function renderAt(path: string) {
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

function stockItem(name: string, vendorIds: string[] = []) {
  return createItem(
    {
      name,
      tagIds: [],
      vendorIds,
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    },
    HOME,
  )
}

describe('Shopping notes', APP_TEST_TIMEOUT, () => {
  let cabinId: string

  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.vendors.clear(),
      db.locations.clear(),
      db.locationNotes.clear(),
      db.shoppingCarts.clear(),
      db.cartItems.clear(),
    ])
    await ensureDefaultLocationRow()
    sessionStorage.clear()
    localStorage.clear()
    localStorage.setItem('e2e-skip-onboarding', 'true')
    cabinId = (await createLocation('Cabin')).id
  })

  it('user can write a note on the cart page, stored as the location x vendor note', async () => {
    const costco = await createVendor('Costco')
    await stockItem('Milk', [costco.id])
    renderAt(`/shopping/${costco.id}`)

    const user = userEvent.setup()
    await user.click(
      await screen.findByRole(
        'button',
        { name: 'Notes, empty' },
        APP_LOAD_WAIT,
      ),
    )
    const panel = screen.getByRole('region', { name: 'Notes' })
    // The location note first, then the cart note
    const cartCard = within(panel)
      .getByRole('heading', { name: 'Note for Costco at My Home' })
      .closest('article')
    if (!cartCard) throw new Error('no cart note card')
    await user.click(
      within(cartCard as HTMLElement).getByRole('button', {
        name: 'Add a note',
      }),
    )
    await user.type(screen.getByLabelText('Add a note'), 'Big bags')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(async () =>
      expect(await db.locationNotes.toArray()).toMatchObject([
        {
          locationId: HOME,
          targetKey: `vendor:${costco.id}`,
          text: 'Big bags',
        },
      ]),
    )
  })

  it('user sees the No vendor note on the No vendor cart page, the same note as the Pantry "No vendor" view', async () => {
    await stockItem('Rice')
    await setLocationNote(
      HOME,
      { kind: 'vendor', id: null },
      'No vendor here',
      null,
    )
    await setLocationNote(
      cabinId,
      { kind: 'vendor', id: null },
      'No vendor at cabin',
      null,
    )
    renderAt('/shopping/no-vendor')

    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /^Notes/ }, APP_LOAD_WAIT),
    )
    const panel = screen.getByRole('region', { name: 'Notes' })
    expect(within(panel).getByText('No vendor here')).toBeInTheDocument()
    expect(within(panel).queryByText('No vendor at cabin')).toBeNull()
  })

  it('user sees a note mark only on the cart cards with a note at this location', async () => {
    const costco = await createVendor('Costco')
    const aldi = await createVendor('Aldi')
    await stockItem('Milk', [costco.id])
    await stockItem('Bread', [aldi.id])
    await setLocationNote(
      HOME,
      { kind: 'vendor', id: costco.id },
      'Costco here',
      null,
    )
    await setLocationNote(
      cabinId,
      { kind: 'vendor', id: aldi.id },
      'Aldi at cabin',
      null,
    )
    renderAt('/shopping')

    await screen.findByRole('button', { name: /^Aldi/ }, APP_LOAD_WAIT)
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /^Costco.*Has a note/ }),
      ).toBeInTheDocument(),
    )
    expect(
      screen.getByRole('button', { name: /^Aldi/ }),
    ).not.toHaveAccessibleName(/Has a note/)
  })
})
