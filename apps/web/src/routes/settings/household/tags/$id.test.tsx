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
import { createItem, createTag, createTagType } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { watchUnhandledRejections } from '@/test/unhandledRejections'
import { TagColor } from '@/types'

describe('Tag Detail - Info Tab', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.tags.clear()
    await db.tagTypes.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    // Clear sessionStorage (used by useAppNavigation)
    sessionStorage.clear()
  })

  const renderInfoTab = (tagId: string) => {
    const history = createMemoryHistory({
      initialEntries: [`/settings/household/tags/${tagId}`],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('user can see the tag name in the heading', async () => {
    // Given a tag type and tag exist
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })

    renderInfoTab(tag.id)

    // Then the tag name is shown as the page heading
    await waitFor(() => {
      expect(screen.getByText('Dairy')).toBeInTheDocument()
    })
  })

  it('user can edit the tag name and save', async () => {
    // Given a tag exists
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })

    renderInfoTab(tag.id)
    const user = userEvent.setup()

    // When user clears the name field and types a new name
    await waitFor(() => {
      expect(screen.getByLabelText('Name')).toBeInTheDocument()
    })
    const nameInput = screen.getByLabelText('Name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Milk Products')

    // When user clicks Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the tag name is updated in the database
    await waitFor(async () => {
      const updated = await db.tags.get(tag.id)
      expect(updated?.name).toBe('Milk Products')
    })
  })

  it('save button is disabled when name has not changed', async () => {
    // Given a tag exists
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })

    renderInfoTab(tag.id)

    // Wait for form to load with tag data
    await waitFor(() => {
      expect(screen.getByLabelText(/^name$/i)).toHaveValue('Dairy')
    })

    // Then the Save button is disabled when form is clean
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('user can navigate back with back button when navigation history exists', async () => {
    const user = userEvent.setup()

    // Given a tag
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Test Tag', typeId: tagType.id })

    // And navigation history exists (user came from tags list page)
    // Note: Include only the previous page, the current page will be added by useAppNavigation
    sessionStorage.setItem(
      'app-navigation-history',
      JSON.stringify(['/settings/household/tags']),
    )

    renderInfoTab(tag.id)

    await waitFor(() => {
      expect(screen.getByText('Test Tag')).toBeInTheDocument()
    })

    // When user clicks back button (now a button, not a link)
    const backButton = screen.getByRole('button', { name: /back/i })
    await user.click(backButton)

    // Then navigates back to previous page (tags list)
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /tags/i })).toBeInTheDocument()
    })
  })

  // Issue #540: Save is in the top bar (design guide, *Save in the top
  // bar*), and the page stays after it. Before, Save was at the end of the
  // form and went back to the list.
  it('user can save the tag with Save in the top bar and stays on the page', async () => {
    const user = userEvent.setup()

    // Given a tag, opened from the tags list
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Test Tag', typeId: tagType.id })
    sessionStorage.setItem(
      'app-navigation-history',
      JSON.stringify(['/settings/household/tags']),
    )
    renderInfoTab(tag.id)
    const nameInput = await screen.findByLabelText(/^name$/i)

    // Then the one Save is in the top bar (row 1), and off
    const saveButton = screen.getByRole('button', { name: /save/i })
    expect(saveButton.closest('[data-toolbar-row="row1"]')).not.toBeNull()
    expect(saveButton).toBeDisabled()

    // When the user changes the name and presses Save
    await user.clear(nameInput)
    await user.type(nameInput, 'Updated Tag')
    expect(saveButton).toBeEnabled()
    await user.click(saveButton)

    // Then the tag is saved, the page stays, and Save is off again
    await waitFor(async () => {
      expect((await db.tags.get(tag.id))?.name).toBe('Updated Tag')
    })
    await waitFor(() => {
      const save = screen.getByRole('button', { name: /save/i })
      // Off, and not only because the save is still running
      expect(save.querySelector('.animate-spin')).toBeNull()
      expect(save).toBeDisabled()
    })
    expect(screen.getByLabelText(/^name$/i)).toHaveValue('Updated Tag')
    expect(
      screen.queryByRole('heading', { name: /^tags$/i }),
    ).not.toBeInTheDocument()
  })

  it('user sees Save off again after saving a new tag type', async () => {
    const user = userEvent.setup()

    // Given a tag of type Category, and a second type
    const category = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const other = await createTagType({ name: 'Origin', color: TagColor.green })
    const tag = await createTag({ name: 'Test Tag', typeId: category.id })
    renderInfoTab(tag.id)
    await screen.findByLabelText(/^name$/i)

    // When the user picks the other type and presses Save
    await user.click(screen.getByLabelText(/tag type/i))
    await user.click(await screen.findByRole('option', { name: /origin/i }))
    const saveButton = screen.getByRole('button', { name: /save/i })
    expect(saveButton).toBeEnabled()
    await user.click(saveButton)

    // Then the type is saved, and the page stays with nothing unsaved:
    // Save is off. Before issue #540 the type baseline never moved, which
    // nobody saw because Save went back.
    await waitFor(async () => {
      expect((await db.tags.get(tag.id))?.typeId).toBe(other.id)
    })
    await waitFor(() => {
      const save = screen.getByRole('button', { name: /save/i })
      // Off, and not only because the save is still running
      expect(save.querySelector('.animate-spin')).toBeNull()
      expect(save).toBeDisabled()
    })
  })

  it('user sees discard dialog when navigating to Items tab with unsaved changes', async () => {
    const user = userEvent.setup()

    // Given a tag
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Test Tag', typeId: tagType.id })

    renderInfoTab(tag.id)

    await waitFor(() => {
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    })

    // When user changes tag name without saving
    const nameInput = screen.getByLabelText(/^name$/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'Changed Name')

    // And clicks the Items tab
    const itemsTab = screen
      .getAllByRole('link')
      .find((link) => link.getAttribute('href')?.includes('/items'))
    if (!itemsTab) throw new Error('Items tab not found')
    await user.click(itemsTab)

    // Then discard dialog appears
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /unsaved changes/i }),
      ).toBeInTheDocument()
      expect(
        screen.getByText(/save them before you leave, or discard them/i),
      ).toBeInTheDocument()
    })
  })

  it('user can cancel discard and keep changes', async () => {
    const user = userEvent.setup()

    // Given a tag with unsaved changes
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Test Tag', typeId: tagType.id })

    renderInfoTab(tag.id)

    await waitFor(() => {
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    })

    const nameInput = screen.getByLabelText(/^name$/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'Changed Name')

    // When user tries to navigate to Items tab
    const itemsTab = screen
      .getAllByRole('link')
      .find((link) => link.getAttribute('href')?.includes('/items'))
    if (!itemsTab) throw new Error('Items tab not found')
    await user.click(itemsTab)

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /unsaved changes/i }),
      ).toBeInTheDocument()
    })

    // And clicks Cancel
    await user.click(screen.getByRole('button', { name: /cancel/i }))

    // Then dialog closes and changes are preserved
    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: /unsaved changes/i }),
      ).not.toBeInTheDocument()
    })
    expect(nameInput).toHaveValue('Changed Name')
  })

  it('user can confirm discard and lose changes', async () => {
    const user = userEvent.setup()

    // Given a tag with unsaved changes
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Test Tag', typeId: tagType.id })

    renderInfoTab(tag.id)

    await waitFor(() => {
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    })

    const nameInput = screen.getByLabelText(/^name$/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'Changed Name')

    // When user tries to navigate to Items tab
    const itemsTab = screen
      .getAllByRole('link')
      .find((link) => link.getAttribute('href')?.includes('/items'))
    if (!itemsTab) throw new Error('Items tab not found')
    await user.click(itemsTab)

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /unsaved changes/i }),
      ).toBeInTheDocument()
    })

    // And clicks Discard
    await user.click(screen.getByRole('button', { name: /discard/i }))

    // Then navigates to Items tab
    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: /unsaved changes/i }),
      ).not.toBeInTheDocument()
      // Should show Items tab content (search input)
      expect(
        screen.getByRole('button', { name: /toggle filters/i }),
      ).toBeInTheDocument()
    })

    // And changes were not saved
    const dbTag = await db.tags.get(tag.id)
    expect(dbTag?.name).toBe('Test Tag')
  })

  it('user does not see discard dialog after discarding and returning to Info tab', async () => {
    const user = userEvent.setup()

    // Given a tag
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Test Tag', typeId: tagType.id })

    renderInfoTab(tag.id)

    await waitFor(() => {
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    })

    // When user edits name
    const nameInput = screen.getByLabelText(/^name$/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'Changed Name')

    // And navigates to Items tab and discards
    const itemsTab = screen
      .getAllByRole('link')
      .find((link) => link.getAttribute('href')?.includes('/items'))
    if (!itemsTab) throw new Error('Items tab not found')
    await user.click(itemsTab)

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /unsaved changes/i }),
      ).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: /discard/i }))

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /toggle filters/i }),
      ).toBeInTheDocument()
    })

    // And navigates back to Info tab
    const infoTab = screen
      .getAllByRole('link')
      .find(
        (link) =>
          link.getAttribute('href') === `/settings/household/tags/${tag.id}` &&
          link.querySelector('svg')?.classList.contains('lucide-info'),
      )
    if (!infoTab) throw new Error('Info tab not found')
    await user.click(infoTab)

    // Then no discard dialog appears
    await waitFor(() => {
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    })
    expect(
      screen.queryByRole('heading', { name: /unsaved changes/i }),
    ).not.toBeInTheDocument()

    // And name input shows original value
    expect(screen.getByLabelText(/^name$/i)).toHaveValue('Test Tag')
  })

  it('user sees discard dialog when clicking back button with unsaved changes', async () => {
    const user = userEvent.setup()

    // Given a tag with unsaved changes
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Test Tag', typeId: tagType.id })

    renderInfoTab(tag.id)

    await waitFor(() => {
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    })

    const nameInput = screen.getByLabelText(/^name$/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'Changed Name')

    // When user clicks back button
    const backButton = screen.getByRole('button', { name: /back/i })
    await user.click(backButton)

    // Then discard dialog appears
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /unsaved changes/i }),
      ).toBeInTheDocument()
      expect(
        screen.getByText(/save them before you leave, or discard them/i),
      ).toBeInTheDocument()
    })
  })

  it('shows Tag not found when tag does not exist', async () => {
    // Given a non-existent tag ID
    renderInfoTab('non-existent-id')

    // Then shows not found message
    await waitFor(() => {
      expect(screen.getByText(/tag not found/i)).toBeInTheDocument()
    })
  })

  it('user can change tag type via select dropdown', async () => {
    // Given two tag types and a tag
    const type1 = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const type2 = await createTagType({
      name: 'Location',
      color: TagColor.green,
    })
    const tag = await createTag({ name: 'Organic', typeId: type1.id })

    // jsdom doesn't implement pointer capture or scrollIntoView; polyfill them
    // so Radix UI Select can open without throwing
    window.HTMLElement.prototype.hasPointerCapture ??= () => false
    window.HTMLElement.prototype.setPointerCapture ??= () => {}
    window.HTMLElement.prototype.releasePointerCapture ??= () => {}
    window.HTMLElement.prototype.scrollIntoView ??= () => {}

    const user = userEvent.setup()

    renderInfoTab(tag.id)

    // Then tag type select shows current type
    await waitFor(() => {
      const combobox = screen.getByRole('combobox', { name: /tag type/i })
      expect(combobox).toHaveTextContent('Category')
    })

    // When user changes tag type
    const combobox = screen.getByRole('combobox', { name: /tag type/i })
    await user.click(combobox)

    // Find and click the Location option
    const locationOption = await screen.findByRole('option', {
      name: 'Location',
    })
    await user.click(locationOption)

    // Then Save button is enabled (dirty state)
    const saveButton = screen.getByRole('button', { name: /save/i })
    expect(saveButton).toBeEnabled()

    // When user clicks Save
    await user.click(saveButton)

    // Then tag type is updated
    await waitFor(async () => {
      const updatedTag = await db.tags.get(tag.id)
      expect(updatedTag?.typeId).toBe(type2.id)
    })
  })
})

