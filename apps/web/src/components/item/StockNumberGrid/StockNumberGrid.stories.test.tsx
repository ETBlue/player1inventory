import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './StockNumberGrid.stories'

const { QuickEditRows, WithResetAndError } = composeStories(stories)

describe('StockNumberGrid stories smoke tests', () => {
  it('QuickEditRows shows the four steppers in one grid', () => {
    render(<QuickEditRows />)
    const grid = screen
      .getByRole('spinbutton', { name: 'Packed (bottle)' })
      .closest('.grid')
    expect(
      screen
        .getByRole('spinbutton', { name: 'Refill threshold' })
        .closest('.grid'),
    ).toBe(grid)
    expect(screen.getByRole('button', { name: 'Unpack' })).toBeInTheDocument()
  })

  it('WithResetAndError shows Reset and the error', () => {
    render(<WithResetAndError />)
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument()
    expect(screen.getByText(/must be less than or equal/)).toBeInTheDocument()
  })
})
