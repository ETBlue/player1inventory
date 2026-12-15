import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createShelf } from '@/db/operations'
import * as useShelvesModule from '@/hooks/useShelves'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { watchUnhandledRejections } from '@/test/unhandledRejections'

describe('Shelf Settings - Info Tab', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.shelves.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    sessionStorage.clear()
  })

  const renderInfoTab = (shelfId: string) => {
    const history = createMemoryHistory({
      initialEntries: [`/settings/household/shelves/${shelfId}`],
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

  it('save button is disabled when form is not dirty', async () => {
    // Given a shelf exists
    const shelf = await createShelf({
      name: 'Fridge',
      type: 'filter',
      order: 0,
      filterConfig: {},
    })

    renderInfoTab(shelf.id)

    // Then the Save button is disabled when form is clean (no changes made)
    await waitFor(() => {
      const save = screen.getByRole('button', { name: /save/i })
      // Off, and not only because the save is still running
      expect(save.querySelector('.animate-spin')).toBeNull()
      expect(save).toBeDisabled()
    })
    // And it is the one Save, in the top bar (row 1; issue #540)
    expect(
      screen
        .getByRole('button', { name: /save/i })
        .closest('[data-toolbar-row="row1"]'),
    ).not.toBeNull()
  })

  it('save button is disabled when name is empty', async () => {
    // Given a shelf exists
    const shelf = await createShelf({
      name: 'Fridge',
      type: 'filter',
      order: 0,
      filterConfig: {},
    })

    renderInfoTab(shelf.id)
    const user = userEvent.setup()

    // Wait until the form has loaded the shelf name into the input
    await waitFor(() => {
      expect(screen.getByLabelText('Shelf name')).toHaveValue('Fridge')
    })
    const nameInput = screen.getByLabelText('Shelf name')

    // When user clears the name field entirely (form becomes dirty but name is invalid)
    await user.clear(nameInput)
    expect(nameInput).toHaveValue('')

    // Then the Save button is disabled because name is invalid (empty)
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('shows required error when name is cleared', async () => {
    // Given a shelf exists
    const shelf = await createShelf({
      name: 'Fridge',
      type: 'filter',
      order: 0,
      filterConfig: {},
    })

    renderInfoTab(shelf.id)
    const user = userEvent.setup()

    // Wait until the form has loaded the shelf name into the input
    await waitFor(() => {
      expect(screen.getByLabelText('Shelf name')).toHaveValue('Fridge')
    })

    // When user clears the name field
    await user.clear(screen.getByLabelText('Shelf name'))
    expect(screen.getByLabelText('Shelf name')).toHaveValue('')

    // Then an inline required-field error is shown
    expect(screen.getByText('This field is required.')).toBeInTheDocument()
  })

  it('save button is enabled when name is non-empty and form is dirty', async () => {
    // Given a shelf exists
    const shelf = await createShelf({
      name: 'Fridge',
      type: 'filter',
      order: 0,
      filterConfig: {},
    })

    renderInfoTab(shelf.id)
    const user = userEvent.setup()

    // When user changes the name to a non-empty value
    await waitFor(() => {
      expect(screen.getByLabelText('Shelf name')).toBeInTheDocument()
    })
    const nameInput = screen.getByLabelText('Shelf name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Freezer')

    // Then the Save button is enabled
    expect(screen.getByRole('button', { name: /save/i })).toBeEnabled()
  })

  it('user can save shelf with trimmed name', async () => {
    // Given a shelf exists
    const shelf = await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 0,
      itemIds: [],
    })

    renderInfoTab(shelf.id)
    const user = userEvent.setup()

    // When user types a name with surrounding whitespace
    await waitFor(() => {
      expect(screen.getByLabelText('Shelf name')).toBeInTheDocument()
    })
    const nameInput = screen.getByLabelText('Shelf name')
    await user.clear(nameInput)
    await user.type(nameInput, '  Pantry  ')

    // And clicks Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the shelf is saved with the trimmed name
    await waitFor(async () => {
      const updated = await db.shelves.get(shelf.id)
      expect(updated?.name).toBe('Pantry')
    })
  })

  // The guard for C21: the rename used to rebuild `filterConfig` key by key,
  // which dropped the Consumable rule (in cloud the hook then sent
  // `consumable: null`, which deletes it).
  it('user can rename a filter shelf and its filters stay, the Consumable rule too', async () => {
    // Given a filter shelf with a tag and the Not consumable rule
    const shelf = await createShelf({
      name: 'Fridge',
      type: 'filter',
      order: 0,
      filterConfig: { tagIds: ['tag-1'], consumable: 'notConsumable' },
    })
    renderInfoTab(shelf.id)
    const user = userEvent.setup()
    await waitFor(() => {
      expect(screen.getByLabelText('Shelf name')).toHaveValue('Fridge')
    })

    // When the user renames it and saves
    const nameInput = screen.getByLabelText('Shelf name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Cleaning')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the name changed and the whole filter config is still there
    await waitFor(async () => {
      const updated = await db.shelves.get(shelf.id)
      expect(updated?.name).toBe('Cleaning')
      expect(updated?.filterConfig).toEqual({
        tagIds: ['tag-1'],
        consumable: 'notConsumable',
      })
    })
  })

  describe('delete navigates to shelf list after mutation succeeds', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('user can delete a shelf and navigate to the shelf list', async () => {
      // Given: a delete that stays pending until the test resolves it. The page
      // awaits `mutateAsync`, so `DeleteButton` can see a failed delete
      // (deleteFailed.test.tsx covers that case).
      let resolveDelete: (value: boolean) => void = () => {}
      const mutateAsyncFn = vi.fn(
        (_id: string) =>
          new Promise<boolean>((resolve) => {
            resolveDelete = resolve
          }),
      )
      vi.spyOn(useShelvesModule, 'useDeleteShelfMutation').mockReturnValue({
        mutate: vi.fn(async () => {}),
        mutateAsync: mutateAsyncFn,
        isPending: false,
      })

      const shelf = await createShelf({
        name: 'Fridge',
        type: 'filter',
        order: 0,
        filterConfig: {},
      })

      renderInfoTab(shelf.id)
      const user = userEvent.setup()

      // Wait for form to load
      await waitFor(() =>
        expect(screen.getByLabelText('Shelf name')).toHaveValue('Fridge'),
      )

      // When user clicks Delete and confirms
      await user.click(screen.getByRole('button', { name: /delete shelf/i }))
      await waitFor(() =>
        expect(screen.getByRole('alertdialog')).toBeInTheDocument(),
      )
      await user.click(screen.getByRole('button', { name: /^delete$/i }))

      // Then the delete is sent for this shelf
      await waitFor(() => expect(mutateAsyncFn).toHaveBeenCalledWith(shelf.id))

      // And navigation has NOT happened yet (the delete is still pending)
      expect(screen.getByLabelText('Shelf name')).toBeInTheDocument()

      // When the delete finishes
      resolveDelete(true)

      // Then navigation happens (form is gone)
      await waitFor(() => {
        expect(screen.queryByLabelText('Shelf name')).not.toBeInTheDocument()
      })
    })
  })

  describe('a save whose shelf is not read again', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('user is not navigated back when mutation never resolves (regression guard for goBack-before-onSuccess bug)', async () => {
      // Given: mutation fires but never resolves
      vi.spyOn(useShelvesModule, 'useUpdateShelfMutation').mockReturnValue({
        // never resolves — navigation must NOT happen
        mutateAsync: vi.fn(() => new Promise(() => {})),
        isPending: false,
      } as unknown as ReturnType<
        typeof useShelvesModule.useUpdateShelfMutation
      >)

      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      sessionStorage.setItem(
        'app-navigation-history',
        JSON.stringify(['/settings/household/shelves']),
      )

      renderInfoTab(shelf.id)
      const user = userEvent.setup()

      await waitFor(() =>
        expect(screen.getByLabelText('Shelf name')).toHaveValue('Fridge'),
      )
      await user.clear(screen.getByLabelText('Shelf name'))
      await user.type(screen.getByLabelText('Shelf name'), 'Freezer')
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then navigation does NOT happen — the form stays visible
      // (if goBack() were called before the save resolved, the form would be gone)
      expect(screen.getByLabelText('Shelf name')).toBeInTheDocument()
    })

    it('user cannot type in the name field or save again while the save runs', async () => {
      // Given a save that has not settled
      const mutateAsync = vi.fn(() => new Promise(() => {}))
      vi.spyOn(useShelvesModule, 'useUpdateShelfMutation').mockReturnValue({
        mutateAsync,
        isPending: false,
      } as unknown as ReturnType<
        typeof useShelvesModule.useUpdateShelfMutation
      >)
      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      renderInfoTab(shelf.id)
      const user = userEvent.setup()
      await waitFor(() =>
        expect(screen.getByLabelText('Shelf name')).toHaveValue('Fridge'),
      )
      const name = screen.getByLabelText('Shelf name')
      await user.type(name, 'X')

      // When the user presses Save in the top bar
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then the field is read only, and Enter does not save again
      expect(name).toHaveAttribute('readonly')
      await user.type(name, 'Y{Enter}')
      expect(name).toHaveValue('FridgeX')
      expect(mutateAsync).toHaveBeenCalledTimes(1)
    })

    // Issue #540: the page stays after Save. Here the mutation writes
    // nothing, so the shelf still holds the old name, as in cloud for a
    // moment after the save resolves.
    it('user stays on the page after saving, and sees Save off', async () => {
      // Given: the mutation resolves at once
      vi.spyOn(useShelvesModule, 'useUpdateShelfMutation').mockReturnValue({
        mutateAsync: vi.fn(async () => {}),
        isPending: false,
      } as unknown as ReturnType<
        typeof useShelvesModule.useUpdateShelfMutation
      >)

      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      sessionStorage.setItem(
        'app-navigation-history',
        JSON.stringify(['/settings/household/shelves']),
      )

      renderInfoTab(shelf.id)
      const user = userEvent.setup()

      await waitFor(() =>
        expect(screen.getByLabelText('Shelf name')).toHaveValue('Fridge'),
      )
      await user.clear(screen.getByLabelText('Shelf name'))
      await user.type(screen.getByLabelText('Shelf name'), 'Freezer')
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then the form stays, with the new name, and Save is off
      await waitFor(() => {
        const save = screen.getByRole('button', { name: /save/i })
        // Off, and not only because the save is still running
        expect(save.querySelector('.animate-spin')).toBeNull()
        expect(save).toBeDisabled()
      })
      expect(screen.getByLabelText('Shelf name')).toHaveValue('Freezer')
    })
  })

  // A failed save (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
  // Before the fix the save was a `mutate` with no `onError`, so nothing on
  // screen said the name was not saved.
  // The save has one branch per shelf type, so both are tested
  it.each([
    'selection',
    'filter',
  ] as const)('user sees a message when saving the name of a %s shelf fails', async (type) => {
    const rejections = watchUnhandledRejections()
    try {
      // Given a shelf, and a database that refuses the write
      const shelf = await createShelf(
        type === 'selection'
          ? { name: 'Fridge', type, order: 0, itemIds: [] }
          : { name: 'Fridge', type, order: 0, filterConfig: {} },
      )
      renderInfoTab(shelf.id)
      const user = userEvent.setup()
      const nameInput = await screen.findByLabelText('Shelf name')
      await waitFor(() => expect(nameInput).toHaveValue('Fridge'))
      vi.spyOn(db.shelves, 'update').mockRejectedValueOnce(
        new Error('disk full'),
      )

      // When the user renames it and presses Save
      await user.clear(nameInput)
      await user.type(nameInput, 'Pantry')
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then a message says the change was not saved
      expect(
        await screen.findByText('Could not save the change. Please try again.'),
      ).toBeInTheDocument()
      // And the page stays with the typed name, and Save can be pressed again
      expect(screen.getByLabelText('Shelf name')).toHaveValue('Pantry')
      await waitFor(() =>
        expect(screen.getByRole('button', { name: /save/i })).toBeEnabled(),
      )
      expect((await db.shelves.get(shelf.id))?.name).toBe('Fridge')
      await rejections.settle()
      expect(rejections.list).toEqual([])
    } finally {
      rejections.stop()
      vi.restoreAllMocks()
    }
  })
})
