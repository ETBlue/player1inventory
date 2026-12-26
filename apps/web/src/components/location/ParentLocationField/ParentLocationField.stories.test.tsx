import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './ParentLocationField.stories'

const { Default, TooDeep, NotOrganizerOfCar, ReadOnly, DefaultLocation } =
  composeStories(stories)

const field = () => screen.getByRole('combobox', { name: 'Parent location' })
const option = (name: RegExp) => screen.getByRole('option', { name })

describe('ParentLocationField stories', () => {
  it('user sees the parent in the field, then None first and the tree', async () => {
    render(<Default />)
    expect(field()).toHaveTextContent('House')
    await userEvent.click(field())
    const names = screen.getAllByRole('option').map((o) => o.textContent ?? '')
    expect(names[0]).toBe('None (top location)')
    expect(names[1]).toBe('House')
    expect(names.some((n) => n.startsWith('Kitchen'))).toBe(true)
  })

  it('user sees Go bag and Power turned off, with why', async () => {
    render(<Default />)
    await userEvent.click(field())
    for (const name of [/^Go bag/, /^Power/]) {
      expect(option(name)).toHaveAttribute('aria-disabled', 'true')
      expect(option(name)).toHaveTextContent(
        'Go bag cannot go inside itself or its sub-locations',
      )
    }
  })

  it('user can pick a new parent, and None', async () => {
    const onChange = vi.fn()
    render(<Default onChange={onChange} />)
    await userEvent.click(field())
    await userEvent.click(option(/^Kitchen/))
    expect(onChange).toHaveBeenLastCalledWith('kitchen')
    expect(field()).toHaveTextContent('Kitchen')
    await userEvent.click(field())
    await userEvent.click(option(/^None/))
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('user sees a too-deep choice turned off with the reason, not hidden', async () => {
    render(<TooDeep />)
    await userEvent.click(field())
    expect(option(/^Kitchen/)).toHaveAttribute('aria-disabled', 'true')
    expect(option(/^Kitchen/)).toHaveTextContent(
      'Too deep. Levels inside a location: 2',
    )
    expect(option(/^Car/)).not.toHaveAttribute('aria-disabled')
  })

  it('user sees a tree they do not organize turned off with the reason', async () => {
    render(<NotOrganizerOfCar />)
    await userEvent.click(field())
    expect(option(/^Trunk box/)).toHaveAttribute('aria-disabled', 'true')
    expect(option(/^Trunk box/)).toHaveTextContent(
      'Only an organizer of Car can move a location into it',
    )
    expect(option(/^Office/)).not.toHaveAttribute('aria-disabled')
  })

  it('user who may not move the location sees the field, off', () => {
    render(<ReadOnly />)
    expect(field()).toBeDisabled()
    expect(field()).toHaveTextContent('House')
  })

  it('user sees why the default location stays at the top', () => {
    render(<DefaultLocation />)
    expect(field()).toBeDisabled()
    expect(field()).toHaveTextContent('None (top location)')
    expect(field()).toHaveAccessibleDescription(
      'My Home always stays a top location.',
    )
  })
})
