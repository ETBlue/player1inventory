import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './PlaceChoiceList.stories'

const { Checkout, Cooking, Disabled, Empty } = composeStories(stories)

describe('PlaceChoiceList stories', () => {
  it('user sees one place choice per item, named by the item', () => {
    render(<Checkout />)
    expect(screen.getByText('Put the new stock in')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'water' })).toHaveTextContent(
      'House',
    )
    expect(
      screen.getByRole('combobox', { name: 'AA batteries' }),
    ).toHaveTextContent('Go bag')
  })

  it('user can pick another place for an item', async () => {
    const onChange = vi.fn()
    render(<Checkout onChange={onChange} />)
    await userEvent.click(screen.getByRole('combobox', { name: 'water' }))
    await userEvent.click(screen.getByRole('option', { name: 'Go bag' }))
    expect(onChange).toHaveBeenCalledWith('water', 'bag')
    expect(screen.getByRole('combobox', { name: 'water' })).toHaveTextContent(
      'Go bag',
    )
  })

  it('user sees the default order of a cook', () => {
    render(<Cooking />)
    expect(screen.getByRole('combobox', { name: 'water' })).toHaveTextContent(
      'House first, then the earliest date',
    )
  })

  it('user cannot change a choice while the write runs', () => {
    render(<Disabled />)
    expect(screen.getByRole('combobox', { name: 'water' })).toBeDisabled()
  })

  it('shows nothing when no item has a choice', () => {
    render(<Empty />)
    expect(screen.queryByText('Put the new stock in')).not.toBeInTheDocument()
  })
})
