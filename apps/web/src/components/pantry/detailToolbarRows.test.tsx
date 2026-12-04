import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createRecipe,
  createShelf,
  createVendor,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'

// The shelf, vendor and recipe detail views have two toolbar rows (bulk
// edit items, design B2, owner Q1; plan task B.8). Row 1: the location
// switcher (phone), Back, the title and the settings link. Row 2: the item
// list toolbar (sort, relations, search) with Select at its end.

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
      </QueryClientProvider>
    </ApolloProvider>,
  )
}

const views = [
  {
    name: 'shelf view',
    settings: 'Shelf settings',
    setup: async () => {
      const item = await createItem({
        name: 'Milk',
        targetUnit: 'package',
        consumeAmount: 1,
        tagIds: [],
      })
      const shelf = await createShelf({
        name: 'Dairy',
        type: 'selection',
        order: 0,
        itemIds: [item.id],
      })
      return `/?groupBy=shelf&id=${shelf.id}`
    },
  },
  {
    name: 'vendor view',
    settings: 'Vendor settings',
    setup: async () => {
      const vendor = await createVendor('Dairy')
      await createItem({
        name: 'Milk',
        targetUnit: 'package',
        consumeAmount: 1,
        tagIds: [],
        vendorIds: [vendor.id],
      })
      return `/?groupBy=vendor&id=${vendor.id}`
    },
  },
  {
    name: 'recipe view',
    settings: 'Recipe settings',
    setup: async () => {
      const item = await createItem({
        name: 'Milk',
        targetUnit: 'package',
        consumeAmount: 1,
        tagIds: [],
      })
      const recipe = await createRecipe({
        name: 'Dairy',
        items: [{ itemId: item.id, defaultAmount: 1 }],
      })
      return `/?groupBy=recipe&id=${recipe.id}`
    },
  },
] as const

describe.each(views)('$name toolbar rows', (view) => {
  it('user sees the title and the settings link in the first row, and the sort in the second', async () => {
    // Given a detail view with one item
    renderAt(await view.setup())
    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Dairy',
    })

    // The first row holds the title, Back and the settings link
    const row1 = heading.parentElement as HTMLElement
    expect(row1).toContainElement(
      screen.getByRole('link', { name: view.settings }),
    )
    expect(row1).toContainElement(
      screen.getByRole('button', { name: /go back/i }),
    )

    // The sort control is not in that row, and comes after it
    const sort = screen.getByRole('button', { name: /sort by/i })
    expect(row1).not.toContainElement(sort)
    expect(
      row1.compareDocumentPosition(sort) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
})
