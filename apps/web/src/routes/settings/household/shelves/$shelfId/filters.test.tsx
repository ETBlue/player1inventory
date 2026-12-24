import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { asHouseholdMember, resetRole } from '@/test/rolePermissions'
import { watchUnhandledRejections } from '@/test/unhandledRejections'
import type { FilterConfig } from '@/types'

// The role is set before the page renders and does not change, so the plain
// `roleOverride()` read is enough (see `test/rolePermissions.ts`). With no
// role set the real hook runs: local mode, everything allowed.
vi.mock('@/hooks/usePermissions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/usePermissions')>()
  const { roleOverride } = await import('@/test/rolePermissions')
  return {
    ...real,
    usePermissions: () => {
      // The real hook always runs, so the hook order never changes
      const live = real.usePermissions()
      const role = roleOverride()
      return role ? real.permissionsFor(role) : live
    },
  }
})

// The tab saves with the top bar Save, not on each press (design
// docs/features/shelf/2026-12-19-shelf-filters-save-design.md)
const saveButton = async () =>
  within(await screen.findByRole('main')).findByRole('button', {
    name: 'Save',
  })

describe('Shelf Detail - Filters Tab item counts', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.vendors.clear()
    await db.recipes.clear()
    await db.shelves.clear()
    await db.shoppingCarts.clear()
    await db.cartItems.clear()
    await db.inventoryLogs.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  const renderFiltersTab = (shelfId: string) => {
    const history = createMemoryHistory({
      initialEntries: [`/settings/household/shelves/${shelfId}/filters`],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  const makeFilterShelf = () =>
    createShelf({
      name: 'Test Shelf',
      type: 'filter',
      order: 0,
      filterConfig: {},
    })

  const makeItem = (
    name: string,
    extra: { tagIds?: string[]; vendorIds?: string[] } = {},
  ) =>
    createItem({
      name,
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: extra.tagIds ?? [],
      vendorIds: extra.vendorIds ?? [],
    })

  it('user can see how many items a tag selects, including via child tags', async () => {
    // Given a parent tag whose only matching items carry its CHILD tag
    const tagType = await createTagType({ name: 'Category' })
    const parent = await createTag({ name: 'Food', typeId: tagType.id })
    const child = await createTag({
      name: 'Dairy',
      typeId: tagType.id,
      parentId: parent.id,
    })
    await makeItem('Milk', { tagIds: [child.id] })
    await makeItem('Cheese', { tagIds: [child.id] })
    await makeItem('Soap', { tagIds: [] })
    const shelf = await makeFilterShelf()

    // When the filters tab renders
    renderFiltersTab(shelf.id)

    // Then the parent badge reports the descendants' items, not 0
    expect(
      await screen.findByRole('button', { name: /food \(2\)/i }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: /dairy \(2\)/i }),
    ).toBeInTheDocument()
  })

  it('user sees the tag type name in title case in its heading', async () => {
    // Given a tag type stored in lower case
    const tagType = await createTagType({ name: 'category' })
    await createTag({ name: 'Frozen', typeId: tagType.id })
    const shelf = await makeFilterShelf()

    // When the filters tab renders
    renderFiltersTab(shelf.id)

    // Then the name in the heading has `capitalize`; the heading itself does
    // not upper-case its text
    const heading = await screen.findByRole('heading', {
      level: 2,
      name: 'category',
    })
    expect(heading).not.toHaveClass('uppercase')
    expect(within(heading).getByText('category')).toHaveClass('capitalize')
  })

  it('user sees no line above the first heading and a line above the next one', async () => {
    // Given a filter shelf and one tag type
    const tagType = await createTagType({ name: 'Category' })
    await createTag({ name: 'Frozen', typeId: tagType.id })
    const shelf = await makeFilterShelf()

    // When the filters tab renders
    renderFiltersTab(shelf.id)

    // Then Consumable, the first heading, has no line above it
    const consumable = await screen.findByRole('heading', {
      level: 2,
      name: 'Consumable',
    })
    expect(consumable).toHaveClass('text-left')
    expect(consumable).not.toHaveClass('border-t')
    // And the tag type heading after it has one
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Category' }),
    ).toHaveClass('text-left', 'border-t')
  })

  it('user can see a zero count on a tag no item carries', async () => {
    // Given a tag with no items assigned
    const tagType = await createTagType({ name: 'Category' })
    await createTag({ name: 'Frozen', typeId: tagType.id })
    await makeItem('Milk')
    const shelf = await makeFilterShelf()

    // When the filters tab renders
    renderFiltersTab(shelf.id)

    // Then the badge shows zero
    expect(
      await screen.findByRole('button', { name: /frozen \(0\)/i }),
    ).toBeInTheDocument()
  })

  it('user can see how many items each vendor supplies', async () => {
    // Given two vendors, one supplying two items and one supplying none
    const costco = await createVendor('Costco')
    await createVendor('Empty Mart')
    await makeItem('Milk', { vendorIds: [costco.id] })
    await makeItem('Eggs', { vendorIds: [costco.id] })
    const shelf = await makeFilterShelf()

    // When the filters tab renders
    renderFiltersTab(shelf.id)

    // Then each vendor badge carries its global count
    expect(
      await screen.findByRole('button', { name: /costco \(2\)/i }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: /empty mart \(0\)/i }),
    ).toBeInTheDocument()
  })

  it('user can see how many items each recipe uses', async () => {
    // Given a recipe with two items and one with none
    const milk = await makeItem('Milk')
    const eggs = await makeItem('Eggs')
    await createRecipe({
      name: 'Pancakes',
      items: [
        { itemId: milk.id, defaultAmount: 1 },
        { itemId: eggs.id, defaultAmount: 2 },
      ],
    })
    await createRecipe({ name: 'Water', items: [] })
    const shelf = await makeFilterShelf()

    // When the filters tab renders
    renderFiltersTab(shelf.id)

    // Then each recipe badge carries its membership count
    expect(
      await screen.findByRole('button', { name: /pancakes \(2\)/i }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: /water \(0\)/i }),
    ).toBeInTheDocument()
  })

  // A failed save (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
  // Before the fix the write was a `mutate` with no `onError`, so nothing on
  // screen said the filter was not saved.
  it('user can change several filters and save them in ONE write', async () => {
    // Given a filter shelf, a tag and a vendor
    const tagType = await createTagType({ name: 'Category' })
    const dairy = await createTag({ name: 'Dairy', typeId: tagType.id })
    const costco = await createVendor('Costco')
    const shelf = await makeFilterShelf()
    renderFiltersTab(shelf.id)
    const user = userEvent.setup()
    // And Save is off while nothing changed
    expect(await saveButton()).toBeDisabled()
    const update = vi.spyOn(db.shelves, 'update')

    // When the user turns on the tag and the vendor
    await user.click(await screen.findByRole('button', { name: /dairy/i }))
    await user.click(screen.getByRole('button', { name: /costco/i }))

    // Then nothing is written yet, and Save is on
    expect(update).not.toHaveBeenCalled()
    expect((await db.shelves.get(shelf.id))?.filterConfig).toEqual({})
    expect(await saveButton()).toBeEnabled()

    // When the user presses Save
    await user.click(await saveButton())

    // Then ONE write holds both, and Save is off again
    await waitFor(async () =>
      expect((await db.shelves.get(shelf.id))?.filterConfig).toEqual({
        tagIds: [dairy.id],
        vendorIds: [costco.id],
      }),
    )
    expect(update).toHaveBeenCalledTimes(1)
    await waitFor(async () => expect(await saveButton()).toBeDisabled())
  })

  it('user sees Save turn off again when a press is undone', async () => {
    // Given a filter shelf and a tag
    const tagType = await createTagType({ name: 'Category' })
    await createTag({ name: 'Dairy', typeId: tagType.id })
    const shelf = await makeFilterShelf()
    renderFiltersTab(shelf.id)
    const user = userEvent.setup()
    const badge = await screen.findByRole('button', { name: /dairy/i })

    // When the user turns the tag on, then off again
    await user.click(badge)
    expect(await saveButton()).toBeEnabled()
    await user.click(badge)

    // Then the draft is the saved config again, and Save is off
    expect(await saveButton()).toBeDisabled()
  })

  it('user who leaves with filters not saved is asked first', async () => {
    // Given a filter shelf and a tag the user turned on, not saved
    const tagType = await createTagType({ name: 'Category' })
    await createTag({ name: 'Dairy', typeId: tagType.id })
    const shelf = await makeFilterShelf()
    renderFiltersTab(shelf.id)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /dairy/i }))

    // When the user presses the Info tab
    const tabs = screen.getByRole('navigation', { name: 'Shelf sections' })
    await user.click(within(tabs).getByRole('link', { name: 'Info' }))

    // Then the unsaved changes dialog asks first
    const dialog = await screen.findByRole('alertdialog', { name: /unsaved/i })

    // When the user presses Save in the dialog
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    // Then the filter is saved and the Info tab opens
    await waitFor(async () =>
      expect(
        (await db.shelves.get(shelf.id))?.filterConfig?.tagIds,
      ).toHaveLength(1),
    )
    expect(
      await screen.findByRole('link', { name: 'Info', current: 'page' }),
    ).toBeInTheDocument()
  })

  it('user sees a message when changing a filter fails', async () => {
    const rejections = watchUnhandledRejections()
    try {
      // Given a filter shelf and a tag, and a database that refuses the write
      const tagType = await createTagType({ name: 'Category' })
      await createTag({ name: 'Dairy', typeId: tagType.id })
      const shelf = await makeFilterShelf()
      renderFiltersTab(shelf.id)
      const badge = await screen.findByRole('button', { name: /dairy \(0\)/i })
      vi.spyOn(db.shelves, 'update').mockRejectedValueOnce(
        new Error('disk full'),
      )
      const user = userEvent.setup()

      // When the user selects the tag and presses Save
      await user.click(badge)
      await user.click(await saveButton())

      // Then a message says the change was not saved
      expect(
        await screen.findByText('Could not save the change. Please try again.'),
      ).toBeInTheDocument()
      expect((await db.shelves.get(shelf.id))?.filterConfig).toEqual({})
      // And the draft stays, so Save can be pressed again
      await waitFor(async () => expect(await saveButton()).toBeEnabled())
      expect(badge).toHaveAttribute('aria-pressed', 'true')
      await rejections.settle()
      expect(rejections.list).toEqual([])
    } finally {
      rejections.stop()
      vi.restoreAllMocks()
    }
  })
})

