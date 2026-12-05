import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ListHeaderRows.stories'

const { TwoRows, SelectBarReplacesRow1, Row2Only, Sticky } =
  composeStories(stories)

describe('ListHeaderRows stories smoke tests', () => {
  it('TwoRows shows Add in row 1 and Select in row 2', () => {
    render(<TwoRows />)
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument()
  })

  it('SelectBarReplacesRow1 shows the bar and no Add', () => {
    render(<SelectBarReplacesRow1 />)
    expect(
      screen.getByRole('region', { name: 'Selected items' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Add' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('checkbox', { name: 'Select all shown' }),
    ).toHaveAttribute('aria-checked', 'mixed')
  })

  it('Row2Only shows the list controls', () => {
    render(<Row2Only />)
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument()
  })

  it('Sticky keeps the rows on top of the list', () => {
    render(<Sticky />)
    const filters = screen.getByRole('button', { name: 'Filters' })
    expect(filters.closest('.sticky')).not.toBeNull()
  })
})
