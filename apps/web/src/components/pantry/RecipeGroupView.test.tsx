import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import { createItem, createLocation, createRecipe } from '@/db/operations'
import { activeLocationStorageKey } from '@/hooks/useActiveLocation'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { addRecipeWithOldLinks } from '@/test/oldRecipeLinks'
import { DEFAULT_LOCATION_ID } from '@/types'

// Every group card is an explicit role="button" named by its title through
// `aria-labelledby` (GroupCard). Toolbar controls are native <button>/<a>, which
// carry no role attribute, so this selector matches group cards only.
const cardsInDomOrder = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>('[role="button"][aria-labelledby]'),
  ).map(
    (el) =>
      document.getElementById(el.getAttribute('aria-labelledby') ?? '')
        ?.textContent ?? '',
  )

const divider = () => screen.getByText(/not stocked at this location/i)

const isBefore = (a: Element, b: Element) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

const stockItem = (name: string, locationId: string) =>
  createItem(
    {
      name,
      tagIds: [],
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    },
    locationId,
  )

describe('RecipeGroupView location partition', APP_TEST_TIMEOUT, () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.locations.clear()
    // Re-seed the row Dexie's `populate` hook creates on a real first open.
    // The active location is now validated against the loaded list (no id is
    // special-cased as always-valid any more), so with the default row missing
    // the provider corrects the active id to the only location present — this
    // test's OTHER location — which inverts the partition asserted below.
    await ensureDefaultLocationRow()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.inventoryLogs.clear()
    sessionStorage.clear()
    localStorage.clear()
    localStorage.removeItem(activeLocationStorageKey('local'))

    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  const renderRecipeGroupView = () => {
    const history = createMemoryHistory({
      initialEntries: ['/?groupBy=recipe'],
    })
    const router = createRouter({
      routeTree,
      history,
      context: { queryClient },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('user sees recipes with nothing stocked here below a divider', async () => {
    // Given four recipes — two built from items stocked in the active
    // (default) location, and two built from items stocked ONLY in another
    // location (Cabin). The second pair is the load-bearing fixture: without
    // it a location-blind implementation would pass this test.
    const cabin = await createLocation('Cabin')
    const lettuce = await stockItem('Lettuce', DEFAULT_LOCATION_ID)
    const bread = await stockItem('Bread', DEFAULT_LOCATION_ID)
    const firewood = await stockItem('Firewood', cabin.id)
    const beans = await stockItem('Beans', cabin.id)

    await createRecipe({
      name: 'Salad',
      items: [{ itemId: lettuce.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Campfire Stew',
      items: [{ itemId: firewood.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Toast',
      items: [{ itemId: bread.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Chili',
      items: [{ itemId: beans.id, defaultAmount: 1 }],
    })

    renderRecipeGroupView()
    await screen.findByRole('button', { name: 'Salad' }, APP_LOAD_WAIT)

    // Then the two stocked-here recipes sit above the divider...
    expect(
      isBefore(screen.getByRole('button', { name: 'Salad' }), divider()),
    ).toBe(true)
    expect(
      isBefore(screen.getByRole('button', { name: 'Toast' }), divider()),
    ).toBe(true)

    // ...and the two built only from elsewhere-stocked items sit below it
    expect(
      isBefore(
        divider(),
        screen.getByRole('button', { name: 'Campfire Stew' }),
      ),
    ).toBe(true)
    expect(
      isBefore(divider(), screen.getByRole('button', { name: 'Chili' })),
    ).toBe(true)

    // And the divider counts exactly the below-the-line groups
    expect(divider()).toHaveTextContent('2 not stocked at this location')

    // And the view's incidental recipe order is preserved within each section
    // (filtering groups, it never re-sorts — see ruling R3)
    const dbOrder = (await db.recipes.toArray()).map((r) => r.name)
    const rendered = cardsInDomOrder()
    const top = ['Salad', 'Toast']
    const bottom = ['Campfire Stew', 'Chili']
    expect(rendered.filter((n) => top.includes(n))).toEqual(
      dbOrder.filter((n) => top.includes(n)),
    )
    expect(rendered.filter((n) => bottom.includes(n))).toEqual(
      dbOrder.filter((n) => bottom.includes(n)),
    )
  })

  it('user sees no divider when every recipe is stocked here', async () => {
    // Given two recipes, both built from items stocked in the active location
    const lettuce = await stockItem('Lettuce', DEFAULT_LOCATION_ID)
    const bread = await stockItem('Bread', DEFAULT_LOCATION_ID)
    await createRecipe({
      name: 'Salad',
      items: [{ itemId: lettuce.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Toast',
      items: [{ itemId: bread.id, defaultAmount: 1 }],
    })

    renderRecipeGroupView()
    await screen.findByRole('button', { name: 'Salad' }, APP_LOAD_WAIT)

    // Then nothing sinks and no divider is rendered
    expect(
      screen.queryByText(/not stocked at this location/i),
    ).not.toBeInTheDocument()
  })

  it('user sees the not-added-to-recipe card below the divider when its items are stocked only elsewhere', async () => {
    // Given an item that belongs to no recipe and is stocked only in Cabin,
    // plus a recipe stocked here so the list has a populated top section
    const cabin = await createLocation('Cabin')
    const lettuce = await stockItem('Lettuce', DEFAULT_LOCATION_ID)
    await stockItem('Firewood', cabin.id)
    await createRecipe({
      name: 'Salad',
      items: [{ itemId: lettuce.id, defaultAmount: 1 }],
    })

    renderRecipeGroupView()
    await screen.findByRole('button', { name: 'Salad' }, APP_LOAD_WAIT)

    // Then the bucket is not hidden — it sinks below the divider
    const unfiled = await screen.findByRole('button', {
      name: 'Not added to recipe',
    })
    expect(isBefore(divider(), unfiled)).toBe(true)
    expect(divider()).toHaveTextContent('1 not stocked at this location')
  })

  it('user sees no not-added-to-recipe card when every item anywhere belongs to a recipe', async () => {
    // Given every item — here and elsewhere — is part of some recipe
    const cabin = await createLocation('Cabin')
    const lettuce = await stockItem('Lettuce', DEFAULT_LOCATION_ID)
    const firewood = await stockItem('Firewood', cabin.id)
    await createRecipe({
      name: 'Salad',
      items: [{ itemId: lettuce.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Campfire Stew',
      items: [{ itemId: firewood.id, defaultAmount: 1 }],
    })

    renderRecipeGroupView()
    await screen.findByRole('button', { name: 'Salad' }, APP_LOAD_WAIT)

    // Then the bucket is genuinely empty and stays hidden
    expect(
      screen.queryByRole('button', { name: 'Not added to recipe' }),
    ).not.toBeInTheDocument()
    // ...and only Campfire Stew sinks
    expect(divider()).toHaveTextContent('1 not stocked at this location')
  })

  // Only consumable items can be in a recipe (owner decision 2026-11-26).
  // The view reads each recipe like the cooking page does, so an old link to
  // a non-consumable item (made before the rule) counts nowhere.
  it('user sees a recipe card count only its consumable items', async () => {
    // Given a recipe that holds Tea Leaves and an old link to Cup, which is
    // not consumable, both stocked here
    const tea = await stockItem('Tea Leaves', DEFAULT_LOCATION_ID)
    const cup = await createItem(
      {
        name: 'Cup',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 1,
        unpackedQuantity: 0,
        consumeAmount: 1,
        consumable: false,
      },
      DEFAULT_LOCATION_ID,
    )
    await addRecipeWithOldLinks({
      name: 'Tea',
      items: [
        { itemId: tea.id, defaultAmount: 1 },
        { itemId: cup.id, defaultAmount: 1 },
      ],
    })

    renderRecipeGroupView()

    // Then the Tea card counts one item, not two
    const card = await screen.findByRole(
      'button',
      { name: 'Tea' },
      APP_LOAD_WAIT,
    )
    expect(within(card).getByText('1 / 1 active')).toBeInTheDocument()
    // And Cup counts as not added to a recipe
    const unsorted = await screen.findByRole('button', {
      name: 'Not added to recipe',
    })
    expect(within(unsorted).getByText('1 / 1 active')).toBeInTheDocument()
  })

  it('user sees an item turned off here add its stock but not its target to a recipe card', async () => {
    // Given two items stocked here: Milk is active (target 2, refill 1), and
    // Oil is turned off here but keeps its target of 5 and refill of 2
    const milk = await createItem(
      {
        name: 'Milk',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 1,
        unpackedQuantity: 0,
        consumeAmount: 1,
      },
      DEFAULT_LOCATION_ID,
    )
    const oil = await createItem(
      {
        name: 'Oil',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 5,
        refillThreshold: 2,
        packedQuantity: 1,
        unpackedQuantity: 0,
        consumeAmount: 1,
        isActive: false,
      },
      DEFAULT_LOCATION_ID,
    )
    await addRecipeWithOldLinks({
      name: 'Salad',
      items: [
        { itemId: milk.id, defaultAmount: 1 },
        { itemId: oil.id, defaultAmount: 1 },
      ],
    })

    renderRecipeGroupView()

    // Then the card counts Oil's stock, but not its target: 1 + 1 packed,
    // and only Milk's target of 2. With Oil's target the card would read
    // "2 / 7 pack".
    const card = await screen.findByRole(
      'button',
      { name: 'Salad' },
      APP_LOAD_WAIT,
    )
    expect(card).toHaveTextContent('2 / 2 pack')
    expect(card).toHaveTextContent('1 / 2 active')
  })
})
