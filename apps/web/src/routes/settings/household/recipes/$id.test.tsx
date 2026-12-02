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
import { createRecipe } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { watchUnhandledRejections } from '@/test/unhandledRejections'

describe('Recipe List - Delete Dialog', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.recipes.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    sessionStorage.clear()
  })

  const renderRecipeList = () => {
    const history = createMemoryHistory({
      initialEntries: ['/settings/household/recipes'],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('user can open delete dialog from recipe list', async () => {
    // Given a recipe exists
    await createRecipe({ name: 'Pasta Dinner' })
    renderRecipeList()
    const user = userEvent.setup()

    // When user clicks the delete button for the recipe
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Delete "Pasta Dinner"' }),
      ).toBeInTheDocument()
    })
    await user.click(
      screen.getByRole('button', { name: 'Delete "Pasta Dinner"' }),
    )

    // Then the delete confirmation dialog appears
    await waitFor(() => {
      expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    })
    expect(
      screen.getByRole('heading', { name: /delete recipe\?/i }),
    ).toBeInTheDocument()
  })

  it('user can confirm deletion and recipe is removed from the database', async () => {
    // Given a recipe exists
    const recipe = await createRecipe({ name: 'Pasta Dinner' })
    renderRecipeList()
    const user = userEvent.setup()

    // When user opens the delete dialog and confirms
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Delete "Pasta Dinner"' }),
      ).toBeInTheDocument()
    })
    await user.click(
      screen.getByRole('button', { name: 'Delete "Pasta Dinner"' }),
    )
    await waitFor(() => {
      expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /^delete$/i }))

    // Then the recipe is removed from the database
    await waitFor(async () => {
      const deleted = await db.recipes.get(recipe.id)
      expect(deleted).toBeUndefined()
    })
  })

  it('user can cancel deletion and recipe remains in the database', async () => {
    // Given a recipe exists
    const recipe = await createRecipe({ name: 'Pasta Dinner' })
    renderRecipeList()
    const user = userEvent.setup()

    // When user opens the delete dialog but cancels
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Delete "Pasta Dinner"' }),
      ).toBeInTheDocument()
    })
    await user.click(
      screen.getByRole('button', { name: 'Delete "Pasta Dinner"' }),
    )
    await waitFor(() => {
      expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /cancel/i }))

    // Then the recipe still exists in the database
    await waitFor(async () => {
      const existing = await db.recipes.get(recipe.id)
      expect(existing).toBeDefined()
      expect(existing?.name).toBe('Pasta Dinner')
    })
  })
})