// Shelf consumable decisions C17, C18, C19 and C21. Every fixture has one
// consumable and one non-consumable item, so "Consumable" and "All" give
// different counts.
describe('Shelf Detail - Filters Tab consumable rule', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
      db.vendors.clear(),
      db.recipes.clear(),
      db.shelves.clear(),
    ])
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  afterEach(() => {
    resetRole()
    vi.restoreAllMocks()
  })

  const renderFiltersTab = (shelfId: string) => {
    const history = createMemoryHistory({
      initialEntries: [`/settings/household/shelves/${shelfId}/filters`],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  const makeItem = (name: string, consumable: boolean, tagIds: string[] = []) =>
    createItem({
      name,
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      consumable,
      tagIds,
      vendorIds: [],
    })

  const makeShelf = (filterConfig: FilterConfig) =>
    createShelf({ name: 'Test Shelf', type: 'filter', order: 0, filterConfig })

  const storedConfig = async (id: string) =>
    (await db.shelves.get(id))?.filterConfig

  it('user sees how many items each Consumable choice keeps', async () => {
    // Given one consumable and one non-consumable item, and no rule yet
    await makeItem('Milk', true)
    await makeItem('Soap', false)
    const shelf = await makeShelf({})

    // When the filters tab renders
    renderFiltersTab(shelf.id)

    // Then the three choices show their counts, and All is chosen
    const group = await screen.findByRole('radiogroup', { name: 'Consumable' })
    expect(
      await within(group).findByRole('radio', { name: 'All (2)' }),
    ).toBeChecked()
    expect(
      within(group).getByRole('radio', { name: 'Consumable (1)' }),
    ).not.toBeChecked()
    expect(
      within(group).getByRole('radio', { name: 'Not consumable (1)' }),
    ).not.toBeChecked()
  })

  it('user can choose Not consumable and keep the tag filters', async () => {
    // Given a shelf that filters by one tag
    const tagType = await createTagType({ name: 'Category' })
    const tag = await createTag({ name: 'Cleaning', typeId: tagType.id })
    await makeItem('Milk', true)
    await makeItem('Soap', false, [tag.id])
    const shelf = await makeShelf({ tagIds: [tag.id] })
    renderFiltersTab(shelf.id)
    const user = userEvent.setup()

    // When the user chooses Not consumable: nothing is written yet
    await user.click(
      await screen.findByRole('radio', { name: /^not consumable/i }),
    )
    expect(await storedConfig(shelf.id)).toEqual({ tagIds: [tag.id] })

    // And presses Save
    await user.click(await saveButton())

    // Then the shelf has the rule AND still has its tag
    await waitFor(async () =>
      expect(await storedConfig(shelf.id)).toEqual({
        tagIds: [tag.id],
        consumable: 'notConsumable',
      }),
    )
  })

  it('user can choose All to remove the Consumable rule', async () => {
    // Given a shelf with a tag and the Consumable rule
    const tagType = await createTagType({ name: 'Category' })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    await makeItem('Milk', true, [tag.id])
    await makeItem('Soap', false)
    const shelf = await makeShelf({
      tagIds: [tag.id],
      consumable: 'consumable',
    })
    renderFiltersTab(shelf.id)
    const user = userEvent.setup()

    // When the user chooses All and presses Save
    await user.click(await screen.findByRole('radio', { name: /^all/i }))
    await user.click(await saveButton())

    // Then the rule is gone and the tag stays
    await waitFor(async () =>
      expect(await storedConfig(shelf.id)).toEqual({ tagIds: [tag.id] }),
    )
  })

  // The guard for C21: before `buildFilterConfig`, the badge save rebuilt the
  // config key by key and dropped the rule.
  it('user can turn a tag on and the Consumable rule stays', async () => {
    // Given a shelf with the Not consumable rule and no tag
    const tagType = await createTagType({ name: 'Category' })
    const tag = await createTag({ name: 'Cleaning', typeId: tagType.id })
    await makeItem('Soap', false, [tag.id])
    await makeItem('Milk', true)
    const shelf = await makeShelf({ consumable: 'notConsumable' })
    renderFiltersTab(shelf.id)
    const user = userEvent.setup()

    // When the user turns the tag on and presses Save
    await user.click(
      await screen.findByRole('button', { name: /cleaning \(1\)/i }),
    )
    await user.click(await saveButton())

    // Then the shelf has the tag AND still has the rule
    await waitFor(async () =>
      expect(await storedConfig(shelf.id)).toEqual({
        tagIds: [tag.id],
        consumable: 'notConsumable',
      }),
    )
  })

  describe('with recipe filters', () => {
    const setUp = async () => {
      const milk = await makeItem('Milk', true)
      await makeItem('Soap', false)
      const pancakes = await createRecipe({
        name: 'Pancakes',
        items: [{ itemId: milk.id, defaultAmount: 1 }],
      })
      const shelf = await makeShelf({ recipeIds: [pancakes.id] })
      return { shelf, pancakes }
    }

    it('user is asked before Not consumable removes the recipe filters', async () => {
      // Given a shelf that filters by one recipe
      const { shelf } = await setUp()
      renderFiltersTab(shelf.id)
      const user = userEvent.setup()

      // When the user chooses Not consumable
      await user.click(
        await screen.findByRole('radio', { name: /^not consumable/i }),
      )

      // Then a question asks first, with focus on Cancel
      const dialog = await screen.findByRole('alertdialog', {
        name: 'Remove the recipe filters?',
      })
      expect(dialog).toHaveTextContent('This shelf filters by 1 recipe.')
      expect(
        within(dialog).getByRole('button', { name: 'Cancel' }),
      ).toHaveFocus()
    })

    it('user can cancel the question and nothing changes', async () => {
      // Given a shelf that filters by one recipe, and the question open
      const { shelf, pancakes } = await setUp()
      renderFiltersTab(shelf.id)
      const user = userEvent.setup()
      await user.click(
        await screen.findByRole('radio', { name: /^not consumable/i }),
      )
      const update = vi.spyOn(db.shelves, 'update')
      const dialog = await screen.findByRole('alertdialog')

      // When the user presses Cancel
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

      // Then the question closes, All is still chosen, and nothing is written
      await waitFor(() =>
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
      )
      expect(screen.getByRole('radio', { name: /^all/i })).toBeChecked()
      expect(update).not.toHaveBeenCalled()
      expect(await storedConfig(shelf.id)).toEqual({
        recipeIds: [pancakes.id],
      })
    })

    it('user can confirm and the rule replaces the recipes in ONE write', async () => {
      // Given a shelf that filters by one recipe, and the question open
      const { shelf } = await setUp()
      renderFiltersTab(shelf.id)
      const user = userEvent.setup()
      await user.click(
        await screen.findByRole('radio', { name: /^not consumable/i }),
      )
      const update = vi.spyOn(db.shelves, 'update')
      const dialog = await screen.findByRole('alertdialog')

      // When the user presses Remove and continue
      await user.click(
        within(dialog).getByRole('button', { name: 'Remove and continue' }),
      )

      // Then the draft has the rule and no recipe, and nothing is written yet
      expect(
        await screen.findByRole('radio', { name: /^not consumable/i }),
      ).toBeChecked()
      expect(screen.getByRole('button', { name: /pancakes/i })).toHaveAttribute(
        'aria-pressed',
        'false',
      )
      expect(update).not.toHaveBeenCalled()

      // When the user presses Save
      await user.click(await saveButton())

      // Then ONE write has the rule and no recipes, so no other tab can see
      // a half state
      await waitFor(async () =>
        expect(await storedConfig(shelf.id)).toEqual({
          consumable: 'notConsumable',
        }),
      )
      expect(update).toHaveBeenCalledTimes(1)
    })
  })

  it('user cannot add a recipe filter to a Not consumable shelf', async () => {
    // Given a Not consumable shelf, a recipe and a tag
    const tagType = await createTagType({ name: 'Category' })
    const tag = await createTag({ name: 'Cleaning', typeId: tagType.id })
    const milk = await makeItem('Milk', true)
    await makeItem('Soap', false, [tag.id])
    await createRecipe({
      name: 'Pancakes',
      items: [{ itemId: milk.id, defaultAmount: 1 }],
    })
    const shelf = await makeShelf({ consumable: 'notConsumable' })
    renderFiltersTab(shelf.id)
    const user = userEvent.setup()

    // Then the recipe badge is off and names the note
    const badge = await screen.findByRole('button', { name: /pancakes \(1\)/i })
    expect(badge).toHaveAttribute('aria-disabled', 'true')
    const noteId = badge.getAttribute('aria-describedby')
    expect(noteId).toBeTruthy()
    expect(document.getElementById(noteId ?? '')).toHaveTextContent(
      'Recipes hold consumable items only.',
    )

    // When the user presses the recipe, then the tag, then Save
    await user.click(badge)
    await user.click(screen.getByRole('button', { name: /cleaning \(1\)/i }))
    await user.click(await saveButton())

    // Then only the tag was added
    await waitFor(async () =>
      expect(await storedConfig(shelf.id)).toEqual({
        tagIds: [tag.id],
        consumable: 'notConsumable',
      }),
    )
  })

  it('user can still remove an old recipe filter from a Not consumable shelf', async () => {
    // Given a Not consumable shelf that still has a recipe (old data)
    const milk = await makeItem('Milk', true)
    await makeItem('Soap', false)
    const pancakes = await createRecipe({
      name: 'Pancakes',
      items: [{ itemId: milk.id, defaultAmount: 1 }],
    })
    const shelf = await makeShelf({
      recipeIds: [pancakes.id],
      consumable: 'notConsumable',
    })
    renderFiltersTab(shelf.id)
    const user = userEvent.setup()

    // When the user presses the selected recipe
    const badge = await screen.findByRole('button', { name: /pancakes \(1\)/i })
    expect(badge).not.toHaveAttribute('aria-disabled')
    await user.click(badge)
    await user.click(await saveButton())

    // Then the recipe is gone and the rule stays
    await waitFor(async () =>
      expect(await storedConfig(shelf.id)).toEqual({
        consumable: 'notConsumable',
      }),
    )
  })

  it('household member sees the Consumable choice turned off, with the note', async () => {
    // Given a household member and a shelf with the Consumable rule
    asHouseholdMember()
    await makeItem('Milk', true)
    await makeItem('Soap', false)
    const shelf = await makeShelf({ consumable: 'consumable' })

    // When the filters tab renders
    renderFiltersTab(shelf.id)

    // Then every choice shows, turned off, and the chosen one is still
    // checked (it shows data)
    const chosen = await screen.findByRole('radio', { name: 'Consumable (1)' })
    // And there is no Save
    expect(
      within(screen.getByRole('main')).queryByRole('button', { name: 'Save' }),
    ).not.toBeInTheDocument()
    expect(chosen).toBeChecked()
    expect(chosen).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'All (2)' })).toBeDisabled()
    expect(
      screen.getByRole('radio', { name: 'Not consumable (1)' }),
    ).toBeDisabled()
    // And one line says why, named by the group
    const note = screen.getByText(
      'Only a household owner or manager can change this.',
    )
    const group = screen.getByRole('radiogroup', { name: 'Consumable' })
    expect(group.getAttribute('aria-describedby')).toBe(note.closest('p')?.id)
    // And each radio names the note too (design guide, *Permissions and
    // read-only*: each disabled control names the note)
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toHaveAccessibleDescription(
        'Only a household owner or manager can change this.',
      )
    }
  })

  // While the Save runs, every control and Save are off (design guide,
  // *Patterns › Forms*, *While a save runs*)
  it('user cannot change a filter while the Save runs', async () => {
    // Given a shelf, a tag, and a write that does not finish yet
    await makeItem('Milk', true)
    await makeItem('Soap', false)
    const tagType = await createTagType({ name: 'Category' })
    await createTag({ name: 'Dairy', typeId: tagType.id })
    const shelf = await makeShelf({})
    renderFiltersTab(shelf.id)
    const notConsumable = await screen.findByRole('radio', {
      name: 'Not consumable (1)',
    })
    const realUpdate = db.shelves.update.bind(db.shelves)
    let finish: (() => void) | undefined
    const update = vi.spyOn(db.shelves, 'update').mockImplementationOnce(
      (...args: Parameters<typeof db.shelves.update>) =>
        new Promise((resolve, reject) => {
          finish = () => {
            realUpdate(...args).then(resolve, reject)
          }
        }) as ReturnType<typeof db.shelves.update>,
    )
    const user = userEvent.setup()

    // When the user chooses Not consumable and presses Save
    await user.click(notConsumable)
    await user.click(await saveButton())
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))

    // Then the choices, the tag and Save are off until it is saved, and a
    // press on the tag changes nothing. The tag stays in the Tab order, so
    // a focused badge keeps the focus.
    expect(screen.getByRole('radio', { name: 'All (2)' })).toBeDisabled()
    const dairy = screen.getByRole('button', { name: /dairy/i })
    expect(dairy).toHaveAttribute('aria-disabled', 'true')
    expect(dairy).toHaveAttribute('tabindex', '0')
    expect(await saveButton()).toBeDisabled()
    await user.click(dairy)
    expect(dairy).toHaveAttribute('aria-pressed', 'false')

    // When the write finishes, they turn on again, and the rule is stored
    finish?.()
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'All (2)' })).toBeEnabled(),
    )
    expect(await storedConfig(shelf.id)).toEqual({
      consumable: 'notConsumable',
    })
    expect(update).toHaveBeenCalledTimes(1)
  })
})

