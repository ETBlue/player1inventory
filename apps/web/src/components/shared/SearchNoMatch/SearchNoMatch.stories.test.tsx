import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './SearchNoMatch.stories'

const { Default, WithPageLine, FullWidthQuery } = composeStories(stories)

describe('SearchNoMatch stories smoke tests', () => {
  it('Default names the query, with the general hint and Clear the search', () => {
    render(<Default />)
    expect(screen.getByText('Nothing matches “pizza”')).toBeInTheDocument()
    expect(
      screen.getByText('Check the spelling, or clear the search.'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Clear the search' }),
    ).toBeInTheDocument()
  })

  it('WithPageLine shows the page line instead of the general hint', () => {
    render(<WithPageLine />)
    expect(
      screen.getByText(
        'No item matching your search is assigned to this vendor',
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Check the spelling, or clear the search.'),
    ).not.toBeInTheDocument()
  })

  it('FullWidthQuery names the query as typed', () => {
    render(<FullWidthQuery />)
    expect(screen.getByText('Nothing matches “ｐｉｚｚａ”')).toBeInTheDocument()
  })
})
