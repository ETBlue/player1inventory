// The settings link in the item page's top bar (design
// docs/global/navigation/2026-11-30-settings-link-back-levels-design.md,
// part 1). On the Tags, Vendors and Recipes tabs a gear icon opens the
// matching Settings list. It goes through the item layout's unsaved-changes
// guard, the same as a tab link. Local mode, real router.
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
import { createItem, createTag, createTagType } from '@/db/operations'
import i18n from '@/i18n'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { TagColor } from '@/types'

const MANAGE_LINKS = [
  {
    tab: 'tags',
    label: 'Tags',
    name: 'Manage tags',
    href: '/settings/household/tags',
  },
  {
    tab: 'vendors',
    label: 'Vendors',
    name: 'Manage vendors',
    href: '/settings/household/vendors',
  },
  {
    tab: 'recipes',
    label: 'Recipes',
    name: 'Manage recipes',
    href: '/settings/household/recipes',
  },
] as const

describe('Item page - the settings link', APP_TEST_TIMEOUT, () => {
  let queryClient: QueryClient
  let itemId: string

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.inventoryLogs.clear()
    await db.vendors.clear()
    await db.recipes.clear()
    // The tracker writes `app-navigation-history`; one test's history must
    // not reach the next.
    sessionStorage.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const item = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      consumeAmount: 1,
      tagIds: [],
    })
    itemId = item.id
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  function renderAt(...entries: string[]) {
    const history = createMemoryHistory({ initialEntries: entries })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    return router
  }

  // The item title shows once the item has loaded, so the top bar is there.
  async function waitForItemPage() {
    await screen.findByRole('heading', { name: 'Milk' }, APP_LOAD_WAIT)
  }

  for (const { tab, label, name, href } of MANAGE_LINKS) {
    it(`user sees ${name} on the ${label} tab, and it opens Settings › ${label}`, async () => {
      const user = userEvent.setup()
      // Given the item's tab is open
      const router = renderAt(`/items/${itemId}/${tab}`)
      await waitForItemPage()

      // Then the top bar has the link, with its name and its target
      const link = screen.getByRole('link', { name })
      expect(link).toHaveAttribute('href', href)
      // And it is the LAST control of the top bar, after Save (the
      // settings button is always the right-most control, design guide
      // patterns/list-toolbars)
      const save = await screen.findByRole('button', { name: /^save$/i })
      expect(
        save.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      const toolbar = screen.getByRole('button', { name: /go back/i })
        .parentElement as HTMLElement
      expect(toolbar).toContainElement(save)
      const controls = toolbar.querySelectorAll('a[href], button')
      expect(controls[controls.length - 1]).toBe(link)

      // When the user presses it, with nothing unsaved
      await user.click(link)

      // Then the Settings list opens, with no dialog
      await waitFor(() => expect(router.state.location.pathname).toBe(href))
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })
  }

  it('user sees no manage link on the Info, Stock and Log tabs', async () => {
    const user = userEvent.setup()
    const router = renderAt(`/items/${itemId}`)
    await waitForItemPage()
    const row = within(
      screen.getByRole('navigation', { name: 'Item sections' }),
    )

    for (const tab of [
      { name: 'Info', path: `/items/${itemId}` },
      { name: 'Stock', path: `/items/${itemId}/stock` },
      { name: 'Log', path: `/items/${itemId}/log` },
    ]) {
      // When the user opens the tab
      await user.click(row.getByRole('link', { name: tab.name }))
      await waitFor(() => expect(router.state.location.pathname).toBe(tab.path))
      await waitFor(() =>
        expect(row.getByRole('link', { name: tab.name })).toHaveAttribute(
          'aria-current',
          'page',
        ),
      )

      // Then no manage link is in the page
      expect(
        screen.queryByRole('link', { name: /^manage /i }),
      ).not.toBeInTheDocument()
    }

    // Positive control: the link shows once the Tags tab is open, so the
    // absence above is not a page that has not rendered yet
    await user.click(row.getByRole('link', { name: 'Tags' }))
    expect(
      await screen.findByRole('link', { name: 'Manage tags' }),
    ).toBeInTheDocument()
  })

  async function pressATagUnsaved() {
    const tagType = await createTagType({
      name: 'categories',
      color: TagColor.blue,
    })
    await createTag({ name: 'dairy', typeId: tagType.id })
    const user = userEvent.setup()
    const router = renderAt('/', `/items/${itemId}/tags`)
    await waitForItemPage()
    // Given a tag pressed and not saved: Save is on
    await user.click(await screen.findByRole('button', { name: 'dairy' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled(),
    )
    return { user, router }
  }

  it('user with an unsaved tag press sees the discard dialog before Settings opens', async () => {
    const { user, router } = await pressATagUnsaved()

    // When the user presses Manage tags
    await user.click(screen.getByRole('link', { name: 'Manage tags' }))

    // Then the discard dialog shows, and the page has not moved
    expect(
      await screen.findByRole('alertdialog', { name: 'Unsaved changes' }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(`/items/${itemId}/tags`)

    // When the user presses Cancel
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    // Then the user stays on the Tags tab, with the press kept
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
    expect(router.state.location.pathname).toBe(`/items/${itemId}/tags`)
    expect(screen.getByRole('button', { name: 'dairy' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('user who discards goes to Settings › Tags, and Back from there returns to the Tags tab', async () => {
    const { user, router } = await pressATagUnsaved()

    // When the user presses Manage tags, then Discard
    await user.click(screen.getByRole('link', { name: 'Manage tags' }))
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Unsaved changes',
    })
    await user.click(within(dialog).getByRole('button', { name: 'Discard' }))

    // Then Settings › Tags opens, and the tag was not given to the item
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/settings/household/tags'),
    )
    expect((await db.items.get(itemId))?.tagIds).toEqual([])

    // When the user presses Back on the Tags list
    await user.click(
      await screen.findByRole('button', { name: 'Go back' }, APP_LOAD_WAIT),
    )

    // Then the item's Tags tab opens again (not Pantry, the page before it)
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/items/${itemId}/tags`),
    )
  })

  it('user in TW sees 管理標籤', async () => {
    // Given the app language is Taiwanese Mandarin
    await i18n.changeLanguage('tw')

    // When the user opens the item's Tags tab
    renderAt(`/items/${itemId}/tags`)

    // Then the link's name is in TW Mandarin
    expect(
      await screen.findByRole('link', { name: '管理標籤' }, APP_LOAD_WAIT),
    ).toHaveAttribute('href', '/settings/household/tags')
  })
})
