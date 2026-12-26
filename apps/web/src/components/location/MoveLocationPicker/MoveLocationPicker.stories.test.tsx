import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './MoveLocationPicker.stories'

const { Default, TooDeep, NotOrganizerOfCar } = composeStories(stories)

const row = (name: RegExp | string) => screen.getByRole('button', { name })

describe('MoveLocationPicker stories', () => {
  it('user sees the top level first and the tree, without Go bag or Power', () => {
    render(<Default />)
    expect(
      screen.getByRole('dialog', { name: 'Move Go bag to…' }),
    ).toBeInTheDocument()
    const names = screen
      .getAllByRole('listitem')
      .map((item) => item.textContent ?? '')
    expect(names[0]).toBe('No parent (top level)')
    expect(names.some((n) => n.startsWith('Kitchen'))).toBe(true)
    expect(names.some((n) => n.startsWith('Power'))).toBe(false)
    expect(names.some((n) => n.startsWith('Go bag'))).toBe(false)
  })

  it('user sees the current place turned off, with why', () => {
    render(<Default />)
    const house = row(/^House/)
    expect(house).toBeDisabled()
    expect(house).toHaveAccessibleDescription('Go bag is in it now')
  })

  it('user can pick a target', async () => {
    const onPick = vi.fn()
    render(<Default onPick={onPick} />)
    await userEvent.click(row(/^Kitchen/))
    expect(onPick).toHaveBeenCalledWith('kitchen')
    await userEvent.click(row(/^No parent/))
    expect(onPick).toHaveBeenCalledWith(null)
  })

  it('user sees a too-deep target turned off with the reason, not hidden', () => {
    render(<TooDeep />)
    const kitchen = row(/^Kitchen/)
    expect(kitchen).toBeDisabled()
    expect(kitchen).toHaveAccessibleDescription(
      'Too deep. Levels inside a location: 2',
    )
    expect(row(/^Car/)).toBeEnabled()
  })

  it('user sees a tree they do not organize turned off with the reason', () => {
    render(<NotOrganizerOfCar />)
    expect(row(/^Trunk box/)).toBeDisabled()
    expect(row(/^Trunk box/)).toHaveAccessibleDescription(
      'Only an organizer of Car can move a location into it',
    )
    expect(row(/^Office/)).toBeEnabled()
  })
})
