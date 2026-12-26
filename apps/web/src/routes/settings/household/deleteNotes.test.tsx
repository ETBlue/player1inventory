import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import {
  createLocation,
  createRecipe,
  createShelf,
  createVendor,
  setLocationNote,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// The delete confirms say that notes go too (notes design 10.6; plan task
// 7.4). Local mode. In each test ONE row has a note (at another location,
// Cabin, so a check that reads only the active location fails) and another
// row has none.
const DELETED_TOO = 'Its notes are deleted too.'

describe('delete confirms and notes', APP_TEST_TIMEOUT, () => {
  let cabinId: string

  beforeEach(async () => {
    await Promise.all([
      db.vendors.clear(),
      db.recipes.clear(),
      db.shelves.clear(),
      db.locations.clear(),
      db.locationNotes.clear(),
      db.items.clear(),
      db.itemStocks.clear(),
    ])
    await ensureDefaultLocationRow()
    sessionStorage.clear()
    localStorage.setItem('e2e-skip-onboarding', 'true')
    cabinId = (await createLocation('Cabin')).id
  })

  const renderAt = (path: string) => {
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
  }

  async function confirmText(name: string) {
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name }, APP_LOAD_WAIT))
    const dialog = await screen.findByRole('alertdialog')
    const text = dialog.textContent ?? ''
    await user.click(within(dialog).getByRole('button', { name: /cancel/i }))
    return text
  }

  it('user is told the notes go too when deleting a vendor with a note', async () => {
    const costco = await createVendor('Costco')
    await createVendor('Aldi')
    await setLocationNote(
      cabinId,
      { kind: 'vendor', id: costco.id },
      'Bring bags',
      null,
    )
    renderAt('/settings/household/vendors')

    expect(await confirmText('Delete "Costco"')).toContain(DELETED_TOO)
    expect(await confirmText('Delete "Aldi"')).not.toContain(DELETED_TOO)
  })

  it('user is told the notes go too when deleting a vendor from its own page', async () => {
    const costco = await createVendor('Costco')
    const aldi = await createVendor('Aldi')
    await setLocationNote(
      cabinId,
      { kind: 'vendor', id: costco.id },
      'Bring bags',
      null,
    )
    renderAt(`/settings/household/vendors/${costco.id}`)
    expect(await confirmText('Delete')).toContain(DELETED_TOO)
    cleanup()

    renderAt(`/settings/household/vendors/${aldi.id}`)
    expect(await confirmText('Delete')).not.toContain(DELETED_TOO)
  })

  it('user is told the notes go too when deleting a recipe with a note', async () => {
    const curry = await createRecipe({ name: 'Curry' })
    await createRecipe({ name: 'Pasta' })
    await setLocationNote(
      cabinId,
      { kind: 'recipe', id: curry.id },
      'Big pot',
      null,
    )
    renderAt('/settings/household/recipes')

    expect(await confirmText('Delete "Curry"')).toContain(DELETED_TOO)
    expect(await confirmText('Delete "Pasta"')).not.toContain(DELETED_TOO)
  })

  it('user is told the notes go too when deleting a shelf with a note', async () => {
    const fridge = await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 0,
      itemIds: [],
    })
    await createShelf({
      name: 'Freezer',
      type: 'selection',
      order: 1,
      itemIds: [],
    })
    await setLocationNote(
      cabinId,
      { kind: 'shelf', id: fridge.id },
      'Clean it',
      null,
    )
    renderAt('/settings/household/shelves')

    expect(await confirmText('Delete Fridge')).toContain(DELETED_TOO)
    expect(await confirmText('Delete Freezer')).not.toContain(DELETED_TOO)
  })

  it('user is told the notes go too when deleting a location with a note', async () => {
    const shed = await createLocation('Shed')
    // Notes at Cabin only; Shed and the default location have none
    await setLocationNote(cabinId, { kind: 'location' }, 'Cabin note', null)
    // Delete is on the location's Info tab (owner review round 4 of #729)
    renderAt(`/settings/household/locations/${cabinId}`)
    expect(await confirmText('Delete Cabin')).toContain(DELETED_TOO)
    cleanup()
    renderAt(`/settings/household/locations/${shed.id}`)
    expect(await confirmText(`Delete ${shed.name}`)).not.toContain(DELETED_TOO)
    // The default location of local mode has no delete; a note there is
    // the active location's, not tested here
    expect(DEFAULT_LOCATION_ID).toBe('local')
  })
})