describe('Tag Detail - Tab Navigation', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.items.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  const renderTagDetail = (_tagId: string, route: string) => {
    const history = createMemoryHistory({
      initialEntries: [route],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('user can navigate between Info and Items tabs', async () => {
    const user = userEvent.setup()

    // Given a tag
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })

    renderTagDetail(tag.id, `/settings/household/tags/${tag.id}`)

    // When on Info tab
    await waitFor(() => {
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    })

    // When user clicks Items tab
    const itemsTab = screen
      .getAllByRole('link')
      .find((link) => link.getAttribute('href')?.includes('/items'))
    if (!itemsTab) throw new Error('Items tab not found')
    await user.click(itemsTab)

    // Then shows Items tab content
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /toggle filters/i }),
      ).toBeInTheDocument()
    })

    // When user clicks Info tab
    const infoTab = screen.getAllByRole('link').find((link) => {
      const href = link.getAttribute('href')
      return href?.endsWith(tag.id) && !href?.includes('/items')
    })
    if (!infoTab) throw new Error('Info tab not found')
    await user.click(infoTab)

    // Then shows Info tab content
    await waitFor(() => {
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    })
  })
})

describe('Tag Detail Page - Delete Dialog', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.delete()
    await db.open()
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
  })

  const renderWithRouter = (initialPath: string) => {
    const history = createMemoryHistory({
      initialEntries: [initialPath],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('user can open delete dialog', async () => {
    // Given a tag
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })

    // When user navigates to tag detail page
    renderWithRouter(`/settings/household/tags/${tag.id}`)

    // Then delete button is visible
    const deleteButton = await screen.findByRole('button', {
      name: /^delete$/i,
    })
    expect(deleteButton).toBeInTheDocument()

    // When user clicks delete button
    const user = userEvent.setup()
    await user.click(deleteButton)

    // Then delete dialog appears
    await waitFor(() => {
      expect(screen.getByText('Delete Tag?')).toBeInTheDocument()
      expect(screen.getByText(/no item is using it/i)).toBeInTheDocument()
    })
  })

  it('user can see affected item count in delete dialog', async () => {
    // Given a tag assigned to 2 items
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    await createItem({
      name: 'Milk',
      tagIds: [tag.id],
      targetQuantity: 2,
      refillThreshold: 1,
    })
    await createItem({
      name: 'Cheese',
      tagIds: [tag.id],
      targetQuantity: 1,
      refillThreshold: 0,
    })

    // When user opens delete dialog
    renderWithRouter(`/settings/household/tags/${tag.id}`)
    const user = userEvent.setup()
    const deleteButton = await screen.findByRole('button', {
      name: /^delete$/i,
    })
    await user.click(deleteButton)

    // Then dialog shows affected item count
    await waitFor(() => {
      expect(screen.getByText(/removing it from 2 items/i)).toBeInTheDocument()
    })
  })

  it('user can confirm deletion and navigate back', async () => {
    // Given a tag
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })

    // When user confirms deletion
    renderWithRouter(`/settings/household/tags/${tag.id}`)
    const user = userEvent.setup()
    const deleteButton = await screen.findByRole('button', {
      name: /^delete$/i,
    })
    await user.click(deleteButton)

    const confirmButton = await screen.findByRole('button', {
      name: /^delete$/i,
    })
    await user.click(confirmButton)

    // Then tag is deleted
    await waitFor(async () => {
      const deletedTag = await db.tags.get(tag.id)
      expect(deletedTag).toBeUndefined()
    })

    // And user is navigated away from detail page
    await waitFor(() => {
      expect(window.location.pathname).not.toBe(
        `/settings/household/tags/${tag.id}`,
      )
    })
  })

  it('user can cancel deletion', async () => {
    // Given a tag
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })

    // When user opens and cancels delete dialog
    renderWithRouter(`/settings/household/tags/${tag.id}`)
    const user = userEvent.setup()
    const deleteButton = await screen.findByRole('button', {
      name: /^delete$/i,
    })
    await user.click(deleteButton)

    const cancelButton = screen.getByRole('button', { name: /cancel/i })
    await user.click(cancelButton)

    // Then dialog closes
    await waitFor(() => {
      expect(screen.queryByText('Delete Tag?')).not.toBeInTheDocument()
    })

    // And tag is not deleted
    const stillExists = await db.tags.get(tag.id)
    expect(stillExists).toBeDefined()
    expect(stillExists?.name).toBe('Dairy')
  })
})

