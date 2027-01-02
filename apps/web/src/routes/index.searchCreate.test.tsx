import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { db } from '@/db'
import { createItem, createRecipe, createVendor } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { createInAddItemDialog } from '@/test/addItemDialog'
import { noopApolloClient } from '@/test/apolloStub'
import { addRecipeWithOldLinks } from '@/test/oldRecipeLinks'
import { watchUnhandledRejections } from '@/test/unhandledRejections'
import { DEFAULT_LOCATION_ID } from '@/types'

// Bug 2026-12-18 (docs/features/pantry/2026-12-18-bug-vendor-recipe-search-create.md):
// a search on the pantry vendor and recipe views showed no Create button.
// Now they work like the shelf view: Create opens Add Item, the new item is
// stocked at the active location, and it joins this vendor or this recipe.

let queryClient: QueryClient

beforeEach(async () => {
  await Promise.all([
    db.items.clear(),
    db.itemStocks.clear(),
    db.vendors.clear(),
    db.recipes.clear(),
    db.shelves.clear(),
  ])
  sessionStorage.clear()
  localStorage.setItem('e2e-skip-onboarding', 'true')
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

afterEach(() => {
  localStorage.removeItem('e2e-skip-onboarding')
  vi.restoreAllMocks()
})

function renderAt(path: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  })
  render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        {/* For the failed-save message (a toast) */}
        <Toaster />
      </QueryClientProvider>
    </ApolloProvider>,
  )
}

/** An item stocked at the active local location. */
function makeItem(name: string, extra: Record<string, unknown> = {}) {
  return createItem({
    name,
    targetUnit: 'package',
    targetQuantity: 2,
    refillThreshold: 1,
    packedQuantity: 1,
    unpackedQuantity: 0,
    consumeAmount: 1,
    tagIds: [],
    vendorIds: [],
    ...extra,
  })
}

async function itemNamed(name: string) {
  return (await db.items.toArray()).find((i) => i.name === name)
}

/** Presses Create in the toolbar, then Create in Add Item. */
async function createFromSearch(name: string) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Create item' }))
  return createInAddItemDialog(user, name)
}

describe('pantry vendor view: create from search', () => {
  it('user can create an item from the vendor view search', async () => {
    // Given the Costco vendor view with Milk, searched for "Butter"
    const vendor = await createVendor('Costco')
    await makeItem('Milk', { vendorIds: [vendor.id] })
    renderAt(`/?groupBy=vendor&id=${vendor.id}&q=Butter`)
    expect(await screen.findByText(/Nothing matches/)).toBeInTheDocument()

    // When the user presses Create
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Create item' }))
    // Then Add Item says where the item goes. Checked BEFORE its Create
    // press: a successful save closes the dialog, so after the press the
    // dialog may already be gone.
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    expect(within(dialog).getByText('Costco')).toBeInTheDocument()

    // When the user presses Create in Add Item
    await createInAddItemDialog(user, 'Butter')

    // Then Butter is created with this vendor, and stocked here
    await waitFor(async () => {
      expect((await itemNamed('Butter'))?.vendorIds).toEqual([vendor.id])
    })
    const butter = await itemNamed('Butter')
    const stocks = await db.itemStocks
      .where('itemId')
      .equals(butter?.id ?? '')
      .toArray()
    expect(stocks.map((s) => s.locationId)).toEqual([DEFAULT_LOCATION_ID])
    // And it shows in the vendor list, not in the search tail. Wait for the
    // end state: in local mode the tail reads `useItems()` and the list reads
    // `useStockedItems()`, two queries that refetch on their own after the
    // create. When `useItems()` lands first, Butter is in the tail for one
    // render, then moves to the list as a NEW element. A `findByText` here
    // could catch the tail row, which is gone by the next line.
    await waitFor(() => {
      expect(screen.getByText('Butter')).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Apply Costco: Butter' }),
      ).not.toBeInTheDocument()
    })
  })

  it('user can create an item from the No vendor view search', async () => {
    // Given the "No vendor" view, searched for "Butter"
    await makeItem('Milk')
    renderAt('/?groupBy=vendor&id=unsorted&q=Butter')
    expect(await screen.findByText(/Nothing matches/)).toBeInTheDocument()

    // When the user creates Butter
    await createFromSearch('Butter')

    // Then Butter is created with no vendor
    await waitFor(async () => {
      expect((await itemNamed('Butter'))?.vendorIds ?? null).toEqual([])
    })
  })
})

