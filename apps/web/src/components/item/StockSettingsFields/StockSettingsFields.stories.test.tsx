import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './StockSettingsFields.stories'

const {
  Editable,
  ReadOnly,
  NotConsumable,
  ConsumeAmountError,
  ConsumableBlocked,
} = composeStories(stories)

describe('StockSettingsFields stories smoke tests', () => {
  it('Editable shows the three fields with their values', () => {
    render(<Editable />)
    expect(screen.getByRole('switch', { name: 'Consumable' })).toBeChecked()
    expect(screen.getByLabelText('Package Unit')).toHaveValue('bottle')
    expect(screen.getByLabelText('Amount per Consume (bottle)')).toHaveValue(1)
  })

  it('ReadOnly shows read-only fields', () => {
    render(<ReadOnly />)
    expect(screen.getByRole('switch', { name: 'Consumable' })).toBeDisabled()
    expect(screen.getByLabelText('Package Unit')).toHaveAttribute('readonly')
  })

  it('NotConsumable shows the switch off', () => {
    render(<NotConsumable />)
    expect(screen.getByRole('switch', { name: 'Consumable' })).not.toBeChecked()
  })

  it('ConsumeAmountError shows the error text', () => {
    render(<ConsumeAmountError />)
    expect(screen.getByText('Must be greater than 0.')).toBeInTheDocument()
  })

  it('ConsumableBlocked shows the switch disabled with its note', () => {
    render(<ConsumableBlocked />)
    expect(screen.getByRole('switch', { name: 'Consumable' })).toBeDisabled()
    expect(
      screen.getByText(/To make it not consumable, use the item's Info tab/),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Amount per Consume (ml)')).toHaveValue(50)
  })
})
