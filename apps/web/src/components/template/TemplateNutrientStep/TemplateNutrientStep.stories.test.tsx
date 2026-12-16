import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplateNutrientStep.stories'

const { PickedAndYours, NoSuggestions } = composeStories(stories)

describe('TemplateNutrientStep stories', () => {
  it('user sees nothing accepted by default, and "Accept all suggested" accepts every row with a level', async () => {
    render(<PickedAndYours />)
    const user = userEvent.setup()
    // Given two groups, nothing pressed
    const picked = screen.getByRole('region', { name: 'Brown Rice' })
    expect(
      screen.getByRole('heading', {
        name: 'Nutrient suggestions for your items',
      }),
    ).toBeInTheDocument()
    for (const button of screen.getAllByRole('button', {
      name: /^accept (dietary fibre|protein)$/i,
    })) {
      expect(button).toHaveAttribute('aria-pressed', 'false')
    }

    // When the user declines protein, then accepts all
    await user.click(
      within(picked).getByRole('button', { name: /decline protein/i }),
    )
    await user.click(
      screen.getByRole('button', { name: 'Accept all suggested' }),
    )

    // Then fibre is accepted in both groups, and protein stays declined
    const fibre = screen.getAllByRole('button', {
      name: /accept dietary fibre/i,
    })
    expect(fibre.map((b) => b.getAttribute('aria-pressed'))).toEqual([
      'true',
      'true',
    ])
    expect(
      within(picked).getByRole('button', { name: /decline protein/i }),
    ).toHaveAttribute('aria-pressed', 'true')

    // And a second press takes a decision back
    await user.click(
      within(picked).getByRole('button', { name: /decline protein/i }),
    )
    expect(
      within(picked).getByRole('button', { name: /decline protein/i }),
    ).toHaveAttribute('aria-pressed', 'false')
  })

  it('user sees a line when there is no suggestion', () => {
    render(<NoSuggestions />)
    expect(
      screen.getByText(
        'No nutrient suggestions for the items you picked or already have.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Accept all suggested' }),
    ).toBeNull()
  })
})
