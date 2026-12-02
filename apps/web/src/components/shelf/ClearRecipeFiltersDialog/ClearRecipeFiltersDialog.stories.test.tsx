import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ClearRecipeFiltersDialog.stories'

const { OneRecipe, SeveralRecipes } = composeStories(stories)

describe('ClearRecipeFiltersDialog stories smoke tests', () => {
  it('OneRecipe renders the question with the one-recipe text', () => {
    render(<OneRecipe />)
    expect(
      screen.getByRole('alertdialog', { name: 'Remove the recipe filters?' }),
    ).toHaveTextContent('This shelf filters by 1 recipe.')
    expect(
      screen.getByRole('button', { name: 'Remove and continue' }),
    ).toBeInTheDocument()
  })

  it('SeveralRecipes renders the plural text', () => {
    render(<SeveralRecipes />)
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'This shelf filters by 3 recipes.',
    )
  })
})
