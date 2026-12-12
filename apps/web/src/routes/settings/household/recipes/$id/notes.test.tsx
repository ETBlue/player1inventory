import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import { createRecipe, setLocationNote } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// The recipe Notes tab (notes descriptions plan PR A, task A.3): the third
// tab of the recipe page, the recipe's note at every location.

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

describe('recipe Notes tab', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.recipes.clear(),
      db.vendors.clear(),
      db.locations.clear(),
      db.locationNotes.clear(),
    ])
    await ensureDefaultLocationRow()
    sessionStorage.clear()
    localStorage.clear()
    // A household with only recipes counts as empty and opens onboarding
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })

  it.each([
    '',
    '/items',
  ])('user sees the Notes tab link on the recipe page tab "%s"', async (tab) => {
    const recipe = await createRecipe({ name: 'Curry' })
    renderAt(`/settings/household/recipes/${recipe.id}${tab}`)

    const row = await screen.findByRole(
      'navigation',
      { name: 'Recipe sections' },
      APP_LOAD_WAIT,
    )
    expect(
      within(row)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Info', 'Items', 'Notes'])
    expect(within(row).getByRole('link', { name: 'Notes' })).toHaveAttribute(
      'href',
      `/settings/household/recipes/${recipe.id}/notes`,
    )
  })

  it("user sees the recipe's note, not a vendor note with the same id", async () => {
    // Given a recipe note and a vendor note with the same id string
    const recipe = await createRecipe({ name: 'curry' })
    await setLocationNote(
      DEFAULT_LOCATION_ID,
      { kind: 'vendor', id: recipe.id },
      'A vendor note',
      null,
    )
    await setLocationNote(
      DEFAULT_LOCATION_ID,
      { kind: 'recipe', id: recipe.id },
      'Use the mild curry powder.',
      null,
    )

    // When the recipe's Notes tab opens
    renderAt(`/settings/household/recipes/${recipe.id}/notes`)

    // Then the recipe note shows under the recipe heading
    const card = await screen.findByRole(
      'article',
      { name: /Note for curry at/ },
      APP_LOAD_WAIT,
    )
    expect(
      within(card).getByText('Use the mild curry powder.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('A vendor note')).toBeNull()
  })

  it('user is asked before leaving the recipe Notes tab with an unsaved note', async () => {
    // Given a note being written for this recipe at My Home
    const recipe = await createRecipe({ name: 'Curry' })
    renderAt(`/settings/household/recipes/${recipe.id}/notes`)
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: 'Add a note' }, APP_LOAD_WAIT),
    )
    await user.type(screen.getByLabelText('Add a note'), 'Use less salt')

    // When the user clicks the Items tab
    const row = screen.getByRole('navigation', { name: 'Recipe sections' })
    await user.click(within(row).getByRole('link', { name: 'Items' }))

    // Then the unsaved note dialog names the location
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Unsaved note',
    })
    expect(dialog).toHaveTextContent('Your note at My Home is not saved.')
  })
})
