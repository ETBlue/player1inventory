import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  addInventoryLog,
  addToCart,
  createItem,
  createLocation,
  getItemLogs,
  getItemStock,
  getStockedItems,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT } from '@/test/appLoad'
import { cartIdFor, DEFAULT_LOCATION_ID } from '@/types'

// The location Items tab in LOCAL mode (location items tab plan, PR W2).
// Local mode has no roles: every location, every row.
// Design: docs/features/locations/2026-12-18-location-items-tab-design.md.

beforeEach(async () => {
  localStorage.setItem('data-mode', 'local')
  localStorage.setItem('e2e-skip-onboarding', 'true')
  sessionStorage.clear()
  await db.locations.clear()
  const now = new Date()
  await db.locations.put({
    id: DEFAULT_LOCATION_ID,
    name: 'My Home',
    order: 0,
    isDefault: true,
    createdAt: now,
    updatedAt: now,
  })
})

afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
  await db.delete()
  await db.open()
})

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
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
  return router
}

const main = () => screen.findByRole('main', {}, APP_LOAD_WAIT)
const saveButton = async () =>
  within(await main()).getByRole('button', { name: 'Save' })

// Milk: stocked at My Home only (the item at ANOTHER location). Rice:
// stocked at the cabin, with 3 on hand, a log and a cart row there.
async function seed() {
  const cabin = await createLocation('Beach Cabin')
  const milk = await createItem({ name: 'Milk', tagIds: [] })
  const rice = await createItem(
    { name: 'Rice', tagIds: [], packedQuantity: 3 },
    cabin.id,
  )
  await db.itemStocks
    .where('[itemId+locationId]')
    .equals([rice.id, DEFAULT_LOCATION_ID])
    .delete()
  await addInventoryLog({
    itemId: rice.id,
    locationId: cabin.id,
    delta: 3,
    quantity: 3,
    occurredAt: new Date(),
  })
  await db.shoppingCarts.put({ id: cartIdFor(cabin.id, null) })
  await addToCart(cartIdFor(cabin.id, null), rice.id, 1)
  return { cabin, milk, rice }
}

