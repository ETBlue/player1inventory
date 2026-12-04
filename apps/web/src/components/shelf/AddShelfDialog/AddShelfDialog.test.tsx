import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createRecipe } from '@/db/operations'
import { callArgs } from '@/test/narrow'
import { AddShelfDialog } from './AddShelfDialog'

// Shelf consumable decision C20: the Consumable dropdown, the recipe
// dropdown turned off for "Not consumable", and the same question as the
// Filters tab.
describe('AddShelfDialog consumable rule', () => {
  beforeEach(async () => {
    await Promise.all([
      db.recipes.clear(),
      db.items.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
      db.vendors.clear(),
    ])
  })

  const renderDialog = (onSubmit = vi.fn()) => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <AddShelfDialog open onOpenChange={vi.fn()} onSubmit={onSubmit} />
      </QueryClientProvider>,
    )
    return onSubmit
  }

  const chooseConsumable = async (
    user: ReturnType<typeof userEvent.setup>,
    name: string,
  ) => {
    // The trigger reads "Consumable", or the choice once one is made
    await user.click(
      screen.getByRole('button', {
        name: /^(consumable|not consumable)$/i,
      }),
    )
    await user.click(await screen.findByRole('menuitemradio', { name }))
  }

  it('user can create a Not consumable shelf', async () => {
    // Given the dialog
    const onSubmit = renderDialog()
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Cleaning')

    // When the user chooses Not consumable and creates the shelf
    await chooseConsumable(user, 'Not consumable')
    await user.click(screen.getByRole('button', { name: 'Create Shelf' }))

    // Then the shelf is sent with the rule
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(callArgs(onSubmit.mock)[0]).toMatchObject({
      type: 'filter',
      filterConfig: { consumable: 'notConsumable' },
    })
  })

  it('user creates a shelf with no rule when the choice stays All', async () => {
    // Given the dialog
    const onSubmit = renderDialog()
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Fridge')

    // When the user creates the shelf without a choice
    await user.click(screen.getByRole('button', { name: 'Create Shelf' }))

    // Then the filter config has no Consumable key
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(callArgs(onSubmit.mock)[0].filterConfig).toEqual({})
  })

  it('user sees the recipe filter turned off for a Not consumable shelf', async () => {
    // Given a recipe, so the recipe dropdown shows
    await createRecipe({ name: 'Pancakes', items: [] })
    renderDialog()
    const user = userEvent.setup()
    const recipes = await screen.findByRole('button', { name: /recipes/i })
    expect(recipes).toBeEnabled()

    // When the user chooses Not consumable
    await chooseConsumable(user, 'Not consumable')

    // Then the recipe dropdown is off and names the note
    expect(recipes).toBeDisabled()
    expect(recipes).toHaveAccessibleDescription(
      'Recipes hold consumable items only.',
    )
  })

  it('user is asked before Not consumable removes the chosen recipes', async () => {
    // Given a chosen recipe
    await createRecipe({ name: 'Pancakes', items: [] })
    const onSubmit = renderDialog()
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Cleaning')
    await user.click(await screen.findByRole('button', { name: /recipes/i }))
    await user.click(
      await screen.findByRole('menuitemcheckbox', { name: /pancakes/i }),
    )
    await user.keyboard('{Escape}')

    // When the user chooses Not consumable
    await chooseConsumable(user, 'Not consumable')

    // Then the question asks first, and Cancel keeps the recipe and All
    let question = await screen.findByRole('alertdialog', {
      name: 'Remove the recipe filters?',
    })
    expect(question).toHaveTextContent('This shelf filters by 1 recipe.')
    await user.click(within(question).getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /recipes/i })).toBeEnabled()

    // When the user asks again and confirms, then creates the shelf
    await chooseConsumable(user, 'Not consumable')
    question = await screen.findByRole('alertdialog')
    await user.click(
      within(question).getByRole('button', { name: 'Remove and continue' }),
    )
    await user.click(screen.getByRole('button', { name: 'Create Shelf' }))

    // Then the shelf has the rule and no recipes
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(callArgs(onSubmit.mock)[0].filterConfig).toEqual({
      consumable: 'notConsumable',
    })
  })
  it('user is back on the Consumable menu button after answering the question', async () => {
    // Given a chosen recipe
    await createRecipe({ name: 'Pancakes', items: [] })
    renderDialog()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /recipes/i }))
    await user.click(
      await screen.findByRole('menuitemcheckbox', { name: /pancakes/i }),
    )
    await user.keyboard('{Escape}')

    // When the user chooses Not consumable and confirms the question. The
    // menu item that opened the question is gone by then.
    await chooseConsumable(user, 'Not consumable')
    const question = await screen.findByRole('alertdialog')
    await user.click(
      within(question).getByRole('button', { name: 'Remove and continue' }),
    )
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )

    // Then focus is on the Consumable menu button, which shows the choice
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Not consumable' }),
      ).toHaveFocus(),
    )
  })
})
