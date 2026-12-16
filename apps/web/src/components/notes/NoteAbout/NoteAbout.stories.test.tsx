import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NoteAbout.stories'

const { VendorWithLinks, LongDescription, NotFolded, Empty } =
  composeStories(stories)

describe('NoteAbout stories smoke tests', () => {
  it('VendorWithLinks shows the description and the links', () => {
    render(<VendorWithLinks />)
    expect(
      screen.getByRole('heading', { name: 'About Costco' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Bring the membership card/)).toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(3)
  })

  it('LongDescription shows the text, folded, under a capitalized shelf name', () => {
    render(<LongDescription />)
    expect(
      screen
        .getByRole('heading', { name: 'About Top shelf' })
        .querySelector('.capitalize'),
    ).not.toBeNull()
    expect(screen.getByText(/The shelf above the sink/)).toHaveClass(
      'line-clamp-3',
    )
  })

  it('NotFolded shows the whole text with no Show more', () => {
    render(<NotFolded />)
    expect(screen.getByText(/The Neihu branch/)).not.toHaveClass('line-clamp-3')
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('Empty renders no about block', () => {
    const { container } = render(<Empty />)
    expect(container.querySelector('[data-note-about]')).toBeNull()
  })
})
