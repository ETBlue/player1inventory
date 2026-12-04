import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './TagTypeSection.stories'

const { Default, WithSelection, WithPlannedRows, NewTagType, ReadOnly } =
  composeStories(stories)

describe('TagTypeSection stories smoke tests', () => {
  it('Default shows the heading, the badges and New Tag', () => {
    render(<Default />)
    expect(
      screen.getByRole('heading', { level: 2, name: 'Diet' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vegan' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('button', { name: /new tag/i })).toBeInTheDocument()
  })

  it('WithSelection shows Vegan selected', () => {
    render(<WithSelection />)
    expect(screen.getByRole('button', { name: 'Vegan' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('WithPlannedRows shows the new badge after its parent', () => {
    render(<WithPlannedRows />)
    const names = screen.getAllByRole('button').map((b) => b.textContent)
    expect(names).toEqual(['Plant based', 'Vegan', 'Lacto new', 'Meat'])
    expect(screen.getByRole('button', { name: 'Lacto new' })).toHaveAttribute(
      'aria-describedby',
      'new-rows-note',
    )
  })

  it('NewTagType shows the mark on the heading', () => {
    render(<NewTagType />)
    expect(
      screen.getByRole('heading', { level: 3, name: 'Storage new' }),
    ).toBeInTheDocument()
  })

  it('ReadOnly shows aria-disabled badges and no New Tag', () => {
    render(<ReadOnly />)
    expect(screen.getByRole('button', { name: 'Meat' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(
      screen.queryByRole('button', { name: /new tag/i }),
    ).not.toBeInTheDocument()
  })
})
