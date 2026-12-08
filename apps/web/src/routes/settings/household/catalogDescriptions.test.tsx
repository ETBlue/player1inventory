// The Description field of the catalog Info pages (notes plan PR 6, task 6.2;
// design 2026-12-07, D2, D6, 10.5). Local mode, so the saved text is read
// back from Dexie. One table for the four pages (vendor, recipe, shelf,
// tag): each page saves the description with the top bar Save, in the same
// write as the name, and a rename alone keeps it. The tag type is in
// `components/tag/TagTypeInfoForm/TagTypeInfoForm.test.tsx`; the read-only
// view of a household member in `catalogDetailReadOnly.test.tsx`.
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
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'

function renderAt(path: string) {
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
  return router
}

type Page = {
  what: string
  /** Makes the row, with `description` when given; answers its page path. */
  make: (description?: string) => Promise<string>
  /** The stored description of that row. */
  stored: () => Promise<string | undefined>
  /** The stored name (the app-language one). */
  storedName: () => Promise<string | undefined>
  /** The id of the name input (`LocalizedNameField`'s `id`). */
  nameId: string
}

const PAGES: Page[] = [
  {
    what: 'vendor',
    make: async (description) => {
      const v = await createVendor('Costco')
      if (description) await db.vendors.update(v.id, { description })
      return `/settings/household/vendors/${v.id}`
    },
    stored: async () => (await db.vendors.toArray())[0]?.description,
    storedName: async () => (await db.vendors.toArray())[0]?.name,
    nameId: 'vendor-name',
  },
  {
    what: 'recipe',
    make: async (description) => {
      const r = await createRecipe({ name: 'Pancakes' })
      if (description) await db.recipes.update(r.id, { description })
      return `/settings/household/recipes/${r.id}`
    },
    stored: async () => (await db.recipes.toArray())[0]?.description,
    storedName: async () => (await db.recipes.toArray())[0]?.name,
    nameId: 'recipe-name',
  },
  {
    what: 'shelf',
    make: async (description) => {
      const s = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      if (description) await db.shelves.update(s.id, { description })
      return `/settings/household/shelves/${s.id}`
    },
    stored: async () => (await db.shelves.toArray())[0]?.description,
    storedName: async () => (await db.shelves.toArray())[0]?.name,
    nameId: 'shelf-name',
  },
  {
    what: 'tag',
    make: async (description) => {
      const type = await createTagType({ name: 'Storage' })
      const tag = await createTag({ name: 'Dairy', typeId: type.id })
      if (description) await db.tags.update(tag.id, { description })
      return `/settings/household/tags/${tag.id}`
    },
    stored: async () => (await db.tags.toArray())[0]?.description,
    storedName: async () => (await db.tags.toArray())[0]?.name,
    nameId: 'tag-name',
  },
]

async function descriptionField() {
  const main = await screen.findByRole('main', {}, APP_LOAD_WAIT)
  return await within(main).findByRole(
    'textbox',
    { name: 'Description' },
    APP_LOAD_WAIT,
  )
}

const saveButton = () => screen.getByRole('button', { name: /^save$/i })

describe.each(PAGES)(
  'the $what Info page description',
  APP_TEST_TIMEOUT,
  (page) => {
    beforeEach(async () => {
      await Promise.all([
        db.items.clear(),
        db.shelves.clear(),
        db.recipes.clear(),
        db.vendors.clear(),
        db.tags.clear(),
        db.tagTypes.clear(),
      ])
      sessionStorage.clear()
    })

    it(`user can save a description on the ${page.what} Info page`, async () => {
      // Given a row with no description
      renderAt(await page.make())
      const field = await descriptionField()
      expect(field).toHaveValue('')
      expect(saveButton()).toBeDisabled()

      // When the user writes a description and presses Save
      const user = userEvent.setup()
      await user.type(field, 'Top shelf, left side')
      expect(saveButton()).toBeEnabled()
      await user.click(saveButton())

      // Then the row stores it (cleaned), and Save is off again
      await waitFor(async () =>
        expect(await page.stored()).toBe('Top shelf, left side'),
      )
      await waitFor(() => expect(saveButton()).toBeDisabled())
    })

    it(`user can clear a description on the ${page.what} Info page`, async () => {
      renderAt(await page.make('Old text'))
      const field = await descriptionField()
      expect(field).toHaveValue('Old text')

      const user = userEvent.setup()
      await user.clear(field)
      await user.click(saveButton())

      await waitFor(async () => expect(await page.stored()).toBeUndefined())
    })

    it(`user who renames a ${page.what} keeps its description`, async () => {
      renderAt(await page.make('Keep me'))
      await descriptionField()
      const name = document.getElementById(page.nameId)
      if (!name) throw new Error('no name field')

      const user = userEvent.setup()
      await user.type(name, 'X')
      await user.click(saveButton())

      await waitFor(async () => expect(await page.storedName()).toMatch(/X$/))
      expect(await page.stored()).toBe('Keep me')
    })

    it(`user cannot save a ${page.what} description over 1000 characters`, async () => {
      renderAt(await page.make())
      const field = await descriptionField()

      const user = userEvent.setup()
      await user.click(field)
      await user.paste('a'.repeat(1001))

      expect(
        screen.getByText('At most 1000 characters. Please shorten it to save.'),
      ).toBeInTheDocument()
      expect(saveButton()).toBeDisabled()
    })
  },
)

describe('the vendor Info page description and the unsaved dialog', () => {
  beforeEach(async () => {
    await db.vendors.clear()
    sessionStorage.clear()
  })

  it('user who leaves the vendor Info tab with a changed description is asked first', async () => {
    // Given a vendor page with a changed, unsaved description
    const path = await PAGES[0]?.make()
    if (!path) throw new Error('no vendor page')
    const router = renderAt(path)
    const user = userEvent.setup()
    await user.type(await descriptionField(), 'Bring the card')

    // When the user opens the Items tab
    const itemsTab = screen
      .getAllByRole('link')
      .find((link) => link.getAttribute('href')?.endsWith('/items'))
    if (!itemsTab) throw new Error('Items tab not found')
    await user.click(itemsTab)

    // Then the unsaved-changes dialog asks, and the page stays
    expect(
      await screen.findByRole('heading', { name: /unsaved changes/i }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(path)

    // When they press Save in the dialog
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Save',
      }),
    )

    // Then the description is saved, and the Items tab opens
    await waitFor(async () =>
      expect((await db.vendors.toArray())[0]?.description).toBe(
        'Bring the card',
      ),
    )
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`${path}/items`),
    )
  })
})
