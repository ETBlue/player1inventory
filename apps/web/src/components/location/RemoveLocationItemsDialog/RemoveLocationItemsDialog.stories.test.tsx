import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { sortRemoveRows } from './RemoveLocationItemsDialog'
import * as stories from './RemoveLocationItemsDialog.stories'

const { WithStockAndCarts, OneItemNoStock, Saving } = composeStories(stories)

describe('RemoveLocationItemsDialog stories', () => {
  it('user sees each item with its amount and "in a cart", naming the location', () => {
    render(<WithStockAndCarts />)
    const dialog = screen.getByRole('alertdialog')
    expect(
      within(dialog).getByText('Remove 4 items from Beach House?'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('2 bags on hand')).toBeInTheDocument()
    expect(within(dialog).getAllByText('in a cart')).toHaveLength(2)
  })

  it('user can confirm, and the dialog asks the caller to save', async () => {
    const onConfirm = WithStockAndCarts.args.onConfirm
    render(<WithStockAndCarts />)
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove and save' }),
    )
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('a single item with no stock still asks', () => {
    render(<OneItemNoStock />)
    expect(screen.getByText('green tea')).toBeInTheDocument()
    expect(
      screen.getByText('Remove 1 item from Beach House?'),
    ).toBeInTheDocument()
  })

  it('both buttons are off while the save runs', () => {
    render(<Saving />)
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Remove and save' }),
    ).toBeDisabled()
  })
})

describe('sortRemoveRows', () => {
  it('puts items with stock first, then items in a cart', () => {
    const sorted = sortRemoveRows([
      { id: 'a', label: 'a', onHand: null, inCart: false },
      { id: 'b', label: 'b', onHand: null, inCart: true },
      { id: 'c', label: 'c', onHand: '1', inCart: false },
    ])
    expect(sorted.map((r) => r.id)).toEqual(['c', 'b', 'a'])
  })
})
