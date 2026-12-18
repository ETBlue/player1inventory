import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ItemNutrientRow.stories'

const { FromTemplate, NoAmount } = composeStories(stories)

describe('ItemNutrientRow stories', () => {
  it('user sees the level, the amount and the folded source, and nothing to edit', () => {
    render(<FromTemplate />)
    expect(
      screen.getByText('Dietary Fibre', { exact: false }),
    ).toBeInTheDocument()
    expect(screen.getByText('Contains')).toBeInTheDocument()
    expect(screen.getByText('3.6 g per 100 g')).toBeInTheDocument()
    // The only button opens the source list
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      '1 source',
    ])
  })

  it('user sees "No source" on a row with no source', () => {
    render(<NoAmount />)
    expect(screen.getByText('High in')).toBeInTheDocument()
    expect(screen.getByText('No source')).toBeInTheDocument()
  })
})
