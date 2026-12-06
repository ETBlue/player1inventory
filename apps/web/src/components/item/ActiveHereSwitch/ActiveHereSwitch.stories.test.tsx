import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ActiveHereSwitch.stories'

const { On, Off, WithHint, Disabled, Mixed } = composeStories(stories)

const HINT =
  'Off: the item shows as inactive at this location. Its target and refill stay.'

describe('ActiveHereSwitch stories smoke tests', () => {
  it('On renders a checked switch named Active here, with no hint', () => {
    render(<On />)
    const control = screen.getByRole('switch', {
      name: 'Active at this location',
    })
    expect(control).toBeChecked()
    expect(control).not.toHaveAccessibleDescription()
  })

  it('Off renders an unchecked switch', () => {
    render(<Off />)
    expect(
      screen.getByRole('switch', { name: 'Active at this location' }),
    ).not.toBeChecked()
  })

  it('WithHint names the hint as the switch description', () => {
    render(<WithHint />)
    expect(
      screen.getByRole('switch', { name: 'Active at this location' }),
    ).toHaveAccessibleDescription(HINT)
  })

  it('Disabled renders a disabled switch', () => {
    render(<Disabled />)
    expect(
      screen.getByRole('switch', { name: 'Active at this location' }),
    ).toBeDisabled()
  })
})

describe('ActiveHereSwitch Mixed story', () => {
  it('Mixed shows "Mixed" as the switch description', () => {
    render(<Mixed />)
    expect(screen.getByText('Mixed')).toBeInTheDocument()
    expect(
      screen.getByRole('switch', { name: 'Active at this location' }),
    ).toHaveAccessibleDescription('Mixed')
  })
})
