// The "Other languages" fold of the six edit forms (catalog names, plan task
// F.2; design *The form*, decisions D3, D5 and D17).
//
// Local mode, so the saved map is read back from Dexie. Each test runs in an
// EN app, so the fold holds the TW field. The tests type a LATIN name into
// the TW field: if a form sent only `name`, the local write rule would take
// the text for EN and replace the EN name. So "the map has both" proves the
// whole map was sent.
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
  createTag,
  createTagType,
  createVendor,
  getItem,
} from '@/db/operations'
import i18n from '@/i18n'
import { routeTree } from '@/routeTree.gen'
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

const SAVE = /^save$/i
// The TW input in the fold. Its visible label is the language; its name
// also says which field (`common.nameInLanguage`).
const TW_FIELD = 'Name (Traditional Chinese)'

/** Opens the fold of the field and types `text` into its TW input. */
async function typeInFold(text: string, scope: HTMLElement = document.body) {
  const user = userEvent.setup()
  await user.click(within(scope).getByText(/^other languages/i))
  const field = within(scope).getByRole('textbox', { name: TW_FIELD })
  await user.clear(field)
  await user.type(field, text)
}

/**
 * The item name field and its own fold. The item Info tab has three folds
 * (the name and the two units, task F.3), so its tests look in this one.
 */
function itemNameField(): HTMLElement {
  // The nearest ancestor that holds a fold is the field's own root
  let node = screen.getByRole('combobox', { name: /^name$/i }).parentElement
  while (node && !node.querySelector(':scope > details')) {
    node = node.parentElement
  }
  if (!node) throw new Error('the name field has no fold')
  return node
}

/** Waits for the page, by the value of its app-language (EN) field. */
const waitForPage = (enName: string) =>
  screen.findByDisplayValue(enName, {}, APP_LOAD_WAIT)

async function expectUnsavedDialog() {
  await userEvent.setup().click(screen.getByRole('button', { name: /back/i }))
  expect(
    await screen.findByRole('heading', { name: /unsaved changes/i }),
  ).toBeInTheDocument()
}

