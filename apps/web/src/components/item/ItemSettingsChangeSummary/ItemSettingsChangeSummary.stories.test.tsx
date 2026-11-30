import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ItemSettingsChangeSummary.stories'

const { NonConsumableWithRecipes, RecipeAmounts, UnitSwitch } =
  composeStories(stories)

// The text of each cell of the table row that holds `name`.
function rowCells(name: string): string[] {
  const row = screen.getByRole('cell', { name }).closest('tr')
  if (!row) throw new Error(`no table row holds the cell "${name}"`)
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent ?? '')
}

describe('ItemSettingsChangeSummary stories smoke tests', () => {
  it('NonConsumableWithRecipes shows the recipe line, the opened packs line and each location row', () => {
    render(<NonConsumableWithRecipes />)
    expect(
      screen.getByText(
        'It will be removed from 2 recipes, because only consumable items can be in a recipe.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/In every location, opened packs are removed/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Location' }),
    ).toBeInTheDocument()
    // Before → after, in that order: unpacked, target, refill.
    expect(rowCells('home')).toEqual(['home', '0.5 → 0', '2.5 → 3', '1.2 → 2'])
    expect(screen.getByRole('cell', { name: 'office' })).toBeInTheDocument()
  })

  it('RecipeAmounts shows the consume amount line and each recipe row', () => {
    render(<RecipeAmounts />)
    expect(
      screen.getByText(
        'Amount per consume changed from 1 to 0.5. The following recipes will be adjusted:',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Recipe' }),
    ).toBeInTheDocument()
    // Current amount first, then the new one.
    expect(rowCells('omelette')).toEqual(['omelette', '1.3', '1.5'])
  })

  it('UnitSwitch shows the new unit and each location row', () => {
    render(<UnitSwitch />)
    expect(screen.getByText(/^Now tracking in g\./)).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Location' }),
    ).toBeInTheDocument()
    expect(rowCells('home')).toEqual([
      'home',
      '0.5 → 250',
      '2 → 1000',
      '1 → 500',
    ])
  })
})
