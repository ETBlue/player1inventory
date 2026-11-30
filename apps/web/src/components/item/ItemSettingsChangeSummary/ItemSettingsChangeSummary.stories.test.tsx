import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ItemSettingsChangeSummary.stories'

const { NonConsumableWithRecipes, RecipeAmounts, UnitSwitch } =
  composeStories(stories)

describe('ItemSettingsChangeSummary stories smoke tests', () => {
  it('NonConsumableWithRecipes shows the recipe line and the location table', () => {
    render(<NonConsumableWithRecipes />)
    expect(
      screen.getByText(
        'It will be removed from 2 recipes, because only consumable items can be in a recipe.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Location' }),
    ).toBeInTheDocument()
  })

  it('RecipeAmounts shows the consume amount line and the recipe table', () => {
    render(<RecipeAmounts />)
    expect(
      screen.getByText(
        'Amount per consume changed from 1 to 0.5. The following recipes will be adjusted:',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Recipe' }),
    ).toBeInTheDocument()
  })

  it('UnitSwitch shows the new unit and the location table', () => {
    render(<UnitSwitch />)
    expect(screen.getByText(/^Now tracking in g\./)).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Location' }),
    ).toBeInTheDocument()
  })
})
