import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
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
    packageUnitNames: { en: 'bottle', tw: '瓶' },
    onPackageUnitNamesChange: vi.fn(),
    consumeAmount: 1,
    consumeAmountStep: 0.1,
    onConsumeAmountStep: vi.fn(),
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

  it('user sees a fixed Consumable switch with the reason', () => {
    // Given the switch fixed off by the page, with a note that says why
    const props = renderFields({
      consumable: false,
      consumableDisabled: true,
      consumableNote: 'This shelf holds items that are not consumable.',
    })

    // Then the switch is off and cannot be changed
    const consumable = screen.getByRole('switch', { name: 'Consumable' })
    expect(consumable).not.toBeChecked()
    expect(consumable).toBeDisabled()
    fireEvent.click(consumable)
    expect(props.onConsumableChange).not.toHaveBeenCalled()
    // And the note shows, and the switch names it after the hint
    expect(
      screen.getByText('This shelf holds items that are not consumable.'),
    ).toBeInTheDocument()
    expect(consumable).toHaveAccessibleDescription(
      /This shelf holds items that are not consumable\.$/,
    )
    // And the other fields stay editable
    expect(screen.getByLabelText('Package Unit')).not.toHaveAttribute(
      'readonly',
    )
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

  it('user hears the consume amount error on the field itself', () => {
    // Given a consume amount of 0 with its translated error
    const error = i18n.t('validation.positiveNumber')
    renderFields({
      consumeAmount: 0,
      consumeAmountInputProps: {
        value: '0',
        onChange: vi.fn(),
        onBlur: vi.fn(),
      },
      consumeAmountError: error,
    })

    // Then the field is marked invalid, is described by the error, and has
    // the red border
    const input = screen.getByLabelText(/amount per consume/i)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Must be greater than 0.')
    expect(input).toHaveClass('border-importance-destructive-foreground')
  })

  it('shows no error wiring when the consume amount is valid', () => {
    renderFields()
    const input = screen.getByLabelText(/amount per consume/i)
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).not.toHaveAttribute('aria-describedby')
    expect(input).not.toHaveClass('border-importance-destructive-foreground')
  })

  it('user can change each field, and each change reaches the caller', async () => {
    // Given the fields, with a consume amount handler that records the text
    // it was handed
    const user = userEvent.setup()
    const typed: string[] = []
    const props = renderFields({
      consumeAmountInputProps: {
        value: '1',
        onChange: vi.fn((e: React.ChangeEvent<HTMLInputElement>) => {
          typed.push(e.target.value)
        }),
        onBlur: vi.fn(),
      },
    })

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
    // The package unit map: the EN name changes, the TW name stays
    expect(props.onPackageUnitNamesChange).toHaveBeenCalledWith({
      en: 'can',
      tw: '瓶',
    })
    expect(props.consumeAmountInputProps.onChange).toHaveBeenCalledTimes(1)
    expect(typed).toEqual(['2'])
  })

  it('user picks a suggested package unit and both languages are handed over', async () => {
    // Given "can" in the EN field (catalog names, plan task F.3). The props
    // do not change here, so the list is opened with ArrowDown, not typing.
    const user = userEvent.setup()
    const props = renderFields({ packageUnitNames: { en: 'can' } })

    // When the user opens the list and picks "can · 罐"
    await user.click(screen.getByRole('combobox', { name: 'Package Unit' }))
    await user.keyboard('{ArrowDown}')
    await user.click(screen.getByRole('option', { name: 'can · 罐' }))

    // Then the caller gets the whole map of the row
    expect(props.onPackageUnitNamesChange).toHaveBeenLastCalledWith({
      en: 'can',
      tw: '罐',
    })
  })

  it('a read-only package unit offers no suggestions', async () => {
    const user = userEvent.setup()
    renderFields({ readOnly: true, packageUnitNames: {} })
    await user.type(screen.getByLabelText('Package Unit'), 'can')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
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

  describe('the consume amount stepper', () => {
    const decrease = () =>
      screen.getByRole('button', { name: 'Decrease consume amount' })
    const increase = () =>
      screen.getByRole('button', { name: 'Increase consume amount' })

    it('user can step the consume amount by the step it is given', async () => {
      // Given a consume amount of 1 with a step of 0.1
      const user = userEvent.setup()
      const props = renderFields()

      // When the user presses + and then −
      await user.click(increase())
      await user.click(decrease())

      // Then the caller hears 1.1 and 0.9, with no float noise
      expect(props.onConsumeAmountStep).toHaveBeenNthCalledWith(1, 1.1)
      expect(props.onConsumeAmountStep).toHaveBeenNthCalledWith(2, 0.9)
    })

    it('user steps a big step with no float noise', async () => {
      // Given 0.7 with a step of 0.35 (a tenth of 3.5 per package)
      const user = userEvent.setup()
      const props = renderFields({
        consumeAmount: 0.7,
        consumeAmountStep: 0.35,
        consumeAmountInputProps: {
          value: '0.7',
          onChange: vi.fn(),
          onBlur: vi.fn(),
        },
      })

      // When the user presses +
      await user.click(increase())

      // Then the caller hears 1.05 (plain JavaScript gives 1.0499999999999998)
      expect(props.onConsumeAmountStep).toHaveBeenCalledWith(1.05)
    })

    it('user can still type a consume amount with more decimals', () => {
      // Given the fields, with a handler that records the typed text
      const typed: string[] = []
      renderFields({
        consumeAmountInputProps: {
          value: '1',
          onChange: (e) => {
            typed.push(e.target.value)
          },
          onBlur: vi.fn(),
        },
      })

      // When the user types 0.125
      fireEvent.change(screen.getByLabelText(/amount per consume/i), {
        target: { value: '0.125' },
      })

      // Then the caller gets the typed text as it is, and the input still
      // allows two decimals by its own step
      expect(typed).toEqual(['0.125'])
      const input = screen.getByLabelText(/amount per consume/i)
      expect(input).toHaveAttribute('step', '0.01')
      expect(input).toHaveAttribute('min', '0.01')
      expect(input).toBeRequired()
    })

    it('user steps from the last number while the field holds a draft', async () => {
      // Given a consume amount of 1 whose field the user emptied ('') or
      // left at '-': the number is still 1
      const user = userEvent.setup()
      for (const draft of ['', '-']) {
        const props = renderFields({
          consumeAmountInputProps: {
            value: draft,
            onChange: vi.fn(),
            onBlur: vi.fn(),
          },
        })

        // When the user presses +
        await user.click(increase())

        // Then the step starts from 1, not from 0 or NaN
        expect(props.onConsumeAmountStep).toHaveBeenCalledWith(1.1)
        cleanup()
      }
    })

    it('user cannot step the consume amount to 0', async () => {
      // Given a consume amount of 0.1 with a step of 0.1
      const user = userEvent.setup()
      const props = renderFields({
        consumeAmount: 0.1,
        consumeAmountInputProps: {
          value: '0.1',
          onChange: vi.fn(),
          onBlur: vi.fn(),
        },
      })

      // Then − is off, and + is on
      expect(decrease()).toBeDisabled()
      expect(increase()).toBeEnabled()
      await user.click(decrease())
      expect(props.onConsumeAmountStep).not.toHaveBeenCalled()
    })

    it('user cannot step the consume amount when read only', () => {
      renderFields({ readOnly: true })
      expect(decrease()).toBeDisabled()
      expect(increase()).toBeDisabled()
    })

    it('user finds one field by the label Amount per Consume', () => {
      // The two buttons must not match this label: about 30 tests find the
      // field with it, and "Found multiple elements" would break them all
      renderFields()
      const found = screen.getAllByLabelText(/amount per consume/i)
      expect(found).toHaveLength(1)
      expect(found[0]).toHaveAttribute('id', 'consumeAmount')
    })

    it('user sees the buttons in the size the caller asks for', () => {
      // 'default' is the Info tab's size (h-8), the dialog uses 'sm' (h-7)
      renderFields({ size: 'default' })
      expect(increase()).toHaveClass('h-8')
      cleanup()
      renderFields()
      expect(increase()).toHaveClass('h-7')
    })
  })

  // Template fill form, plan task F.5: the "Was" lines (design T7, T8).
  // The caller hands over the ready text.
  describe('the "Was" lines', () => {
    it('shows "Was: bottle · 瓶" under Package Unit and names it', () => {
      // Given a template set the unit to "can"; it was a bottle
      renderFields({
        packageUnitNames: { en: 'can', tw: '罐' },
        was: { packageUnit: 'Was: bottle · 瓶' },
      })
      // Then the line shows, and the field is described by it
      expect(screen.getByText('Was: bottle · 瓶')).toBeInTheDocument()
      expect(screen.getByLabelText('Package Unit')).toHaveAccessibleDescription(
        /Was: bottle · 瓶/,
      )
    })

    it('shows the consume line under the stepper and names it on the input', () => {
      renderFields({ was: { consumeAmount: 'Was: 1 pack' } })
      const line = screen.getByText('Was: 1 pack')
      expect(line).toHaveClass('text-xs', 'text-foreground-muted')
      expect(
        screen.getByLabelText(/amount per consume/i),
      ).toHaveAccessibleDescription('Was: 1 pack')
    })

    it('names the consume line before the error', () => {
      renderFields({
        consumeAmount: 0,
        consumeAmountInputProps: {
          value: '0',
          onChange: vi.fn(),
          onBlur: vi.fn(),
        },
        consumeAmountError: i18n.t('validation.positiveNumber'),
        was: { consumeAmount: 'Was: 1 pack' },
      })
      expect(
        screen.getByLabelText(/amount per consume/i),
      ).toHaveAccessibleDescription('Was: 1 pack Must be greater than 0.')
    })

    it('no line without was', () => {
      renderFields({ was: {} })
      expect(screen.queryByText(/^Was:/)).not.toBeInTheDocument()
      expect(screen.getByLabelText(/amount per consume/i)).not.toHaveAttribute(
        'aria-describedby',
      )
    })
  })
})

describe('StockSettingsFields with Mixed values', () => {
  it('user sees and hears "Mixed" on each field the picked items differ in', () => {
    // Given the three settings differ across the picked items (bulk edit, B9)
    renderFields({
      consumable: false,
      packageUnitNames: {},
      consumeAmount: 0,
      consumeAmountInputProps: {
        value: '',
        onChange: vi.fn(),
        onBlur: vi.fn(),
      },
      consumeAmountUnit: undefined,
      mixed: { consumable: true, packageUnit: true, consumeAmount: true },
    })

    // Then the switch shows "Mixed" after its label, in its description
    const consumable = screen.getByRole('switch', { name: 'Consumable' })
    expect(consumable).toHaveAccessibleDescription(/Mixed$/)
    // And both fields have the placeholder and the description
    const packageUnit = screen.getByLabelText('Package Unit')
    expect(packageUnit).toHaveAttribute('placeholder', 'Mixed')
    expect(packageUnit).toHaveAccessibleDescription('Mixed')
    const consumeAmount = screen.getByLabelText(/amount per consume/i)
    expect(consumeAmount).toHaveAttribute('placeholder', 'Mixed')
    expect(consumeAmount).toHaveAccessibleDescription('Mixed')
  })

  it('user sees no "Mixed" without the prop', () => {
    renderFields()
    expect(screen.queryByText('Mixed')).not.toBeInTheDocument()
    expect(
      screen.getByLabelText('Package Unit'),
    ).not.toHaveAccessibleDescription()
  })
})

describe('StockSettingsFields in a bulk edit (design B10, B12)', () => {
  it('user sees Amount per Consume off, with the note that says why', () => {
    // Given the consume amount turned off with a note
    renderFields({
      consumeAmountDisabled: true,
      consumeAmountNote: 'Change Consumable first. Then change the numbers.',
    })

    // Then the field and both buttons are off, and the field names the note
    const field = screen.getByLabelText(/amount per consume/i)
    expect(field).toBeDisabled()
    expect(
      screen.getByRole('button', { name: /increase consume amount/i }),
    ).toBeDisabled()
    expect(field).toHaveAccessibleDescription(
      /change consumable first\. then change the numbers\./i,
    )
    // The other two fields stay on
    expect(screen.getByRole('switch', { name: 'Consumable' })).toBeEnabled()
  })

  it('user sees a control the caller puts after each field', () => {
    renderFields({
      fieldEnd: {
        consumable: <button type="button">Reset Consumable</button>,
        packageUnit: <button type="button">Reset Package Unit</button>,
        consumeAmount: <button type="button">Reset Amount</button>,
      },
    })
    expect(
      screen.getByRole('button', { name: 'Reset Consumable' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Reset Package Unit' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Reset Amount' }),
    ).toBeInTheDocument()
  })
})
