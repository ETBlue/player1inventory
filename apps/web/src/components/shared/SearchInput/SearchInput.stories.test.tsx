import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './SearchInput.stories'

const { Empty, WithText } = composeStories(stories)

describe('SearchInput stories smoke tests', () => {
  it('Empty shows the named field and no × button', () => {
    render(<Empty />)
    expect(
      screen.getByRole('textbox', { name: 'Search items...' }),
    ).toHaveValue('')
    expect(
      screen.queryByRole('button', { name: 'Clear search' }),
    ).not.toBeInTheDocument()
  })

  it('WithText shows the text and the × button', () => {
    render(<WithText />)
    expect(
      screen.getByRole('textbox', { name: 'Search items...' }),
    ).toHaveValue('milk')
    expect(
      screen.getByRole('button', { name: 'Clear search' }),
    ).toBeInTheDocument()
  })
})
