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

      // When the user selects the tag
      await user.click(badge)

      // Then a message says the change was not saved
      expect(
        await screen.findByText('Could not save the change. Please try again.'),
      ).toBeInTheDocument()
      expect((await db.shelves.get(shelf.id))?.filterConfig).toEqual({})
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

    // When the user chooses Not consumable
    await user.click(
      await screen.findByRole('radio', { name: /^not consumable/i }),
    )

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

    // When the user chooses All
    await user.click(await screen.findByRole('radio', { name: /^all/i }))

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

    // When the user turns the tag on
    await user.click(
      await screen.findByRole('button', { name: /cleaning \(1\)/i }),
    )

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

    // When the user presses the recipe, then the tag
    await user.click(badge)
    await user.click(screen.getByRole('button', { name: /cleaning \(1\)/i }))

    // Then only the tag was added. The tag write comes after the recipe
    // press, so a recipe write would have landed first.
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

  // B.5 review: every save builds from the cached `shelf.filterConfig`. A
  // second press before the first write's refetch landed built from the old
  // config, so in cloud it sent `consumable: null` and deleted the new rule.
  // The controls are off while a write is in flight.
  it('user cannot change a filter while the last change is still saving', async () => {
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

    // When the user chooses Not consumable
    await user.click(notConsumable)
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))

    // Then the choices and the tag are off until it is saved, and a press
    // on the tag writes nothing
    expect(screen.getByRole('radio', { name: 'All (2)' })).toBeDisabled()
    const dairy = screen.getByRole('button', { name: /dairy/i })
    expect(dairy).toHaveAttribute('aria-disabled', 'true')
    await user.click(dairy)
    expect(update).toHaveBeenCalledTimes(1)

    // When the write finishes, they turn on again, and the rule is stored
    finish?.()
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'All (2)' })).toBeEnabled(),
    )
    expect(await storedConfig(shelf.id)).toEqual({
      consumable: 'notConsumable',
    })
  })
})

// docs/features/shelf/2026-12-03-bug-filter-badges-keyboard.md: the badges
// were `role="button"` divs with no `tabIndex` and no key handler, so Tab
// never reached them and Enter and Space did nothing.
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

    // Then the tag filter is on
    await waitFor(async () =>
      expect(await storedConfig(shelf.id)).toEqual({ tagIds: [dairy.id] }),
    )
    await waitFor(() => expect(tag).toHaveAttribute('aria-pressed', 'true'))

    // When the user tabs on to the vendor and presses Space
    const vendor = screen.getByRole('button', { name: /costco \(1\)/i })
    await tabTo(user, vendor)
    await user.keyboard(' ')

    // Then the vendor filter is on too
    await waitFor(async () =>
      expect(await storedConfig(shelf.id)).toEqual({
        tagIds: [dairy.id],
        vendorIds: [costco.id],
      }),
    )

    // When the user tabs on to the recipe and presses Enter
    const recipe = screen.getByRole('button', { name: /pancakes \(1\)/i })
    await waitFor(() => expect(recipe).not.toHaveAttribute('aria-disabled'))
    await tabTo(user, recipe)
    await user.keyboard('{Enter}')

    // Then the recipe filter is on too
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

    // And a write that does not finish yet
    const realUpdate = db.shelves.update.bind(db.shelves)
    let finish: (() => void) | undefined
    vi.spyOn(db.shelves, 'update').mockImplementationOnce(
      (...args: Parameters<typeof db.shelves.update>) =>
        new Promise((resolve, reject) => {
          finish = () => {
            realUpdate(...args).then(resolve, reject)
          }
        }) as ReturnType<typeof db.shelves.update>,
    )

    // When the user presses Enter on it
    await tabTo(user, tag)
    await user.keyboard('{Enter}')

    // Then, while it saves, the badge is off but stays in the Tab order. A
    // browser moves the focus away from an element that leaves the Tab
    // order; jsdom does not, so the attribute is what this test can check
    await waitFor(() => expect(tag).toHaveAttribute('aria-disabled', 'true'))
    expect(tag).toHaveAttribute('tabindex', '0')

    // When the save finishes, the filter is off, and the focus is still on
    // the badge, so the next key press reaches it
    finish?.()
    await waitFor(async () => expect(await storedConfig(shelf.id)).toEqual({}))
    await waitFor(() => expect(tag).not.toHaveAttribute('aria-disabled'))
    expect(tag).toHaveFocus()
    await user.keyboard(' ')
    await waitFor(async () =>
      expect(await storedConfig(shelf.id)).toEqual({ tagIds: [dairy.id] }),
    )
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
