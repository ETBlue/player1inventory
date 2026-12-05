import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './TrackingUnitFilterDropdown.stories'

const { All, Packages, OneUnit } = composeStories(stories)

describe('TrackingUnitFilterDropdown stories smoke tests', () => {
  it('All renders the Unit button', () => {
    render(<All />)
    expect(screen.getByRole('button', { name: 'Unit' })).toBeInTheDocument()
  })

  it('Packages renders the active choice', () => {
    render(<Packages />)
    expect(
      screen.getByRole('button', { name: 'Unit: Packages' }),
    ).toBeInTheDocument()
  })

  it('OneUnit renders the chosen unit', () => {
    render(<OneUnit />)
    expect(screen.getByRole('button', { name: 'Unit: g' })).toBeInTheDocument()
  })
})
