import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createRecipe,
  createTag,
  createTagType,
  getItemStock,
  getRecipe,
  updateRecipeLastCookedAt,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { defined, elementAt } from '@/test/narrow'
import { addRecipeWithOldLinks } from '@/test/oldRecipeLinks'
import { expectTopBarIconButton } from '@/test/topBarButton'
import { TagColor } from '@/types'

const divider = () => screen.getByText(/not stocked at My Home/i)

const isBefore = (a: Element, b: Element) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

describe('Use (Cooking) Page', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.inventoryLogs.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    sessionStorage.clear()
  })

  const renderPage = () => {
    const history = createMemoryHistory({ initialEntries: ['/cooking'] })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    return router
  }

  const renderPageWithUrl = (url: string) => {
    const history = createMemoryHistory({ initialEntries: [url] })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    return router
  }

  const makeItem = (name: string, consumeAmount = 1, packedQuantity = 5) =>
    createItem({
      name,
      targetUnit: 'package',
      targetQuantity: 10,
      refillThreshold: 2,
      packedQuantity,
      unpackedQuantity: 0,
      consumeAmount,
      tagIds: [],
    })

  it('user can see the empty state when no recipes exist', async () => {
    // Given no recipes
    renderPage()

    // Then the empty state is shown
    await waitFor(() => {
      expect(screen.getByText(/no recipes yet/i)).toBeInTheDocument()
    })
  })

  it('user can see the recipe list', async () => {
    // Given two recipes exist
    await createRecipe({ name: 'Pasta Dinner' })
    await createRecipe({ name: 'Omelette' })

    renderPage()

    // Then both recipes appear
    await waitFor(() => {
      expect(screen.getByText('Pasta Dinner')).toBeInTheDocument()
      expect(screen.getByText('Omelette')).toBeInTheDocument()
    })
  })

  it('user can open the recipe settings list from the Cooking top bar', async () => {
    // Given a recipe exists
    await createRecipe({ name: 'Pasta Dinner' })

    // When user opens Cooking
    renderPage()
    await screen.findByText('Pasta Dinner')

    // Then the top bar has a "Manage recipes" link to the recipe list
    expect(
      screen.getByRole('link', { name: 'Manage recipes' }),
    ).toHaveAttribute('href', '/settings/household/recipes')
  })

  it('Done and Cancel buttons are disabled when no recipes are checked', async () => {
    // Given a recipe exists
    await createRecipe({ name: 'Pasta' })

    renderPage()

    // Then Done is disabled and Cancel is not shown
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).toBeDisabled()
      expect(
        screen.queryByRole('button', { name: /cancel/i }),
      ).not.toBeInTheDocument()
    })
  })

  it('user can expand a recipe to see its items', async () => {
    // Given a recipe with an item
    const item = await makeItem('Flour', 2)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 4 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user expands the recipe (chevron button)
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))

    // Then the item list is visible
    await waitFor(() => {
      expect(screen.getByText('Flour')).toBeInTheDocument()
    })
  })

  it('user with a screen reader hears whether a recipe is expanded', async () => {
    // Given a recipe with an item
    const item = await makeItem('Flour', 2)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 4 }],
    })

    renderPage()
    const user = userEvent.setup()

    // Then the closed recipe's chevron says it is collapsed, and controls
    // nothing yet (the item list is not rendered)
    const expand = await screen.findByRole('button', { name: /Expand Pasta/i })
    expect(expand).toHaveAttribute('aria-expanded', 'false')
    expect(expand).not.toHaveAttribute('aria-controls')

    // When the user expands it
    await user.click(expand)

    // Then the chevron says it is expanded, and points at the item list
    const collapse = await screen.findByRole('button', {
      name: /Collapse Pasta/i,
    })
    expect(collapse).toHaveAttribute('aria-expanded', 'true')
    const listId = collapse.getAttribute('aria-controls') ?? ''
    const list = document.getElementById(listId)
    expect(list).not.toBeNull()
    expect(list).toHaveTextContent('Flour')
  })

  it('user can collapse an expanded recipe to hide its items', async () => {
    // Given a recipe with an item, expanded
    const item = await makeItem('Flour', 2)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 4 }],
    })

    renderPage()
    const user = userEvent.setup()

    // Given expanded recipe
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))

    await waitFor(() => {
      expect(screen.getByText('Flour')).toBeInTheDocument()
    })

    // And collapses
    await user.click(screen.getByRole('button', { name: /Collapse Pasta/i }))

    // Then items are hidden
    await waitFor(() => {
      expect(screen.queryByText('Flour')).not.toBeInTheDocument()
    })
  })

  it('user can check a recipe without expanding it and items remain hidden', async () => {
    // Given a recipe with an item
    const item = await makeItem('Flour', 2)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 4 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user checks the recipe (without expanding)
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // Then items are NOT visible (not expanded)
    await waitFor(() => {
      expect(screen.queryByText('Flour')).not.toBeInTheDocument()
    })
  })

  it('Done and Cancel buttons become enabled when a recipe is checked', async () => {
    // Given a recipe with an item
    const item = await makeItem('Flour', 1)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user checks the recipe
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // Then Done is enabled and Cancel appears
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).not.toBeDisabled()
      expect(
        screen.getByRole('button', { name: /cancel/i }),
      ).toBeInTheDocument()
    })
  })

  it('Cancel and Done are icon buttons with their names on a phone', async () => {
    // Given a recipe, checked, so both top bar buttons show
    const item = await makeItem('Flour', 1)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })
    renderPage()
    const user = userEvent.setup()
    await user.click(await screen.findByLabelText('Pasta'))

    // Then each is an icon below lg and keeps its name (the top bar rule)
    expectTopBarIconButton(
      await screen.findByRole('button', { name: 'Cancel' }),
      'Cancel',
    )
    expectTopBarIconButton(screen.getByRole('button', { name: 'Done' }), 'Done')
  })

  it('user can adjust item amount with + button', async () => {
    // Given a recipe with an item (consumeAmount = 2, defaultAmount = 4)
    const item = await makeItem('Flour', 2)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 4 }],
    })

    renderPage()
    const user = userEvent.setup()

    // Expand the recipe first
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))

    // When user checks the recipe
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // And clicks the + button for Flour
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Increase quantity of Flour/i }),
      ).toBeInTheDocument()
    })
    await user.click(
      screen.getByRole('button', { name: /Increase quantity of Flour/i }),
    )

    // Then the amount increases by consumeAmount (4 + 2 = 6)
    await waitFor(() => {
      expect(screen.getByText('6')).toBeInTheDocument()
    })
  })

  it('user can adjust item amount down to 0 with - button', async () => {
    // Given a recipe with an item (consumeAmount = 2, defaultAmount = 2)
    const item = await makeItem('Flour', 2)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // Expand the recipe first
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))

    // When user checks the recipe
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // And clicks the - button
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Decrease quantity of Flour/i }),
      ).toBeInTheDocument()
    })
    await user.click(
      screen.getByRole('button', { name: /Decrease quantity of Flour/i }),
    )

    // Then the amount is 0 (not negative)
    await waitFor(() => {
      expect(screen.getByText(/^0/)).toBeInTheDocument()
    })
  })

  it('user can confirm consumption and inventory is reduced', async () => {
    // Given a recipe with an item (packedQuantity = 5)
    const item = await makeItem('Flour', 1, 5)
    const pasta = await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // Expand the recipe first
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))

    // When user checks the recipe
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // And clicks Done
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: /done/i }))

    // Then the confirmation dialog appears
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /consume from pasta/i }),
      ).toBeInTheDocument()
    })

    // When user confirms
    await user.click(screen.getByRole('button', { name: /confirm/i }))

    // Then the item's quantity is reduced in the database
    await waitFor(async () => {
      const updated = await getItemStock(item.id)
      expect(updated).toBeDefined()
      const total =
        (updated?.packedQuantity ?? 0) + (updated?.unpackedQuantity ?? 0)
      expect(total).toBeLessThan(5) // Some quantity was consumed
    })

    // And a log entry is created
    await waitFor(async () => {
      const logs = await db.inventoryLogs
        .filter((l) => l.itemId === item.id)
        .toArray()
      expect(logs.length).toBeGreaterThan(0)
      // Data, not text (design 2026-11-25, inventory log layout): the kind
      // and the recipe's id plus a name snapshot, and no note.
      expect(elementAt(logs, 0).logKey).toBe('cooking')
      expect(elementAt(logs, 0).logParams).toEqual({
        recipes: [{ id: pasta.id, name: 'Pasta', names: { en: 'Pasta' } }],
      })
      expect(elementAt(logs, 0).note).toBeUndefined()
      expect(elementAt(logs, 0).delta).toBeLessThan(0)
    })

    // And the recipes are deselected (Done/Cancel disabled again)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).toBeDisabled()
    })

    // And the recipe remains expanded (expand/collapse state is preserved)
    expect(
      screen.getByRole('button', { name: /Collapse Pasta/i }),
    ).toBeInTheDocument()
  })

  it('user can cancel and selections are cleared', async () => {
    // Given a recipe with an item
    const item = await makeItem('Flour', 1)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))
    await user.click(screen.getByLabelText('Pasta'))

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /cancel/i }),
      ).toBeInTheDocument()
    })

    // When user clicks Cancel
    await user.click(screen.getByRole('button', { name: /cancel/i }))

    // Then the confirmation dialog appears
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /discard all selections/i }),
      ).toBeInTheDocument()
    })

    // When user confirms
    await user.click(screen.getByRole('button', { name: /^confirm$/i }))

    // Then all recipes are deselected
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).toBeDisabled()
      expect(
        screen.queryByRole('button', { name: /cancel/i }),
      ).not.toBeInTheDocument()
    })

    // And the recipe remains expanded (expand/collapse state is preserved)
    expect(
      screen.getByRole('button', { name: /Collapse Pasta/i }),
    ).toBeInTheDocument()
  })

  it('items with amount=0 are skipped on consumption', async () => {
    // Given a recipe with one item, defaultAmount = 2
    const item = await makeItem('Flour', 2, 5)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // Expand the recipe first
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))

    // When user checks the recipe
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // And decrements the amount to 0
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Decrease quantity of Flour/i }),
      ).toBeInTheDocument()
    })
    await user.click(
      screen.getByRole('button', { name: /Decrease quantity of Flour/i }),
    )

    // And confirms Done
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: /done/i }))
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /confirm/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /confirm/i }))

    // Then the item's quantity is NOT reduced (amount was 0)
    await waitFor(async () => {
      const updated = await getItemStock(item.id)
      expect(updated?.packedQuantity).toBe(5) // unchanged
    })

    // And no log entry is created
    const logs = await db.inventoryLogs
      .filter((l) => l.itemId === item.id)
      .toArray()
    expect(logs).toHaveLength(0)
  })

  it('user can see items with defaultAmount 0 start unchecked', async () => {
    // Given a recipe where one item has defaultAmount 2 and one has defaultAmount 0
    const flour = await makeItem('Flour', 1, 5)
    const salt = await makeItem('Salt', 1, 3)
    await createRecipe({
      name: 'Pasta',
      items: [
        { itemId: flour.id, defaultAmount: 2 },
        { itemId: salt.id, defaultAmount: 0 },
      ],
    })

    renderPage()
    const user = userEvent.setup()

    // Expand the recipe first
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))

    // When user checks the recipe
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // Then the item with defaultAmount 2 starts checked
    await waitFor(() => {
      expect(
        screen.getByRole('checkbox', { name: /Remove Flour/i }),
      ).toBeChecked()
    })

    // And the item with defaultAmount 0 starts unchecked
    expect(
      screen.getByRole('checkbox', { name: /Add Salt/i }),
    ).not.toBeChecked()
  })

  it('user can uncheck an optional item in an expanded recipe', async () => {
    // Given a recipe with two items
    const flour = await makeItem('Flour', 1, 5)
    const bacon = await makeItem('Bacon', 1, 3)
    await createRecipe({
      name: 'Quiche',
      items: [
        { itemId: flour.id, defaultAmount: 2 },
        { itemId: bacon.id, defaultAmount: 1 },
      ],
    })

    renderPage()
    const user = userEvent.setup()

    // Expand the recipe first
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Quiche/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Quiche/i }))

    // When user checks the recipe
    await waitFor(() => {
      expect(screen.getByLabelText('Quiche')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Quiche'))

    // Then both items appear as checked
    await waitFor(() => {
      expect(
        screen.getByRole('checkbox', { name: /Remove Flour/i }),
      ).toBeChecked()
      expect(
        screen.getByRole('checkbox', { name: /Remove Bacon/i }),
      ).toBeChecked()
    })

    // When user unchecks Bacon (optional ingredient)
    await user.click(screen.getByRole('checkbox', { name: /Remove Bacon/i }))

    // Then Bacon is unchecked
    await waitFor(() => {
      expect(
        screen.getByRole('checkbox', { name: /Add Bacon/i }),
      ).not.toBeChecked()
    })
  })

  it('unchecked items are excluded from consumption', async () => {
    // Given a recipe with two items
    const flour = await makeItem('Flour', 1, 5)
    const bacon = await makeItem('Bacon', 1, 3)
    await createRecipe({
      name: 'Quiche',
      items: [
        { itemId: flour.id, defaultAmount: 2 },
        { itemId: bacon.id, defaultAmount: 1 },
      ],
    })

    renderPage()
    const user = userEvent.setup()

    // Expand the recipe first
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Quiche/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Quiche/i }))

    // When user checks the recipe
    await waitFor(() => {
      expect(screen.getByLabelText('Quiche')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Quiche'))

    // And unchecks Bacon
    await waitFor(() => {
      expect(
        screen.getByRole('checkbox', { name: /Remove Bacon/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('checkbox', { name: /Remove Bacon/i }))

    // And confirms Done
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: /done/i }))
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /confirm/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /confirm/i }))

    // Then Flour's quantity is reduced
    await waitFor(async () => {
      const updatedFlour = await getItemStock(flour.id)
      const total =
        (updatedFlour?.packedQuantity ?? 0) +
        (updatedFlour?.unpackedQuantity ?? 0)
      expect(total).toBeLessThan(5)
    })

    // But Bacon's quantity is unchanged
    await waitFor(async () => {
      const updatedBacon = await getItemStock(bacon.id)
      expect(updatedBacon?.packedQuantity).toBe(3)
    })
  })

  it('user sees expiration but not tag badges when cooking a recipe', async () => {
    // Given an item with a tag and a future due date
    const tagType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const tag = await createTag({ typeId: tagType.id, name: 'Dairy' })

    const futureDate = new Date()
    futureDate.setFullYear(futureDate.getFullYear() + 1)

    const item = await createItem({
      name: 'Milk',
      tagIds: [tag.id],
      expirationMode: 'date',
      dueDate: futureDate,
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    await createRecipe({
      name: 'Smoothie',
      items: [{ itemId: item.id, defaultAmount: 1 }],
    })

    renderPage()
    const user = userEvent.setup()

    // Expand the recipe first
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Smoothie/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Smoothie/i }))

    // When user checks the recipe
    await waitFor(() => {
      expect(screen.getByLabelText('Smoothie')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Smoothie'))

    // Then the item name is visible
    await waitFor(() => {
      expect(screen.getByText('Milk')).toBeInTheDocument()
    })

    // Then the tag badge is NOT visible (tags hidden in cooking mode)
    expect(screen.queryByText('Dairy')).not.toBeInTheDocument()

    // Then expiration text IS visible (expiration shown in cooking mode)
    expect(screen.getByText(/Expires/i)).toBeInTheDocument()
  })

  it('user can see the serving stepper when a recipe is checked', async () => {
    // Given a recipe with an item
    const item = await makeItem('Flour', 1)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user checks the recipe
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // Then serving stepper shows
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /increase.*serving/i }),
      ).toBeInTheDocument()
    })
  })

  it('serving count starts at 1 and can be increased', async () => {
    // Given a recipe with an item
    const item = await makeItem('Flour', 1)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user checks the recipe and clicks +
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /increase.*serving/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /increase.*serving/i }))

    // Then serving count shows 2
    await waitFor(() => {
      expect(screen.getByText('2')).toBeInTheDocument()
    })
  })

  it('serving count cannot go below 1', async () => {
    // Given a recipe with an item, checked (serving = 1)
    const item = await makeItem('Flour', 1)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user checks the recipe
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // Then − button is disabled at 1
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /decrease.*serving/i }),
      ).toBeDisabled()
    })
  })

  it('serving count multiplies ingredient amounts on consumption', async () => {
    // Given a recipe: Flour with defaultAmount=2, packedQuantity=10
    const item = await makeItem('Flour', 1, 10)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user checks the recipe and sets servings to 3
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /increase.*serving/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /increase.*serving/i })) // 2
    await user.click(screen.getByRole('button', { name: /increase.*serving/i })) // 3

    // And clicks Done and confirms
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: /done/i }))
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /confirm/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /confirm/i }))

    // Then Flour is reduced by 3 × 2 = 6 (from 10 to 4)
    await waitFor(async () => {
      const updated = await getItemStock(item.id)
      const total =
        (updated?.packedQuantity ?? 0) + (updated?.unpackedQuantity ?? 0)
      expect(total).toBe(4)
    })
  })

  it('recipe checkbox shows indeterminate when only some items are checked', async () => {
    // Given a recipe with two items (both have defaultAmount > 0)
    const flour = await makeItem('Flour', 1, 5)
    const salt = await makeItem('Salt', 1, 3)
    await createRecipe({
      name: 'Pasta',
      items: [
        { itemId: flour.id, defaultAmount: 2 },
        { itemId: salt.id, defaultAmount: 1 },
      ],
    })

    renderPage()
    const user = userEvent.setup()

    // When user expands the recipe and checks all items via recipe checkbox
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))
    await user.click(screen.getByLabelText('Pasta'))

    // And unchecks Salt
    await waitFor(() => {
      expect(
        screen.getByRole('checkbox', { name: /Remove Salt/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('checkbox', { name: /Remove Salt/i }))

    // Then the recipe checkbox is indeterminate
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toHaveAttribute(
        'data-state',
        'indeterminate',
      )
    })
  })

  it('clicking indeterminate recipe checkbox checks all default items', async () => {
    // Given a recipe with two items, put into indeterminate state
    const flour = await makeItem('Flour', 1, 5)
    const salt = await makeItem('Salt', 1, 3)
    await createRecipe({
      name: 'Pasta',
      items: [
        { itemId: flour.id, defaultAmount: 2 },
        { itemId: salt.id, defaultAmount: 1 },
      ],
    })

    renderPage()
    const user = userEvent.setup()

    // Expand, check all, then uncheck Salt → indeterminate
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))
    await user.click(screen.getByLabelText('Pasta'))
    await waitFor(() => {
      expect(
        screen.getByRole('checkbox', { name: /Remove Salt/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('checkbox', { name: /Remove Salt/i }))

    // When user clicks the indeterminate recipe checkbox
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toHaveAttribute(
        'data-state',
        'indeterminate',
      )
    })
    await user.click(screen.getByLabelText('Pasta'))

    // Then both items are checked
    await waitFor(() => {
      expect(
        screen.getByRole('checkbox', { name: /Remove Flour/i }),
      ).toBeChecked()
      expect(
        screen.getByRole('checkbox', { name: /Remove Salt/i }),
      ).toBeChecked()
    })
  })

  it('expand/collapse does not affect check state', async () => {
    // Given a recipe with an item
    const item = await makeItem('Flour', 1)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user expands and checks the recipe
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))
    await user.click(screen.getByLabelText('Pasta'))

    // Then Done is enabled (items are checked)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).not.toBeDisabled()
    })

    // When user collapses the recipe
    await user.click(screen.getByRole('button', { name: /Collapse Pasta/i }))

    // Then Done remains enabled (check state persists through collapse)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).not.toBeDisabled()
    })
  })

  it('user can expand an unchecked recipe and items show as unchecked', async () => {
    // Given a recipe with a default item (defaultAmount > 0)
    const item = await makeItem('Flour', 1, 5)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user expands the recipe WITHOUT clicking the recipe checkbox
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))

    // Then item checkboxes are unchecked (recipe itself is unchecked)
    // When unchecked, ItemCard aria-label is "Add <name>" not "Remove <name>"
    await waitFor(() => {
      expect(
        screen.getByRole('checkbox', { name: /Add Flour/i }),
      ).not.toBeChecked()
    })

    // And the recipe checkbox is unchecked
    expect(screen.getByLabelText('Pasta')).toHaveAttribute(
      'data-state',
      'unchecked',
    )
  })

  it('user can check a recipe where all items have defaultAmount 0', async () => {
    // Given a recipe with one item that has defaultAmount 0 (optional ingredient)
    const item = await makeItem('Salt', 1)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 0 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user clicks the recipe checkbox
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // Then the recipe checkbox should be checked (not stuck unchecked)
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toHaveAttribute(
        'data-state',
        'checked',
      )
    })
  })

  it('recipe subtitle shows × 1 when recipe is checked at default servings', async () => {
    // Given a recipe with 1 item (defaultAmount > 0)
    const item = await makeItem('Flour', 1)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user clicks the recipe checkbox
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // Then subtitle text includes item count (× N was removed from subtitle)
    await waitFor(() => {
      expect(screen.queryByText(/× 1/)).not.toBeInTheDocument()
    })
  })

  it('recipe subtitle does not show × N after increasing servings (× N removed from subtitle)', async () => {
    // Given a recipe with 1 item (defaultAmount > 0)
    const item = await makeItem('Flour', 1)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user clicks the recipe checkbox
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // And clicks "Increase servings" twice
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /increase.*serving/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /increase.*serving/i }))
    await user.click(screen.getByRole('button', { name: /increase.*serving/i }))

    // Then subtitle text does NOT include × N (removed from recipe card subtitle)
    await waitFor(() => {
      expect(screen.queryByText(/× 3/)).not.toBeInTheDocument()
    })
  })

  it('recipe subtitle does not show × N when recipe is unchecked', async () => {
    // Given a recipe with 1 item (defaultAmount > 0)
    const item = await makeItem('Flour', 1)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    // When recipe is not checked
    renderPage()

    // Then the text × does not appear in the document
    await waitFor(() => {
      expect(screen.getByText('Pasta')).toBeInTheDocument()
    })
    expect(screen.queryByText(/×/)).not.toBeInTheDocument()
  })

  it('user sees 0 servings cooked and no cancel button when nothing is checked', async () => {
    // Given a recipe exists
    await createRecipe({ name: 'Pasta' })
    renderPage()

    // Then count text shows 0 servings and Cancel button is absent
    await waitFor(() => {
      expect(screen.getByText(/^0 servings$/i)).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /cancel/i }),
      ).not.toBeInTheDocument()
    })
  })

  it('user sees serving count update and cancel button after checking a recipe', async () => {
    // Given a recipe with one item
    const item = await makeItem('Tomato')
    await createRecipe({
      name: 'Salad',
      items: [{ itemId: item.id, defaultAmount: 1 }],
    })
    renderPage()

    // When user checks the recipe checkbox
    await waitFor(() => screen.getByLabelText('Salad'))
    await userEvent.click(screen.getByLabelText('Salad'))

    // Then count text updates to 1 serving cooked
    await waitFor(() => {
      expect(screen.getByText(/^1 serving$/i)).toBeInTheDocument()
    })

    // Then Cancel button appears
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument()
  })

  it('user sees done button disabled when nothing is checked', async () => {
    // Given a recipe exists
    await createRecipe({ name: 'Pasta' })
    renderPage()

    // Then Done is disabled
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).toBeDisabled()
    })
  })

  it('user sees search toggle button in toolbar', async () => {
    // Given cooking page renders
    renderPage()

    // Then search toggle button is present
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /toggle search/i }),
      ).toBeInTheDocument()
    })
  })

  describe('search', () => {
    it('user can toggle search input via search icon button', async () => {
      // Given cooking page with a recipe
      await createRecipe({ name: 'Pasta' })
      renderPage()

      // When user clicks the search toggle button
      await waitFor(() =>
        screen.getByRole('button', { name: /toggle search/i }),
      )
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )

      // Then search input is visible
      expect(screen.getByPlaceholderText(/search recipes/i)).toBeInTheDocument()

      // When user clicks the toggle again
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )

      // Then search input is hidden
      expect(
        screen.queryByPlaceholderText(/search recipes/i),
      ).not.toBeInTheDocument()
    })

    it('user typing with an IME does not open New recipe or clear the search', async () => {
      // Given a recipe, and the search opened with 披薩 typed (no recipe has it)
      await createRecipe({ name: 'Pasta Dinner' })
      renderPage()
      await waitFor(() => screen.getByText('Pasta Dinner'))
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )
      const search = screen.getByPlaceholderText(/search recipes/i)
      fireEvent.change(search, { target: { value: '披薩' } })
      // Present first: Create shows, so a plain Enter would open the dialog
      expect(
        await screen.findByRole('button', { name: /^create$/i }),
      ).toBeInTheDocument()

      // When Enter comes while the IME composes (isComposing; Safari sends
      // keyCode 229 instead): the Enter that picks the characters
      fireEvent.keyDown(search, { key: 'Enter', isComposing: true })
      fireEvent.keyDown(search, { key: 'Enter', keyCode: 229 })
      // And Escape while the IME composes, which only cancels the composition
      fireEvent.keyDown(search, { key: 'Escape', isComposing: true })

      // Then no dialog opens, and the search text stays
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(search).toHaveValue('披薩')

      // And a plain Enter after the composition still opens New recipe with
      // the name (the positive control: the same locator, the same handler)
      fireEvent.keyDown(search, { key: 'Enter' })
      expect(await screen.findByRole('dialog')).toBeInTheDocument()
    })

    it('user can type a search without adding a history entry per letter', async () => {
      // Given the search row open
      await createRecipe({ name: 'Pasta Dinner' })
      const router = renderPage()
      await waitFor(() => screen.getByText('Pasta Dinner'))
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )
      const before = router.history.length

      // When the person types three letters
      await userEvent.type(
        screen.getByRole('textbox', { name: /search recipes/i }),
        'pas',
      )

      // Then the URL holds the text, and Back still leaves the page
      await waitFor(() =>
        expect(router.state.location.search).toMatchObject({ q: 'pas' }),
      )
      expect(router.history.length).toBe(before)
    })

    it('user sees the recipe list stay while an IME composes, and filter on the picked characters', async () => {
      // Given two recipes, and the search row open
      await createRecipe({ name: 'Pasta Dinner' })
      await createRecipe({ name: '披薩' })
      const router = renderPage()
      await waitFor(() => screen.getByText('Pasta Dinner'))
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )
      const search = screen.getByRole('textbox', { name: /search recipes/i })

      // When Zhuyin composes ㄆㄧ (no recipe has it)
      fireEvent.compositionStart(search)
      fireEvent.change(search, { target: { value: 'ㄆㄧ' } })

      // Then the list does not empty out under the half-composed text, and
      // the URL keeps no half-composed text (wait: the URL write is async)
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(router.state.location.search).toMatchObject({ q: '' })
      expect(screen.getByText('Pasta Dinner')).toBeInTheDocument()
      expect(screen.getByText('披薩')).toBeInTheDocument()

      // When the person picks 披
      fireEvent.change(search, { target: { value: '披' } })
      fireEvent.compositionEnd(search)

      // Then the list filters on it
      await waitFor(() =>
        expect(screen.queryByText('Pasta Dinner')).not.toBeInTheDocument(),
      )
      // (the match is highlighted, so the name is split over two elements)
      expect(
        screen.getByText(
          (_, el) => el?.tagName === 'A' && el.textContent === '披薩',
        ),
      ).toBeInTheDocument()
    })

    it('user can filter recipes by title', async () => {
      // Given two recipes
      await createRecipe({ name: 'Pasta Dinner' })
      await createRecipe({ name: 'Tomato Salad' })
      renderPage()

      // When user opens search (wait for recipes to load first)
      await waitFor(() => screen.getByText('Pasta Dinner'))
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )
      await userEvent.type(
        screen.getByPlaceholderText(/search recipes/i),
        'pasta',
      )

      // Then only Pasta Dinner is visible (text may be split by highlight mark element)
      await waitFor(() => {
        expect(
          screen.getByText(
            (_content, element) =>
              element?.tagName === 'A' &&
              element.textContent === 'Pasta Dinner',
          ),
        ).toBeInTheDocument()
        expect(
          screen.queryByText(
            (_content, element) =>
              element?.tagName === 'A' &&
              element.textContent === 'Tomato Salad',
          ),
        ).not.toBeInTheDocument()
      })
    })

    it('user sees the search match marked with the highlight token', async () => {
      // Given a recipe, and a search for part of its name
      await createRecipe({ name: 'Pasta Dinner' })
      renderPage()
      await waitFor(() => screen.getByText('Pasta Dinner'))
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )
      await userEvent.type(
        screen.getByPlaceholderText(/search recipes/i),
        'pasta',
      )

      // Then the matched part is a <mark> coloured by the design tokens
      // `--background-highlight`, not a Tailwind palette colour
      const mark = await waitFor(() => {
        const found = document.querySelector('mark')
        expect(found).not.toBeNull()
        return found as HTMLElement
      })
      expect(mark).toHaveTextContent('Pasta')
      expect(mark).toHaveClass('bg-background-highlight')
      // The browser draws <mark> text black; in dark mode that is dark on
      // dark, so the text colour is a token too
      expect(mark).toHaveClass('text-foreground-emphasized')
    })

    it('user sees what a search found nothing for, and can clear it', async () => {
      // Given one recipe, and a search for a name no recipe or item has
      await createRecipe({ name: 'Pasta Dinner' })
      const router = renderPage()
      await waitFor(() => screen.getByText('Pasta Dinner'))
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )
      const search = screen.getByRole('textbox', { name: /search recipes/i })
      await userEvent.type(search, 'pizza ')

      // Then the page says the search found nothing, and names the query
      expect(
        await screen.findByText('Nothing matches “pizza”'),
      ).toBeInTheDocument()
      expect(screen.queryByText('Pasta Dinner')).not.toBeInTheDocument()

      // When the user presses Clear the search
      await userEvent.click(
        screen.getByRole('button', { name: 'Clear the search' }),
      )

      // Then the search is empty, the recipe is back, and the focus is in
      // the search field
      await waitFor(() =>
        expect(router.state.location.search).toMatchObject({ q: '' }),
      )
      expect(await screen.findByText('Pasta Dinner')).toBeInTheDocument()
      expect(search).toHaveValue('')
      expect(search).toHaveFocus()
    })

    it('user sees a full-width search with a trailing space marked in the name', async () => {
      // Given a recipe whose name has the match in the middle
      await createRecipe({ name: 'Iced Milk Tea' })
      renderPage()
      await waitFor(() => screen.getByText('Iced Milk Tea'))
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )

      // When the user types a full-width query with a space at the end
      await userEvent.type(
        screen.getByPlaceholderText(/search recipes/i),
        'ｍｉｌｋ ',
      )

      // Then exactly the half-width "Milk" of the name is marked
      const mark = await waitFor(() => {
        const found = document.querySelector('mark')
        expect(found).not.toBeNull()
        return found as HTMLElement
      })
      expect(mark.textContent).toBe('Milk')
      expect(mark.parentElement?.textContent).toBe('Iced Milk Tea')
    })

    it('user can find a recipe by item name and see the item auto-expanded', async () => {
      // Given a recipe "Salad" with item "Tomato" and a sibling item "Lettuce"
      const tomato = await makeItem('Tomato')
      const lettuce = await makeItem('Lettuce')
      await createRecipe({
        name: 'Salad',
        items: [
          { itemId: tomato.id, defaultAmount: 1 },
          { itemId: lettuce.id, defaultAmount: 1 },
        ],
      })
      renderPage()

      // When user searches "tomato" (wait for recipe to load first)
      await waitFor(() => screen.getByText('Salad'))
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )
      await userEvent.type(
        screen.getByPlaceholderText(/search recipes/i),
        'tomato',
      )

      // Then Salad recipe is visible and Tomato item is shown
      // (Salad not highlighted since it doesn't contain "tomato")
      await waitFor(() => {
        expect(screen.getByText('Salad')).toBeInTheDocument()
        // Tomato item name may be highlighted — check by textContent
        expect(
          screen.getByText(
            (_content, element) =>
              (element?.tagName === 'H3' || element?.tagName === 'A') &&
              element.textContent === 'Tomato',
          ),
        ).toBeInTheDocument()
      })

      // And Lettuce (sibling) is not shown
      expect(
        screen.queryByText(
          (_content, element) => element?.textContent === 'Lettuce',
        ),
      ).not.toBeInTheDocument()
    })

    it('user sees create button when no exact recipe title match exists', async () => {
      // Given one recipe "Pasta"
      await createRecipe({ name: 'Pasta' })
      renderPage()

      // When user types "Pizza" (no exact match) — wait for recipe to load first
      await waitFor(() => screen.getByText('Pasta'))
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )
      await userEvent.type(
        screen.getByPlaceholderText(/search recipes/i),
        'Pizza',
      )

      // Then both Create and Clear buttons are visible
      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: /create/i }),
        ).toBeInTheDocument()
        expect(
          screen.getByRole('button', { name: /clear search/i }),
        ).toBeInTheDocument()
      })
    })

    it('user sees matched items expanded when both recipe title and item name match', async () => {
      // Given a recipe "Pasta" with item "Pasta Sauce" and sibling item "Cheese"
      const sauce = await makeItem('Pasta Sauce')
      const cheese = await makeItem('Cheese')
      await createRecipe({
        name: 'Pasta',
        items: [
          { itemId: sauce.id, defaultAmount: 1 },
          { itemId: cheese.id, defaultAmount: 1 },
        ],
      })
      renderPage()

      // When user searches "pasta" (matches both recipe title and item "Pasta Sauce")
      await waitFor(() => screen.getByText('Pasta'))
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )
      await userEvent.type(
        screen.getByPlaceholderText(/search recipes/i),
        'pasta',
      )

      // Then Pasta Sauce item is shown (recipe auto-expanded)
      await waitFor(() => {
        expect(
          screen.getByText(
            (_content, element) =>
              element?.tagName === 'H3' &&
              !!element.textContent?.match(/pasta sauce/i),
          ),
        ).toBeInTheDocument()
      })

      // And Cheese (non-matching sibling) is not shown
      expect(screen.queryByText('Cheese')).not.toBeInTheDocument()
    })

    it('user does not see create button when exact title match exists', async () => {
      // Given one recipe "Pasta"
      await createRecipe({ name: 'Pasta' })
      renderPage()

      // When user types "pasta" (exact match, case-insensitive) — wait for recipe to load first
      await waitFor(() => screen.getByText('Pasta'))
      await userEvent.click(
        screen.getByRole('button', { name: /toggle search/i }),
      )
      await userEvent.type(
        screen.getByPlaceholderText(/search recipes/i),
        'pasta',
      )

      // Then Create button is not visible; X clear button is still shown
      await waitFor(() => {
        expect(
          screen.queryByRole('button', { name: /create/i }),
        ).not.toBeInTheDocument()
        expect(
          screen.getByRole('button', { name: /clear search/i }),
        ).toBeInTheDocument()
      })
    })
  })

  it('user can toggle a recipe with mixed defaultAmounts on and off', async () => {
    // Given a recipe with one default item and one optional item
    const flour = await makeItem('Flour', 1, 5)
    const salt = await makeItem('Salt', 1, 3)
    await createRecipe({
      name: 'Pasta',
      items: [
        { itemId: flour.id, defaultAmount: 2 },
        { itemId: salt.id, defaultAmount: 0 },
      ],
    })

    renderPage()
    const user = userEvent.setup()

    // When user clicks the recipe checkbox (Flour is default, Salt is optional)
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))

    // Then the recipe checkbox shows as checked (all DEFAULT items are checked)
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toHaveAttribute(
        'data-state',
        'checked',
      )
    })

    // When user clicks again
    await user.click(screen.getByLabelText('Pasta'))

    // Then the recipe checkbox is unchecked (can toggle off)
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toHaveAttribute(
        'data-state',
        'unchecked',
      )
    })
  })

  it('user can sort recipes by last cooked by default', async () => {
    // Given two recipes with known lastCookedAt values (non-alphabetical cook order)
    const zucchini = await createRecipe({ name: 'Zucchini Soup' })
    const apple = await createRecipe({ name: 'Apple Tart' })
    // Set Apple Tart as more recently cooked (desc default → it appears first)
    await db.recipes.update(zucchini.id, {
      lastCookedAt: new Date('2024-01-01'),
    })
    await db.recipes.update(apple.id, { lastCookedAt: new Date('2024-06-01') })

    renderPage()

    // Then recipes appear by last cooked descending (Apple Tart before Zucchini Soup)
    await waitFor(() => {
      const recipeNames = screen
        .getAllByRole('link')
        .map((el) => el.textContent?.trim())
        .filter((t) => t === 'Apple Tart' || t === 'Zucchini Soup')
      expect(recipeNames[0]).toBe('Apple Tart')
      expect(recipeNames[1]).toBe('Zucchini Soup')
    })
  })

  it('user can expand all recipes at once', async () => {
    // Given two recipes with items (no prior interaction)
    const flour = await makeItem('Flour')
    const tomato = await makeItem('Tomato')
    await createRecipe({
      name: 'Pasta Dinner',
      items: [{ itemId: flour.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Pasta Salad',
      items: [{ itemId: tomato.id, defaultAmount: 1 }],
    })

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('Pasta Dinner')).toBeInTheDocument()
    })

    // When user clicks Expand all
    await userEvent.click(screen.getByRole('button', { name: 'Expand all' }))

    // Then both chevrons change to Collapse and button becomes Collapse all
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Collapse all' }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /Collapse Pasta Dinner/i }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /Collapse Pasta Salad/i }),
      ).toBeInTheDocument()
      // And items are visible without requiring prior interaction
      expect(screen.getByText('Flour')).toBeInTheDocument()
      expect(screen.getByText('Tomato')).toBeInTheDocument()
    })
  })

  it('user can collapse all recipes at once', async () => {
    // Given a recipe, expanded via Expand all
    await createRecipe({ name: 'Pasta Dinner' })

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('Pasta Dinner')).toBeInTheDocument()
    })

    // First expand all
    await userEvent.click(screen.getByRole('button', { name: 'Expand all' }))
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Collapse all' }),
      ).toBeInTheDocument()
    })

    // When user clicks Collapse all
    await userEvent.click(screen.getByRole('button', { name: 'Collapse all' }))

    // Then chevron goes back to Expand and button shows Expand all again
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Expand all' }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /Expand Pasta Dinner/i }),
      ).toBeInTheDocument()
    })
  })

  it('user can have lastCookedAt recorded when done cooking', async () => {
    // Given a recipe with an item
    const item = await makeItem('Egg')
    const recipe = await createRecipe({
      name: 'Omelette',
      items: [{ itemId: item.id, defaultAmount: 1 }],
    })
    expect(recipe.lastCookedAt).toBeUndefined()

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('Omelette')).toBeInTheDocument()
    })

    // When user checks the recipe and confirms Done
    const checkbox = screen.getByRole('checkbox', { name: 'Omelette' })
    await userEvent.click(checkbox)
    await userEvent.click(screen.getByRole('button', { name: /done/i }))
    await userEvent.click(screen.getByRole('button', { name: /confirm/i }))

    // Then lastCookedAt is set on the recipe
    await waitFor(async () => {
      const updated = await getRecipe(recipe.id)
      expect(updated?.lastCookedAt).toBeDefined()
    })
  })

  it('user can confirm cooking done and batch mutation is called once', async () => {
    // Given two recipes each with a unique item
    const flour = await makeItem('Flour', 1, 5)
    const egg = await makeItem('Egg', 1, 10)
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: flour.id, defaultAmount: 2 }],
    })
    await createRecipe({
      name: 'Omelette',
      items: [{ itemId: egg.id, defaultAmount: 3 }],
    })

    // Spy on consumeRecipesBatch to verify it is called exactly once
    const spy = vi.spyOn(await import('@/db/operations'), 'consumeRecipesBatch')

    renderPage()
    const user = userEvent.setup()

    // When user checks both recipes and confirms Done
    await waitFor(() => {
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta'))
    await user.click(screen.getByLabelText('Omelette'))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: /done/i }))
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /confirm/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /confirm/i }))

    // Then consumeRecipesBatch was called exactly once (not per-item)
    await waitFor(() => {
      expect(spy).toHaveBeenCalledTimes(1)
    })

    // And the single call includes both items
    const callArg = elementAt(spy.mock.calls)[0]
    expect(callArg.items).toHaveLength(2)
    expect(callArg.recipeIds).toHaveLength(2)

    spy.mockRestore()
  })

  it('user can sort recipes by item count descending', async () => {
    // Given two recipes with different item counts
    const item1 = await makeItem('Egg')
    const item2 = await makeItem('Milk')
    await createRecipe({
      name: 'Omelette',
      items: [
        { itemId: item1.id, defaultAmount: 2 },
        { itemId: item2.id, defaultAmount: 1 },
      ],
    })
    await createRecipe({ name: 'Toast', items: [] })

    const router = renderPage()

    await waitFor(() => {
      expect(screen.getByText('Omelette')).toBeInTheDocument()
    })

    // When user navigates to sort by count descending
    await router.navigate({
      to: '/cooking',
      search: { sort: 'count', dir: 'desc', q: '', expanded: '' },
    })

    // Then Omelette (2 items) appears before Toast (0 items)
    await waitFor(() => {
      const buttons = screen
        .getAllByRole('link')
        .filter(
          (el) =>
            el.textContent?.trim() === 'Omelette' ||
            el.textContent?.trim() === 'Toast',
        )
      expect(elementAt(buttons, 0).textContent?.trim()).toBe('Omelette')
      expect(elementAt(buttons, 1).textContent?.trim()).toBe('Toast')
    })
  })

  it('user can sort recipes by most recently cooked, uncooked last', async () => {
    // Given two recipes: one recently cooked, one never cooked
    await createRecipe({ name: 'Alpha' })
    const recipe2 = await createRecipe({ name: 'Beta' })

    // Mark recipe2 as recently cooked
    await updateRecipeLastCookedAt(recipe2.id)

    const router = renderPage()

    await waitFor(() => {
      expect(screen.getByText('Alpha')).toBeInTheDocument()
    })

    // When user sorts by last cooked ascending (most recently cooked first, like Expiring)
    await router.navigate({
      to: '/cooking',
      search: { sort: 'recent', dir: 'asc', q: '', expanded: '' },
    })

    // Then Beta (recently cooked) appears before Alpha (never cooked)
    await waitFor(() => {
      const buttons = screen
        .getAllByRole('link')
        .filter(
          (el) =>
            el.textContent?.trim() === 'Alpha' ||
            el.textContent?.trim() === 'Beta',
        )
      expect(elementAt(buttons, 0).textContent?.trim()).toBe('Beta')
      expect(elementAt(buttons, 1).textContent?.trim()).toBe('Alpha')
    })
  })

  it('user can adjust ingredient amount without float drift when consumeAmount is 0.1', async () => {
    const user = userEvent.setup()

    // Given an item with consumeAmount 0.1 linked to a recipe
    const item = await makeItem('Oil', 0.1)
    await createRecipe({
      name: 'Salad',
      items: [{ itemId: item.id, defaultAmount: 0.1 }],
    })

    renderPage()

    // Expand the recipe first
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Salad/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Expand Salad/i }))

    // When the recipe is checked
    await waitFor(() => screen.getByLabelText('Salad'))
    await user.click(screen.getByLabelText('Salad'))

    // Then the initial amount shows as 0.1
    await waitFor(() => {
      expect(screen.getByText('0.1')).toBeInTheDocument()
    })

    // When clicking + twice (0.1 → 0.2 → 0.3)
    const plusButton = screen.getByRole('button', {
      name: /Increase quantity of Oil/i,
    })
    await user.click(plusButton)
    await user.click(plusButton)

    // Then the amount is exactly 0.3 (no float drift)
    await waitFor(() => {
      expect(screen.getByText('0.3')).toBeInTheDocument()
      expect(screen.queryByText('0.30000000000000004')).not.toBeInTheDocument()
    })
  })

  it('user can see the recipe in the inventory log after confirming done', async () => {
    // Given a recipe named "Pasta Bolognese" with an item
    const item = await makeItem('Flour', 1, 5)
    const recipe = await createRecipe({
      name: 'Pasta Bolognese',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When user expands, checks the recipe, and confirms Done
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Expand Pasta Bolognese/i }),
      ).toBeInTheDocument()
    })
    await user.click(
      screen.getByRole('button', { name: /Expand Pasta Bolognese/i }),
    )

    await waitFor(() => {
      expect(screen.getByLabelText('Pasta Bolognese')).toBeInTheDocument()
    })
    await user.click(screen.getByLabelText('Pasta Bolognese'))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /done/i })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: /done/i }))

    await waitFor(() => {
      expect(
        screen.getByRole('heading', {
          name: /consume from pasta bolognese/i,
        }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /confirm/i }))

    // Then the inventory log names the recipe by id, with a name snapshot
    await waitFor(async () => {
      const logs = await db.inventoryLogs
        .filter((l) => l.itemId === item.id)
        .toArray()
      expect(logs.length).toBeGreaterThan(0)
      expect(elementAt(logs, 0).logParams).toEqual({
        recipes: [
          {
            id: recipe.id,
            name: 'Pasta Bolognese',
            names: { en: 'Pasta Bolognese' },
          },
        ],
      })
    })
  })

  it('user can expand a recipe card and the expanded param is set in the URL', async () => {
    // Given a recipe exists
    await createRecipe({ name: 'Pasta Dinner', items: [] })
    const router = renderPage()

    // When user clicks the chevron to expand
    await waitFor(() => screen.getByLabelText('Expand Pasta Dinner'))
    await userEvent.click(screen.getByLabelText('Expand Pasta Dinner'))

    // Then the URL contains the recipe id in the expanded param
    await waitFor(() => {
      const search = router.state.location.search as Record<string, unknown>
      expect(search.expanded).toBeTruthy()
    })
  })

  it('user can expand all recipes and all ids appear in URL', async () => {
    // Given two recipes exist
    await createRecipe({ name: 'Pasta Dinner', items: [] })
    await createRecipe({ name: 'Omelette', items: [] })
    const router = renderPage()

    // When user clicks Expand All
    await waitFor(() => screen.getByLabelText('Expand all'))
    await userEvent.click(screen.getByLabelText('Expand all'))

    // Then both recipe IDs appear in the expanded URL param
    await waitFor(() => {
      const search = router.state.location.search as Record<string, unknown>
      expect(search.expanded).toBeTruthy()
      // Both recipe names should now show collapse labels
      expect(screen.getByLabelText('Collapse Pasta Dinner')).toBeInTheDocument()
      expect(screen.getByLabelText('Collapse Omelette')).toBeInTheDocument()
    })
  })

  it('user can collapse all recipes and the expanded param is cleared', async () => {
    // Given two recipes exist and page loaded with both expanded
    const r1 = await createRecipe({ name: 'Pasta Dinner', items: [] })
    const r2 = await createRecipe({ name: 'Omelette', items: [] })
    const router = renderPageWithUrl(`/cooking?expanded=${r1.id},${r2.id}`)

    // When user clicks Collapse All
    await waitFor(() => screen.getByLabelText('Collapse all'))
    await userEvent.click(screen.getByLabelText('Collapse all'))

    // Then the expanded param is empty/gone
    await waitFor(() => {
      const search = router.state.location.search as Record<string, unknown>
      expect(search.expanded).toBeFalsy()
    })
  })

  // Creates a global item stocked ONLY in another location, so it is unavailable
  // in the active ('local') location used by the cooking page.
  const makeUnstockedItem = async (name: string) => {
    const now = new Date()
    const id = crypto.randomUUID()
    // `targetUnit` and `consumeAmount` are GLOBAL configuration and have lived
    // on `Item` since v16, not on `ItemStock`. This fixture still wrote both
    // onto the stock row, which left the item row with no `targetUnit` and no
    // `consumeAmount` at all — fields `Item` declares as required.
    await db.items.put({
      id,
      name,
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
      createdAt: now,
      updatedAt: now,
    })
    await db.itemStocks.put({
      id: `stock-${id}`,
      itemId: id,
      locationId: 'loc-elsewhere',
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 3,
      unpackedQuantity: 0,
      createdAt: now,
      updatedAt: now,
    })
    return { id }
  }

  it('user sees a recipe item not stocked in the active location as unavailable', async () => {
    // Given a recipe with one stocked item and one item stocked elsewhere only
    const stocked = await makeItem('Flour', 1)
    const elsewhere = await makeUnstockedItem('Saffron')
    await createRecipe({
      name: 'Pasta',
      items: [
        { itemId: stocked.id, defaultAmount: 2 },
        { itemId: elsewhere.id, defaultAmount: 2 },
      ],
    })

    const router = renderPage()
    const user = userEvent.setup()

    // When the recipe is expanded
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Expand Pasta/i }),
      ).toBeInTheDocument(),
    )
    await user.click(screen.getByRole('button', { name: /Expand Pasta/i }))

    // Then the unavailable item shows an "unavailable" note
    await waitFor(() => {
      expect(screen.getByText('Saffron')).toBeInTheDocument()
      expect(screen.getByText(/not stocked at My Home/i)).toBeInTheDocument()
    })
    expect(router).toBeDefined()
  })

  it('user sees an unavailable recipe and an unavailable recipe item dimmed like an inactive pantry card', async () => {
    // Given a recipe with one stocked item and one item stocked elsewhere,
    // and a recipe whose only item is stocked elsewhere
    const stocked = await makeItem('Flour', 1)
    const elsewhere = await makeUnstockedItem('Saffron')
    const truffle = await makeUnstockedItem('Truffle')
    await createRecipe({
      name: 'Pasta',
      items: [
        { itemId: stocked.id, defaultAmount: 2 },
        { itemId: elsewhere.id, defaultAmount: 2 },
      ],
    })
    await createRecipe({
      name: 'Thai Curry',
      items: [{ itemId: truffle.id, defaultAmount: 1 }],
    })

    renderPage()
    const user = userEvent.setup()

    // When the recipe with a stocked item is expanded
    await user.click(
      await screen.findByRole('button', { name: /Expand Pasta/i }),
    )
    await screen.findByText('Saffron')

    // Then the unavailable item and the unavailable recipe card are dimmed
    // the SAME way as an inactive Pantry card (owner rule 2026-12-10): one
    // `opacity-muted` layer on the card's CONTENT, never on the card itself,
    // so the card background stays. The item gets it from ItemCard, the
    // same code as Pantry.
    const dimmedLayers = (el: Element) => {
      const layers: Element[] = []
      for (let node = el.parentElement; node; node = node.parentElement) {
        if (/\bopacity-/.test(node.className)) layers.push(node)
      }
      return layers
    }
    const expectContentDimmed = (el: Element) => {
      const layers = dimmedLayers(el)
      // One layer only: a second one would stack (0.8 × 0.8)
      expect(layers).toHaveLength(1)
      const layer = defined(layers[0], 'the dimmed layer')
      expect(layer).toHaveClass('opacity-muted')
      // Inside the card, not the card: the card holds the background
      expect(layer.className).not.toMatch(/\bbg-/)
      expect(layer.closest('.bg-background-elevated')).not.toBeNull()
    }
    expectContentDimmed(screen.getByText('Saffron'))
    expectContentDimmed(screen.getByLabelText('Thai Curry'))
    expect(
      screen.getByLabelText('Thai Curry').closest('[data-recipe-card]'),
    ).not.toHaveClass('opacity-muted')

    // And the stocked item and the recipe with stock are not dimmed
    expect(dimmedLayers(screen.getByText('Flour'))).toHaveLength(0)
    expect(dimmedLayers(screen.getByLabelText('Pasta'))).toHaveLength(0)
  })

  it('checking a recipe does not consume an unavailable item', async () => {
    // Given a recipe with one available item and one unavailable item, both with defaults
    const stocked = await makeItem('Flour', 1)
    const elsewhere = await makeUnstockedItem('Saffron')
    await createRecipe({
      name: 'Pasta',
      items: [
        { itemId: stocked.id, defaultAmount: 1 },
        { itemId: elsewhere.id, defaultAmount: 1 },
      ],
    })

    renderPage()
    const user = userEvent.setup()

    // When the recipe is checked and confirmed Done
    await waitFor(() =>
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument(),
    )
    await user.click(screen.getByLabelText('Pasta'))
    await user.click(screen.getByRole('button', { name: /done/i }))
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /confirm/i }),
      ).toBeInTheDocument(),
    )
    await user.click(screen.getByRole('button', { name: /confirm/i }))

    // Then the available item is consumed but the unavailable item is untouched
    await waitFor(async () => {
      const flourStock = await getItemStock(stocked.id, 'local')
      expect(flourStock?.packedQuantity).toBe(4) // 5 - 1
    })
    // The unavailable item never gained a 'local' stock row
    const saffronLocal = await getItemStock(elsewhere.id, 'local')
    expect(saffronLocal).toBeUndefined()
  })

  // Creates an item stocked in the active ('local') location with explicit
  // stock levels, so the recipe card's health counts can be exercised.
  const makeStockedItem = (
    name: string,
    stock: {
      targetQuantity: number
      refillThreshold: number
      packedQuantity: number
      isActive?: boolean
    },
  ) =>
    createItem({
      name,
      targetUnit: 'package',
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      ...stock,
    })

  it('user sees how many recipe items are stocked in the active location', async () => {
    // Given a recipe with two items stocked here and one stocked only elsewhere
    const flour = await makeItem('Flour')
    const eggs = await makeItem('Eggs')
    const saffron = await makeUnstockedItem('Saffron')
    await createRecipe({
      name: 'Pasta',
      items: [
        { itemId: flour.id, defaultAmount: 1 },
        { itemId: eggs.id, defaultAmount: 1 },
        { itemId: saffron.id, defaultAmount: 1 },
      ],
    })

    renderPage()

    // Then the card reports 2 of the 3 items as stocked here
    await waitFor(() => {
      expect(screen.getByText('2 / 3 at My Home')).toBeInTheDocument()
    })
  })

  it('user sees a recipe with nothing stocked in the active location as disabled', async () => {
    // Given a recipe whose every item is stocked only in another location
    const saffron = await makeUnstockedItem('Saffron')
    const truffle = await makeUnstockedItem('Truffle')
    await createRecipe({
      name: 'Thai Curry',
      items: [
        { itemId: saffron.id, defaultAmount: 1 },
        { itemId: truffle.id, defaultAmount: 1 },
      ],
    })

    renderPage()
    const user = userEvent.setup()

    // Then the card reports none stocked here and its checkbox is disabled
    await waitFor(() => {
      expect(screen.getByText('0 / 2 at My Home')).toBeInTheDocument()
    })
    expect(screen.getByLabelText('Thai Curry')).toBeDisabled()

    // And clicking the checkbox cannot start a cooking session
    await user.click(screen.getByLabelText('Thai Curry'))
    expect(screen.getByRole('button', { name: /done/i })).toBeDisabled()

    // But the recipe can still be expanded to see why it is unavailable
    await user.click(screen.getByRole('button', { name: /Expand Thai Curry/i }))
    await waitFor(() => {
      expect(screen.getByText('Saffron')).toBeInTheDocument()
    })
  })

  it('a disabled recipe checkbox is described by its stock status line', async () => {
    // Given one recipe with nothing stocked here and one that is fine, so the
    // description ids can also be compared for uniqueness
    const saffron = await makeUnstockedItem('Saffron')
    const truffle = await makeUnstockedItem('Truffle')
    const flour = await makeItem('Flour')
    await createRecipe({
      name: 'Thai Curry',
      items: [
        { itemId: saffron.id, defaultAmount: 1 },
        { itemId: truffle.id, defaultAmount: 1 },
      ],
    })
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: flour.id, defaultAmount: 1 }],
    })

    renderPage()

    // Then the disabled checkbox points at an element that explains why:
    // a screen reader announces the reason, not just "checkbox, disabled"
    await waitFor(() => {
      expect(screen.getByLabelText('Thai Curry')).toBeDisabled()
    })
    const curry = screen.getByLabelText('Thai Curry')
    const describedBy = curry.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    const description = document.getElementById(describedBy as string)
    expect(description).not.toBeNull()
    expect(description).toHaveTextContent('0 / 2 at My Home')

    // And each recipe carries its own description id
    const pastaDescribedBy = screen
      .getByLabelText('Pasta')
      .getAttribute('aria-describedby')
    expect(pastaDescribedBy).toBeTruthy()
    expect(pastaDescribedBy).not.toBe(describedBy)
    expect(
      document.getElementById(pastaDescribedBy as string),
    ).toHaveTextContent('1 / 1 at My Home')
  })

  it('recipe card counts empty and low stock among the items stocked here', async () => {
    // Given a recipe with one empty, one low-stock, one healthy and two
    // inactive items stocked here — plus one stocked only in another location
    const empty = await makeStockedItem('Butter', {
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 0,
    })
    const low = await makeStockedItem('Cream', {
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
    })
    const healthy = await makeStockedItem('Flour', {
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 5,
    })
    // Two inactive items (the Active here switch off), one below its refill
    // threshold and one exactly at it. Neither may be counted — the same
    // exclusion the pantry group cards apply — so each guards one of the two
    // health predicates. They keep a target of 4: an inactive item keeps its
    // target, and with target 0 the test could not tell the switch from the
    // old "target 0 is inactive" rule.
    const inactiveEmpty = await makeStockedItem('Vanilla', {
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 0,
      isActive: false,
    })
    const inactiveLow = await makeStockedItem('Nutmeg', {
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      isActive: false,
    })
    // Not stocked here at all — must not count towards the availability total.
    const saffron = await makeUnstockedItem('Saffron')
    await createRecipe({
      name: 'Pasta',
      items: [
        { itemId: empty.id, defaultAmount: 1 },
        { itemId: low.id, defaultAmount: 1 },
        { itemId: healthy.id, defaultAmount: 1 },
        { itemId: inactiveEmpty.id, defaultAmount: 1 },
        { itemId: inactiveLow.id, defaultAmount: 1 },
        { itemId: saffron.id, defaultAmount: 1 },
      ],
    })

    renderPage()

    // Then 5 of the 6 items are stocked here, with one empty and one low stock
    await waitFor(() => {
      expect(screen.getByText('5 / 6 at My Home')).toBeInTheDocument()
    })
    expect(screen.getByText('1 empty')).toBeInTheDocument()
    expect(screen.getByText('1 low stock')).toBeInTheDocument()
  })

  it('user sees recipes with nothing stocked here below a divider', async () => {
    // Given four recipes — two whose items are stocked in the active ('local')
    // location, and two whose every item is stocked ONLY in another location.
    // The second pair is the load-bearing fixture: without it a location-blind
    // implementation would pass this test.
    const flour = await makeItem('Flour')
    const lettuce = await makeItem('Lettuce')
    const saffron = await makeUnstockedItem('Saffron')
    const truffle = await makeUnstockedItem('Truffle')
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: flour.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Salad',
      items: [{ itemId: lettuce.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Thai Curry',
      items: [{ itemId: saffron.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Ramen',
      items: [{ itemId: truffle.id, defaultAmount: 1 }],
    })

    renderPage()
    // Wait for the settled partition before reading positions: while the item
    // query is still pending every recipe counts as unstocked, and a card is
    // remounted when it moves between sections, so an element captured earlier
    // can already be detached.
    await waitFor(() =>
      expect(divider()).toHaveTextContent('2 not stocked at My Home'),
    )

    // Then the two recipes stocked here sit above the divider...
    expect(isBefore(screen.getByLabelText('Pasta'), divider())).toBe(true)
    expect(isBefore(screen.getByLabelText('Salad'), divider())).toBe(true)

    // ...and the two with nothing stocked here sit below it
    expect(isBefore(divider(), screen.getByLabelText('Thai Curry'))).toBe(true)
    expect(isBefore(divider(), screen.getByLabelText('Ramen'))).toBe(true)

    // And the divider counts exactly the below-the-line recipes
    expect(divider()).toHaveTextContent('2 not stocked at My Home')
  })

  it('user sees no divider when every recipe has something stocked here', async () => {
    // Given two recipes, both with an item stocked in the active location
    const flour = await makeItem('Flour')
    const lettuce = await makeItem('Lettuce')
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: flour.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Salad',
      items: [{ itemId: lettuce.id, defaultAmount: 1 }],
    })

    renderPage()
    await waitFor(() =>
      expect(screen.getByLabelText('Pasta')).toBeInTheDocument(),
    )

    // Then nothing sinks and no divider is rendered (waited for, since the
    // divider is briefly present while the item query is still pending)
    await waitFor(() =>
      expect(
        screen.queryByText(/not stocked at My Home/i),
      ).not.toBeInTheDocument(),
    )
  })

  it('the chosen sort holds within each section of the partitioned recipe list', async () => {
    // Given recipes created in non-alphabetical order, two stocked here and
    // two stocked only elsewhere
    const flour = await makeItem('Flour')
    const lettuce = await makeItem('Lettuce')
    const saffron = await makeUnstockedItem('Saffron')
    const truffle = await makeUnstockedItem('Truffle')
    await createRecipe({
      name: 'Zucchini Bake',
      items: [{ itemId: flour.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Apple Pie',
      items: [{ itemId: lettuce.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Yakisoba',
      items: [{ itemId: saffron.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Bibimbap',
      items: [{ itemId: truffle.id, defaultAmount: 1 }],
    })

    // When the list is sorted by name ascending
    renderPageWithUrl('/cooking?sort=name&dir=asc')
    await waitFor(() =>
      expect(divider()).toHaveTextContent('2 not stocked at My Home'),
    )

    // Then each section is alphabetised on its own — the partition groups but
    // never re-sorts
    expect(
      isBefore(
        screen.getByLabelText('Apple Pie'),
        screen.getByLabelText('Zucchini Bake'),
      ),
    ).toBe(true)
    expect(isBefore(screen.getByLabelText('Zucchini Bake'), divider())).toBe(
      true,
    )
    expect(isBefore(divider(), screen.getByLabelText('Bibimbap'))).toBe(true)
    expect(
      isBefore(
        screen.getByLabelText('Bibimbap'),
        screen.getByLabelText('Yakisoba'),
      ),
    ).toBe(true)
  })

  it('a recipe below the divider is still disabled and still describes why', async () => {
    // Given one recipe stocked here and one whose every item is stocked only
    // elsewhere — position and interactivity are independent axes, and moving
    // the card must not disturb the disabled/aria wiring
    const flour = await makeItem('Flour')
    const saffron = await makeUnstockedItem('Saffron')
    const truffle = await makeUnstockedItem('Truffle')
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: flour.id, defaultAmount: 1 }],
    })
    await createRecipe({
      name: 'Thai Curry',
      items: [
        { itemId: saffron.id, defaultAmount: 1 },
        { itemId: truffle.id, defaultAmount: 1 },
      ],
    })

    renderPage()
    await waitFor(() =>
      expect(divider()).toHaveTextContent('1 not stocked at My Home'),
    )

    // Then it sits below the divider...
    const curry = screen.getByLabelText('Thai Curry')
    expect(isBefore(divider(), curry)).toBe(true)

    // ...and is still disabled, still pointing at its own status line
    expect(curry).toBeDisabled()
    const describedBy = curry.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    expect(document.getElementById(describedBy as string)).toHaveTextContent(
      '0 / 2 at My Home',
    )
  })

  it('recipe card omits the health counts when every stocked item is healthy', async () => {
    // Given a recipe whose items are all comfortably above their thresholds
    const flour = await makeStockedItem('Flour', {
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 5,
    })
    const eggs = await makeStockedItem('Eggs', {
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 4,
    })
    await createRecipe({
      name: 'Beef Stew',
      items: [
        { itemId: flour.id, defaultAmount: 1 },
        { itemId: eggs.id, defaultAmount: 1 },
      ],
    })

    renderPage()

    // Then only the availability clause is shown
    await waitFor(() => {
      expect(screen.getByText('2 / 2 at My Home')).toBeInTheDocument()
    })
    expect(screen.queryByText(/empty/)).not.toBeInTheDocument()
    expect(screen.queryByText(/low stock/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Beef Stew')).toBeEnabled()
  })

  // Owner decision 2026-11-26: cooking is only for consumable items. A
  // recipe may still link a non-consumable item (old data); cooking ignores
  // that link. Both items are stocked here, so the location gate cannot be
  // what hides the cup: only the consumable rule can.
  describe('non-consumable items', () => {
    // No write can link a non-consumable item to a recipe any more, and
    // turning an item off deletes its links. These recipes are "old links"
    // from before that rule, written straight to Dexie: the cooking page
    // still hides them, as a safety net.
    const makeCup = () =>
      createItem({
        name: 'Cup',
        targetUnit: 'package',
        targetQuantity: 4,
        refillThreshold: 1,
        packedQuantity: 4,
        unpackedQuantity: 0,
        consumeAmount: 1,
        consumable: false,
        tagIds: [],
      })

    it('user does not see a non-consumable item in a recipe on the cooking page', async () => {
      // Given a recipe with one consumable item and one non-consumable item,
      // both stocked here
      const tea = await makeItem('Tea Leaves')
      const cup = await makeCup()
      await addRecipeWithOldLinks({
        name: 'Tea',
        items: [
          { itemId: tea.id, defaultAmount: 1 },
          { itemId: cup.id, defaultAmount: 1 },
        ],
      })

      renderPage()
      const user = userEvent.setup()

      // When the user expands the recipe
      await user.click(
        await screen.findByRole('button', { name: /Expand Tea/i }),
      )

      // Then only the consumable item is listed
      expect(await screen.findByText('Tea Leaves')).toBeInTheDocument()
      expect(screen.queryByText('Cup')).not.toBeInTheDocument()
      // And the counts leave the non-consumable item out
      expect(screen.getByText('1 / 1 at My Home')).toBeInTheDocument()
    })

    it('user cooks a recipe with a non-consumable item and only the consumable item is used', async () => {
      // Given a recipe with one consumable item and one non-consumable item,
      // both stocked here with 5 and 4 packs
      const tea = await makeItem('Tea Leaves', 1, 5)
      const cup = await makeCup()
      await addRecipeWithOldLinks({
        name: 'Tea',
        items: [
          { itemId: tea.id, defaultAmount: 1 },
          { itemId: cup.id, defaultAmount: 1 },
        ],
      })

      renderPage()
      const user = userEvent.setup()

      // When the user checks the recipe and confirms Done
      await user.click(await screen.findByLabelText('Tea'))
      await user.click(screen.getByRole('button', { name: /done/i }))
      await user.click(await screen.findByRole('button', { name: /confirm/i }))

      // Then the consumable item is used
      await waitFor(async () => {
        const teaStock = await getItemStock(tea.id, 'local')
        expect(teaStock?.packedQuantity).toBe(4)
      })
      // And the non-consumable item is untouched, with no opened stock and
      // no log
      const cupStock = await getItemStock(cup.id, 'local')
      expect(cupStock?.packedQuantity).toBe(4)
      expect(cupStock?.unpackedQuantity).toBe(0)
      const cupLogs = await db.inventoryLogs
        .filter((l) => l.itemId === cup.id)
        .toArray()
      expect(cupLogs).toHaveLength(0)
    })

    it('user cooks after an item turned non-consumable while the page was open, and that item is not used', async () => {
      // Given a recipe with Tea Leaves and a Cup that is still consumable
      const tea = await makeItem('Tea Leaves', 1, 5)
      const cup = await makeItem('Cup', 1, 4)
      await addRecipeWithOldLinks({
        name: 'Tea',
        items: [
          { itemId: tea.id, defaultAmount: 1 },
          { itemId: cup.id, defaultAmount: 1 },
        ],
      })

      renderPage()
      const user = userEvent.setup()

      // And the user has checked the recipe, with both items
      await user.click(await screen.findByLabelText('Tea'))
      await waitFor(() =>
        expect(screen.getByText('2 / 2 at My Home')).toBeInTheDocument(),
      )

      // When the Cup turns non-consumable (another tab, or a live update)
      await db.items.update(cup.id, { consumable: false })
      await act(async () => {
        await queryClient.invalidateQueries()
      })
      await waitFor(() =>
        expect(screen.getByText('1 / 1 at My Home')).toBeInTheDocument(),
      )

      // And the user confirms Done
      await user.click(screen.getByRole('button', { name: /done/i }))
      await user.click(await screen.findByRole('button', { name: /confirm/i }))

      // Then only Tea Leaves is used
      await waitFor(async () => {
        const teaStock = await getItemStock(tea.id, 'local')
        expect(teaStock?.packedQuantity).toBe(4)
      })
      const cupStock = await getItemStock(cup.id, 'local')
      expect(cupStock?.packedQuantity).toBe(4)
      expect(cupStock?.unpackedQuantity).toBe(0)
    })

    it('user sees a recipe whose only item is non-consumable as having nothing to cook', async () => {
      // Given a recipe that links only a non-consumable item
      const cup = await makeCup()
      await addRecipeWithOldLinks({
        name: 'Table Setting',
        items: [{ itemId: cup.id, defaultAmount: 1 }],
      })

      renderPage()

      // Then its checkbox is disabled and it counts no items
      await waitFor(() => {
        expect(screen.getByLabelText('Table Setting')).toBeDisabled()
      })
      expect(screen.getByText('0 / 0 at My Home')).toBeInTheDocument()
    })
  })
})
