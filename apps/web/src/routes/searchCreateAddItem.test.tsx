// A search Create opens Add Item on all seven item searches: the Pantry list,
// and the six that used to create at once (search Create design,
// docs/features/items/2026-12-04-search-create-add-item-design.md). For each
// place: a template pick reaches the item, the item still ends up where it
// did before (the page's tag, vendor, recipe, shelf; stocked or catalog
// only), and Cancel writes nothing. Local mode, read back from Dexie.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import i18n from '@/i18n'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID, type Item, TagColor } from '@/types'

const renderAt = (path: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const stocksHere = (itemId: string) =>
  db.itemStocks
    .where('locationId')
    .equals(DEFAULT_LOCATION_ID)
    .filter((row) => row.itemId === itemId)
    .count()

interface Place {
  name: string
  /** Seeds the page's own row and returns the page path (without `?q=`) */
  setup: () => Promise<{ path: string; check: (item: Item) => Promise<void> }>
  /** The Pantry list opens the new item's page after Create; the others stay */
  opensItemPage?: boolean
}

const PLACES: Place[] = [
  {
    // The first place that opened Add Item from a search; in this list since
    // the item create audit (2026-12-09), so all seven are checked the same way
    name: 'Pantry list',
    opensItemPage: true,
    setup: async () => ({
      path: '/',
      check: async (item) => {
        expect(await stocksHere(item.id)).toBe(1)
      },
    }),
  },
  {
    name: 'Settings › tag › Items',
    setup: async () => {
      const type = await createTagType({
        name: 'Category',
        color: TagColor.blue,
      })
      const tag = await createTag({ name: 'Dairy', typeId: type.id })
      return {
        path: `/settings/household/tags/${tag.id}/items`,
        check: async (item) => {
          expect(item.tagIds).toContain(tag.id)
          expect(await db.itemStocks.count()).toBe(0)
        },
      }
    },
  },
  {
    name: 'Settings › vendor › Items',
    setup: async () => {
      const vendor = await createVendor('Costco')
      return {
        path: `/settings/household/vendors/${vendor.id}/items`,
        check: async (item) => {
          expect(item.vendorIds).toEqual([vendor.id])
          expect(await db.itemStocks.count()).toBe(0)
        },
      }
    },
  },
  {
    name: 'Settings › recipe › Items',
    setup: async () => {
      const recipe = await createRecipe({ name: 'Pancakes' })
      return {
        path: `/settings/household/recipes/${recipe.id}/items`,
        check: async (item) => {
          await waitFor(async () =>
            expect(
              (await db.recipes.get(recipe.id))?.items.map((r) => r.itemId),
            ).toEqual([item.id]),
          )
          // The Milk template's consume amount is the recipe amount
          expect((await db.recipes.get(recipe.id))?.items[0]).toEqual({
            itemId: item.id,
            defaultAmount: 250,
          })
          expect(await db.itemStocks.count()).toBe(0)
        },
      }
    },
  },
  {
    name: 'Settings › shelf › Items',
    setup: async () => {
      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      return {
        path: `/settings/household/shelves/${shelf.id}/items`,
        check: async (item) => {
          await waitFor(async () =>
            expect((await db.shelves.get(shelf.id))?.itemIds).toEqual([
              item.id,
            ]),
          )
          expect(await db.itemStocks.count()).toBe(0)
        },
      }
    },
  },
  {
    name: 'Pantry › shelf view',
    setup: async () => {
      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      return {
        path: `/?groupBy=shelf&id=${shelf.id}`,
        check: async (item) => {
          await waitFor(async () =>
            expect((await db.shelves.get(shelf.id))?.itemIds).toEqual([
              item.id,
            ]),
          )
          expect(await stocksHere(item.id)).toBe(1)
        },
      }
    },
  },
  {
    name: 'Shopping › vendor cart',
    setup: async () => {
      const vendor = await createVendor('Costco')
      return {
        path: `/shopping/${vendor.id}`,
        check: async (item) => {
          expect(item.vendorIds).toEqual([vendor.id])
          expect(await stocksHere(item.id)).toBe(1)
          // Not put into the cart, as before
          expect(await db.cartItems.count()).toBe(0)
        },
      }
    },
  },
]

// The search row's Create. On an empty Pantry the empty state has a second
// "Create item" button (shown text "Create item", not "Create").
const findSearchCreate = async () => {
  const buttons = await screen.findAllByRole(
    'button',
    { name: 'Create item' },
    APP_LOAD_WAIT,
  )
  const button = buttons.find((b) => b.textContent === 'Create')
  if (!button) throw new Error('no search Create button')
  return button
}

const withQuery = (path: string, q: string) =>
  `${path}${path.includes('?') ? '&' : '?'}q=${encodeURIComponent(q)}`

describe('search Create opens Add Item', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.shelves.clear(),
      db.recipes.clear(),
      db.vendors.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
      db.shoppingCarts.clear(),
      db.cartItems.clear(),
    ])
    await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
    sessionStorage.clear()
    localStorage.setItem('e2e-skip-onboarding', 'true')
    await i18n.changeLanguage('en')
  })

  it.each(
    PLACES,
  )('user on $name creates an item from a template, and it lands where it did before', async ({
    setup,
    opensItemPage,
  }) => {
    // Given the page searched for "mil", which no item has
    const { path, check } = await setup()
    renderAt(withQuery(path, 'mil'))
    const user = userEvent.setup()

    // When the user presses Create
    await user.click(await findSearchCreate())

    // Then Add Item opens with the typed name
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    expect(
      within(dialog).getByRole('combobox', { name: /^name$/i }),
    ).toHaveValue('mil')

    // When the user picks the Milk template and presses Create. findByRole:
    // the template loads on demand (over 600 rows), and on a loaded machine the
    // option was not there yet when the dialog opened
    await user.click(
      await within(dialog).findByRole('option', { name: 'Milk · 牛奶' }),
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Create "Milk"' }),
    )

    // Then the item has the template's names and units. 5 s, not the 1 s
    // default: under a load average of 50 the save took longer than 1 s
    // (PR #701 pre-push runs)
    await waitFor(async () => expect(await db.items.count()).toBe(1), {
      timeout: 5_000,
    })
    const [item] = await db.items.toArray()
    if (!item) throw new Error('no item')
    expect(item.names).toEqual({ en: 'Milk', tw: '牛奶' })
    expect(item.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    expect(item.consumeAmount).toBe(250)
    // And it is where the page put it before
    await check(item)
    // And the dialog closed
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // And the page stays (the Pantry list opens the item page, as before)
    if (!opensItemPage) {
      expect(
        screen.getByRole('button', { name: /toggle search/i }),
      ).toBeInTheDocument()
    }
  })

  it.each(
    PLACES,
  )('user on $name presses Cancel in Add Item and nothing is written', async ({
    setup,
  }) => {
    // Given the page searched for "Oat", which no item has
    const { path } = await setup()
    renderAt(withQuery(path, 'Oat'))
    const user = userEvent.setup()

    // When the user presses Create, then Cancel
    await user.click(await findSearchCreate())
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    // Then the dialog closes and nothing is created
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(await db.items.count()).toBe(0)
    expect(await db.itemStocks.count()).toBe(0)
  })
  it.each(
    PLACES,
  )('user on $name presses Enter in the search and Add Item opens with the typed name', async ({
    setup,
  }) => {
    // Given the page searched for "Oat", which no item has
    const { path } = await setup()
    renderAt(withQuery(path, 'Oat'))
    const user = userEvent.setup()
    const search = await screen.findByPlaceholderText(
      'Search items...',
      {},
      APP_LOAD_WAIT,
    )

    // When the user presses Enter in the search box
    await user.type(search, '{Enter}')

    // Then Add Item opens with the typed name, and nothing is written yet
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    expect(
      within(dialog).getByRole('combobox', { name: /^name$/i }),
    ).toHaveValue('Oat')
    expect(await db.items.count()).toBe(0)
  })

  it.each(
    PLACES,
  )('user on $name confirms a word with the IME Enter, and Add Item stays closed', async ({
    setup,
  }) => {
    // Given the page searched for "牛奶", which no item has
    const { path } = await setup()
    renderAt(withQuery(path, '牛奶'))
    const search = await screen.findByPlaceholderText(
      'Search items...',
      {},
      APP_LOAD_WAIT,
    )
    // The Create button is there, so the search is ready for Enter
    expect(await findSearchCreate()).toBeInTheDocument()

    // When Enter comes while the IME composes (isComposing; Safari sends
    // keyCode 229 instead), the Enter that picks the characters
    fireEvent.keyDown(search, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(search, { key: 'Enter', keyCode: 229 })
    // And Escape while the IME composes, which only cancels the composition
    fireEvent.keyDown(search, { key: 'Escape', isComposing: true })

    // Then Add Item does not open, and the search text stays
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(search).toHaveValue('牛奶')
  })
})
