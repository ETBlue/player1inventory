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
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
  /** The Dexie table the page's update writes to (its `update` is spied on). */
  table: () => { update: (...args: never[]) => unknown }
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
    table: () => db.vendors,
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
    table: () => db.recipes,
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
    table: () => db.shelves,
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
    table: () => db.tags,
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

    // The top bar Save is outside the form (a portal with the `form`
    // attribute), so this also checks that Ctrl+Enter finds it there.
    it(`user can save a ${page.what} description with Ctrl+Enter in the field`, async () => {
      renderAt(await page.make())
      const field = await descriptionField()

      const user = userEvent.setup()
      await user.type(field, 'Top shelf')
      await user.keyboard('{Control>}{Enter}{/Control}')

      await waitFor(async () => expect(await page.stored()).toBe('Top shelf'))
      await waitFor(() => expect(saveButton()).toBeDisabled())
    })

    it(`user who presses Ctrl+Enter in a too long ${page.what} description saves nothing`, async () => {
      renderAt(await page.make())
      const field = await descriptionField()
      const update = vi.spyOn(page.table(), 'update')

      const user = userEvent.setup()
      await user.click(field)
      await user.paste('a'.repeat(1001))
      expect(saveButton()).toBeDisabled()
      await user.keyboard('{Control>}{Enter}{/Control}')

      expect(update).not.toHaveBeenCalled()
      update.mockRestore()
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

    // The check is on the PAYLOAD (review of #569, finding 4): a form that
    // always sent the unchanged description would store the same text, so
    // reading the stored text back could not fail.
    it(`user who renames a ${page.what} sends no description`, async () => {
      renderAt(await page.make('Keep me'))
      await descriptionField()
      const name = document.getElementById(page.nameId)
      if (!name) throw new Error('no name field')
      const update = vi.spyOn(page.table(), 'update')

      const user = userEvent.setup()
      await user.type(name, 'X')
      await user.click(saveButton())

      await waitFor(async () => expect(await page.storedName()).toMatch(/X$/))
      expect(update).toHaveBeenCalled()
      for (const call of update.mock.calls) {
        const changes = (call as unknown[])[1]
        expect(Object.keys(changes as object)).not.toContain('description')
      }
      expect(await page.stored()).toBe('Keep me')
      update.mockRestore()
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

// Review of #569, finding 2: a refetch must reach a CLEAN field. The shelf
// page read the row only once (`initializedRef`), so a newer text saved
// elsewhere never showed, and a later small edit overwrote it.
describe('the shelf Info page follows a newer stored description', () => {
  beforeEach(async () => {
    await db.shelves.clear()
    sessionStorage.clear()
  })

  async function setUp() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const path = await PAGES[2]?.make('Old text')
    if (!path) throw new Error('no shelf page')
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({
        initialEntries: ['/settings/household', path],
      }),
    })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    const field = await descriptionField()
    expect(field).toHaveValue('Old text')
    const id = (await db.shelves.toArray())[0]?.id ?? ''
    // Another device (or tab) saves a newer text, and the list is read again
    const refetchWith = async (text: string) => {
      await db.shelves.update(id, { description: text })
      await act(() => queryClient.invalidateQueries())
    }
    return { field, refetchWith }
  }

  it('user sees a newer description while they have not edited it', async () => {
    const { field, refetchWith } = await setUp()
    await refetchWith('Newer text')
    await waitFor(() => expect(field).toHaveValue('Newer text'))
    // And the page is still clean: Save is off
    expect(saveButton()).toBeDisabled()
  })

  it('user keeps their own unsaved edit when a newer description arrives', async () => {
    const { field, refetchWith } = await setUp()
    const user = userEvent.setup()
    await user.type(field, ' and mine')

    await refetchWith('Newer text')
    // The read has landed: the stored row says so, and the field keeps the edit
    await waitFor(async () =>
      expect((await db.shelves.toArray())[0]?.description).toBe('Newer text'),
    )
    expect(field).toHaveValue('Old text and mine')
    expect(saveButton()).toBeEnabled()
  })
})
