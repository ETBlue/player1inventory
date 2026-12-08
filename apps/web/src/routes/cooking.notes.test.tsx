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
import {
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
    return { curry }
  }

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
})