describe('location Items tab — local mode', () => {
  it('user can tick an item and stock it at the location with one Save', async () => {
    // Given Milk stocked only at My Home
    const { cabin, milk } = await seed()

    // When the user opens the cabin's Items tab
    renderAt(`/settings/household/locations/${cabin.id}/items`)
    const add = await screen.findByLabelText('Add Milk', {}, APP_LOAD_WAIT)
    expect(add).not.toBeChecked()
    // And the tabs row shows Info and Items
    const tabs = screen.getByRole('navigation', { name: 'Location sections' })
    expect(
      within(tabs).getByRole('link', { name: 'Items' }),
    ).toBeInTheDocument()
    expect(await saveButton()).toBeDisabled()

    // And ticks Milk: nothing is written yet
    const user = userEvent.setup()
    await user.click(add)
    expect(await getItemStock(milk.id, cabin.id)).toBeUndefined()

    // And presses Save
    await user.click(await saveButton())

    // Then Milk is stocked at the cabin with 0 on hand, and the pantry of
    // the cabin lists it
    await waitFor(async () =>
      expect(await getItemStock(milk.id, cabin.id)).toBeDefined(),
    )
    expect((await getItemStock(milk.id, cabin.id))?.packedQuantity).toBe(0)
    const pantry = await getStockedItems(cabin.id)
    expect(pantry.map((i) => i.id)).toContain(milk.id)
    // And Save is off again, the tick stays
    await waitFor(async () => expect(await saveButton()).toBeDisabled())
    expect(screen.getByLabelText('Remove Milk')).toBeChecked()
  })

  it('user sees the confirm before an item with stock is removed, and the stock and logs go', async () => {
    // Given Rice stocked at the cabin with 3 on hand, a log and a cart row
    const { cabin, rice } = await seed()
    renderAt(`/settings/household/locations/${cabin.id}/items`)
    const user = userEvent.setup()

    // When the user unticks Rice and presses Save
    await user.click(
      await screen.findByLabelText('Remove Rice', {}, APP_LOAD_WAIT),
    )
    await user.click(await saveButton())

    // Then a confirm names Rice with its amount and "in a cart"
    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByText('Remove 1 item from Beach Cabin?'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText(/3 .* on hand/)).toBeInTheDocument()
    expect(await within(dialog).findByText('in a cart')).toBeInTheDocument()
    // And nothing is written yet
    expect(await getItemStock(rice.id, cabin.id)).toBeDefined()

    // When the user confirms
    await user.click(
      within(dialog).getByRole('button', { name: 'Remove and save' }),
    )

    // Then the stock row and the log at the cabin are gone
    await waitFor(async () =>
      expect(await getItemStock(rice.id, cabin.id)).toBeUndefined(),
    )
    expect(await getItemLogs(rice.id, cabin.id)).toHaveLength(0)
  })

  it('user can cancel the confirm and keep the draft', async () => {
    const { cabin, rice } = await seed()
    renderAt(`/settings/household/locations/${cabin.id}/items`)
    const user = userEvent.setup()
    await user.click(
      await screen.findByLabelText('Remove Rice', {}, APP_LOAD_WAIT),
    )
    await user.click(await saveButton())
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(await getItemStock(rice.id, cabin.id)).toBeDefined()
    expect(screen.getByLabelText('Add Rice')).not.toBeChecked()
    expect(await saveButton()).toBeEnabled()
  })

  it('user can select all shown items while searching, and save them at once', async () => {
    const { cabin, milk, rice } = await seed()
    renderAt(`/settings/household/locations/${cabin.id}/items`)
    const user = userEvent.setup()
    await screen.findByLabelText('Add Milk', {}, APP_LOAD_WAIT)

    // Then there is no Select all while the list is not filtered
    expect(screen.queryByLabelText('Select all shown')).toBeNull()

    // When the user searches "i" (Milk and Rice), ticks "Select all shown" and saves
    await user.click(screen.getByRole('button', { name: /toggle search/i }))
    await user.type(screen.getByPlaceholderText(/search items/i), 'i')
    await user.click(await screen.findByLabelText('Select all shown'))
    expect(screen.getByLabelText('Remove Milk')).toBeChecked()
    await user.click(await saveButton())

    // Then Milk is stocked and Rice stays (no confirm: nothing removed)
    await waitFor(async () =>
      expect(await getItemStock(milk.id, cabin.id)).toBeDefined(),
    )
    expect(await getItemStock(rice.id, cabin.id)).toBeDefined()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('user sees saved items first, and a tick moves a row only after Save', async () => {
    // Given Bread stocked at Beach Cabin, and Apple and Cheese only at My Home
    const cabin = await createLocation('Beach Cabin')
    await createItem({ name: 'Bread', tagIds: [] }, cabin.id)
    await createItem({ name: 'Apple', tagIds: [] })
    await createItem({ name: 'Cheese', tagIds: [] })
    renderAt(`/settings/household/locations/${cabin.id}/items`)
    const user = userEvent.setup()
    const rowOrder = () =>
      screen
        .getAllByRole('checkbox', { name: /^(Add|Remove) / })
        .map((box) => box.getAttribute('aria-label'))

    // Then the saved item comes first, then the rest in name order
    await screen.findByLabelText('Add Cheese', {}, APP_LOAD_WAIT)
    expect(rowOrder()).toEqual(['Remove Bread', 'Add Apple', 'Add Cheese'])

    // When the user ticks Cheese, it stays in its place
    await user.click(screen.getByLabelText('Add Cheese'))
    expect(rowOrder()).toEqual(['Remove Bread', 'Add Apple', 'Remove Cheese'])

    // When the user saves, Cheese moves up to the saved items
    await user.click(await saveButton())
    await waitFor(() =>
      expect(rowOrder()).toEqual([
        'Remove Bread',
        'Remove Cheese',
        'Add Apple',
      ]),
    )
  })

  it('user can show only the checked items, also the ones not saved yet', async () => {
    // Given Rice stocked at Beach Cabin and Milk not
    const { cabin } = await seed()
    renderAt(`/settings/household/locations/${cabin.id}/items`)
    const user = userEvent.setup()
    await screen.findByLabelText('Add Milk', {}, APP_LOAD_WAIT)

    // When the user turns on "Checked only"
    const toggle = screen.getByRole('button', {
      name: 'Show checked items only',
    })
    await user.click(toggle)

    // Then only the ticked item shows
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Remove Rice')).toBeInTheDocument()
    expect(screen.queryByLabelText('Add Milk')).toBeNull()

    // When the view is turned off, the user ticks Milk and turns it on again
    await user.click(toggle)
    await user.click(screen.getByLabelText('Add Milk'))
    await user.click(toggle)

    // Then the tick not saved yet shows too
    expect(screen.getByLabelText('Remove Milk')).toBeInTheDocument()
    expect(screen.getByLabelText('Remove Rice')).toBeInTheDocument()
  })

  it('user keeps the draft when the save fails', async () => {
    // Given Milk ticked at the cabin, and the stock write fails
    const { cabin, milk } = await seed()
    renderAt(`/settings/household/locations/${cabin.id}/items`)
    const user = userEvent.setup()
    await user.click(
      await screen.findByLabelText('Add Milk', {}, APP_LOAD_WAIT),
    )
    vi.spyOn(db.itemStocks, 'add').mockImplementation((() => {
      throw new Error('write failed')
    }) as unknown as typeof db.itemStocks.add)

    // When the user presses Save
    await user.click(await saveButton())

    // Then nothing is stocked, Milk stays ticked and Save can be pressed again
    await waitFor(async () => expect(await saveButton()).toBeEnabled())
    expect(await getItemStock(milk.id, cabin.id)).toBeUndefined()
    expect(screen.getByLabelText('Remove Milk')).toBeChecked()
  })

  it('user who leaves with a draft is asked first', async () => {
    const { cabin } = await seed()
    renderAt(`/settings/household/locations/${cabin.id}/items`)
    const user = userEvent.setup()
    await user.click(
      await screen.findByLabelText('Add Milk', {}, APP_LOAD_WAIT),
    )

    const tabs = screen.getByRole('navigation', { name: 'Location sections' })
    await user.click(within(tabs).getByRole('link', { name: 'Info' }))

    expect(
      await screen.findByRole('alertdialog', { name: /unsaved/i }),
    ).toBeInTheDocument()
  })
})
