import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Recipe } from '@/types'
import { RecipeFilterDropdown } from './RecipeFilterDropdown'

const recipes = [{ id: 'r1', name: 'Pasta', items: [] }] as unknown as Recipe[]

describe('RecipeFilterDropdown disabled', () => {
  it('user cannot open the recipe filter while it is disabled', async () => {
    // Given a disabled dropdown that names a note
    render(
      <>
        <p id="recipe-note">Recipes hold consumable items only.</p>
        <RecipeFilterDropdown
          recipes={recipes}
          selectedIds={[]}
          onToggle={vi.fn()}
          onClear={vi.fn()}
          showManageLink={false}
          disabled
          describedBy="recipe-note"
        />
      </>,
    )
    const trigger = screen.getByRole('button', { name: /recipes/i })

    // Then the trigger is off and points at the note
    expect(trigger).toBeDisabled()
    expect(trigger).toHaveAttribute('aria-describedby', 'recipe-note')

    // When the user presses it, then no menu opens
    await userEvent.setup().click(trigger)
    expect(
      screen.queryByRole('menuitemcheckbox', { name: /pasta/i }),
    ).not.toBeInTheDocument()
  })

  it('user can open the recipe filter when it is not disabled', async () => {
    // Given the dropdown with no disabled prop
    render(
      <RecipeFilterDropdown
        recipes={recipes}
        selectedIds={[]}
        onToggle={vi.fn()}
        onClear={vi.fn()}
        showManageLink={false}
      />,
    )
    const trigger = screen.getByRole('button', { name: /recipes/i })
    expect(trigger).toBeEnabled()

    // When the user presses it, then the menu lists the recipe
    await userEvent.setup().click(trigger)
    expect(
      await screen.findByRole('menuitemcheckbox', { name: /pasta/i }),
    ).toBeInTheDocument()
  })
})
