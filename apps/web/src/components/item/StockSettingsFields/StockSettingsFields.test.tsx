import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  StockSettingsFields,
  type StockSettingsFieldsProps,
} from './StockSettingsFields'

const IDS = {
  consumable: 'consumable',
  packageUnit: 'packageUnit',
  consumeAmount: 'consumeAmount',
}

function renderFields(overrides: Partial<StockSettingsFieldsProps> = {}) {
  const props: StockSettingsFieldsProps = {
    ids: IDS,
    consumable: true,
    onConsumableChange: vi.fn(),
    packageUnit: 'bottle',
    onPackageUnitChange: vi.fn(),
    consumeAmountInputProps: {
      value: '1',
      onChange: vi.fn(),
      onBlur: vi.fn(),
    },
    consumeAmountUnit: 'bottle',
    consumeAmountError: undefined,
    readOnly: false,
    ...overrides,
  }
  render(<StockSettingsFields {...props} />)
  return props
}

describe('StockSettingsFields', () => {
  it('user sees the three fields named by their labels', () => {
    // Given the fields with the ids the Info tab uses
    renderFields()

    // Then each field is found by its label, and keeps its id
    const consumable = screen.getByRole('switch', { name: 'Consumable' })
    expect(consumable).toHaveAttribute('id', 'consumable')
    expect(consumable).toBeChecked()
    const packageUnit = screen.getByLabelText('Package Unit')
    expect(packageUnit).toHaveAttribute('id', 'packageUnit')
    expect(packageUnit).toHaveValue('bottle')
    const consumeAmount = screen.getByLabelText(/amount per consume/i)
    expect(consumeAmount).toHaveAttribute('id', 'consumeAmount')
    expect(consumeAmount).toHaveValue(1)
  })

  it('user hears the Consumable hint through aria-describedby', () => {
    // Given the fields
    renderFields()

    // Then the switch is described by the hint text
    expect(
      screen.getByRole('switch', { name: 'Consumable' }),
    ).toHaveAccessibleDescription(/^Used up over time, like tissue paper\./)
  })

  it('user sees the consume amount error and the unit after its label', () => {
    // Given a consume amount of 0 with its error, tracked in grams
    renderFields({
      consumeAmountInputProps: {
        value: '0',
        onChange: vi.fn(),
        onBlur: vi.fn(),
      },
      consumeAmountUnit: 'g',
      consumeAmountError: 'Must be greater than 0.',
    })

    // Then the error shows, and the label carries the unit
    expect(screen.getByText('Must be greater than 0.')).toBeInTheDocument()
    expect(screen.getByLabelText('Amount per Consume (g)')).toBeInTheDocument()
  })

  it('user can change each field, and each change reaches the caller', async () => {
    // Given the fields
    const user = userEvent.setup()
    const props = renderFields()

    // When the user turns Consumable off, types a package unit and an amount
    await user.click(screen.getByRole('switch', { name: 'Consumable' }))
    fireEvent.change(screen.getByLabelText('Package Unit'), {
      target: { value: 'can' },
    })
    fireEvent.change(screen.getByLabelText(/amount per consume/i), {
      target: { value: '2' },
    })

    // Then each callback hears it
    expect(props.onConsumableChange).toHaveBeenCalledWith(false)
    expect(props.onPackageUnitChange).toHaveBeenCalledWith('can')
    expect(props.consumeAmountInputProps.onChange).toHaveBeenCalled()
  })

  it('user cannot change any field when read only', () => {
    // Given the fields in read-only mode
    renderFields({ readOnly: true })

    // Then the switch is disabled and both text fields are read only (not
    // disabled, so the text can still be selected)
    expect(screen.getByRole('switch', { name: 'Consumable' })).toBeDisabled()
    const packageUnit = screen.getByLabelText('Package Unit')
    expect(packageUnit).toHaveAttribute('readonly')
    expect(packageUnit).not.toBeDisabled()
    const consumeAmount = screen.getByLabelText(/amount per consume/i)
    expect(consumeAmount).toHaveAttribute('readonly')
    expect(consumeAmount).not.toBeDisabled()
  })

  it('user sees the switch off and its note when the caller blocks it', () => {
    // Given an editable form where the caller blocks the Consumable switch
    renderFields({
      consumableDisabled: true,
      consumableNote: 'Use the Info tab to change this.',
    })

    // Then the switch is disabled, the note shows, and the switch is
    // described by both the hint and the note
    const consumable = screen.getByRole('switch', { name: 'Consumable' })
    expect(consumable).toBeDisabled()
    expect(
      screen.getByText('Use the Info tab to change this.'),
    ).toBeInTheDocument()
    expect(consumable).toHaveAccessibleDescription(
      /^Used up over time.*expiration are hidden\. Use the Info tab to change this\.$/,
    )
    // And the other two fields stay editable
    expect(screen.getByLabelText('Package Unit')).not.toHaveAttribute(
      'readonly',
    )
  })

  it('shows no note when the switch is not blocked', () => {
    renderFields({ consumableNote: 'Use the Info tab to change this.' })
    expect(
      screen.queryByText('Use the Info tab to change this.'),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Consumable' })).toBeEnabled()
  })
})
