import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { activeLocationStorageKey } from '@/hooks/useActiveLocation'
import { routeTree } from '@/routeTree.gen'
import type { ItemStock } from '@/types'

// Cooking on the total view (sub-locations plan PR W2b, design 4.4, owner
// answer N6). Local mode, the real write: each test reads the stock rows
// after the cook. The fixture (plan, *Fixtures*): House › Go bag, and Car,
// another top location, with its own stock of the same item.

const NOW = new Date('2026-12-28T00:00:00.000Z')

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

function stock(
  itemId: string,
  locationId: string,
  packedQuantity: number,
  fields: Partial<ItemStock> = {},
): ItemStock {
  return {
    id: `${itemId}@${locationId}`,
    itemId,
    locationId,
    isActive: true,
    packedQuantity,
    unpackedQuantity: 0,
    targetQuantity: 2,
    refillThreshold: 0,
    createdAt: NOW,
    updatedAt: NOW,
    ...fields,
  }
}

const packedAt = async (itemId: string, locationId: string) =>
  (await db.itemStocks.get(`${itemId}@${locationId}`))?.packedQuantity

describe('Cooking on the total view', () => {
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
    await db.items.add({
      id: 'water',
      name: 'Water',
      tagIds: [],
      vendorIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
      createdAt: NOW,
      updatedAt: NOW,
    })
    await db.recipes.add({
      id: 'soup',
      name: 'Soup',
      items: [{ itemId: 'water', defaultAmount: 2 }],
      createdAt: NOW,
      updatedAt: NOW,
    })
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  function renderPage() {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/cooking'] }),
    })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  async function openDone() {
    const user = userEvent.setup()
    // Wait until Water counts as available: the list has loaded
    await screen.findByText(/1 \/ 1 at House/)
    await user.click(screen.getByLabelText('Soup'))
    const done = screen.getByRole('button', { name: 'Done' })
    await waitFor(() => expect(done).not.toBeDisabled())
    await user.click(done)
    return { user, dialog: await screen.findByRole('alertdialog') }
  }

  it('user can cook from an item stocked only in a sub-location', async () => {
    // Given Water only in Go bag (3), and in Car (5)
    await db.itemStocks.bulkAdd([
      stock('water', 'bag', 3),
      stock('water', 'car', 5),
    ])
    renderPage()

    // When the user cooks Soup (2 Water)
    const { user, dialog } = await openDone()
    // (the header offers the sub-locations choice; hidden behind the dialog)
    expect(
      screen.getByRole('button', { name: 'Sub-locations', hidden: true }),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    // Then the 2 came out of Go bag, and Car is untouched
    await waitFor(async () => expect(await packedAt('water', 'bag')).toBe(1))
    expect(await packedAt('water', 'car')).toBe(5)
  })

  it("user's cook takes from the location itself first, then the place whose date comes first", async () => {
    // Given Water at House (1) and in Go bag (5)
    await db.itemStocks.bulkAdd([
      stock('water', 'house', 1),
      stock('water', 'bag', 5, { dueDate: new Date('2027-06-01') }),
      stock('water', 'car', 5),
    ])
    renderPage()

    // When the user cooks Soup (2 Water) and keeps the default order
    const { user, dialog } = await openDone()
    const choice = within(dialog).getByRole('combobox', { name: 'Water' })
    expect(choice).toHaveTextContent('House first, then the earliest date')
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    // Then House gave its 1 and Go bag the other 1
    await waitFor(async () => expect(await packedAt('water', 'house')).toBe(0))
    expect(await packedAt('water', 'bag')).toBe(4)
    expect(await packedAt('water', 'car')).toBe(5)
  })

  it('user can pick the place a cook takes an item from', async () => {
    // Given Water at House (3) and in Go bag (5)
    await db.itemStocks.bulkAdd([
      stock('water', 'house', 3),
      stock('water', 'bag', 5),
    ])
    renderPage()

    // When the user picks Go bag for Water and confirms
    const { user, dialog } = await openDone()
    await user.click(within(dialog).getByRole('combobox', { name: 'Water' }))
    await user.click(screen.getByRole('option', { name: 'Go bag' }))
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    // Then all 2 came out of Go bag, and House kept its 3
    await waitFor(async () => expect(await packedAt('water', 'bag')).toBe(3))
    expect(await packedAt('water', 'house')).toBe(3)
  })
})
