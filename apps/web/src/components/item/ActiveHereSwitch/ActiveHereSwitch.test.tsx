import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ActiveHereSwitch } from './ActiveHereSwitch'

const HINT =
  'Off: the item shows as inactive at this location. Its target and refill stay.'

describe('ActiveHereSwitch', () => {
  it('user sees "Mixed" after the label, and hears it as the switch description', () => {
    // Given the picked items differ (bulk edit, design B9)
    render(
      <ActiveHereSwitch
        id="isActive"
        checked={false}
        onCheckedChange={vi.fn()}
        mixed
      />,
    )

    // Then "Mixed" is visible text, linked to the switch
    expect(screen.getByText('Mixed')).toBeInTheDocument()
    const control = screen.getByRole('switch', {
      name: 'Active at this location',
    })
    expect(control).toHaveAccessibleDescription('Mixed')
  })

  it('user hears the hint and Mixed together', () => {
    render(
      <ActiveHereSwitch
        id="isActive"
        checked={false}
        onCheckedChange={vi.fn()}
        showHint
        mixed
      />,
    )
    expect(
      screen.getByRole('switch', { name: 'Active at this location' }),
    ).toHaveAccessibleDescription(`${HINT} Mixed`)
  })

  it('user sees no "Mixed" without the prop', () => {
    render(<ActiveHereSwitch id="isActive" checked onCheckedChange={vi.fn()} />)
    expect(screen.queryByText('Mixed')).not.toBeInTheDocument()
    expect(
      screen.getByRole('switch', { name: 'Active at this location' }),
    ).not.toHaveAccessibleDescription()
  })
})
