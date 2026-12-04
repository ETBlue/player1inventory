import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ActiveHereSwitch.stories'

const { On, Off, WithHint, Disabled } = composeStories(stories)

const HINT =
  'Off: the item shows as inactive at this location. Its target and refill stay.'

describe('ActiveHereSwitch stories smoke tests', () => {
  it('On renders a checked switch named Active here, with no hint', () => {
    render(<On />)
    const control = screen.getByRole('switch', { name: 'Active here' })
    expect(control).toBeChecked()
    expect(control).not.toHaveAccessibleDescription()
  })

  it('Off renders an unchecked switch', () => {
    render(<Off />)
    expect(
      screen.getByRole('switch', { name: 'Active here' }),
    ).not.toBeChecked()
  })

  it('WithHint names the hint as the switch description', () => {
    render(<WithHint />)
    expect(
      screen.getByRole('switch', { name: 'Active here' }),
    ).toHaveAccessibleDescription(HINT)
  })

  it('Disabled renders a disabled switch', () => {
    render(<Disabled />)
    expect(screen.getByRole('switch', { name: 'Active here' })).toBeDisabled()
  })
})
