import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './PlaceChoiceList.stories'

const { Cooking, OnePlace, Disabled, Empty } = composeStories(stories)

describe('PlaceChoiceList stories', () => {
  it('user sees every place of an item ticked, in expiry order', () => {
    render(<Cooking />)
    expect(screen.getByText('Take from')).toBeInTheDocument()
    const water = screen.getByRole('group', { name: 'water' })
    const boxes = within(water).getAllByRole('checkbox')
    expect(boxes.map((box) => box.getAttribute('aria-checked'))).toEqual([
      'true',
      'true',
      'true',
    ])
    expect(within(water).getByRole('checkbox', { name: 'Go bag' })).toBe(
      boxes[0],
    )
    expect(
      within(water).getByRole('checkbox', { name: 'Go bag › Power' }),
    ).toHaveAccessibleDescription('1 left · no date')
  })

  it('user can untick a place, the location itself too', async () => {
    const onChange = vi.fn()
    render(<Cooking onChange={onChange} />)
    const water = screen.getByRole('group', { name: 'water' })
    await userEvent.click(
      within(water).getByRole('checkbox', { name: 'House' }),
    )
    expect(onChange).toHaveBeenCalledWith('water', ['bag', 'power'])
    expect(
      within(water).getByRole('checkbox', { name: 'House' }),
    ).not.toBeChecked()
  })

  it('user cannot untick the last ticked place', async () => {
    render(<OnePlace />)
    expect(screen.getByRole('checkbox', { name: 'House' })).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Go bag' }))
    expect(screen.getByRole('checkbox', { name: 'House' })).toBeEnabled()
  })

  it('user cannot change a choice while the write runs', () => {
    render(<Disabled />)
    for (const box of screen.getAllByRole('checkbox')) {
      expect(box).toBeDisabled()
    }
  })

  it('shows nothing when no item has a choice', () => {
    render(<Empty />)
    expect(screen.queryByText('Take from')).not.toBeInTheDocument()
  })
})
