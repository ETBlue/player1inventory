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
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { createInAddItemDialog } from '@/test/addItemDialog'
import { watchUnhandledRejections } from '@/test/unhandledRejections'
import { TagColor } from '@/types'

describe('Tag Detail - Items Tab', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.inventoryLogs.clear()
    await db.vendors.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  const renderItemsTab = (tagId: string) => {
    const history = createMemoryHistory({
      initialEntries: [`/settings/household/tags/${tagId}/items`],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  const makeItem = (name: string, tagIds: string[] = []) =>
    createItem({
      name,
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds,
      vendorIds: [],
    })

  it('user can see all items in the checklist', async () => {
    // Given a tag type, tag, and two items
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    await makeItem('Milk')
    await makeItem('Eggs')

    renderItemsTab(tag.id)

    // Then both items appear in the list
    await waitFor(() => {
      expect(screen.getByLabelText('Add Milk')).toBeInTheDocument()
      expect(screen.getByLabelText('Add Eggs')).toBeInTheDocument()
    })
  })

  it('user can see already-assigned items as checked', async () => {
    // Given a tag and an item already assigned to it
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    await makeItem('Milk', [tag.id])
    await makeItem('Eggs')

    renderItemsTab(tag.id)

    // Then Milk's checkbox is checked and Eggs' is not
    await waitFor(() => {
      expect(screen.getByLabelText('Remove Milk')).toBeChecked()
      expect(screen.getByLabelText('Add Eggs')).not.toBeChecked()
    })
  })

  it('user can filter items by name', async () => {
    // Given a tag and two items
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    await makeItem('Milk')
    await makeItem('Eggs')

    renderItemsTab(tag.id)
    const user = userEvent.setup()

    // When user opens the search panel
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })

    // When user types "mil"
    await user.type(screen.getByPlaceholderText(/search items/i), 'mil')

    // Then only Milk is visible
    await waitFor(() => {
      expect(screen.getByLabelText('Add Milk')).toBeInTheDocument()
      expect(screen.queryByLabelText('Add Eggs')).not.toBeInTheDocument()
    })
  })

  // The tab saves with the top bar Save, not on each tick (location items
  // tab plan, task W3.2; design
  // docs/features/locations/2026-12-18-location-items-tab-design.md, section 3)
  const saveButton = async () =>
    within(await screen.findByRole('main')).findByRole('button', {
      name: 'Save',
    })

  it('user can give this tag to several items with one Save', async () => {
    // Given a tag and two items without it
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const owner = await createTag({ name: 'Dairy', typeId: tagType.id })
    const milk = await makeItem('Milk')
    const eggs = await makeItem('Eggs')
    renderItemsTab(owner.id)
    const user = userEvent.setup()
    expect(await saveButton()).toBeDisabled()

    // When the user ticks both items: nothing is written yet
    await user.click(await screen.findByLabelText('Add Milk'))
    await user.click(screen.getByLabelText('Add Eggs'))
    expect(screen.getByLabelText('Remove Milk')).toBeChecked()
    expect((await db.items.get(milk.id))?.tagIds).toEqual([])

    // And presses Save
    await user.click(await saveButton())

    // Then both items have the tag, and Save is off again
    await waitFor(async () =>
      expect((await db.items.get(milk.id))?.tagIds).toEqual([owner.id]),
    )
    expect((await db.items.get(eggs.id))?.tagIds).toEqual([owner.id])
    await waitFor(async () => expect(await saveButton()).toBeDisabled())
    expect(screen.getByLabelText('Remove Milk')).toBeChecked()
  })

  it('user can take this tag from an item with Save', async () => {
    // Given an item with the tag
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const owner = await createTag({ name: 'Dairy', typeId: tagType.id })
    const milk = await makeItem('Milk', [owner.id])
    renderItemsTab(owner.id)
    const user = userEvent.setup()

    // When the user unticks it: nothing is written yet
    await user.click(await screen.findByLabelText('Remove Milk'))
    expect(screen.getByLabelText('Add Milk')).not.toBeChecked()
    expect((await db.items.get(milk.id))?.tagIds).toEqual([owner.id])

    // And presses Save
    await user.click(await saveButton())

    // Then the item no longer has the tag
    await waitFor(async () =>
      expect((await db.items.get(milk.id))?.tagIds).toEqual([]),
    )
  })

  it('user sees a ticked row stay in its group until Save', async () => {
    // Given Bread with the tag, and Apple and Cheese without it
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const owner = await createTag({ name: 'Dairy', typeId: tagType.id })
    await makeItem('Bread', [owner.id])
    await makeItem('Apple')
    await makeItem('Cheese')
    renderItemsTab(owner.id)
    const user = userEvent.setup()
    const order = () =>
      screen
        .getAllByRole('checkbox', { name: /^(Add|Remove) / })
        .map((box) => box.getAttribute('aria-label'))

    // When the user ticks Cheese
    await user.click(await screen.findByLabelText('Add Cheese'))

    // Then Cheese stays below Apple, in the group of the saved list
    expect(order()).toEqual(['Remove Bread', 'Add Apple', 'Remove Cheese'])
  })

  it('user can select all shown items while searching, and save them at once', async () => {
    // Given a tag and two items without it
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const owner = await createTag({ name: 'Dairy', typeId: tagType.id })
    const milk = await makeItem('Milk')
    const oatMilk = await makeItem('Oat Milk')
    const eggs = await makeItem('Eggs')
    renderItemsTab(owner.id)
    const user = userEvent.setup()
    await screen.findByLabelText('Add Milk')

    // Then there is no Select all while the list is not filtered
    expect(screen.queryByLabelText('Select all shown')).toBeNull()

    // When the user searches "milk", ticks "Select all shown" and saves
    await user.click(screen.getByRole('button', { name: /toggle search/i }))
    await user.type(screen.getByPlaceholderText(/search items/i), 'milk')
    await user.click(await screen.findByLabelText('Select all shown'))
    expect(screen.getByLabelText('Remove Oat Milk')).toBeChecked()
    await user.click(await saveButton())

    // Then both shown items have the tag
    await waitFor(async () =>
      expect((await db.items.get(milk.id))?.tagIds).toEqual([owner.id]),
    )
    expect((await db.items.get(oatMilk.id))?.tagIds).toEqual([owner.id])
    // And the item the search did not show is left as it was
    expect((await db.items.get(eggs.id))?.tagIds).toEqual([])
  })

  it('user sees saved items first, and a tick moves a row only after Save', async () => {
    // Given Bread with the tag, and Apple and Cheese without it
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const owner = await createTag({ name: 'Dairy', typeId: tagType.id })
    await makeItem('Bread', [owner.id])
    await makeItem('Apple')
    await makeItem('Cheese')
    renderItemsTab(owner.id)
    const user = userEvent.setup()
    const rowOrder = () =>
      screen
        .getAllByRole('checkbox', { name: /^(Add|Remove) / })
        .map((box) => box.getAttribute('aria-label'))

    // Then the saved item comes first, then the rest in name order
    await screen.findByLabelText('Add Cheese')
    expect(rowOrder()).toEqual(['Remove Bread', 'Add Apple', 'Add Cheese'])

    // When the user ticks Cheese, it stays in its place
    await user.click(screen.getByLabelText('Add Cheese'))
    expect(rowOrder()).toEqual(['Remove Bread', 'Add Apple', 'Remove Cheese'])

    // When the user saves, Cheese moves up to the saved items
    await user.click(await saveButton())
    await waitFor(() =>
      expect(rowOrder()).toEqual([
        'Remove Bread',
        'Remove Cheese',
        'Add Apple',
      ]),
    )
  })

  it('user can show only the checked items, also the ones not saved yet', async () => {
    // Given a tag and two items without it
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const owner = await createTag({ name: 'Dairy', typeId: tagType.id })
    await makeItem('Milk')
    await makeItem('Eggs')
    renderItemsTab(owner.id)
    const user = userEvent.setup()
    await screen.findByLabelText('Add Milk')

    // When the user ticks Milk (not saved yet) and turns on "Checked only"
    await user.click(screen.getByLabelText('Add Milk'))
    const toggle = screen.getByRole('button', {
      name: 'Show checked items only',
    })
    await user.click(toggle)

    // Then the view is on, and only the ticked item shows
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Remove Milk')).toBeInTheDocument()
    expect(screen.queryByLabelText('Add Eggs')).toBeNull()

    // When the user unticks Milk, it stays on screen, unticked
    await user.click(screen.getByLabelText('Remove Milk'))
    expect(screen.getByLabelText('Add Milk')).toBeInTheDocument()

    // When the view is turned off and on again, nothing is ticked
    await user.click(toggle)
    expect(screen.getByLabelText('Add Eggs')).toBeInTheDocument()
    await user.click(toggle)

    // Then the list says nothing is checked, naming the tag
    expect(screen.queryByLabelText('Add Milk')).toBeNull()
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === 'P' &&
          el.textContent ===
            'Nothing is checked yet. Tick an item to add it to Dairy.',
      ),
    ).toBeInTheDocument()
  })

  it('user who leaves with ticks not saved is asked first', async () => {
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const owner = await createTag({ name: 'Dairy', typeId: tagType.id })
    await makeItem('Milk')
    renderItemsTab(owner.id)
    const user = userEvent.setup()
    await user.click(await screen.findByLabelText('Add Milk'))

    // When the user presses the Info tab
    const tabs = screen.getByRole('navigation', { name: 'Tag sections' })
    await user.click(within(tabs).getByRole('link', { name: 'Info' }))

    // Then the unsaved changes dialog asks first
    expect(
      await screen.findByRole('alertdialog', { name: /unsaved/i }),
    ).toBeInTheDocument()
  })

  it('user cannot see tag badges on items', async () => {
    // Given a tag and an item with other tags
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    const otherTagType = await createTagType({
      name: 'Location',
      color: TagColor.green,
    })
    const otherTag = await createTag({
      name: 'Fridge',
      typeId: otherTagType.id,
    })
    await makeItem('Milk', [otherTag.id])

    renderItemsTab(tag.id)

    // Then the item appears but its tag badges are not shown
    await waitFor(() => {
      expect(screen.getByLabelText('Add Milk')).toBeInTheDocument()
    })
    expect(screen.queryByText('Fridge')).not.toBeInTheDocument()
  })

  it('user can create an item by typing a name and pressing Enter', async () => {
    // Given a tag with no items matching "Butter"
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    renderItemsTab(tag.id)
    const user = userEvent.setup()

    // When user opens the search panel
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })

    // When user types "Butter" into the search input (zero matches) and presses Enter
    await user.type(screen.getByPlaceholderText(/search items/i), 'Butter')
    await user.keyboard('{Enter}')
    await createInAddItemDialog(user, 'Butter')

    // Then the item is created and assigned to the tag, with no intermediate
    // dialog — this tab creates inline, exactly like the shelves tab
    await waitFor(async () => {
      const items = await db.items.toArray()
      const butter = items.find((i) => i.name === 'Butter')
      expect(butter?.tagIds).toContain(tag.id)
      // And it is created valid: consumeAmount 1, the single default
      // shared by every interactive create path (local and cloud).
      expect(butter?.consumeAmount).toBe(1)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('user can create an item globally without stocking it in any location', async () => {
    // Given a tag with no items. This tab edits a global item↔tag relation,
    // so creating from search must not touch location-scoped stock (D3).
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    renderItemsTab(tag.id)
    const user = userEvent.setup()

    // When user creates "Butter" from the search box
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })
    await user.type(screen.getByPlaceholderText(/search items/i), 'Butter')
    await user.keyboard('{Enter}')
    await createInAddItemDialog(user, 'Butter')

    // Then the global Item exists and carries the tag
    await waitFor(async () => {
      const items = await db.items.toArray()
      const butter = items.find((i) => i.name === 'Butter')
      expect(butter?.tagIds).toContain(tag.id)
    })

    // And no ItemStock row was written, in the active location or any other
    expect(await db.itemStocks.count()).toBe(0)
  })

  it('user sees create button when search has text and no exact item match', async () => {
    // Given a tag with one item named "Milk"
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    await makeItem('Milk')
    renderItemsTab(tag.id)
    const user = userEvent.setup()

    // When user opens the search panel
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })

    // When user types a partial match ("mil" matches "Milk" but is not an exact match)
    await user.type(screen.getByPlaceholderText(/search items/i), 'mil')

    // Then the create button is visible (no exact match) and "Add Milk" checkbox is visible
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /create item/i }),
      ).toBeInTheDocument()
      expect(screen.getByLabelText('Add Milk')).toBeInTheDocument()
    })

    // When user clears the input and types an exact match ("Milk")
    await user.clear(screen.getByPlaceholderText(/search items/i))
    await user.type(screen.getByPlaceholderText(/search items/i), 'Milk')

    // Then the create button is NOT visible (exact match exists) and "Add Milk" still appears
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: /create item/i }),
      ).not.toBeInTheDocument()
      expect(screen.getByLabelText('Add Milk')).toBeInTheDocument()
    })
  })

  it('user can create an item by clicking the create button in the search input', async () => {
    // Given a tag with no items matching "Butter"
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    renderItemsTab(tag.id)
    const user = userEvent.setup()

    // When user opens the search panel
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })

    // When user types "Butter" and clicks the + create button inside the search input
    await user.type(screen.getByPlaceholderText(/search items/i), 'Butter')
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /create item/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /create item/i }))
    await createInAddItemDialog(user, 'Butter')

    // Then Butter is created and assigned to the tag, with no dialog in between
    await waitFor(async () => {
      const items = await db.items.toArray()
      const butter = items.find((i) => i.name === 'Butter')
      expect(butter?.tagIds).toContain(tag.id)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('user can clear the search by pressing Escape', async () => {
    // Given a tag and the search input has text
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    renderItemsTab(tag.id)
    const user = userEvent.setup()

    // When user opens the search panel
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })
    await user.type(screen.getByPlaceholderText(/search items/i), 'xyz')

    // When user presses Escape
    await user.keyboard('{Escape}')

    // Then the search input is still visible but its value is cleared
    await waitFor(() => {
      const input = screen.getByPlaceholderText(/search items/i)
      expect(input).toBeInTheDocument()
      expect(input).toHaveValue('')
    })
  })

  it('user does not see the New button', async () => {
    // Given a tag
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    renderItemsTab(tag.id)

    // Then no New button is present
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: /new/i }),
      ).not.toBeInTheDocument()
    })
  })

  it('shows No items yet when there are no items', async () => {
    // Given a tag with no items
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    renderItemsTab(tag.id)

    // Then shows empty state message
    await waitFor(() => {
      expect(screen.getByText(/no items yet/i)).toBeInTheDocument()
    })
  })

  it('user can see create prompt when search input has no matches', async () => {
    // Given a tag with items
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    await makeItem('Milk')
    await makeItem('Eggs')

    renderItemsTab(tag.id)
    const user = userEvent.setup()

    // When user opens the search panel
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })

    // When user searches for non-existent item
    await user.type(screen.getByPlaceholderText(/search items/i), 'xyz')

    // Then the create button (+ inside search input) appears for zero-match state
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /create item/i }),
      ).toBeInTheDocument()
    })
  })

  it('user can search all items even when vendor filter is active', async () => {
    // Given a tag, a vendor, and two items
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    const vendor = await createVendor('Costco')
    await createItem({
      name: 'Milk',
      tagIds: [],
      vendorIds: [vendor.id],
      targetUnit: 'package',
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 0,
    })
    await createItem({
      name: 'Eggs',
      tagIds: [],
      vendorIds: [],
      targetUnit: 'package',
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 0,
    })

    // When user loads tag items tab with vendor filter active
    const history = createMemoryHistory({
      initialEntries: [
        `/settings/household/tags/${tag.id}/items?f_vendor=${vendor.id}`,
      ],
    })
    const router = createRouter({ routeTree, history })
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    // And searches for "Eggs" (Eggs not assigned to vendor)
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })
    await user.type(screen.getByPlaceholderText(/search items/i), 'Eggs')

    // Then Eggs appears (vendor filter bypassed during search)
    await waitFor(() => {
      expect(screen.getByText('Eggs')).toBeInTheDocument()
    })
  })

  it('user can see sort and filter toolbar controls', async () => {
    // Given a tag exists
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })

    // When user navigates to the items tab
    renderItemsTab(tag.id)

    // Then sort and filter toolbar controls are visible
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /toggle filters/i }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /sort by criteria/i }),
      ).toBeInTheDocument()
    })
  })

  it('user can sort items by name', async () => {
    // Given a tag and items created out of alphabetical order
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })

    await makeItem('Yogurt')
    await makeItem('Butter')
    await makeItem('Milk')

    // When user navigates to items tab (default sort is name asc)
    renderItemsTab(tag.id)

    // Then items are rendered in alphabetical order by name
    await waitFor(() => {
      const itemLinks = screen.getAllByRole('link', {
        name: /butter|milk|yogurt/i,
      })
      const names = itemLinks.map((el) => el.textContent?.trim() ?? '')
      expect(names[0]).toMatch(/butter/i)
      expect(names[1]).toMatch(/milk/i)
      expect(names[2]).toMatch(/yogurt/i)
    })
  })

  it('user can see assigned items listed before unassigned items regardless of sort', async () => {
    // Given: a tag with two items — Milk is assigned (sorts after Apple alphabetically)
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    await makeItem('Milk', [tag.id]) // assigned — M comes after A
    await makeItem('Apple') // unassigned — A comes before M

    // When: user views the items tab (default sort: name asc)
    renderItemsTab(tag.id)

    // Then: Milk (assigned) appears before Apple (unassigned)
    await waitFor(() => {
      const links = screen.getAllByRole('link', { name: /milk|apple/i })
      const names = links.map((el) => el.textContent?.trim() ?? '')
      expect(names[0]).toMatch(/milk/i)
      expect(names[1]).toMatch(/apple/i)
    })
  })

  it('user can filter items using the tag filter', async () => {
    // Given a primary tag and a second tag type used as a filter
    const primaryTagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const primaryTag = await createTag({
      name: 'Dairy',
      typeId: primaryTagType.id,
    })
    const filterTagType = await createTagType({
      name: 'Location',
      color: TagColor.green,
    })
    await createTag({ name: 'Fridge', typeId: filterTagType.id })
    await makeItem('Milk', [primaryTag.id])

    const user = userEvent.setup()

    // When user navigates to the items tab
    renderItemsTab(primaryTag.id)

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /toggle filters/i }),
      ).toBeInTheDocument()
    })

    // When user clicks the Filter button to show filters
    await user.click(screen.getByRole('button', { name: /toggle filters/i }))

    // Then the ItemFilters component renders with filter dropdowns for tag types that have tags
    await waitFor(() => {
      expect(screen.getByText(/location/i)).toBeInTheDocument()
    })
  })

  it('user sees the new item in the list after creating from search', async () => {
    // Given a tag with no items matching "brand new item"
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    renderItemsTab(tag.id)
    const user = userEvent.setup()

    // When user opens the search panel
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })

    // When user types a name that has zero matches
    await user.type(
      screen.getByPlaceholderText(/search items/i),
      'brand new item',
    )
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /create item/i }),
      ).toBeInTheDocument()
    })

    // When user clicks the create button
    await user.click(screen.getByRole('button', { name: /create item/i }))
    await createInAddItemDialog(user, 'brand new item')

    // Then the new item is created and assigned to the tag
    await waitFor(async () => {
      const items = await db.items.toArray()
      const newItem = items.find((i) => i.name === 'brand new item')
      expect(newItem?.tagIds).toContain(tag.id)
    })

    // And the search input still holds the query, so the row is visible
    expect(screen.getByPlaceholderText(/search items/i)).toHaveValue(
      'brand new item',
    )
    await waitFor(() => {
      expect(screen.getByLabelText('Remove brand new item')).toBeInTheDocument()
    })
  })

  it('user cannot see tag badges even when tags=1 param is set', async () => {
    // Given a tag type for the page tag and another tag type for filtering
    const pageTagType = await createTagType({
      name: 'Location',
      color: TagColor.green,
    })
    const filterTagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const pageTag = await createTag({ typeId: pageTagType.id, name: 'Fridge' })
    const filterTag = await createTag({
      typeId: filterTagType.id,
      name: 'Vegetables',
    })
    // Item is assigned to both the page tag and the filter tag
    await createItem({
      name: 'Tomatoes',
      tagIds: [pageTag.id, filterTag.id],
      targetUnit: 'package',
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 0,
    })

    // When the tag items page is loaded with the filter tag active and tags=1 in the URL
    const history = createMemoryHistory({
      initialEntries: [
        `/settings/household/tags/${pageTag.id}/items?f_${filterTagType.id}=${filterTag.id}&tags=1`,
      ],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    // Then the item appears but tag badges are not shown (tags always hidden on this page)
    await waitFor(() => {
      expect(screen.getByLabelText('Remove Tomatoes')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('tag-badge-Vegetables')).not.toBeInTheDocument()
  })

  it('user cannot create a duplicate of an assigned item that is stocked elsewhere', async () => {
    // Given a tag and an item already assigned to it but stocked ONLY at
    // another location. useItems() surfaces it anyway (zeroed, no stockId),
    // so the exact-name check must see it — otherwise create-from-search
    // would mint a second "Butter". Replaces the old select-existing
    // duplication guard, which lost its subject when the dialog was removed.
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    const item = await createItem(
      { name: 'Butter', tagIds: [tag.id], vendorIds: [] },
      'loc-other',
    )
    await db.itemStocks.where('locationId').equals('local').delete()

    renderItemsTab(tag.id)
    const user = userEvent.setup()

    // When user types the existing name and presses Enter
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })
    await user.type(screen.getByPlaceholderText(/search items/i), 'Butter')
    await waitFor(() => {
      expect(screen.getByLabelText('Remove Butter')).toBeInTheDocument()
    })
    await user.keyboard('{Enter}')

    // Then no create affordance is offered and nothing is written
    expect(
      screen.queryByRole('button', { name: /create item/i }),
    ).not.toBeInTheDocument()
    expect(await db.items.count()).toBe(1)
    const updated = await db.items.get(item.id)
    expect(updated?.tagIds.filter((id) => id === tag.id)).toHaveLength(1)
  })

  it('user sees assigned items name-sorted regardless of the active location stock', async () => {
    // Given a tag with two assigned items — Zucchini stocked here, and Apple
    // stocked ONLY at another location. useItems() joins the active location,
    // so Apple arrives as ZERO_STOCK with no stockId: the documented stockId
    // trap (lib/quantityUtils.ts). Under the old four-bucket sort a bare
    // isInactive() therefore sank Apple below Zucchini.
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })

    await makeItem('Zucchini', [tag.id])
    await createItem(
      {
        name: 'Apple',
        tagIds: [tag.id],
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: 1,
        vendorIds: [],
      },
      'loc-other',
    )
    // And an unassigned item that sorts first alphabetically
    await makeItem('Almond')

    // When: user views items tab (default sort: name asc)
    renderItemsTab(tag.id)

    // Then: both assigned items come first, name-sorted — Apple is a normal
    // row despite not being stocked here — and the unassigned item follows
    await waitFor(() => {
      expect(screen.getByLabelText('Remove Apple')).toBeInTheDocument()
    })
    const links = screen.getAllByRole('link', {
      name: /zucchini|apple|almond/i,
    })
    const names = links.map((el) => el.textContent?.trim() ?? '')
    expect(names[0]).toMatch(/apple/i)
    expect(names[1]).toMatch(/zucchini/i)
    expect(names[2]).toMatch(/almond/i)
  })

  // A failed save (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
  // Before the fix the write had a try/finally with no catch: an unhandled
  // rejection, and nothing on screen said the change was not saved.
  it('user keeps the ticks when saving the tag fails', async () => {
    const rejections = watchUnhandledRejections()
    try {
      // Given a tag and an item, and a database that refuses the write
      const tagType = await createTagType({
        name: 'Category',
        color: TagColor.blue,
      })
      const owner = await createTag({ name: 'Dairy', typeId: tagType.id })
      const item = await makeItem('Milk')
      renderItemsTab(owner.id)
      const user = userEvent.setup()
      await user.click(await screen.findByLabelText('Add Milk'))
      vi.spyOn(db.items, 'update').mockRejectedValueOnce(new Error('disk full'))

      // When the user presses Save
      await user.click(await saveButton())

      // Then a message says the change was not saved
      expect(
        await screen.findByText('Could not save the change. Please try again.'),
      ).toBeInTheDocument()
      // And the tick stays, nothing is written, and Save can be pressed again
      await waitFor(async () => expect(await saveButton()).toBeEnabled())
      expect(screen.getByLabelText('Remove Milk')).toBeChecked()
      expect((await db.items.get(item.id))?.tagIds).toEqual([])
      await rejections.settle()
      expect(rejections.list).toEqual([])
    } finally {
      rejections.stop()
      vi.restoreAllMocks()
    }
  })

  // A failed create from search
  // (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md). Before
  // the fix the catch kept the typed name but showed nothing.
  it('user sees a message when creating an item from search fails', async () => {
    const rejections = watchUnhandledRejections()
    try {
      // Given a tag, and a database that refuses the new item
      const tagType = await createTagType({
        name: 'Category',
        color: TagColor.blue,
      })
      const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
      renderItemsTab(tag.id)
      vi.spyOn(db.items, 'add').mockRejectedValueOnce(new Error('disk full'))
      const user = userEvent.setup()

      // When the user types a new name and presses Enter
      await user.click(
        await screen.findByRole('button', { name: /toggle search/i }),
      )
      await user.type(
        await screen.findByPlaceholderText(/search items/i),
        'Butter',
      )
      await user.keyboard('{Enter}')
      // And presses Create in Add Item
      const dialog = await createInAddItemDialog(user, 'Butter')

      // Then Add Item stays open and says the item was not created
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Could not create Butter. Please try again.',
      )
      // And the typed name is kept, so the user can try again
      expect(
        within(dialog).getByRole('combobox', { name: /^name$/i }),
      ).toHaveValue('Butter')
      expect(screen.getByPlaceholderText(/search items/i)).toHaveValue('Butter')
      expect(await db.items.count()).toBe(0)
      await rejections.settle()
      expect(rejections.list).toEqual([])
    } finally {
      rejections.stop()
      vi.restoreAllMocks()
    }
  })
})
