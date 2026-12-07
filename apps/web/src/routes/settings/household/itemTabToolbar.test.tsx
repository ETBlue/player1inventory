import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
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

// The toolbar of a Settings item tab stays on screen while the list scrolls
// (bulk edit polish, decision BP6, owner answer P6). The tab lives inside
// the page's scroll area, so its toolbar rows are `sticky top-0`, with the
// 1px line inside the sticky block.

let queryClient: QueryClient

beforeEach(async () => {
  await Promise.all([
    db.items.clear(),
    db.itemStocks.clear(),
    db.tags.clear(),
    db.tagTypes.clear(),
    db.vendors.clear(),
    db.recipes.clear(),
    db.shelves.clear(),
  ])
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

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

const tabs = [
  {
    name: 'shelf items',
    path: async () => {
      const milk = await makeMilk()
      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: [milk.id],
      })
      return `/settings/household/shelves/${shelf.id}/items`
    },
  },
  {
    name: 'vendor items',
    path: async () => {
      await makeMilk()
      const vendor = await createVendor('Corner shop')
      return `/settings/household/vendors/${vendor.id}/items`
    },
  },
  {
    name: 'recipe items',
    path: async () => {
      const milk = await makeMilk()
      const recipe = await createRecipe({
        name: 'Breakfast',
        items: [{ itemId: milk.id, defaultAmount: 1 }],
      })
      return `/settings/household/recipes/${recipe.id}/items`
    },
  },
  {
    name: 'tag items',
    path: async () => {
      await makeMilk()
      const tagType = await createTagType({
        name: 'Category',
        color: TagColor.blue,
      })
      const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
      return `/settings/household/tags/${tag.id}/items`
    },
  },
] as const

describe.each(tabs)('Settings $name tab toolbar', (tab) => {
  it('user keeps the search button on screen: the toolbar rows are sticky', async () => {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: [await tab.path()] }),
    })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    const search = await screen.findByRole('button', {
      name: 'Toggle search',
    })
    const sticky = search.closest('.sticky') as HTMLElement
    expect(sticky).not.toBeNull()
    expect(sticky).toHaveClass('top-0', 'bg-background-base')
    // The 1px line under the toolbar is inside the sticky block
    expect(sticky.lastElementChild).toHaveClass('h-px', 'bg-accessory-default')
    // The row has the row 2 look: no background, no border
    const row2 = search.closest('[data-toolbar-row]')
    expect(row2).toHaveAttribute('data-toolbar-row', 'row2')
    expect(row2).not.toHaveClass('bg-background-surface')
    expect(row2).not.toHaveClass('border-b-2')
  })
})
