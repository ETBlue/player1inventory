import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './DescriptionField.stories'

const { Empty, WithText, NearTheLimit, TooLong, ReadOnly } =
  composeStories(stories)

describe('DescriptionField stories smoke tests', () => {
  it('Empty has the label "Description" and a zero count', () => {
    render(<Empty />)
    expect(screen.getByLabelText('Description')).toHaveValue('')
    expect(screen.getByText('0 / 1000')).toBeInTheDocument()
  })

  it('WithText shows the text', () => {
    render(<WithText />)
    expect(screen.getByLabelText('Description')).toHaveValue(
      'Open 8:00 to 22:00. Bring the member card.\nParking is behind the shop.',
    )
  })

  it('NearTheLimit makes the counter a live region', () => {
    render(<NearTheLimit />)
    expect(screen.getByText('950 / 1000')).toHaveAttribute(
      'aria-live',
      'polite',
    )
  })

  it('TooLong shows the error', () => {
    render(<TooLong />)
    expect(
      screen.getByText('At most 1000 characters. Please shorten it to save.'),
    ).toBeInTheDocument()
  })

  it('ReadOnly says who can change it', () => {
    render(<ReadOnly />)
    expect(screen.getByLabelText('Description')).toHaveAttribute('readonly')
    expect(
      screen.getByText(
        'Only the people who can change the name can change this.',
      ),
    ).toBeInTheDocument()
  })
})