describe('Shelf Detail - Filters Tab keyboard', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
      db.vendors.clear(),
      db.recipes.clear(),
      db.shelves.clear(),
    ])
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  afterEach(() => {
    resetRole()
    vi.restoreAllMocks()
  })

  const renderFiltersTab = (shelfId: string) => {
    const history = createMemoryHistory({
      initialEntries: [`/settings/household/shelves/${shelfId}/filters`],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  const storedConfig = async (id: string) =>
    (await db.shelves.get(id))?.filterConfig

  // Presses Tab until the element has the focus. Fails when Tab never
  // reaches it, which is the bug.
  const tabTo = async (
    user: ReturnType<typeof userEvent.setup>,
    element: HTMLElement,
  ) => {
    for (let i = 0; i < 40 && document.activeElement !== element; i++) {
      await user.tab()
    }
    expect(element).toHaveFocus()
  }

  const seed = async (filterConfig: FilterConfig = {}) => {
    const tagType = await createTagType({ name: 'Category' })
    const dairy = await createTag({ name: 'Dairy', typeId: tagType.id })
    const costco = await createVendor('Costco')
    const milk = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      consumable: true,
      tagIds: [dairy.id],
      vendorIds: [costco.id],
    })
    const pancakes = await createRecipe({
      name: 'Pancakes',
      items: [{ itemId: milk.id, defaultAmount: 1 }],
    })
    const shelf = await createShelf({
      name: 'Test Shelf',
      type: 'filter',
      order: 0,
      filterConfig,
    })
    return { dairy, costco, pancakes, shelf }
  }

  it('user can turn on tag, vendor and recipe filters with the keyboard only', async () => {
    // Given a filter shelf with no filters, one tag, one vendor, one recipe
    const { dairy, costco, pancakes, shelf } = await seed()
    renderFiltersTab(shelf.id)
    const user = userEvent.setup()
    const tag = await screen.findByRole('button', { name: /dairy \(1\)/i })

    // When the user tabs to the tag and presses Enter
    await tabTo(user, tag)
    await user.keyboard('{Enter}')

    // Then the tag filter is on, in the draft
    await waitFor(() => expect(tag).toHaveAttribute('aria-pressed', 'true'))

    // When the user tabs on to the vendor and presses Space
    const vendor = screen.getByRole('button', { name: /costco \(1\)/i })
    await tabTo(user, vendor)
    await user.keyboard(' ')

    // Then the vendor filter is on too
    await waitFor(() => expect(vendor).toHaveAttribute('aria-pressed', 'true'))

    // When the user tabs on to the recipe and presses Enter
    const recipe = screen.getByRole('button', { name: /pancakes \(1\)/i })
    await waitFor(() => expect(recipe).not.toHaveAttribute('aria-disabled'))
    await tabTo(user, recipe)
    await user.keyboard('{Enter}')

    // And presses Save
    await waitFor(() => expect(recipe).toHaveAttribute('aria-pressed', 'true'))
    await user.click(await saveButton())

    // Then all three filters are stored
    await waitFor(async () =>
      expect(await storedConfig(shelf.id)).toEqual({
        tagIds: [dairy.id],
        vendorIds: [costco.id],
        recipeIds: [pancakes.id],
      }),
    )
  })

  it('user can turn a tag filter off and on again without moving the focus', async () => {
    // Given a shelf that filters by one tag
    const { dairy, shelf } = await seed()
    await db.shelves.update(shelf.id, { filterConfig: { tagIds: [dairy.id] } })
    renderFiltersTab(shelf.id)
    const user = userEvent.setup()
    const tag = await screen.findByRole('button', { name: /dairy \(1\)/i })
    await waitFor(() => expect(tag).toHaveAttribute('aria-pressed', 'true'))

    // When the user presses Enter on it
    await tabTo(user, tag)
    await user.keyboard('{Enter}')

    // Then the filter is off in the draft, and the focus stays on the badge
    await waitFor(() => expect(tag).toHaveAttribute('aria-pressed', 'false'))
    expect(tag).toHaveFocus()
    expect(await saveButton()).toBeEnabled()

    // When the user presses Space, the filter is on again and the draft is
    // the saved config
    await user.keyboard(' ')
    await waitFor(() => expect(tag).toHaveAttribute('aria-pressed', 'true'))
    expect(await saveButton()).toBeDisabled()
    expect(await storedConfig(shelf.id)).toEqual({ tagIds: [dairy.id] })
  })

  it('user cannot add a recipe filter with the keyboard on a Not consumable shelf', async () => {
    // Given a Not consumable shelf
    const { shelf } = await seed({ consumable: 'notConsumable' })
    renderFiltersTab(shelf.id)
    const user = userEvent.setup()

    // When the user tabs to the recipe and presses Enter
    const recipe = await screen.findByRole('button', {
      name: /pancakes \(1\)/i,
    })
    await tabTo(user, recipe)
    await user.keyboard('{Enter}')

    // Then the badge is still off and nothing is written. The badge stays
    // in the Tab order, so a screen reader can read why it is off
    expect(recipe).toHaveAttribute('aria-disabled', 'true')
    expect(recipe).toHaveAttribute('aria-pressed', 'false')
    expect(await storedConfig(shelf.id)).toEqual({
      consumable: 'notConsumable',
    })
  })

  it('household member cannot reach or press a filter badge', async () => {
    // Given a household member
    asHouseholdMember()
    const { shelf } = await seed()
    renderFiltersTab(shelf.id)
    const user = userEvent.setup()
    const tag = await screen.findByRole('button', { name: /dairy \(1\)/i })

    // Then every badge says it is off and is not in the Tab order
    for (const name of [/dairy \(1\)/i, /costco \(1\)/i, /pancakes \(1\)/i]) {
      const badge = screen.getByRole('button', { name })
      expect(badge).toHaveAttribute('aria-disabled', 'true')
      expect(badge).not.toHaveAttribute('tabindex')
    }

    // And Enter on the badge, focused by hand, writes nothing
    tag.focus()
    await user.keyboard('{Enter}')
    expect(await storedConfig(shelf.id)).toEqual({})
  })
})