describe(
  'the other-languages fold of the edit forms (F.2)',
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
      ])
      await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
      sessionStorage.clear()
      await i18n.changeLanguage('en')
    })

    describe('the item Info tab', () => {
      const seed = (names: { en?: string; tw?: string }) =>
        createItem({
          name: names.en ?? names.tw ?? '',
          names,
          targetUnit: 'package',
          consumeAmount: 1,
          tagIds: [],
        })
      const open = (id: string) => {
        sessionStorage.setItem('app-navigation-history', JSON.stringify(['/']))
        renderAt('/', `/items/${id}`)
      }

      it('user can edit the other language in the fold and save both names', async () => {
        // Given an item with both names
        const item = await seed({ en: 'Milk', tw: '牛奶' })
        open(item.id)
        await waitForPage('Milk')

        // When the user changes only the TW name in the fold and saves
        await typeInFold('Oat milk', itemNameField())
        await userEvent
          .setup()
          .click(screen.getByRole('button', { name: SAVE }))

        // Then the item keeps its EN name and has the new TW name
        await waitFor(async () =>
          expect((await getItem(item.id))?.names).toEqual({
            en: 'Milk',
            tw: 'Oat milk',
          }),
        )
      })

      it('user sees the unsaved changes dialog after a change in the fold only', async () => {
        const item = await seed({ en: 'Milk', tw: '牛奶' })
        open(item.id)
        await waitForPage('Milk')

        await typeInFold('Oat milk', itemNameField())

        await expectUnsavedDialog()
      })

      it('user can save an item whose only name is in the other language', async () => {
        // Given an item with a TW name only: the EN field is empty, with the
        // TW name as its placeholder
        const item = await seed({ tw: '牛奶' })
        open(item.id)
        const enField = await screen.findByPlaceholderText(
          '牛奶',
          {},
          APP_LOAD_WAIT,
        )
        expect(enField).toHaveValue('')
        // And the empty EN field is not an error (D5)
        expect(screen.queryByText(/required/i)).not.toBeInTheDocument()

        // When the user changes the TW name and saves
        await typeInFold('鮮奶', itemNameField())
        const save = screen.getByRole('button', { name: SAVE })
        expect(save).toBeEnabled()
        await userEvent.setup().click(save)

        // Then the item has the new TW name and still no EN name
        await waitFor(async () =>
          expect((await getItem(item.id))?.names).toEqual({ tw: '鮮奶' }),
        )
      })
    })

    describe('the vendor Info tab', () => {
      it('user can edit the other language in the fold and save both names', async () => {
        const vendor = await createVendor({
          name: 'Costco',
          names: { en: 'Costco', tw: '好市多' },
        })
        renderAt(
          '/settings/household',
          `/settings/household/vendors/${vendor.id}`,
        )
        await waitForPage('Costco')

        await typeInFold('Costco TW')
        await userEvent
          .setup()
          .click(screen.getByRole('button', { name: SAVE }))

        await waitFor(async () =>
          expect((await db.vendors.get(vendor.id))?.names).toEqual({
            en: 'Costco',
            tw: 'Costco TW',
          }),
        )
      })

      it('user sees the unsaved changes dialog after a change in the fold only', async () => {
        const vendor = await createVendor({
          name: 'Costco',
          names: { en: 'Costco', tw: '好市多' },
        })
        renderAt(
          '/settings/household',
          `/settings/household/vendors/${vendor.id}`,
        )
        await waitForPage('Costco')

        await typeInFold('Costco TW')

        await expectUnsavedDialog()
      })
    })

    describe('the recipe Info tab', () => {
      it('user can edit the other language in the fold and save both names', async () => {
        const recipe = await createRecipe({
          name: 'Pancakes',
          names: { en: 'Pancakes', tw: '鬆餅' },
        })
        renderAt(
          '/settings/household',
          `/settings/household/recipes/${recipe.id}`,
        )
        await waitForPage('Pancakes')

        await typeInFold('Pancake Bar')
        await userEvent
          .setup()
          .click(screen.getByRole('button', { name: SAVE }))

        await waitFor(async () =>
          expect((await db.recipes.get(recipe.id))?.names).toEqual({
            en: 'Pancakes',
            tw: 'Pancake Bar',
          }),
        )
      })

      it('user sees the unsaved changes dialog after a change in the fold only', async () => {
        const recipe = await createRecipe({
          name: 'Pancakes',
          names: { en: 'Pancakes', tw: '鬆餅' },
        })
        renderAt(
          '/settings/household',
          `/settings/household/recipes/${recipe.id}`,
        )
        await waitForPage('Pancakes')

        await typeInFold('Pancake Bar')

        await expectUnsavedDialog()
      })
    })

    describe('the tag Info tab', () => {
      const seed = async () => {
        const tagType = await createTagType({
          name: 'Category',
          names: { en: 'Category', tw: '類別' },
          color: TagColor.blue,
        })
        return createTag({
          name: 'Dairy',
          names: { en: 'Dairy', tw: '乳製品' },
          typeId: tagType.id,
        })
      }

      it('user can edit the other language in the fold and save both names', async () => {
        const tag = await seed()
        renderAt('/settings/household', `/settings/household/tags/${tag.id}`)
        await waitForPage('Dairy')

        await typeInFold('Dairy TW')
        await userEvent
          .setup()
          .click(screen.getByRole('button', { name: SAVE }))

        await waitFor(async () =>
          expect((await db.tags.get(tag.id))?.names).toEqual({
            en: 'Dairy',
            tw: 'Dairy TW',
          }),
        )
      })

      it('user sees the unsaved changes dialog after a change in the fold only', async () => {
        const tag = await seed()
        renderAt('/settings/household', `/settings/household/tags/${tag.id}`)
        await waitForPage('Dairy')

        await typeInFold('Dairy TW')

        await expectUnsavedDialog()
      })
    })

    describe('the shelf Info tab', () => {
      const seed = () =>
        createShelf({
          name: 'Breakfast',
          names: { en: 'Breakfast', tw: '早餐' },
          type: 'selection',
          order: 0,
          itemIds: [],
        })

      it('user can edit the other language in the fold and save both names', async () => {
        const shelf = await seed()
        renderAt(
          '/settings/household',
          `/settings/household/shelves/${shelf.id}`,
        )
        await waitForPage('Breakfast')

        await typeInFold('Brunch')
        await userEvent
          .setup()
          .click(screen.getByRole('button', { name: SAVE }))

        await waitFor(async () =>
          expect((await db.shelves.get(shelf.id))?.names).toEqual({
            en: 'Breakfast',
            tw: 'Brunch',
          }),
        )
      })

      it('user sees the unsaved changes dialog after a change in the fold only', async () => {
        const shelf = await seed()
        renderAt(
          '/settings/household',
          `/settings/household/shelves/${shelf.id}`,
        )
        await waitForPage('Breakfast')

        await typeInFold('Brunch')

        await expectUnsavedDialog()
      })
    })

    describe('the tag type edit dialog', () => {
      it('user can edit the other language in the fold and save both names', async () => {
        // Given a tag type with both names
        const tagType = await createTagType({
          name: 'Category',
          names: { en: 'Category', tw: '類別' },
          color: TagColor.blue,
        })
        renderAt('/settings/household', '/settings/household/tags')

        // When the user opens its edit dialog and changes only the TW name
        const user = userEvent.setup()
        await user.click(
          await screen.findByRole('button', { name: /^edit /i }, APP_LOAD_WAIT),
        )
        const dialog = await screen.findByRole('dialog')
        expect(within(dialog).getByDisplayValue('Category')).toBeInTheDocument()
        await typeInFold('Kind', dialog)
        await user.click(within(dialog).getByRole('button', { name: SAVE }))

        // Then both names are stored
        await waitFor(async () =>
          expect((await db.tagTypes.get(tagType.id))?.names).toEqual({
            en: 'Category',
            tw: 'Kind',
          }),
        )
      })
    })
  },
)