// A failed save (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
// Before the fix the page chained `.then(goBack)` with no catch: a failed write
// was an unhandled rejection and nothing on screen said so.
describe('Tag Detail - a failed save', () => {
  let queryClient: QueryClient
  let rejections: ReturnType<typeof watchUnhandledRejections>

  beforeEach(async () => {
    await db.tags.clear()
    await db.tagTypes.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    sessionStorage.clear()
    rejections = watchUnhandledRejections()
  })

  afterEach(() => {
    rejections.stop()
    vi.restoreAllMocks()
  })

  it('user sees a message when saving the name fails, and the name is kept', async () => {
    // Given a tag, and a database that refuses the write
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    vi.spyOn(db.tags, 'update').mockRejectedValueOnce(new Error('disk full'))
    const history = createMemoryHistory({
      initialEntries: [`/settings/household/tags/${tag.id}`],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    const user = userEvent.setup()

    // When the user renames it and saves
    const nameInput = await screen.findByLabelText('Name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Milk Products')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then a message says the change was not saved
    expect(
      await screen.findByText('Could not save the change. Please try again.'),
    ).toBeInTheDocument()
    // And the page stays, with the typed name and Save enabled again
    expect(router.state.location.pathname).toBe(
      `/settings/household/tags/${tag.id}`,
    )
    expect(screen.getByLabelText('Name')).toHaveValue('Milk Products')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /save/i })).toBeEnabled(),
    )
    expect((await db.tags.get(tag.id))?.name).toBe('Dairy')
    await rejections.settle()
    expect(rejections.list).toEqual([])
  })
})
