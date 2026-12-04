// Every create path of a page stores the typed name under the APP language
// (catalog names, plan task F.2; owner decision 2026-12-01). Local mode, so
// the new row is read back from Dexie.
//
// Each test runs in an EN app and types a HAN name. Before F.2 a create sent
// `name` only, and the write rule guessed the language from the text
// (`namesFromLegacyName`): a Han name became `{ tw }`. So `{ en: … }` here
// proves the page sent the map from the field. (A Han name in a TW app would
// pass with or without F.2.) The dialogs themselves, in both directions, are
// in `components/catalogNames.create.test.tsx`.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createRecipe,
  createShelf,
  createTagType,
  createVendor,
} from '@/db/operations'
import i18n from '@/i18n'
import { routeTree } from '@/routeTree.gen'
import { createInAddItemDialog } from '@/test/addItemDialog'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID, TagColor } from '@/types'

const renderAt = (from: string, path: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [from, path] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const HAN = '牛奶'

/** Types into the one name field of the open dialog and presses `submit`. */
async function fillDialog(submit: string | RegExp) {
  const user = userEvent.setup()
  const dialog = await screen.findByRole('dialog')
  // A tag, tag type or vendor name is a combobox for a manager (the
  // template list, catalog names task P.2); a recipe or shelf name is not
  const field =
    within(dialog).queryByRole('combobox', { name: 'Name' }) ??
    within(dialog).getByRole('textbox', { name: 'Name' })
  await user.type(field, HAN)
  await user.click(within(dialog).getByRole('button', { name: submit }))
}

/** Opens the list toolbar's search, types the name and presses Enter. */
async function createFromSearch() {
  const user = userEvent.setup()
  const main = await screen.findByRole('main', {}, APP_LOAD_WAIT)
  await user.click(
    await within(main).findByRole(
      'button',
      { name: /toggle search/i },
      APP_LOAD_WAIT,
    ),
  )
  await user.type(
    await within(main).findByPlaceholderText(
      i18n.t('itemListToolbar.searchPlaceholder'),
    ),
    HAN,
  )
  await user.keyboard('{Enter}')
  // Since the search Create design a search Create opens Add Item
  await createInAddItemDialog(user, HAN)
}

async function expectNewItemNames() {
  await waitFor(async () => {
    const item = (await db.items.toArray()).find((i) => i.name === HAN)
    expect(item?.names).toEqual({ en: HAN })
  })
}

describe(
  'create paths store the name under the app language (F.2)',
  APP_TEST_TIMEOUT,
  () => {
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

    describe('Settings › Tags', () => {
      it('user creates a tag type and it is stored under EN', async () => {
        renderAt('/settings/household', '/settings/household/tags')
        await userEvent
          .setup()
          .click(
            await screen.findByRole(
              'button',
              { name: 'New Tag Type' },
              APP_LOAD_WAIT,
            ),
          )
        await fillDialog(/^save$/i)
        await waitFor(async () =>
          expect((await db.tagTypes.toArray())[0]?.names).toEqual({ en: HAN }),
        )
      })

      it('user adds a tag and it is stored under EN', async () => {
        await createTagType({ name: 'Category', color: TagColor.blue })
        renderAt('/settings/household', '/settings/household/tags')
        await userEvent
          .setup()
          .click(
            await screen.findByRole(
              'button',
              { name: /new tag$/i },
              APP_LOAD_WAIT,
            ),
          )
        await fillDialog(/^save$/i)
        await waitFor(async () =>
          expect((await db.tags.toArray())[0]?.names).toEqual({ en: HAN }),
        )
      })
    })

    it('user adds a shelf on Settings › Shelves and it is stored under EN', async () => {
      renderAt('/settings/household', '/settings/household/shelves')
      await userEvent
        .setup()
        .click(
          await screen.findByRole(
            'button',
            { name: 'Add shelf' },
            APP_LOAD_WAIT,
          ),
        )
      await fillDialog('Create Shelf')
      await waitFor(async () =>
        expect((await db.shelves.toArray())[0]?.names).toEqual({ en: HAN }),
      )
    })

    describe('the item page tabs', () => {
      const seedItem = () =>
        createItem({
          name: 'Flour',
          targetUnit: 'package',
          consumeAmount: 1,
          tagIds: [],
        })
      const open = (id: string, tab: string) => {
        sessionStorage.setItem('app-navigation-history', JSON.stringify(['/']))
        renderAt('/', `/items/${id}/${tab}`)
      }

      it('user creates a tag on the Tags tab and it is stored under EN', async () => {
        await createTagType({ name: 'Category', color: TagColor.blue })
        const item = await seedItem()
        open(item.id, 'tags')
        await userEvent
          .setup()
          .click(
            await screen.findByRole(
              'button',
              { name: 'New Tag' },
              APP_LOAD_WAIT,
            ),
          )
        await fillDialog('Add Tag')
        await waitFor(async () =>
          expect((await db.tags.toArray())[0]?.names).toEqual({ en: HAN }),
        )
      })

      it('user creates a tag type on the Tags tab and it is stored under EN', async () => {
        const item = await seedItem()
        open(item.id, 'tags')
        await userEvent
          .setup()
          .click(
            await screen.findByRole(
              'button',
              { name: 'New Tag Type' },
              APP_LOAD_WAIT,
            ),
          )
        await fillDialog(/^add$/i)
        await waitFor(async () =>
          expect((await db.tagTypes.toArray())[0]?.names).toEqual({ en: HAN }),
        )
      })

      it('user creates a vendor on the Vendors tab and it is stored under EN', async () => {
        const item = await seedItem()
        open(item.id, 'vendors')
        await userEvent
          .setup()
          .click(
            await screen.findByRole(
              'button',
              { name: 'New Vendor' },
              APP_LOAD_WAIT,
            ),
          )
        await fillDialog('Add Vendor')
        await waitFor(async () =>
          expect((await db.vendors.toArray())[0]?.names).toEqual({ en: HAN }),
        )
      })

      it('user creates a recipe on the Recipes tab and it is stored under EN', async () => {
        const item = await seedItem()
        open(item.id, 'recipes')
        await userEvent
          .setup()
          .click(
            await screen.findByRole(
              'button',
              { name: 'New Recipe' },
              APP_LOAD_WAIT,
            ),
          )
        await fillDialog('Add Recipe')
        await waitFor(async () =>
          expect((await db.recipes.toArray())[0]?.names).toEqual({ en: HAN }),
        )
      })
    })

    describe('create from search', () => {
      it('user creates an item from a vendor Items tab and it is stored under EN', async () => {
        const vendor = await createVendor('Costco')
        renderAt(
          '/settings/household',
          `/settings/household/vendors/${vendor.id}/items`,
        )
        await createFromSearch()
        await expectNewItemNames()
      })

      it('user creates an item from a tag Items tab and it is stored under EN', async () => {
        const tagType = await createTagType({
          name: 'Category',
          color: TagColor.blue,
        })
        const tag = await db.tags.add({
          id: 'tag-dairy',
          name: 'Dairy',
          names: { en: 'Dairy' },
          typeId: tagType.id,
        })
        renderAt('/settings/household', `/settings/household/tags/${tag}/items`)
        await createFromSearch()
        await expectNewItemNames()
      })

      it('user creates an item from a recipe Items tab and it is stored under EN', async () => {
        const recipe = await createRecipe({ name: 'Pancakes' })
        renderAt(
          '/settings/household',
          `/settings/household/recipes/${recipe.id}/items`,
        )
        await createFromSearch()
        await expectNewItemNames()
      })

      it('user creates an item from a shelf Items tab and it is stored under EN', async () => {
        const shelf = await createShelf({
          name: 'Breakfast',
          type: 'selection',
          order: 0,
          itemIds: [],
        })
        renderAt(
          '/settings/household',
          `/settings/household/shelves/${shelf.id}/items`,
        )
        await createFromSearch()
        await expectNewItemNames()
      })

      it('user creates an item from the pantry shelf view and it is stored under EN', async () => {
        const shelf = await createShelf({
          name: 'Breakfast',
          type: 'selection',
          order: 0,
          itemIds: [],
        })
        renderAt('/', `/?groupBy=shelf&id=${shelf.id}`)
        await createFromSearch()
        await expectNewItemNames()
      })

      it('user creates an item from a cart and it is stored under EN', async () => {
        renderAt('/shopping', '/shopping/no-vendor')
        await createFromSearch()
        await expectNewItemNames()
      })
    })
  },
)
