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
import { createShelf, setLocationNote } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// The shelf Notes tab (notes descriptions plan PR A, task A.4). Every shelf
// type has it: a filter shelf, a selection shelf and a system shelf (which
// had only Info before). The entity switcher keeps /notes for every shelf.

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
  return router
}

const emptyConfig = { tagIds: [], vendorIds: [], recipeIds: [] }

async function seedShelves() {
  const snacks = await createShelf({
    name: 'Snacks',
    type: 'filter',
    order: 0,
    filterConfig: emptyConfig,
  })
  const top = await createShelf({
    name: 'Top shelf',
    type: 'selection',
    order: 1,
    itemIds: [],
  })
  const pantry = await createShelf({ name: 'Pantry', type: 'system', order: 2 })
  return { snacks, top, pantry }
}

const tabRow = () =>
  screen.findByRole('navigation', { name: 'Shelf sections' }, APP_LOAD_WAIT)

describe('shelf Notes tab', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.shelves.clear(),
      db.vendors.clear(),
      db.locations.clear(),
      db.locationNotes.clear(),
    ])
    await ensureDefaultLocationRow()
    sessionStorage.clear()
    localStorage.clear()
    // A household with only shelves counts as empty and opens onboarding
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })

  it.each([
    ['filter', 'snacks', ['Info', 'Filters', 'Notes']],
    ['selection', 'top', ['Info', 'Items', 'Notes']],
    ['system', 'pantry', ['Info', 'Notes']],
  ] as const)('user sees the Notes tab on a %s shelf', async (_type, key, tabs) => {
    const shelves = await seedShelves()
    const shelf = shelves[key]
    renderAt(`/settings/household/shelves/${shelf.id}`)

    const row = await tabRow()
    expect(
      within(row)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([...tabs])
    expect(within(row).getByRole('link', { name: 'Notes' })).toHaveAttribute(
      'href',
      `/settings/household/shelves/${shelf.id}/notes`,
    )
  })

  it("user sees the shelf's note, not a vendor note with the same id", async () => {
    // Given a shelf note and a vendor note with the same id string
    const { top } = await seedShelves()
    await setLocationNote(
      DEFAULT_LOCATION_ID,
      { kind: 'shelf', id: top.id },
      'Keep the jam here.',
      null,
    )
    await setLocationNote(
      DEFAULT_LOCATION_ID,
      { kind: 'vendor', id: top.id },
      'A vendor note',
      null,
    )

    // When the shelf's Notes tab opens
    renderAt(`/settings/household/shelves/${top.id}/notes`)

    // Then the shelf note shows under the shelf heading
    const card = await screen.findByRole(
      'article',
      { name: /Note for Top shelf at/ },
      APP_LOAD_WAIT,
    )
    expect(within(card).getByText('Keep the jam here.')).toBeInTheDocument()
    expect(screen.queryByText('A vendor note')).toBeNull()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Notes for Top shelf' }),
    ).toBeInTheDocument()
  })

  it('user switches from a filter shelf to a selection shelf and stays on Notes', async () => {
    const user = userEvent.setup()
    const { snacks, top } = await seedShelves()
    const router = renderAt(`/settings/household/shelves/${snacks.id}/notes`)

    await user.click(
      await screen.findByRole('button', { name: 'Snacks' }, APP_LOAD_WAIT),
    )
    await user.click(screen.getByRole('option', { name: 'Top shelf' }))

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/settings/household/shelves/${top.id}/notes`,
      ),
    )
  })

  it('user switches from Filters to a selection shelf and gets its Info tab', async () => {
    const user = userEvent.setup()
    const { snacks, top } = await seedShelves()
    const router = renderAt(`/settings/household/shelves/${snacks.id}/filters`)

    await user.click(
      await screen.findByRole('button', { name: 'Snacks' }, APP_LOAD_WAIT),
    )
    await user.click(screen.getByRole('option', { name: 'Top shelf' }))

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/settings/household/shelves/${top.id}`,
      ),
    )
  })

  it('user is asked before leaving the shelf Notes tab with an unsaved note', async () => {
    // Given a note being written for a shelf at My Home
    const { top } = await seedShelves()
    renderAt(`/settings/household/shelves/${top.id}/notes`)
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: 'Add a note' }, APP_LOAD_WAIT),
    )
    await user.type(screen.getByLabelText('Add a note'), 'Top row only')

    // When the user clicks the Info tab
    await user.click(within(await tabRow()).getByRole('link', { name: 'Info' }))

    // Then the unsaved note dialog names the location
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Unsaved note',
    })
    expect(dialog).toHaveTextContent('Your note at My Home is not saved.')
  })
})
