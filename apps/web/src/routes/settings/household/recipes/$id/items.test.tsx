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
  createRecipe,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { createInAddItemDialog } from '@/test/addItemDialog'
import { addRecipeWithOldLinks } from '@/test/oldRecipeLinks'
import { watchUnhandledRejections } from '@/test/unhandledRejections'
import { TagColor } from '@/types'

describe('Recipe Detail - Items Tab', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.inventoryLogs.clear()
    await db.vendors.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  const renderItemsTab = (recipeId: string) => {
    const history = createMemoryHistory({
      initialEntries: [`/settings/household/recipes/${recipeId}/items`],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  const makeItem = (name: string, consumeAmount = 1) =>
    createItem({
      name,
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount,
      tagIds: [],
      vendorIds: [],
    })

  const makeRecipe = (
    name: string,
    items: { itemId: string; defaultAmount: number }[] = [],
  ) => createRecipe({ name, items })

  // The tab saves with the top bar Save, not on each tick or amount press
  // (location items tab plan, task W4.1; design
  // docs/features/locations/2026-12-18-location-items-tab-design.md, section 3)
  const saveButton = async () =>
    within(await screen.findByRole('main')).findByRole('button', {
      name: 'Save',
    })

  it('user can see all items in the recipe items checklist', async () => {
    // Given a recipe and two items
    const recipe = await makeRecipe('Pasta')
    await makeItem('Noodles')
    await makeItem('Tomato Sauce')

    renderItemsTab(recipe.id)

    // Then both items appear in the list
    await waitFor(() => {
      expect(screen.getByLabelText('Add Noodles')).toBeInTheDocument()
      expect(screen.getByLabelText('Add Tomato Sauce')).toBeInTheDocument()
    })
  })

  it('user can see already-assigned items as checked', async () => {
    // Given an item and a recipe that includes it
    const item = await makeItem('Noodles')
    const recipe = await makeRecipe('Pasta', [
      { itemId: item.id, defaultAmount: 2 },
    ])
    await makeItem('Tomato Sauce')

    renderItemsTab(recipe.id)

    // Then Noodles is checked and Tomato Sauce is not
    await waitFor(() => {
      expect(screen.getByLabelText('Remove Noodles')).toBeChecked()
      expect(screen.getByLabelText('Add Tomato Sauce')).not.toBeChecked()
    })
  })

  it('user can filter items by name', async () => {
    // Given a recipe and two items
    const recipe = await makeRecipe('Pasta')
    await makeItem('Noodles')
    await makeItem('Tomato Sauce')

    renderItemsTab(recipe.id)
    const user = userEvent.setup()

    // When user opens the search panel
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })

    // When user types "nood"
    await user.type(screen.getByPlaceholderText(/search items/i), 'nood')

    // Then only Noodles is visible
    await waitFor(() => {
      expect(screen.getByLabelText('Add Noodles')).toBeInTheDocument()
      expect(
        screen.queryByLabelText('Add Tomato Sauce'),
      ).not.toBeInTheDocument()
    })
  })

  it('user can add an item to a recipe by checking it and pressing Save', async () => {
    // Given a recipe and an unassigned item
    const recipe = await makeRecipe('Pasta')
    const item = await makeItem('Noodles', 2)

    renderItemsTab(recipe.id)
    const user = userEvent.setup()
    expect(await saveButton()).toBeDisabled()

    // When user clicks the checkbox: nothing is written yet
    await user.click(await screen.findByLabelText('Add Noodles'))
    expect(screen.getByLabelText('Remove Noodles')).toBeChecked()
    expect((await db.recipes.get(recipe.id))?.items).toEqual([])

    // And presses Save
    await user.click(await saveButton())

    // Then the item is added to the recipe in the DB with defaultAmount from consumeAmount
    await waitFor(async () => {
      const updated = await db.recipes.get(recipe.id)
      const recipeItem = updated?.items.find((ri) => ri.itemId === item.id)
      expect(recipeItem?.defaultAmount).toBe(2)
    })
    await waitFor(async () => expect(await saveButton()).toBeDisabled())
  })

  it('user can remove an item from a recipe by unchecking it and pressing Save', async () => {
    // Given a recipe that already includes an item
    const item = await makeItem('Noodles')
    const recipe = await makeRecipe('Pasta', [
      { itemId: item.id, defaultAmount: 1 },
    ])

    renderItemsTab(recipe.id)
    const user = userEvent.setup()

    // When user unchecks the item: nothing is written yet
    await user.click(await screen.findByLabelText('Remove Noodles'))
    expect((await db.recipes.get(recipe.id))?.items).toHaveLength(1)

    // And presses Save
    await user.click(await saveButton())

    // Then the item is removed from the recipe in the DB
    await waitFor(async () => {
      const updated = await db.recipes.get(recipe.id)
      const recipeItem = updated?.items.find((ri) => ri.itemId === item.id)
      expect(recipeItem).toBeUndefined()
    })
  })

  it('user can change the default amount for a recipe item, and it is written only on Save', async () => {
    // Given a recipe with an item
    const item = await makeItem('Noodles')
    const recipe = await makeRecipe('Pasta', [
      { itemId: item.id, defaultAmount: 1 },
    ])

    renderItemsTab(recipe.id)
    const user = userEvent.setup()

    // When user clicks + twice (step = consumeAmount = 1, so 1 → 2 → 3)
    const plus = await screen.findByLabelText('Increase quantity of Noodles')
    await user.click(plus)
    await user.click(plus)

    // Then the row shows 3, Save is on, and nothing is written yet
    expect(await screen.findByText('Noodles: 3')).toBeInTheDocument()
    expect(await saveButton()).toBeEnabled()
    expect((await db.recipes.get(recipe.id))?.items[0]?.defaultAmount).toBe(1)

    // When the user presses Save
    await user.click(await saveButton())

    // Then the default amount is saved to the DB
    await waitFor(async () => {
      const updated = await db.recipes.get(recipe.id)
      const recipeItem = updated?.items.find((ri) => ri.itemId === item.id)
      expect(recipeItem?.defaultAmount).toBe(3)
    })
    await waitFor(async () => expect(await saveButton()).toBeDisabled())
  })

  it('user can tick an item, change its amount and save both at once', async () => {
    // Given a recipe and an item with consume amount 2
    const recipe = await makeRecipe('Pasta')
    const item = await makeItem('Noodles', 2)
    renderItemsTab(recipe.id)
    const user = userEvent.setup()

    // When the user ticks it (amount 2) and presses + once (2 → 4)
    await user.click(await screen.findByLabelText('Add Noodles'))
    await user.click(screen.getByLabelText('Increase quantity of Noodles'))
    await user.click(await saveButton())

    // Then ONE write holds the item with amount 4
    await waitFor(async () =>
      expect((await db.recipes.get(recipe.id))?.items).toEqual([
        { itemId: item.id, defaultAmount: 4 },
      ]),
    )
  })

  it('user sees a ticked row stay in its group until Save', async () => {
    // Given Bread in the recipe, and Apple and Cheese not in it
    const bread = await makeItem('Bread')
    await makeItem('Apple')
    await makeItem('Cheese')
    const recipe = await makeRecipe('Toast', [
      { itemId: bread.id, defaultAmount: 1 },
    ])
    renderItemsTab(recipe.id)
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

  it('user who leaves with an amount not saved is asked first', async () => {
    const item = await makeItem('Noodles')
    const recipe = await makeRecipe('Pasta', [
      { itemId: item.id, defaultAmount: 1 },
    ])
    renderItemsTab(recipe.id)
    const user = userEvent.setup()
    await user.click(
      await screen.findByLabelText('Increase quantity of Noodles'),
    )

    // When the user presses the Info tab
    const tabs = screen.getByRole('navigation', { name: 'Recipe sections' })
    await user.click(within(tabs).getByRole('link', { name: 'Info' }))

    // Then the unsaved changes dialog asks first
    expect(
      await screen.findByRole('alertdialog', { name: /unsaved/i }),
    ).toBeInTheDocument()
  })

  it('user can create a new item from the recipe items tab and it is added to the recipe', async () => {
    // Given a recipe with no items matching "Butter"
    const recipe = await makeRecipe('Baking')
    renderItemsTab(recipe.id)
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

    // Then the item is created and added to the recipe with its consumeAmount
    // as the default amount, and no intermediate dialog — this tab creates
    // inline, like the shelves tab
    await waitFor(async () => {
      const items = await db.items.toArray()
      const butter = items.find((i) => i.name === 'Butter')
      expect(butter).toBeDefined()
      const updatedRecipe = await db.recipes.get(recipe.id)
      const recipeItem = updatedRecipe?.items.find(
        (ri) => ri.itemId === butter?.id,
      )
      expect(recipeItem).toBeDefined()
      expect(recipeItem?.defaultAmount).toBe(1)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('user can create an item globally without stocking it in any location', async () => {
    // Given a recipe with no items. This tab edits a global item↔recipe
    // relation, so creating from search must not touch location-scoped
    // stock (D3).
    const recipe = await makeRecipe('Baking')
    renderItemsTab(recipe.id)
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

    // Then the global Item exists and is attached to the recipe
    await waitFor(async () => {
      const items = await db.items.toArray()
      const butter = items.find((i) => i.name === 'Butter')
      expect(butter).toBeDefined()
      const updatedRecipe = await db.recipes.get(recipe.id)
      expect(updatedRecipe?.items.some((ri) => ri.itemId === butter?.id)).toBe(
        true,
      )
    })

    // And no ItemStock row was written, in the active location or any other
    expect(await db.itemStocks.count()).toBe(0)
  })

  it('user sees create button when search has text and no exact item match', async () => {
    // Given a recipe with one item named "Milk"
    const recipe = await makeRecipe('Pasta')
    await makeItem('Milk')
    renderItemsTab(recipe.id)
    const user = userEvent.setup()

    // When user opens the search panel
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })

    // When user types text that partially matches "Milk" but is not an exact match
    await user.type(screen.getByPlaceholderText(/search items/i), 'mil')

    // Then the create button is visible (partial match ≠ exact match)
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /create item/i }),
      ).toBeInTheDocument()
      expect(screen.getByLabelText('Add Milk')).toBeInTheDocument()
    })

    // When user types an exact match (case-insensitive)
    await user.clear(screen.getByPlaceholderText(/search items/i))
    await user.type(screen.getByPlaceholderText(/search items/i), 'Milk')

    // Then the create button is gone (exact match exists)
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: /create item/i }),
      ).not.toBeInTheDocument()
      expect(screen.getByLabelText('Add Milk')).toBeInTheDocument()
    })
  })

  it('user can create an item by clicking the Create item button', async () => {
    // Given a recipe with no items matching "Butter"
    const recipe = await makeRecipe('Baking')
    renderItemsTab(recipe.id)
    const user = userEvent.setup()

    // When user opens the search panel
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })

    // When user types "Butter" and clicks the Create item button
    await user.type(screen.getByPlaceholderText(/search items/i), 'Butter')
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /create item/i }),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /create item/i }))
    await createInAddItemDialog(user, 'Butter')

    // Then Butter is created and added to the recipe, with no dialog
    await waitFor(async () => {
      const items = await db.items.toArray()
      const butter = items.find((i) => i.name === 'Butter')
      expect(butter).toBeDefined()
      // And it is created valid: consumeAmount 1, the single default
      // shared by every interactive create path (local and cloud).
      expect(butter?.consumeAmount).toBe(1)
      const updatedRecipe = await db.recipes.get(recipe.id)
      expect(updatedRecipe?.items.some((ri) => ri.itemId === butter?.id)).toBe(
        true,
      )
      // And the recipe link still gets a usable amount: defaultAmount 0 would
      // mean "optional, unchecked" in cooking, so the create path falls back
      // to 1 exactly like the toggle path does.
      const recipeItem = updatedRecipe?.items.find(
        (ri) => ri.itemId === butter?.id,
      )
      expect(recipeItem?.defaultAmount).toBe(1)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('user cannot create a duplicate of an assigned item that is stocked elsewhere', async () => {
    // Given a recipe and an item already assigned to it but stocked ONLY at
    // another location. useItems() surfaces it anyway (zeroed, no stockId),
    // so the exact-name check must see it — otherwise create-from-search
    // would mint a second "Butter". Replaces the old select-existing
    // duplication guard, which lost its subject when the dialog was removed.
    const recipe = await makeRecipe('Baking')
    const item = await createItem(
      {
        name: 'Butter',
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: 1,
        tagIds: [],
        vendorIds: [],
      },
      'loc-other',
    )
    await db.recipes.update(recipe.id, {
      items: [{ itemId: item.id, defaultAmount: 1 }],
    })
    await db.itemStocks.where('locationId').equals('local').delete()

    renderItemsTab(recipe.id)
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
    const updatedRecipe = await db.recipes.get(recipe.id)
    expect(
      updatedRecipe?.items.filter((ri) => ri.itemId === item.id),
    ).toHaveLength(1)
  })

  it('user search is not cleared after creating an item', async () => {
    // Given a recipe with no items matching "Olive Oil"
    const recipe = await makeRecipe('Baking')
    renderItemsTab(recipe.id)
    const user = userEvent.setup()

    // When user opens the search panel and types a new item name
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })
    await user.type(screen.getByPlaceholderText(/search items/i), 'Olive Oil')

    // When user presses Enter to create the item
    await user.keyboard('{Enter}')

    // Then the search input retains the typed value (not cleared)
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toHaveValue(
        'Olive Oil',
      )
    })
  })

  it('user can clear the search by pressing Escape', async () => {
    // Given a recipe and the search input has text
    const recipe = await makeRecipe('Pasta')
    renderItemsTab(recipe.id)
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
    // Given a recipe
    const recipe = await makeRecipe('Pasta')
    renderItemsTab(recipe.id)

    // Then no New button is present
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: /new/i }),
      ).not.toBeInTheDocument()
    })
  })

  it('user can see assigned items before unassigned items', async () => {
    // Given a recipe with one assigned item and one unassigned item
    const assignedItem = await makeItem('Noodles')
    const recipe = await makeRecipe('Pasta', [
      { itemId: assignedItem.id, defaultAmount: 1 },
    ])
    await makeItem('Tomato Sauce')

    renderItemsTab(recipe.id)

    // Then Noodles (assigned) appears before Tomato Sauce (unassigned)
    await waitFor(() => {
      expect(screen.getByLabelText('Remove Noodles')).toBeInTheDocument()
      expect(screen.getByLabelText('Add Tomato Sauce')).toBeInTheDocument()
    })

    const items = screen.getAllByRole('link', { name: /noodles|tomato sauce/i })
    const names = items.map((el) => el.textContent?.trim() ?? '')
    const noodlesIdx = names.findIndex((n) => /noodles/i.test(n))
    const tomatoIdx = names.findIndex((n) => /tomato sauce/i.test(n))
    expect(noodlesIdx).toBeLessThan(tomatoIdx)
  })

  it('user sees assigned items name-sorted regardless of the active location stock', async () => {
    // Given a recipe with two assigned items — Zucchini stocked here, and
    // Apple stocked ONLY at another location. useItems() joins the active
    // location, so Apple arrives as ZERO_STOCK with no stockId: the documented
    // stockId trap (lib/quantityUtils.ts). Under the old four-bucket sort a
    // bare isInactive() therefore sank Apple below Zucchini.
    const stockedHere = await makeItem('Zucchini')
    const stockedElsewhere = await createItem(
      {
        name: 'Apple',
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: 1,
        tagIds: [],
        vendorIds: [],
      },
      'loc-other',
    )
    // And an unassigned item that sorts first alphabetically
    await makeItem('Almond')
    const recipe = await makeRecipe('Salad', [
      { itemId: stockedHere.id, defaultAmount: 1 },
      { itemId: stockedElsewhere.id, defaultAmount: 1 },
    ])

    renderItemsTab(recipe.id)

    // Then both assigned items come first, name-sorted — Apple is a normal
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

  it('user can see sort and filter toolbar controls', async () => {
    // Given a recipe exists
    const recipe = await makeRecipe('Pasta')

    // When user navigates to the items tab
    renderItemsTab(recipe.id)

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

  it('user can filter items by name using the search input', async () => {
    // Given a recipe and two items
    const recipe = await makeRecipe('Pasta')
    await makeItem('Noodles')
    await makeItem('Tomato Sauce')

    renderItemsTab(recipe.id)
    const user = userEvent.setup()

    // When user opens the search panel
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })

    // When user types "nood"
    await user.type(screen.getByPlaceholderText(/search items/i), 'nood')

    // Then only Noodles is visible
    await waitFor(() => {
      expect(screen.getByLabelText('Add Noodles')).toBeInTheDocument()
      expect(
        screen.queryByLabelText('Add Tomato Sauce'),
      ).not.toBeInTheDocument()
    })
  })

  it('user can see Create item button when search input has no matches', async () => {
    // Given a recipe with items
    const recipe = await makeRecipe('Pasta')
    await makeItem('Noodles')
    await makeItem('Tomato Sauce')

    renderItemsTab(recipe.id)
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

    // Then the Create item button appears in the toolbar (zero-match state)
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /create item/i }),
      ).toBeInTheDocument()
    })
  })

  it('user can filter items using the tag filter', async () => {
    // Given a recipe and a tag type used as a filter
    const recipe = await makeRecipe('Pasta')
    const filterTagType = await createTagType({
      name: 'Location',
      color: TagColor.green,
    })
    await createTag({ name: 'Fridge', typeId: filterTagType.id })
    await makeItem('Noodles')

    const user = userEvent.setup()

    // When user navigates to the items tab
    renderItemsTab(recipe.id)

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

  it('user can search all items even when vendor filter is active', async () => {
    // Given a recipe, a vendor, and two items
    const recipe = await makeRecipe('Pasta')
    const vendor = await createVendor('Costco')
    await createItem({
      name: 'Noodles',
      tagIds: [],
      vendorIds: [vendor.id],
      targetUnit: 'package',
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    await createItem({
      name: 'Butter',
      tagIds: [],
      vendorIds: [],
      targetUnit: 'package',
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    // When user loads recipe items tab with vendor filter active
    const history = createMemoryHistory({
      initialEntries: [
        `/settings/household/recipes/${recipe.id}/items?f_vendor=${vendor.id}`,
      ],
    })
    const router = createRouter({ routeTree, history })
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    // And searches for "Butter" (Butter not assigned to vendor)
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search items/i)).toBeInTheDocument()
    })
    await user.type(screen.getByPlaceholderText(/search items/i), 'Butter')

    // Then Butter appears (vendor filter bypassed during search)
    await waitFor(() => {
      expect(screen.getByLabelText('Add Butter')).toBeInTheDocument()
    })
  })

  it('user cannot see tag badges even when tags=1 param is set', async () => {
    // Given a recipe and an item with a tag
    const recipe = await createRecipe({ name: 'Salad', items: [] })
    const categoryType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const vegTag = await createTag({
      typeId: categoryType.id,
      name: 'Vegetables',
    })
    await createItem({
      name: 'Tomatoes',
      tagIds: [vegTag.id],
      targetUnit: 'package',
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 0,
    })

    // When the recipe items page is loaded with that tag filter active and tags=1 in the URL
    const history = createMemoryHistory({
      initialEntries: [
        `/settings/household/recipes/${recipe.id}/items?f_${categoryType.id}=${vegTag.id}&tags=1`,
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
      expect(screen.getByLabelText('Add Tomatoes')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('tag-badge-Vegetables')).not.toBeInTheDocument()
  })

  it('user can adjust default amount without float drift when consumeAmount is 0.1', async () => {
    const user = userEvent.setup()

    // Given an item with consumeAmount 0.1 linked to a recipe with defaultAmount 0.1
    const item = await makeItem('Oil', 0.1)
    const recipe = await makeRecipe('Salad', [
      { itemId: item.id, defaultAmount: 0.1 },
    ])

    renderItemsTab(recipe.id)

    // When clicking + twice (0.1 → 0.2 → 0.3) and saving
    const plus = await screen.findByLabelText('Increase quantity of Oil')
    await user.click(plus)
    await user.click(plus)
    await user.click(await saveButton())

    // Then the stored amount is 0.3 (no float drift)
    await waitFor(async () => {
      const updated = await db.recipes.get(recipe.id)
      const recipeItem = updated?.items.find((ri) => ri.itemId === item.id)
      expect(recipeItem?.defaultAmount).toBe(0.3)
    })
  })

  it('user cannot press a row while the Save runs', async () => {
    // Given an item in a recipe, and a write that waits
    const item = await makeItem('Noodles')
    const recipe = await makeRecipe('Pasta', [
      { itemId: item.id, defaultAmount: 2 },
    ])
    let resolveUpdate!: () => void
    const originalUpdate = db.recipes.update.bind(db.recipes)
    const updateSpy = vi.spyOn(db.recipes, 'update').mockImplementationOnce(
      (key, changes) =>
        new Promise((resolve) => {
          resolveUpdate = () =>
            resolve(originalUpdate(key, changes) as unknown as number)
        }) as ReturnType<typeof db.recipes.update>,
    )
    renderItemsTab(recipe.id)
    const user = userEvent.setup()

    // When the user presses + and Save
    await user.click(
      await screen.findByLabelText('Increase quantity of Noodles'),
    )
    await user.click(await saveButton())

    // Then the row's box and amount buttons are off while the Save runs
    await waitFor(() =>
      expect(screen.getByLabelText('Remove Noodles')).toBeDisabled(),
    )
    expect(screen.getByLabelText('Increase quantity of Noodles')).toBeDisabled()

    // Cleanup: let the write finish
    resolveUpdate()
    updateSpy.mockRestore()
    await waitFor(() =>
      expect(screen.getByLabelText('Remove Noodles')).toBeEnabled(),
    )
  })

  // A failed save (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
  // Before the fix the write had a try/finally with no catch: an unhandled
  // rejection, and nothing on screen said the change was not saved.
  it('user keeps the ticks when saving the recipe fails', async () => {
    const rejections = watchUnhandledRejections()
    try {
      // Given a recipe and an item, and a database that refuses the write
      const recipe = await makeRecipe('Pasta')
      await makeItem('Noodles')
      renderItemsTab(recipe.id)
      vi.spyOn(db.recipes, 'update').mockRejectedValueOnce(
        new Error('disk full'),
      )
      const user = userEvent.setup()

      // When the user checks the item and presses Save
      await user.click(await screen.findByLabelText('Add Noodles'))
      await user.click(await saveButton())

      // Then a message says the change was not saved
      expect(
        await screen.findByText('Could not save the change. Please try again.'),
      ).toBeInTheDocument()
      // And the tick stays, nothing is written, and Save can be pressed again
      await waitFor(async () => expect(await saveButton()).toBeEnabled())
      expect(screen.getByLabelText('Remove Noodles')).toBeChecked()
      expect((await db.recipes.get(recipe.id))?.items).toEqual([])
      await rejections.settle()
      expect(rejections.list).toEqual([])
    } finally {
      rejections.stop()
      vi.restoreAllMocks()
    }
  })

  it('user keeps the changed amount when saving it fails', async () => {
    const rejections = watchUnhandledRejections()
    try {
      // Given a recipe with an item, and a database that refuses the write
      const item = await makeItem('Noodles')
      const recipe = await makeRecipe('Pasta', [
        { itemId: item.id, defaultAmount: 1 },
      ])
      renderItemsTab(recipe.id)
      vi.spyOn(db.recipes, 'update').mockRejectedValueOnce(
        new Error('disk full'),
      )
      const user = userEvent.setup()

      // When the user presses + and Save
      await user.click(
        await screen.findByLabelText('Increase quantity of Noodles'),
      )
      await user.click(await saveButton())

      // Then a message says the change was not saved, and the draft amount stays
      expect(
        await screen.findByText('Could not save the change. Please try again.'),
      ).toBeInTheDocument()
      await waitFor(async () => expect(await saveButton()).toBeEnabled())
      expect(screen.getByText('Noodles: 2')).toBeInTheDocument()
      expect((await db.recipes.get(recipe.id))?.items[0]?.defaultAmount).toBe(1)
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
      // Given a recipe, and a database that refuses the new item
      const recipe = await makeRecipe('Pasta')
      renderItemsTab(recipe.id)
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

  // Owner decision 2026-11-26: cooking is only for consumable items, so a
  // non-consumable item cannot be added to a recipe. A link made before the
  // rule stays, says it is not used in cooking, and can be removed.
  describe('non-consumable items', () => {
    const makeCup = () =>
      createItem({
        name: 'Cup',
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: 1,
        consumable: false,
        tagIds: [],
        vendorIds: [],
      })

    it('user sees only consumable items in the list', async () => {
      // Given a recipe, a consumable item and a non-consumable item
      const recipe = await makeRecipe('Tea')
      await makeItem('Tea Leaves')
      await makeCup()

      renderItemsTab(recipe.id)

      // Then the consumable item is listed
      expect(await screen.findByLabelText('Add Tea Leaves')).toBeEnabled()
      // And the non-consumable item is not listed at all
      expect(screen.queryByText('Cup')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Add Cup')).not.toBeInTheDocument()
    })

    it('user does not find a non-consumable item by search either', async () => {
      // Given a recipe and a non-consumable item
      const recipe = await makeRecipe('Tea')
      await makeItem('Tea Leaves')
      await makeCup()
      renderItemsTab(recipe.id)
      const user = userEvent.setup()
      await screen.findByLabelText('Add Tea Leaves')

      // When the user searches for it
      await user.click(screen.getByRole('button', { name: /toggle search/i }))
      await user.type(screen.getByPlaceholderText(/search items/i), 'cup')

      // Then no row shows it
      expect(await screen.findByText(/nothing matches/i)).toBeInTheDocument()
      expect(screen.queryByLabelText('Add Cup')).not.toBeInTheDocument()
    })

    it('user sees a linked non-consumable item marked as not used in cooking and can remove it', async () => {
      // Given a recipe that already links a non-consumable item (old data,
      // from before the rule: no write can make one any more)
      const cup = await makeCup()
      const recipe = await addRecipeWithOldLinks({
        name: 'Tea',
        items: [{ itemId: cup.id, defaultAmount: 1 }],
      })

      renderItemsTab(recipe.id)
      const user = userEvent.setup()

      // Then the row says it is not used in cooking
      const cupBox = await screen.findByLabelText('Remove Cup')
      expect(cupBox).toBeChecked()
      expect(cupBox).toBeEnabled()
      const noteId = cupBox.getAttribute('aria-describedby')
      expect(document.getElementById(noteId as string)).toHaveTextContent(
        /not used in cooking/i,
      )

      // When the user removes it and saves
      await user.click(cupBox)
      await user.click(await saveButton())

      // Then the link is gone
      await waitFor(async () => {
        const stored = await db.recipes.get(recipe.id)
        expect(stored?.items).toHaveLength(0)
      })
    })
  })

  // Owner request 2026-12-31: checked items on top after Save, a "checked
  // only" view, Select all only while the list is filtered, and the unit of
  // each amount (design guide *Patterns › List Toolbars*, *Checked only*)
  describe('checked only, Select all and units', () => {
    const makeUnitItem = (
      name: string,
      units: {
        packageUnit?: string
        measurementUnit?: string
        targetUnit?: 'package' | 'measurement'
        amountPerPackage?: number
        consumeAmount?: number
      },
    ) =>
      createItem({
        name,
        targetUnit: units.targetUnit ?? 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: units.consumeAmount ?? 1,
        tagIds: [],
        vendorIds: [],
        ...(units.packageUnit ? { packageUnit: units.packageUnit } : {}),
        ...(units.measurementUnit
          ? { measurementUnit: units.measurementUnit }
          : {}),
        ...(units.amountPerPackage
          ? { amountPerPackage: units.amountPerPackage }
          : {}),
      })

    const checkedOnlyButton = () =>
      screen.findByRole('button', { name: 'Show checked items only' })

    const rowOrder = () =>
      screen
        .getAllByRole('checkbox', { name: /^(Add|Remove) / })
        .map((box) => box.getAttribute('aria-label'))

    it('user sees a ticked row move to the top only after Save', async () => {
      // Given Bread in the recipe, and Apple and Cheese not in it
      const bread = await makeItem('Bread')
      await makeItem('Apple')
      await makeItem('Cheese')
      const recipe = await makeRecipe('Toast', [
        { itemId: bread.id, defaultAmount: 1 },
      ])
      renderItemsTab(recipe.id)
      const user = userEvent.setup()

      // When the user ticks Cheese, it stays in its place
      await user.click(await screen.findByLabelText('Add Cheese'))
      expect(rowOrder()).toEqual(['Remove Bread', 'Add Apple', 'Remove Cheese'])

      // When the user saves
      await user.click(await saveButton())

      // Then Cheese moves up to the checked group
      await waitFor(() =>
        expect(rowOrder()).toEqual([
          'Remove Bread',
          'Remove Cheese',
          'Add Apple',
        ]),
      )
    })

    it('user can show only the checked items, with a tick not yet saved', async () => {
      // Given Bread in the recipe, and Apple and Cheese not in it
      const bread = await makeItem('Bread')
      await makeItem('Apple')
      await makeItem('Cheese')
      const recipe = await makeRecipe('Toast', [
        { itemId: bread.id, defaultAmount: 1 },
      ])
      renderItemsTab(recipe.id)
      const user = userEvent.setup()

      // When the user ticks Apple (not saved) and turns on "checked only"
      await user.click(await screen.findByLabelText('Add Apple'))
      const toggle = await checkedOnlyButton()
      expect(toggle).toHaveAttribute('aria-pressed', 'false')
      await user.click(toggle)

      // Then the toggle is on, and only Bread and Apple show
      expect(toggle).toHaveAttribute('aria-pressed', 'true')
      expect(rowOrder()).toEqual(['Remove Bread', 'Remove Apple'])
      expect(screen.queryByLabelText('Add Cheese')).not.toBeInTheDocument()

      // When the user turns it off again, every row shows
      await user.click(toggle)
      expect(rowOrder()).toEqual(['Remove Bread', 'Remove Apple', 'Add Cheese'])
    })

    it('user sees a row they untick stay while "checked only" is on', async () => {
      // Given Bread and Cheese in the recipe
      const bread = await makeItem('Bread')
      const cheese = await makeItem('Cheese')
      await makeItem('Apple')
      const recipe = await makeRecipe('Toast', [
        { itemId: bread.id, defaultAmount: 1 },
        { itemId: cheese.id, defaultAmount: 1 },
      ])
      renderItemsTab(recipe.id)
      const user = userEvent.setup()
      await screen.findByLabelText('Remove Cheese')

      // When "checked only" is on and the user unticks Cheese
      await user.click(await checkedOnlyButton())
      await user.click(screen.getByLabelText('Remove Cheese'))

      // Then Cheese stays on screen, unticked, so it can be ticked again
      expect(rowOrder()).toEqual(['Remove Bread', 'Add Cheese'])
    })

    it('user does not see Select all while the list is not filtered', async () => {
      // Given a recipe and two items
      const recipe = await makeRecipe('Pasta')
      await makeItem('Noodles')
      await makeItem('Tomato Sauce')
      renderItemsTab(recipe.id)

      // Then the rows show, but Select all does not
      expect(await screen.findByLabelText('Add Noodles')).toBeInTheDocument()
      expect(
        screen.queryByLabelText('Select all shown'),
      ).not.toBeInTheDocument()
    })

    it('user can select all shown items while searching', async () => {
      // Given a recipe and three items
      const recipe = await makeRecipe('Pasta')
      const noodles = await makeItem('Noodles')
      const rice = await makeItem('Rice Noodles')
      await makeItem('Tomato Sauce')
      renderItemsTab(recipe.id)
      const user = userEvent.setup()
      await screen.findByLabelText('Add Noodles')

      // When the user searches "noodles"
      await user.click(screen.getByRole('button', { name: /toggle search/i }))
      await user.type(screen.getByPlaceholderText(/search items/i), 'noodles')

      // Then Select all shows, and it ticks the two shown rows only
      await user.click(await screen.findByLabelText('Select all shown'))
      await user.click(await saveButton())
      await waitFor(async () =>
        expect(
          (await db.recipes.get(recipe.id))?.items
            .map((ri) => ri.itemId)
            .sort(),
        ).toEqual([noodles.id, rice.id].sort()),
      )
    })

    it('user sees Select all while "checked only" is on', async () => {
      // Given Bread in the recipe
      const bread = await makeItem('Bread')
      await makeItem('Apple')
      const recipe = await makeRecipe('Toast', [
        { itemId: bread.id, defaultAmount: 1 },
      ])
      renderItemsTab(recipe.id)
      const user = userEvent.setup()
      await screen.findByLabelText('Remove Bread')
      expect(
        screen.queryByLabelText('Select all shown'),
      ).not.toBeInTheDocument()

      // When the user turns on "checked only"
      await user.click(await checkedOnlyButton())

      // Then Select all shows, checked: every shown row is ticked
      expect(screen.getByLabelText('Select all shown')).toBeChecked()
    })

    it('user sees the unit of each item in its card', async () => {
      // Given Milk counted in bottles and Flour measured in grams
      const milk = await makeUnitItem('Milk', { packageUnit: 'bottle' })
      const flour = await makeUnitItem('Flour', {
        packageUnit: 'bag',
        measurementUnit: 'g',
        targetUnit: 'measurement',
        amountPerPackage: 1000,
        consumeAmount: 100,
      })
      const recipe = await makeRecipe('Pancakes', [
        { itemId: milk.id, defaultAmount: 2 },
        { itemId: flour.id, defaultAmount: 200 },
      ])
      renderItemsTab(recipe.id)

      // Then each card shows its unit where Cooking shows "x / y unit"
      const milkCard = await screen.findByRole('link', { name: /milk/i })
      expect(within(milkCard).getByText('bottle')).toBeInTheDocument()
      expect(
        within(screen.getByRole('link', { name: /flour/i })).getByText('g'),
      ).toBeInTheDocument()
      // And the amount control shows the number only, as on Cooking
      const amountOf = (name: string) =>
        screen.getByRole('button', { name: `Decrease quantity of ${name}` })
          .nextElementSibling?.textContent
      expect(amountOf('Milk')).toBe('2')
      expect(amountOf('Flour')).toBe('200')
    })
  })
})
