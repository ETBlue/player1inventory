import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import * as stories from './StockSettingsFields.stories'

const {
  Editable,
  ReadOnly,
  NotConsumable,
  ConsumeAmountError,
  MeasuredStep,
  ConsumableBlocked,
  WithWasLines,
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

  it('ConsumeAmountError shows the translated error text', () => {
    render(<ConsumeAmountError />)
    expect(
      screen.getByText(i18n.t('validation.positiveNumber')),
    ).toBeInTheDocument()
    expect(screen.getByText('Must be greater than 0.')).toBeInTheDocument()
  })

  it('Editable steps the consume amount by a tenth', async () => {
    const user = userEvent.setup()
    render(<Editable />)
    await user.click(
      screen.getByRole('button', { name: 'Increase consume amount' }),
    )
    expect(screen.getByLabelText('Amount per Consume (bottle)')).toHaveValue(
      1.1,
    )
  })

  it('MeasuredStep steps the consume amount by 50 g', async () => {
    const user = userEvent.setup()
    render(<MeasuredStep />)
    await user.click(
      screen.getByRole('button', { name: 'Increase consume amount' }),
    )
    expect(screen.getByLabelText('Amount per Consume (g)')).toHaveValue(150)
  })

  it('ConsumableBlocked shows the switch disabled with its note', () => {
    render(<ConsumableBlocked />)
    expect(screen.getByRole('switch', { name: 'Consumable' })).toBeDisabled()
    expect(
      screen.getByText(/To make it not consumable, use the item's Info tab/),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Amount per Consume (ml)')).toHaveValue(50)
  })

  it('WithWasLines shows both "Was" lines, each naming its field', () => {
    render(<WithWasLines />)
    expect(screen.getByText('Was: can · 罐')).toBeInTheDocument()
    expect(screen.getByLabelText('Package Unit')).toHaveAccessibleDescription(
      /Was: can · 罐/,
    )
    expect(
      screen.getByLabelText('Amount per Consume (mL)'),
    ).toHaveAccessibleDescription('Was: 1 pack')
  })
})
