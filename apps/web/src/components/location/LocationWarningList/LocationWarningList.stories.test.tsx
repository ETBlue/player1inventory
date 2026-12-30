import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './LocationWarningList.stories'

const { WithSubLocation, EmptySection, Loading } = composeStories(stories)

describe('LocationWarningList stories', () => {
  it('user sees each warning with its items as links, and the bag named', () => {
    render(<WithSubLocation />)
    expect(
      screen.getByRole('heading', { name: 'Needs attention at House' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Not checked for a while (2)' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Water' })).toHaveAttribute(
      'href',
      '/items/water',
    )
    // An item in the Go bag names it; an item at House does not
    const crackers = screen.getByRole('link', { name: 'Crackers' })
    expect(crackers.closest('li')).toHaveTextContent('Crackers in Go bag')
    expect(
      screen.getByRole('link', { name: 'Water' }).closest('li'),
    ).toHaveTextContent(/^Water$/)
    const low = screen.getByRole('heading', { name: 'Low stock (1)' })
    expect(
      within(low.parentElement as HTMLElement).getAllByRole('listitem'),
    ).toHaveLength(1)
  })

  it('user sees an empty warning say so, naming the location', () => {
    render(<EmptySection />)
    expect(screen.getByText('Nothing at House.')).toBeInTheDocument()
  })

  it('user sees Loading while the items load', () => {
    render(<Loading />)
    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })
})
