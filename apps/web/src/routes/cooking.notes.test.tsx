import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import {
  addItemToLocation,
  createItem,
  createLocation,
  createRecipe,
  setLocationNote,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// Notes on the Cooking page (notes design L6, 10.3; plan task 7.3). Local
// mode, real Dexie. The fixture has the same recipe's note at ANOTHER
// location (Cabin), and the recipe:none note at this one (T17, L3).

const HOME = DEFAULT_LOCATION_ID

function renderCooking() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/cooking'] }),
    context: { queryClient },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { queryClient }
}

describe('Cooking notes', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.recipes.clear(),
      db.locations.clear(),
      db.locationNotes.clear(),
    ])
    await ensureDefaultLocationRow()
    sessionStorage.clear()
    localStorage.clear()
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })

  async function seed() {
    const cabin = await createLocation('Cabin')
    const rice = await createItem(
      {
        name: 'Rice',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 1,
        unpackedQuantity: 0,
        consumeAmount: 1,
      },
      HOME,
    )
    const curry = await createRecipe({
      name: 'Curry',
      items: [{ itemId: rice.id, defaultAmount: 1 }],
    })
    await setLocationNote(
      HOME,
      { kind: 'recipe', id: curry.id },
      'Use the big pot',
      null,
    )
    await setLocationNote(
      cabin.id,
      { kind: 'recipe', id: curry.id },
      'Cabin curry note',
      null,
    )
    await setLocationNote(
      HOME,
      { kind: 'recipe', id: null },
      'Not in a recipe note',
      null,
    )
    await setLocationNote(HOME, { kind: 'location' }, 'Kitchen note', null)
    return { curry, rice }
  }

  it('user sees a filled note icon on a recipe card with a note, and an outline "empty" one on a card without', async () => {
    // Given Curry has a note at Home, and Soup has a note only at Cabin
    const { rice } = await seed()
    const soup = await createRecipe({
      name: 'Soup',
      items: [{ itemId: rice.id, defaultAmount: 1 }],
    })
    const cabin = (await db.locations.toArray()).find((l) => l.name === 'Cabin')
    if (!cabin) throw new Error('no Cabin')
    await setLocationNote(
      cabin.id,
      { kind: 'recipe', id: soup.id },
      'Cabin soup note',
      null,
    )
    renderCooking()

    // Then the Curry button is filled, and its name has no "empty"
    const curry = await screen.findByRole(
      'button',
      { name: /^Notes for Curry(, new)?$/ },
      APP_LOAD_WAIT,
    )
    expect(curry).toHaveAttribute('data-note-state', 'filled')
    // And the Soup button is an outline: a note of another location does
    // not fill it (T17)
    const soupButton = screen.getByRole('button', {
      name: 'Notes for Soup, empty',
    })
    expect(soupButton).toHaveAttribute('data-note-state', 'empty')
  })

  it('user sees the recipe note on the Cooking recipe card, without expanding the items', async () => {
    await seed()
    renderCooking()
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole(
        'button',
        { name: /^Notes for Curry/ },
        APP_LOAD_WAIT,
      ),
    )
    const panel = screen.getByRole('region', { name: 'Notes for Curry' })
    expect(within(panel).getByText('Use the big pot')).toBeInTheDocument()
    expect(within(panel).queryByText('Cabin curry note')).toBeNull()
    expect(within(panel).queryByText('Kitchen note')).toBeNull()
    // The items stay collapsed
    expect(
      screen.getByRole('button', { name: /expand curry/i }),
    ).toHaveAttribute('aria-expanded', 'false')
  })

  it('user sees the recipe note below the recipe card, in the list, full width', async () => {
    await seed()
    renderCooking()
    const user = userEvent.setup()
    const button = await screen.findByRole(
      'button',
      { name: /^Notes for Curry/ },
      APP_LOAD_WAIT,
    )

    await user.click(button)
    const panel = screen.getByRole('region', { name: 'Notes for Curry' })

    // Not inside the card: the card (it holds the notes button) does not
    // contain the panel, and the panel comes right after the card
    const card = button.closest('[data-recipe-card]')
    if (!card) throw new Error('no recipe card')
    expect(card.contains(panel)).toBe(false)
    expect(card.nextElementSibling).toBe(panel)
    // In the list: it pushes the content below it down and makes nothing
    // inert (only a top bar panel lies over the page)
    expect(panel).toHaveAttribute('data-notes-placement', 'inline')
    expect(screen.queryByTestId('notes-backdrop')).toBeNull()
    expect(
      screen.getByRole('button', { name: /expand curry/i }).closest('[inert]'),
    ).toBeNull()
  })

  it('user sees the location note on Cooking, and no "Not added to recipe" note', async () => {
    await seed()
    renderCooking()
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole(
        'button',
        { name: /^Notes(, new)?$/ },
        APP_LOAD_WAIT,
      ),
    )
    const panel = screen.getByRole('region', { name: 'Notes' })
    expect(within(panel).getByText('Kitchen note')).toBeInTheDocument()
    expect(screen.queryByText('Not in a recipe note')).toBeNull()
  })

  it("user sees the recipe description on the Cooking recipe card notes, and not another recipe's", async () => {
    // Given Curry and Soup with different descriptions
    const { rice, curry } = await seed()
    const soup = await createRecipe({
      name: 'Soup',
      items: [{ itemId: rice.id, defaultAmount: 1 }],
    })
    await db.recipes.update(curry.id, { description: 'Mild blocks only.' })
    await db.recipes.update(soup.id, { description: 'Soup needs salt.' })
    renderCooking()

    // When the user opens Curry's notes
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole(
        'button',
        { name: /^Notes for Curry/ },
        APP_LOAD_WAIT,
      ),
    )
    const panel = screen.getByRole('region', { name: 'Notes for Curry' })

    // Then Curry's description shows, not Soup's
    expect(within(panel).getByText('Mild blocks only.')).toBeInTheDocument()
    expect(within(panel).queryByText('Soup needs salt.')).toBeNull()
  })

  // Bug #724: on a slow network the items arrive after the recipes, so a
  // recipe first shows below "Not stocked" and then moves up. The card was
  // mounted again on that move, and its open notes panel closed by itself.
  it('user keeps the recipe notes open when the recipe moves up to the stocked recipes', async () => {
    // Given Curry, whose only item is stocked at Cabin but not at My Home
    const cabin = await createLocation('Cabin')
    const rice = await createItem(
      {
        name: 'Rice',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 1,
        unpackedQuantity: 0,
        consumeAmount: 1,
      },
      cabin.id,
    )
    await createRecipe({
      name: 'Curry',
      items: [{ itemId: rice.id, defaultAmount: 1 }],
    })
    const { queryClient } = renderCooking()
    const user = userEvent.setup()
    // Curry is below the "Not stocked" divider
    expect(
      await screen.findByText(/not stocked at my home/i, {}, APP_LOAD_WAIT),
    ).toBeInTheDocument()

    // When the person opens Curry's notes
    await user.click(
      await screen.findByRole('button', { name: /^Notes for Curry/ }),
    )
    expect(
      screen.getByRole('region', { name: 'Notes for Curry' }),
    ).toBeInTheDocument()

    // And Rice turns out to be stocked at My Home, so Curry moves up
    await addItemToLocation(rice.id, HOME, cabin.id)
    await act(() => queryClient.invalidateQueries())
    await screen.findByText(/1 \/ 1 at My Home/i, {}, APP_LOAD_WAIT)
    expect(screen.queryByText(/not stocked at my home/i)).toBeNull()

    // Then Curry's notes panel is still open
    expect(
      screen.getByRole('region', { name: 'Notes for Curry' }),
    ).toBeInTheDocument()
  })
})
