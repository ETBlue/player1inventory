import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createShelf,
  createTag,
  createTagType,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { watchUnhandledRejections } from '@/test/unhandledRejections'

describe('Shelf settings page — filter count', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.vendors.clear()
    await db.recipes.clear()
    await db.shelves.clear()
    sessionStorage.clear()

    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  const renderShelfSettingsPage = () => {
    const history = createMemoryHistory({
      initialEntries: ['/settings/household/shelves'],
    })
    const router = createRouter({ routeTree, history })

    render(
      <ApolloProvider client={noopApolloClient}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </ApolloProvider>,
    )
  }

  it('user can see how many filter options a filter shelf selects', async () => {
    // Given a filter shelf selecting TWO tags of the SAME tag type plus one
    // vendor — 3 selected options, but only 2 filter axes. The fixture is built
    // this way on purpose so a count of axes cannot pass for a count of options.
    const tagType = await createTagType({ name: 'Storage' })
    const dairy = await createTag({ name: 'Dairy', typeId: tagType.id })
    const frozen = await createTag({ name: 'Frozen', typeId: tagType.id })
    await createShelf({
      name: 'Fridge',
      type: 'filter',
      order: 0,
      filterConfig: {
        tagIds: [dairy.id, frozen.id],
        vendorIds: ['vendor-1'],
        recipeIds: [],
      },
    })

    // When the shelf settings page is rendered
    renderShelfSettingsPage()

    // Then the row reports the number of selected options, not of axes
    expect(await screen.findByText('3 filters')).toBeInTheDocument()
    expect(screen.queryByText('2 filters')).not.toBeInTheDocument()
  })

  it('user sees the singular "1 filter" when exactly one option is selected', async () => {
    // Given a filter shelf selecting a single vendor
    await createShelf({
      name: 'Snacks',
      type: 'filter',
      order: 0,
      filterConfig: { vendorIds: ['vendor-1'] },
    })

    // When the shelf settings page is rendered
    renderShelfSettingsPage()

    // Then the count is singular
    expect(await screen.findByText('1 filter')).toBeInTheDocument()
  })

  it('user sees "0 filters" on a filter shelf that selects nothing', async () => {
    // Given a filter shelf whose filterConfig is absent entirely
    await createShelf({ name: 'Everything', type: 'filter', order: 0 })

    // When the shelf settings page is rendered
    renderShelfSettingsPage()

    // Then it still reports a filter count — it is still a filter shelf
    expect(await screen.findByText('0 filters')).toBeInTheDocument()
  })

  it('user sees no filter count on a selection shelf', async () => {
    // Given only a selection shelf — membership is manual, there are no filters
    await createShelf({
      name: 'Pantry Essentials',
      type: 'selection',
      order: 0,
      itemIds: [],
    })

    // When the shelf settings page is rendered
    renderShelfSettingsPage()

    // Then the row renders with no filter count at all
    expect(
      await screen.findByRole('link', { name: 'Pantry Essentials' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/^\d+ filters?$/)).not.toBeInTheDocument()
  })

  // A failed save (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
  // Before the fix the create was a `mutate` with no `onError`, and the dialog
  // closed and cleared the name before the write ended.
  it('user sees a message when creating a shelf fails', async () => {
    const rejections = watchUnhandledRejections()
    try {
      // Given the shelves page, and a database that refuses the new shelf
      renderShelfSettingsPage()
      vi.spyOn(db.shelves, 'add').mockRejectedValueOnce(new Error('disk full'))
      const user = userEvent.setup()

      // When the user creates a shelf named "Snacks"
      await user.click(await screen.findByRole('button', { name: 'Add shelf' }))
      const dialog = await screen.findByRole('dialog')
      await user.type(within(dialog).getByLabelText(/name/i), 'Snacks')
      await user.click(
        within(dialog).getByRole('button', { name: 'Create Shelf' }),
      )

      // Then a message says the change was not saved
      expect(
        await screen.findByText('Could not save the change. Please try again.'),
      ).toBeInTheDocument()
      // And the dialog stays open with the name, and Create can be pressed again
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(within(dialog).getByLabelText(/name/i)).toHaveValue('Snacks')
      await waitFor(() =>
        expect(
          within(dialog).getByRole('button', { name: 'Create Shelf' }),
        ).toBeEnabled(),
      )
      expect(await db.shelves.count()).toBe(0)
      await rejections.settle()
      expect(rejections.list).toEqual([])
    } finally {
      rejections.stop()
      vi.restoreAllMocks()
    }
  })
})

// The empty state (docs/features/shelf/2026-12-03-bug-shelf-list-empty-state.md).
// Before the fix `hasUnsorted` was always `true`, so "No shelves yet" never
// showed: an empty catalog showed only "Unsorted, 0 items".
describe('Shelf settings page — empty state', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.vendors.clear()
    await db.recipes.clear()
    await db.shelves.clear()
    sessionStorage.clear()

    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  const renderShelfSettingsPage = () => {
    const history = createMemoryHistory({
      initialEntries: ['/settings/household/shelves'],
    })
    const router = createRouter({ routeTree, history })

    render(
      <ApolloProvider client={noopApolloClient}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </ApolloProvider>,
    )
  }

  const seedItem = (name: string) =>
    createItem({
      name,
      tagIds: [],
      vendorIds: [],
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

  it('user sees "No shelves yet" when there are no shelves and no items', async () => {
    // Given no shelves and no items

    // When the shelf settings page is rendered
    renderShelfSettingsPage()

    // Then the empty state shows, with how to add a shelf
    expect(await screen.findByText('No shelves yet')).toBeInTheDocument()
    expect(
      screen.getByText('Add a shelf using the button above.'),
    ).toBeInTheDocument()
    // And there is no "Unsorted" row with nothing in it
    expect(screen.queryByText('Unsorted')).not.toBeInTheDocument()
  })

  it('user sees the Unsorted row, not the empty state, when items exist but no shelves', async () => {
    // Given two items and no shelves
    await seedItem('Milk')
    await seedItem('Eggs')

    // When the shelf settings page is rendered
    renderShelfSettingsPage()

    // Then the Unsorted row holds both items (present first)
    expect(await screen.findByText('2 items')).toBeInTheDocument()
    expect(screen.getByText('Unsorted')).toBeInTheDocument()
    // And the empty state does not show
    expect(screen.queryByText('No shelves yet')).not.toBeInTheDocument()
  })

  it('user still sees the Unsorted row with 0 items when shelves exist and no items', async () => {
    // Given one shelf and no items
    await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 0,
      itemIds: [],
    })

    // When the shelf settings page is rendered
    renderShelfSettingsPage()

    // Then the shelf and the Unsorted row show, as before the fix
    expect(
      await screen.findByRole('link', { name: 'Fridge' }),
    ).toBeInTheDocument()
    const unsortedTitle = await screen.findByText('Unsorted')
    // The row's own count (the Fridge row shows "0 items" too)
    const unsortedRow = unsortedTitle.parentElement as HTMLElement
    expect(within(unsortedRow).getByText('0 items')).toBeInTheDocument()
    expect(screen.queryByText('No shelves yet')).not.toBeInTheDocument()
  })
})
