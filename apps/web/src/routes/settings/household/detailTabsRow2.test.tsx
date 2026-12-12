// The tag, vendor, recipe and shelf pages have their tabs in row 2, under
// the top bar, the same as the item page (design guide, *Patterns ›
// Detail Page Top Bar*; owner request 2026-12-07). Row 1 keeps back, the
// title and Save. Until 2026-12-07 the tabs were icon links at the end of
// row 1.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'

const renderAt = (path: string) => {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const PAGES = [
  {
    page: 'tag',
    nav: 'Tag sections',
    tabs: ['Info', 'Items'],
    open: async () => {
      const type = await createTagType({ name: 'Storage' })
      const tag = await createTag({ name: 'Fridge', typeId: type.id })
      return `/settings/household/tags/${tag.id}`
    },
  },
  {
    page: 'vendor',
    nav: 'Vendor sections',
    tabs: ['Info', 'Items', 'Notes'],
    open: async () =>
      `/settings/household/vendors/${(await createVendor('Costco')).id}`,
  },
  {
    page: 'recipe',
    nav: 'Recipe sections',
    tabs: ['Info', 'Items', 'Notes'],
    open: async () =>
      `/settings/household/recipes/${(await createRecipe({ name: 'Soup' })).id}`,
  },
  {
    page: 'selection shelf',
    nav: 'Shelf sections',
    tabs: ['Info', 'Items', 'Notes'],
    open: async () => {
      const shelf = await createShelf({
        name: 'Breakfast',
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      return `/settings/household/shelves/${shelf.id}`
    },
  },
  {
    page: 'filter shelf',
    nav: 'Shelf sections',
    tabs: ['Info', 'Filters', 'Notes'],
    open: async () => {
      const shelf = await createShelf({
        name: 'Snacks',
        type: 'filter',
        order: 0,
        filterConfig: {},
      })
      return `/settings/household/shelves/${shelf.id}`
    },
  },
] as const

describe('settings detail pages - tabs in row 2', () => {
  beforeEach(async () => {
    await Promise.all([
      db.vendors.clear(),
      db.recipes.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
      db.shelves.clear(),
      db.items.clear(),
    ])
    sessionStorage.clear()
  })

  it.each(
    PAGES,
  )('user sees the $page tabs in the second row and Save in the first', async ({
    nav,
    tabs,
    open,
  }) => {
    // Given the page's Info tab
    renderAt(await open())

    // Then the tabs are a named row of their own, in order, Info open
    const tabRow = await screen.findByRole('navigation', { name: nav })
    const links = within(tabRow).getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual([...tabs])
    expect(within(tabRow).getByRole('link', { name: 'Info' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    // And the row is NOT inside the top bar (row 1)
    expect(tabRow.closest('[data-toolbar-row]')).toBeNull()

    // And Save is in row 1, and row 1 holds no tab link
    const save = await screen.findByRole('button', { name: 'Save' })
    const row1 = save.closest('[data-toolbar-row="row1"]') as HTMLElement
    expect(row1).not.toBeNull()
    for (const tab of tabs) {
      expect(
        within(row1).queryByRole('link', { name: tab }),
      ).not.toBeInTheDocument()
    }

    // And the tab row comes right after row 1
    expect(row1.nextElementSibling).toBe(tabRow)
  })

  it('user sees the shelf type badge in the first row, not with the tabs', async () => {
    // Given a filter shelf
    const shelf = await createShelf({
      name: 'Snacks',
      type: 'filter',
      order: 0,
      filterConfig: {},
    })
    renderAt(`/settings/household/shelves/${shelf.id}`)

    // Then its type badge ("Filter") is in row 1, not in the tab row
    const tabRow = await screen.findByRole('navigation', {
      name: 'Shelf sections',
    })
    const badge = screen.getByText('Filter')
    expect(badge.closest('[data-toolbar-row="row1"]')).not.toBeNull()
    expect(tabRow).not.toContainElement(badge)
  })
})
