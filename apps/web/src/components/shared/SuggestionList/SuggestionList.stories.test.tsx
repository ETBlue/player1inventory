import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './SuggestionList.stories'

const { Open, SecondRowHighlighted } = composeStories(stories)

describe('SuggestionList stories smoke tests', () => {
  it('Open lists three rows, none highlighted', () => {
    render(<Open />)
    const list = screen.getByRole('listbox', { name: 'Suggested units' })
    expect(list).toBeInTheDocument()
    const options = screen.getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual([
      'bottle · 瓶',
      'box · 盒',
      'bag · 袋',
    ])
    expect(
      options.filter((o) => o.getAttribute('aria-selected') === 'true'),
    ).toHaveLength(0)
  })

  it('SecondRowHighlighted marks "box · 盒"', () => {
    render(<SecondRowHighlighted />)
    expect(screen.getByRole('option', { name: 'box · 盒' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })
})
