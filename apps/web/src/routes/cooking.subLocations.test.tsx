import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { activeLocationStorageKey } from '@/hooks/useActiveLocation'
import { SUB_LOCATION_VIEW_KEY } from '@/lib/subLocationView'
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

  // Warm-up: the first mount of the route in a file costs about twice a later
  // one (about 0.3 s against 0.15 s alone). Under a full pre-push run on a
  // loaded machine that first test went past its limit. Mount the page once
  // here, with no data, so no test pays that one-time cost.
  beforeAll(async () => {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/cooking'] }),
    })
    const { unmount } = render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { level: 1 }, { timeout: 10_000 })
    unmount()
  }, 20_000)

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
    await screen.findByText('1 / 1 in House and its sub-locations')
    await user.click(screen.getByRole('checkbox', { name: 'Soup' }))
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
      screen.getByRole('button', {
        name: 'Include sub-locations',
        hidden: true,
      }),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    // Then the 2 came out of Go bag, and Car is untouched
    await waitFor(async () => expect(await packedAt('water', 'bag')).toBe(1))
    expect(await packedAt('water', 'car')).toBe(5)
  })

  it("user's cook takes the earliest date first: the location itself has no fixed first place", async () => {
    // Given Water at House (2, date 1 August) and in Go bag (1, date 1 March)
    await db.itemStocks.bulkAdd([
      stock('water', 'house', 2, { dueDate: new Date('2027-08-01') }),
      stock('water', 'bag', 1, { dueDate: new Date('2027-03-01') }),
      stock('water', 'car', 5),
    ])
    renderPage()

    // When the user cooks Soup (2 Water) and keeps the default
    const { user, dialog } = await openDone()
    // Then the confirm lists Go bag, then House, both ticked
    const water = within(dialog).getByRole('group', { name: 'Water' })
    const boxes = within(water).getAllByRole('checkbox')
    expect(boxes.map((box) => box.getAttribute('aria-checked'))).toEqual([
      'true',
      'true',
    ])
    expect(within(water).getByRole('checkbox', { name: 'Go bag' })).toBe(
      boxes[0],
    )
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    // And Go bag gave its 1 first, then House the other 1
    await waitFor(async () => expect(await packedAt('water', 'bag')).toBe(0))
    expect(await packedAt('water', 'house')).toBe(1)
    expect(await packedAt('water', 'car')).toBe(5)
  })

  it('user can leave the location itself out of a cook', async () => {
    // Given Water at House (3, the earliest date) and in Go bag (5, no date)
    await db.itemStocks.bulkAdd([
      stock('water', 'house', 3, { dueDate: new Date('2027-01-01') }),
      stock('water', 'bag', 5),
    ])
    renderPage()

    // When the user unticks House for Water and confirms
    const { user, dialog } = await openDone()
    const water = within(dialog).getByRole('group', { name: 'Water' })
    await user.click(within(water).getByRole('checkbox', { name: 'House' }))
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    // Then all 2 came out of Go bag, and House kept its 3
    await waitFor(async () => expect(await packedAt('water', 'bag')).toBe(3))
    expect(await packedAt('water', 'house')).toBe(3)
  })

  it('user sees the recipe count name the location and its sub-locations', async () => {
    // Given Water only in Go bag
    await db.itemStocks.bulkAdd([stock('water', 'bag', 3)])
    renderPage()
    // Then the total view counts the tree, and says so
    expect(
      await screen.findByText('1 / 1 in House and its sub-locations'),
    ).toBeInTheDocument()
  })

  it('user sees the count at the location itself with "Include sub-locations" off', async () => {
    // Given Water only in Go bag, and "House only"
    await db.itemStocks.bulkAdd([stock('water', 'bag', 3)])
    localStorage.setItem(
      SUB_LOCATION_VIEW_KEY,
      JSON.stringify({ house: { includeSubLocations: false } }),
    )
    renderPage()
    // Then the card keeps today's text, and Water is not stocked at House
    expect(await screen.findByText('0 / 1 at House')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Expand Soup' }))
    expect(await screen.findByText('Not stocked at House')).toBeInTheDocument()
  })
})
