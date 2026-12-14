import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './CartDescriptionEditor.stories'

const { Empty, WithTextAndMapLink, TooLong, LinkWithNoAddress, BrokenLink } =
  composeStories(stories)

const save = () => screen.getByRole('button', { name: /^Save/ })

describe('CartDescriptionEditor stories smoke tests', () => {
  it('Empty is a form named by the vendor and the location', () => {
    render(<Empty />)
    expect(
      screen.getByRole('form', { name: 'Description of Costco at My Home' }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Description')).toHaveValue('')
    expect(save()).toBeEnabled()
  })

  it('WithTextAndMapLink starts from the stored values', () => {
    render(<WithTextAndMapLink />)
    expect(screen.getByLabelText('Description')).toHaveValue(
      'The Neihu branch. Park on level 2.',
    )
    expect(screen.getByLabelText('Custom title of link 1')).toHaveValue('Map')
  })

  it('LinkWithNoAddress says so and turns Save off', () => {
    render(<LinkWithNoAddress />)
    expect(
      screen.getByText(/^Link 1 has a title but no address/),
    ).toBeInTheDocument()
    expect(save()).toBeDisabled()
  })

  it('TooLong and BrokenLink turn Save off', () => {
    const { unmount } = render(<TooLong />)
    expect(save()).toBeDisabled()
    unmount()
    render(<BrokenLink />)
    expect(save()).toBeDisabled()
  })
})
