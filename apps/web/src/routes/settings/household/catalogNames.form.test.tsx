// The one name field of the settings detail pages, saved through the page
// (catalog names, plan task D.5). Local mode, so the saved map is read back
// from Dexie. Each test runs in a TW app with a row that has both names. A
// page that does not pass the form's map to the hook (`newNames`) saves only
// `name`; the local write rule then sets the language of the TEXT. So each
// test types a Latin name into the TW field: with only `name` sent, it would
// replace the EN name instead.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
import { TagColor } from '@/types'

const renderAt = (path: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const history = createMemoryHistory({
    initialEntries: ['/settings/household', path],
  })
  const router = createRouter({ routeTree, history })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

// The shelf page's Save is English in both languages (hardcoded text)
const SAVE = /^(存檔|Save)$/

async function retype(field: HTMLElement, text: string) {
  const user = userEvent.setup()
  await user.clear(field)
  await user.type(field, text)
  await user.click(screen.getByRole('button', { name: SAVE }))
}

describe(
  'settings name fields saved in a TW app (D.5)',
  APP_TEST_TIMEOUT,
  () => {
    beforeEach(async () => {
      await Promise.all([
        db.shelves.clear(),
        db.recipes.clear(),
        db.vendors.clear(),
        db.tags.clear(),
        db.tagTypes.clear(),
      ])
      sessionStorage.clear()
      await i18n.changeLanguage('tw')
    })

    afterEach(async () => {
      await i18n.changeLanguage('en')
    })

    it('user renames a vendor in TW and the EN name stays', async () => {
      const vendor = await createVendor({
        name: 'Costco',
        names: { en: 'Costco', tw: '好市多' },
      })
      renderAt(`/settings/household/vendors/${vendor.id}`)
      const field = await screen.findByDisplayValue('好市多', {}, APP_LOAD_WAIT)
      await retype(field, 'COSTCO')
      await waitFor(async () =>
        expect((await db.vendors.get(vendor.id))?.names).toEqual({
          en: 'Costco',
          tw: 'COSTCO',
        }),
      )
    })

    it('user renames a recipe in TW and the EN name stays', async () => {
      const recipe = await createRecipe({
        name: 'Pancakes',
        names: { en: 'Pancakes', tw: '鬆餅' },
      })
      renderAt(`/settings/household/recipes/${recipe.id}`)
      const field = await screen.findByDisplayValue('鬆餅', {}, APP_LOAD_WAIT)
      await retype(field, 'Pancake Bar')
      await waitFor(async () =>
        expect((await db.recipes.get(recipe.id))?.names).toEqual({
          en: 'Pancakes',
          tw: 'Pancake Bar',
        }),
      )
    })

    it('user renames a tag in TW and the EN name stays', async () => {
      const tagType = await createTagType({
        name: 'Category',
        names: { en: 'Category', tw: '類別' },
        color: TagColor.blue,
      })
      const tag = await createTag({
        name: 'Dairy',
        names: { en: 'Dairy', tw: '乳製品' },
        typeId: tagType.id,
      })
      renderAt(`/settings/household/tags/${tag.id}`)
      const field = await screen.findByDisplayValue('乳製品', {}, APP_LOAD_WAIT)
      await retype(field, 'Dairy TW')
      await waitFor(async () =>
        expect((await db.tags.get(tag.id))?.names).toEqual({
          en: 'Dairy',
          tw: 'Dairy TW',
        }),
      )
    })

    it('user renames a tag type in TW and the EN name stays', async () => {
      // Given a tag type with both names
      const tagType = await createTagType({
        name: 'Category',
        names: { en: 'Category', tw: '類別' },
        color: TagColor.blue,
      })
      renderAt('/settings/household/tags')

      // When the user opens its edit dialog and types a Latin TW name
      const user = userEvent.setup()
      await user.click(
        await screen.findByRole('button', { name: /^編輯/ }, APP_LOAD_WAIT),
      )
      const dialog = await screen.findByRole('dialog')
      const field = await within(dialog).findByDisplayValue('類別')
      await user.clear(field)
      await user.type(field, 'Kind')
      await user.click(within(dialog).getByRole('button', { name: SAVE }))

      // Then only the TW name changed
      await waitFor(async () =>
        expect((await db.tagTypes.get(tagType.id))?.names).toEqual({
          en: 'Category',
          tw: 'Kind',
        }),
      )
    })

    it('user renames a shelf in TW and the EN name stays', async () => {
      const shelf = await createShelf({
        name: 'Breakfast',
        names: { en: 'Breakfast', tw: '早餐' },
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      renderAt(`/settings/household/shelves/${shelf.id}`)
      const field = await screen.findByDisplayValue('早餐', {}, APP_LOAD_WAIT)
      await retype(field, 'Brunch')
      await waitFor(async () =>
        expect((await db.shelves.get(shelf.id))?.names).toEqual({
          en: 'Breakfast',
          tw: 'Brunch',
        }),
      )
    })

    it('user sees an empty shelf name field with the EN name as placeholder', async () => {
      const shelf = await createShelf({
        name: 'Breakfast',
        names: { en: 'Breakfast' },
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      renderAt(`/settings/household/shelves/${shelf.id}`)
      const field = await screen.findByPlaceholderText(
        'Breakfast',
        {},
        APP_LOAD_WAIT,
      )
      expect(field).toHaveValue('')
      expect(screen.getByRole('button', { name: SAVE })).toBeDisabled()
    })
  },
)