describe('pantry recipe view: create from search', () => {
  it('user can create an item from the recipe view search', async () => {
    // Given the Pancakes recipe view with Milk, searched for "Flour"
    const milk = await makeItem('Milk')
    const recipe = await createRecipe({
      name: 'Pancakes',
      items: [{ itemId: milk.id, defaultAmount: 2 }],
    })
    renderAt(`/?groupBy=recipe&id=${recipe.id}&q=Flour`)
    expect(await screen.findByText(/Nothing matches/)).toBeInTheDocument()

    // When the user presses Create
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Create item' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    // Then Add Item fixes the Consumable switch on and says why
    const consumable = within(dialog).getByRole('switch', {
      name: 'Consumable',
    })
    expect(consumable).toBeChecked()
    expect(consumable).toBeDisabled()
    expect(
      within(dialog).getByText('An item in a recipe must be consumable.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('Pancakes')).toBeInTheDocument()

    // When the user presses Create in Add Item
    await createInAddItemDialog(user, 'Flour')

    // Then Flour joins the recipe with the default amount of the recipe
    // "add item" path (its consume amount, or 1)
    await waitFor(async () => {
      const items = (await db.recipes.get(recipe.id))?.items ?? []
      expect(items).toHaveLength(2)
    })
    const flour = await itemNamed('Flour')
    expect((await db.recipes.get(recipe.id))?.items).toEqual([
      { itemId: milk.id, defaultAmount: 2 },
      { itemId: flour?.id, defaultAmount: 1 },
    ])
    // And Flour is stocked here
    const stocks = await db.itemStocks
      .where('itemId')
      .equals(flour?.id ?? '')
      .toArray()
    expect(stocks.map((s) => s.locationId)).toEqual([DEFAULT_LOCATION_ID])
  })

  it('user keeps the old links of a recipe after creating an item from its view', async () => {
    // Given a recipe with Milk and an old link to Salt, which is not
    // consumable (saved before the rule; the view hides it)
    const milk = await makeItem('Milk')
    const salt = await makeItem('Salt', { consumable: false })
    const recipe = await addRecipeWithOldLinks({
      name: 'Pancakes',
      items: [
        { itemId: milk.id, defaultAmount: 2 },
        { itemId: salt.id, defaultAmount: 1 },
      ],
    })
    renderAt(`/?groupBy=recipe&id=${recipe.id}&q=Flour`)
    expect(await screen.findByText(/Nothing matches/)).toBeInTheDocument()

    // When the user creates Flour
    await createFromSearch('Flour')

    // Then Flour joins the recipe, and the old link to Salt stays
    await waitFor(async () => {
      expect((await db.recipes.get(recipe.id))?.items).toHaveLength(3)
    })
    const flour = await itemNamed('Flour')
    expect((await db.recipes.get(recipe.id))?.items).toEqual([
      { itemId: milk.id, defaultAmount: 2 },
      { itemId: salt.id, defaultAmount: 1 },
      { itemId: flour?.id, defaultAmount: 1 },
    ])
  })

  it('user can create an item from the Not in a recipe view search', async () => {
    // Given the "not in a recipe" view and a recipe with Milk
    const milk = await makeItem('Milk')
    const recipe = await createRecipe({
      name: 'Pancakes',
      items: [{ itemId: milk.id, defaultAmount: 2 }],
    })
    await makeItem('Salt')
    renderAt('/?groupBy=recipe&id=unsorted&q=Flour')
    expect(await screen.findByText(/Nothing matches/)).toBeInTheDocument()

    // When the user creates Flour
    await createFromSearch('Flour')

    // Then Flour is created, and no recipe changes
    await waitFor(async () => {
      expect(await itemNamed('Flour')).toBeDefined()
    })
    expect((await db.recipes.get(recipe.id))?.items).toEqual([
      { itemId: milk.id, defaultAmount: 2 },
    ])
  })

  it('user sees a message when adding the new item to the recipe fails', async () => {
    const rejections = watchUnhandledRejections()
    try {
      // Given the Pancakes recipe view, and a database that refuses the
      // recipe write
      const milk = await makeItem('Milk')
      const recipe = await createRecipe({
        name: 'Pancakes',
        items: [{ itemId: milk.id, defaultAmount: 2 }],
      })
      renderAt(`/?groupBy=recipe&id=${recipe.id}&q=Flour`)
      expect(await screen.findByText(/Nothing matches/)).toBeInTheDocument()
      vi.spyOn(db.recipes, 'update').mockRejectedValueOnce(
        new Error('disk full'),
      )

      // When the user creates Flour
      await createFromSearch('Flour')

      // Then a message says the change was not saved
      expect(
        await screen.findByText('Could not save the change. Please try again.'),
      ).toBeInTheDocument()
      // And the item is created, but the recipe is unchanged
      expect(await itemNamed('Flour')).toBeDefined()
      expect((await db.recipes.get(recipe.id))?.items).toEqual([
        { itemId: milk.id, defaultAmount: 2 },
      ])
      await rejections.settle()
      expect(rejections.list).toEqual([])
    } finally {
      rejections.stop()
    }
  })
})
