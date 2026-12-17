import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './ItemNutrientsSection.stories'

const { Folded, WithAnOldDeclinedRow, NoNutrients } = composeStories(stories)

describe('ItemNutrientsSection stories', () => {
  it('user sees the section folded, and opens it to see the nutrients and the derived effects', async () => {
    render(<Folded />)
    const toggle = screen.getByRole('button', { name: 'Nutrients (2)' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('3.6 g per 100 g')).not.toBeVisible()

    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('3.6 g per 100 g')).toBeVisible()
    expect(screen.getByText('7.54 g per 100 g')).toBeVisible()
    expect(screen.getByText('Blood Lipids', { exact: false })).toBeVisible()
    // Read only: no Remove, no level buttons, no Accept
    expect(
      screen.queryByRole('button', { name: /remove|accept|decline/i }),
    ).toBeNull()
  })

  it('user does not see a row declined before the change', async () => {
    render(<WithAnOldDeclinedRow />)
    await userEvent.click(screen.getByRole('button', { name: 'Nutrients (1)' }))
    expect(screen.queryByText('7.54 g per 100 g')).toBeNull()
  })

  it('user sees no section for an item with no nutrient', () => {
    render(<NoNutrients />)
    expect(screen.queryByRole('button', { name: /nutrients/i })).toBeNull()
  })
})
