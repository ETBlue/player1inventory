// The four Settings Items tabs (tag, vendor, recipe, shelf): a search that
// finds nothing says so and names the query (design guide *Patterns ›
// Search*, *When nothing matches*). Until 2026-12-10 they showed nothing at
// all for a search with no match, and the filter message only for filters.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { TagColor } from '@/types'

let queryClient: QueryClient

beforeEach(async () => {
  await db.items.clear()
  await db.itemStocks.clear()
  await db.tags.clear()
  await db.tagTypes.clear()
  await db.vendors.clear()
  await db.recipes.clear()
  await db.shelves.clear()
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

function renderAt(url: string) {
  const history = createMemoryHistory({ initialEntries: [url] })
  const router = createRouter({ routeTree, history })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

const makeMilk = () =>
  createItem({
    name: 'Milk',
    targetUnit: 'package',
    targetQuantity: 2,
    refillThreshold: 1,
    packedQuantity: 0,
    unpackedQuantity: 0,
    consumeAmount: 1,
    tagIds: [],
    vendorIds: [],
  })

const tabs: { tab: string; url: () => Promise<string> }[] = [
  {
    tab: 'tag',
    url: async () => {
      const type = await createTagType({
        name: 'Category',
        color: TagColor.blue,
      })
      const tag = await createTag({ name: 'Dairy', typeId: type.id })
      return `/settings/household/tags/${tag.id}/items`
    },
  },
  {
    tab: 'vendor',
    url: async () => {
      const vendor = await createVendor('Costco')
      return `/settings/household/vendors/${vendor.id}/items`
    },
  },
  {
    tab: 'recipe',
    url: async () => {
      const recipe = await createRecipe({ name: 'Pancakes' })
      return `/settings/household/recipes/${recipe.id}/items`
    },
  },
  {
    tab: 'shelf',
    url: async () => {
      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      return `/settings/household/shelves/${shelf.id}/items`
    },
  },
]

describe('Settings Items tabs: a search that finds nothing', () => {
  for (const { tab, url } of tabs) {
    it(`user sees the ${tab} Items tab name the search that found nothing, and can clear it`, async () => {
      // Given Milk in the catalog, and the tab searched for a name nothing has
      await makeMilk()
      const router = renderAt(`${await url()}?q=pizza`)

      // Then the tab says the search found nothing and names the query
      expect(
        await screen.findByText('Nothing matches “pizza”'),
      ).toBeInTheDocument()
      expect(
        screen.queryByText('No items match the current filters'),
      ).not.toBeInTheDocument()

      // When the user presses Clear the search
      await userEvent.click(
        screen.getByRole('button', { name: 'Clear the search' }),
      )

      // Then the search is gone and Milk is listed again
      await waitFor(() =>
        expect(router.state.location.search).not.toHaveProperty('q'),
      )
      expect(await screen.findByText('Milk')).toBeInTheDocument()
      expect(
        screen.queryByText('Nothing matches “pizza”'),
      ).not.toBeInTheDocument()
    })
  }
})
