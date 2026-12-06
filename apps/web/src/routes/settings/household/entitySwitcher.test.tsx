import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import {
  createShelf,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import { entriesFromUrls } from '@/lib/navigationHistory'
import { saveNavigationHistory } from '@/lib/sessionStorage'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { TagColor } from '@/types'

// The title of a Settings shelf, vendor, recipe or tag page is an entity
// switcher (design docs/global/navigation/2026-12-05-entity-switcher-design.md,
// plan task E.6): the rows of the list page, in its order. A pick keeps the
// tab, asks first when the Info form has unsaved changes, and replaces the
// history entry.

function renderAt(entries: string[]) {
  const history = createMemoryHistory({
    initialEntries: entries,
    initialIndex: entries.length - 1,
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({ routeTree, history, context: { queryClient } })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

const optionNames = () =>
  screen
    .getAllByRole('option')
    .map((o) => o.textContent?.replace('(current)', '').trim())

describe('Settings entity switcher', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.shelves.clear(),
      db.recipes.clear(),
      db.vendors.clear(),
      db.locations.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
    ])
    await ensureDefaultLocationRow()
    sessionStorage.clear()
    localStorage.clear()
  })

  async function seedTags() {
    // Types by name: Category, then Storage. Under Category the tags go
    // depth-first: Apple, Dairy, then its child Cheese. A flat sort by name
    // (Apple, Cheese, Dairy, Fridge) gives another order.
    const storage = await createTagType({
      name: 'Storage',
      color: TagColor.blue,
    })
    const category = await createTagType({
      name: 'Category',
      color: TagColor.green,
    })
    const fridge = await createTag({ name: 'Fridge', typeId: storage.id })
    const dairy = await createTag({ name: 'Dairy', typeId: category.id })
    await createTag({ name: 'Cheese', typeId: category.id, parentId: dairy.id })
    await createTag({ name: 'Apple', typeId: category.id })
    return { dairy, fridge }
  }

  it('user sees the tags grouped by tag type in the order of the Tags list', async () => {
    const user = userEvent.setup()
    const { dairy } = await seedTags()
    renderAt([`/settings/household/tags/${dairy.id}`])

    const trigger = await screen.findByRole(
      'button',
      { name: 'Dairy' },
      APP_LOAD_WAIT,
    )
    expect(trigger.closest('h1')).toBe(
      screen.getByRole('heading', { level: 1, name: 'Dairy' }),
    )
    await user.click(trigger)

    expect(optionNames()).toEqual(['Apple', 'Dairy', 'Cheese', 'Fridge'])
    const category = screen.getByRole('group', { name: 'Category' })
    expect(within(category).getAllByRole('option')).toHaveLength(3)
    expect(screen.getByRole('group', { name: 'Storage' })).toBeInTheDocument()
  })

  it('user switches tag on the Items tab and stays on the Items tab', async () => {
    const user = userEvent.setup()
    const { dairy, fridge } = await seedTags()
    const router = renderAt([
      '/settings/household/tags',
      `/settings/household/tags/${dairy.id}/items?q=mi`,
    ])

    await user.click(
      await screen.findByRole('button', { name: 'Dairy' }, APP_LOAD_WAIT),
    )
    await user.click(screen.getByRole('option', { name: 'Fridge' }))

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/settings/household/tags/${fridge.id}/items`,
      ),
    )
    // The tab stays; the search text does not
    expect(router.state.location.searchStr).toBe('')
    // The switch replaced the entry: one step back is the list
    router.history.back()
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/settings/household/tags'),
    )
  })

  it('user with unsaved changes is asked first, and Discard then switches', async () => {
    const user = userEvent.setup()
    const { dairy, fridge } = await seedTags()
    const router = renderAt([
      '/settings/household/tags',
      `/settings/household/tags/${dairy.id}`,
    ])

    const name = await screen.findByLabelText(/^name$/i, {}, APP_LOAD_WAIT)
    await waitFor(() => expect(name).toHaveValue('Dairy'))
    await user.clear(name)
    await user.type(name, 'Milk things')

    await user.click(screen.getByRole('button', { name: 'Dairy' }))
    await user.click(screen.getByRole('option', { name: 'Fridge' }))

    // Asked first: still on Dairy
    expect(
      await screen.findByRole('heading', { name: /unsaved changes/i }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(
      `/settings/household/tags/${dairy.id}`,
    )

    await user.click(screen.getByRole('button', { name: /discard/i }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/settings/household/tags/${fridge.id}`,
      ),
    )
    // The new page starts clean, and the change was not saved
    await waitFor(() =>
      expect(screen.getByLabelText(/^name$/i)).toHaveValue('Fridge'),
    )
    expect((await db.tags.get(dairy.id))?.name).toBe('Dairy')
    // Still a replace after the dialog
    router.history.back()
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/settings/household/tags'),
    )
  })

  it('user presses Go back after switching and returns to the page before the first tag', async () => {
    const user = userEvent.setup()
    const { dairy } = await seedTags()
    // The list was searched: only the history can bring the search back (the
    // fallback is the plain list)
    saveNavigationHistory(
      entriesFromUrls([
        '/settings/household/tags?q=da',
        `/settings/household/tags/${dairy.id}`,
      ]),
    )
    const router = renderAt([`/settings/household/tags/${dairy.id}`])

    await user.click(
      await screen.findByRole('button', { name: 'Dairy' }, APP_LOAD_WAIT),
    )
    await user.click(screen.getByRole('option', { name: 'Fridge' }))
    await screen.findByRole('button', { name: 'Fridge' })
    await user.click(screen.getByRole('button', { name: 'Fridge' }))
    await user.click(screen.getByRole('option', { name: 'Apple' }))
    await screen.findByRole('button', { name: 'Apple' })

    await user.click(screen.getByRole('button', { name: 'Go back' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/settings/household/tags'),
    )
    expect(router.state.location.searchStr).toBe('?q=da')
  })

  it('user sees the shelves in shelf order, and a tab the next shelf lacks opens Info', async () => {
    const user = userEvent.setup()
    const emptyConfig = { tagIds: [], vendorIds: [], recipeIds: [] }
    // A household with only shelves counts as empty and opens onboarding
    await createVendor('Store')
    // `order` is not the name order
    const zed = await createShelf({
      name: 'Zed',
      type: 'filter',
      order: 0,
      filterConfig: emptyConfig,
    })
    const bee = await createShelf({
      name: 'Bee',
      type: 'selection',
      order: 1,
      itemIds: [],
    })
    const ace = await createShelf({
      name: 'Ace',
      type: 'filter',
      order: 2,
      filterConfig: emptyConfig,
    })
    const router = renderAt([`/settings/household/shelves/${zed.id}/filters`])

    await user.click(
      await screen.findByRole('button', { name: 'Zed' }, APP_LOAD_WAIT),
    )
    expect(optionNames()).toEqual(['Zed', 'Bee', 'Ace'])

    // Another filter shelf keeps the Filters tab
    await user.click(screen.getByRole('option', { name: 'Ace' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/settings/household/shelves/${ace.id}/filters`,
      ),
    )

    // A selection shelf has no Filters tab: its Info tab opens
    await user.click(await screen.findByRole('button', { name: 'Ace' }))
    await user.click(screen.getByRole('option', { name: 'Bee' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/settings/household/shelves/${bee.id}`,
      ),
    )
  })

  it('user sees the vendors by name, as stored', async () => {
    const user = userEvent.setup()
    const zest = await createVendor('zest Market')
    await createVendor('iHerb')
    await createVendor('Acme')
    renderAt([`/settings/household/vendors/${zest.id}`])

    const trigger = await screen.findByRole(
      'button',
      { name: 'zest Market' },
      APP_LOAD_WAIT,
    )
    expect(within(trigger).getByText('zest Market')).toHaveClass('normal-case')
    await user.click(trigger)
    expect(optionNames()).toEqual(['Acme', 'iHerb', 'zest Market'])
  })
})
