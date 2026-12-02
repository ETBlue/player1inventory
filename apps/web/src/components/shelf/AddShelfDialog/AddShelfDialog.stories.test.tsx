import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './AddShelfDialog.stories'

const { FilterType, SelectionType, Pending } = composeStories(stories)

describe('AddShelfDialog stories smoke tests', () => {
  it('FilterType renders dialog title', () => {
    render(<FilterType />)
    expect(
      screen.getByRole('heading', { name: /create shelf/i }),
    ).toBeInTheDocument()
  })

  it('FilterType renders the Consumable dropdown', () => {
    render(<FilterType />)
    expect(
      screen.getByRole('button', { name: 'Consumable' }),
    ).toBeInTheDocument()
  })

  it('SelectionType renders dialog title', () => {
    render(<SelectionType />)
    expect(
      screen.getByRole('heading', { name: /create shelf/i }),
    ).toBeInTheDocument()
  })

  it('Pending renders disabled submit button', () => {
    render(<Pending />)
    expect(screen.getByRole('button', { name: /create shelf/i })).toBeDisabled()
  })
})