describe('Recipe Detail - Info Tab', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.recipes.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    // Clear sessionStorage (used by useAppNavigation)
    sessionStorage.clear()
  })

  const renderInfoTab = (recipeId: string) => {
    const history = createMemoryHistory({
      initialEntries: [`/settings/household/recipes/${recipeId}`],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('user can see the recipe name in the heading', async () => {
    // Given a recipe exists
    const recipe = await createRecipe({ name: 'Pasta Dinner' })

    renderInfoTab(recipe.id)

    // Then the recipe name is shown as the page heading
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Pasta Dinner' }),
      ).toBeInTheDocument()
    })
  })

  it('user can edit the recipe name and save it', async () => {
    // Given a recipe exists
    const recipe = await createRecipe({ name: 'Pasta Dinner' })

    renderInfoTab(recipe.id)
    const user = userEvent.setup()

    // When user clears the name field and types a new name
    await waitFor(() => {
      expect(screen.getByLabelText('Name')).toBeInTheDocument()
    })
    const nameInput = screen.getByLabelText('Name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Pasta Carbonara')

    // When user clicks Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the recipe name is updated in the database
    await waitFor(async () => {
      const updated = await db.recipes.get(recipe.id)
      expect(updated?.name).toBe('Pasta Carbonara')
    })
  })

  it('save button is disabled when name has not changed', async () => {
    // Given a recipe exists
    const recipe = await createRecipe({ name: 'Pasta Dinner' })

    renderInfoTab(recipe.id)

    // Then the Save button is disabled when form is clean
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
    })
  })

  it('user can navigate back with back button when navigation history exists', async () => {
    const user = userEvent.setup()

    // Given a recipe
    const recipe = await createRecipe({ name: 'Test Recipe' })

    // And navigation history exists (user came from recipes list page)
    // Note: Include only the previous page, the current page will be added by useAppNavigation
    sessionStorage.setItem(
      'app-navigation-history',
      JSON.stringify(['/settings/household/recipes']),
    )

    renderInfoTab(recipe.id)

    await waitFor(() => {
      expect(screen.getByText('Test Recipe')).toBeInTheDocument()
    })

    // When user clicks back button (now a button, not a link)
    const backButton = screen.getByRole('button', { name: /back/i })
    await user.click(backButton)

    // Then navigates back to previous page (recipes list)
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /recipes/i }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /new recipe/i }),
      ).toBeInTheDocument()
    })
  })

  it('user can navigate back after saving recipe name', async () => {
    const user = userEvent.setup()

    // Given a recipe
    const recipe = await createRecipe({ name: 'Test Recipe' })

    // And navigation history exists (user came from recipes list page)
    // Note: Include only the previous page, the current page will be added by useAppNavigation
    sessionStorage.setItem(
      'app-navigation-history',
      JSON.stringify(['/settings/household/recipes']),
    )

    renderInfoTab(recipe.id)

    await waitFor(() => {
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    })

    // When user changes recipe name
    const nameInput = screen.getByLabelText(/^name$/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'Updated Recipe')

    // And saves the form
    const saveButton = screen.getByRole('button', { name: /save/i })
    await user.click(saveButton)

    // Then navigates back to previous page (recipes list)
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /recipes/i }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /new recipe/i }),
      ).toBeInTheDocument()
    })
  })

  it('user does not see discard dialog after discarding and returning to Info tab', async () => {
    const user = userEvent.setup()

    // Given a recipe
    const recipe = await createRecipe({ name: 'Test Recipe' })

    renderInfoTab(recipe.id)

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
        screen.queryByRole('heading', { name: /unsaved changes/i }),
      ).not.toBeInTheDocument()
    })

    // And navigates back to Info tab
    const infoTab = screen
      .getAllByRole('link')
      .find(
        (link) =>
          link.getAttribute('href') ===
            `/settings/household/recipes/${recipe.id}` &&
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
    expect(screen.getByLabelText(/^name$/i)).toHaveValue('Test Recipe')
  })
})

// A failed save (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
// Before the fix the page chained `.then(goBack)` with no catch: a failed write
// was an unhandled rejection and nothing on screen said so.
describe('Recipe Detail - a failed save', () => {
  let queryClient: QueryClient
  let rejections: ReturnType<typeof watchUnhandledRejections>

  beforeEach(async () => {
    await db.recipes.clear()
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
    // Given a recipe, and a database that refuses the write
    const recipe = await createRecipe({ name: 'Pasta Dinner' })
    vi.spyOn(db.recipes, 'update').mockRejectedValueOnce(new Error('disk full'))
    const history = createMemoryHistory({
      initialEntries: [`/settings/household/recipes/${recipe.id}`],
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
    await user.type(nameInput, 'Pasta Carbonara')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then a message says the change was not saved
    expect(
      await screen.findByText('Could not save the change. Please try again.'),
    ).toBeInTheDocument()
    // And the page stays, with the typed name and Save enabled again
    expect(router.state.location.pathname).toBe(
      `/settings/household/recipes/${recipe.id}`,
    )
    expect(screen.getByLabelText('Name')).toHaveValue('Pasta Carbonara')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /save/i })).toBeEnabled(),
    )
    expect((await db.recipes.get(recipe.id))?.name).toBe('Pasta Dinner')
    await rejections.settle()
    expect(rejections.list).toEqual([])
  })
})
