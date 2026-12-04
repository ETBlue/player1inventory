import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './SelectModeButton.stories'

const { Off, On } = composeStories(stories)

describe('SelectModeButton stories smoke tests', () => {
  it('Off renders a Select button that is not pressed', () => {
    render(<Off />)
    expect(screen.getByRole('button', { name: 'Select' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('On renders a pressed Select button', () => {
    render(<On />)
    expect(screen.getByRole('button', { name: 'Select' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})
