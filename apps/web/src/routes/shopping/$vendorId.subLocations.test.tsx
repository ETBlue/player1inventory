import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { addToCart } from '@/db/operations'
import { activeLocationStorageKey } from '@/hooks/useActiveLocation'
import { SUB_LOCATION_VIEW_KEY } from '@/lib/subLocationView'
import { routeTree } from '@/routeTree.gen'
import { cartIdFor, type ItemStock } from '@/types'

// The cart page on the total view (sub-locations plan PR W2b, design 4.4,
// Q52, Q54, Q55). Local mode, with `useCheckout` replaced, so the test reads
// what the page sends. The fixture (plan, *Fixtures*): House › Go bag, and
// Car, another top location, with its own stock of the same item.
const mockCheckoutAsync = vi.fn()

vi.mock('@/hooks/useShoppingCart', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@/hooks/useShoppingCart')>()
  return {
    ...original,
    useCheckout: () => ({
      mutate: vi.fn(),
      mutateAsync: mockCheckoutAsync,
      isPending: false,
    }),
  }
})

const NOW = new Date('2026-12-28T00:00:00.000Z')
const CART = cartIdFor('house', null)

function location(id: string, name: string, order: number, parentId?: string) {
  return {
    id,
    name,
    order,
    isDefault: false,
    ...(parentId ? { parentId } : {}),
    createdAt: NOW,
    updatedAt: NOW,
  }
}

function item(id: string, name: string) {
  return {
    id,
    name,
    tagIds: [],
    vendorIds: [],
    targetUnit: 'package' as const,
    packageUnit: 'bottle',
    consumeAmount: 1,
    createdAt: NOW,
    updatedAt: NOW,
  }
}

function stock(
  itemId: string,
  locationId: string,
  fields: Partial<ItemStock> = {},
): ItemStock {
  return {
    id: `${itemId}@${locationId}`,
    itemId,
    locationId,
    isActive: true,
    packedQuantity: 1,
    unpackedQuantity: 0,
    targetQuantity: 0,
    refillThreshold: 0,
    createdAt: NOW,
    updatedAt: NOW,
    ...fields,
  }
}

describe('Vendor cart page on the total view', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem(activeLocationStorageKey('local'), 'house')
    await db.locations.bulkPut([
      location('house', 'House', 1),
      location('bag', 'Go bag', 2, 'house'),
      location('car', 'Car', 3),
    ])
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    mockCheckoutAsync.mockResolvedValue(undefined)
  })

  afterEach(() => {
    mockCheckoutAsync.mockReset()
  })

  function renderCart() {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/shopping/no-vendor'] }),
      context: { queryClient },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  async function openCheckout() {
    await userEvent.click(await screen.findByRole('button', { name: 'Done' }))
    return screen.findByRole('alertdialog')
  }

  const sentRows = () => mockCheckoutAsync.mock.calls[0]?.[0]?.items

  it('user sees an item stocked only in a sub-location, with its place, and never another tree', async () => {
    // Given Batteries only in Go bag, and Rope only in Car
    await db.items.bulkAdd([
      item('batteries', 'Batteries'),
      item('rope', 'Rope'),
    ])
    await db.itemStocks.bulkAdd([
      stock('batteries', 'bag', { targetQuantity: 4 }),
      stock('rope', 'car', { targetQuantity: 2 }),
    ])

    // When the user opens House's cart
    renderCart()

    // Then Batteries is in the list, naming Go bag
    expect(await screen.findByText('Batteries')).toBeInTheDocument()
    expect(screen.getByText('In Go bag')).toBeInTheDocument()
    // And Rope, stocked in another tree, is not
    expect(screen.queryByText('Rope')).not.toBeInTheDocument()
    // And the cart's header offers the sub-locations choice
    expect(
      screen.getByRole('button', { name: 'Sub-locations' }),
    ).toBeInTheDocument()
  })

  it('user sees only the location itself with "{name} only"', async () => {
    // Given Batteries only in Go bag, Water at House, and "House only"
    await db.items.bulkAdd([
      item('batteries', 'Batteries'),
      item('water', 'Water'),
    ])
    await db.itemStocks.bulkAdd([
      stock('batteries', 'bag', { targetQuantity: 4 }),
      stock('water', 'house', { targetQuantity: 2 }),
    ])
    localStorage.setItem(
      SUB_LOCATION_VIEW_KEY,
      JSON.stringify({ house: { includeSubLocations: false } }),
    )

    renderCart()

    // Then Water shows (assert something PRESENT first), Batteries does not
    expect(await screen.findByText('Water')).toBeInTheDocument()
    expect(screen.queryByText('Batteries')).not.toBeInTheDocument()
  })

  it("user's checkout puts new stock in the location itself, never in a sub-location", async () => {
    // Given Water at House (no target) and in Go bag (target 4), in the cart
    await db.items.add(item('water', 'Water'))
    await db.itemStocks.bulkAdd([
      stock('water', 'house'),
      stock('water', 'bag', { targetQuantity: 4 }),
      stock('water', 'car', { targetQuantity: 9 }),
    ])
    await addToCart(CART, 'water', 2)
    renderCart()
    await screen.findByText('Water')

    // When the user opens the confirm, it says the stock goes to House and
    // asks nothing
    const dialog = await openCheckout()
    expect(
      within(dialog).getByText(
        'New stock goes to House. You can move it to a sub-location later.',
      ),
    ).toBeInTheDocument()
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument()
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Confirm' }),
    )

    // Then the line names no place: the cart's location
    await waitFor(() => expect(mockCheckoutAsync).toHaveBeenCalledTimes(1))
    expect(sentRows()).toEqual([expect.objectContaining({ quantity: 2 })])
    expect(sentRows()?.[0]).not.toHaveProperty('locationId')
  })

  it('user finds the Sub-locations button in the list filter row, before Search', async () => {
    await db.items.add(item('water', 'Water'))
    await db.itemStocks.bulkAdd([stock('water', 'bag')])
    await addToCart(CART, 'water', 1)
    renderCart()
    await screen.findByText('Water')

    const filters = screen.getByRole('button', { name: 'Toggle filters' })
    const menu = screen.getByRole('button', { name: 'Sub-locations' })
    const search = screen.getByRole('button', { name: 'Toggle search' })
    // The menu sits with the view controls, after Filters; Search is the
    // last button of the row (design guide, List Toolbars)
    expect(filters.parentElement).toBe(menu.parentElement)
    const row = search.closest('[data-toolbar-row]') as HTMLElement
    const buttons = within(row).getAllByRole('button')
    expect(buttons[buttons.length - 1]).toBe(search)
    expect(
      filters.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
})
