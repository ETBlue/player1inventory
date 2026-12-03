// The measurement fields of the item Info tab, as one stateless component
// (template fill form, plan task F.2). `ItemForm` uses it; Add Item will
// use it in task F.9.
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { LocalizedNames } from '@/types'
import {
  MeasurementFields,
  type MeasurementFieldsProps,
} from './MeasurementFields'

const IDS = {
  targetUnit: 'targetUnit',
  measurementUnit: 'measurementUnit',
  amountPerPackage: 'amountPerPackage',
}

function renderFields(overrides: Partial<MeasurementFieldsProps> = {}) {
  const props: MeasurementFieldsProps = {
    ids: IDS,
    targetUnit: 'measurement',
    onTargetUnitChange: vi.fn(),
    measurementUnitNames: { en: 'mL', tw: '毫升' },
    onMeasurementUnitNamesChange: vi.fn(),
    amountPerPackage: '250',
    onAmountPerPackageChange: vi.fn(),
    measurementUnitError: undefined,
    amountPerPackageError: undefined,
    readOnly: false,
    ...overrides,
  }
  render(<MeasurementFields {...props} />)
  return props
}

// A controlled host for the unit field, so typed text stays in the field
function UnitHost({ onChange }: { onChange: (next: LocalizedNames) => void }) {
  const [names, setNames] = useState<LocalizedNames>({})
  return (
    <MeasurementFields
      ids={IDS}
      targetUnit="measurement"
      onTargetUnitChange={vi.fn()}
      measurementUnitNames={names}
      onMeasurementUnitNamesChange={(next) => {
        setNames(next)
        onChange(next)
      }}
      amountPerPackage=""
      onAmountPerPackageChange={vi.fn()}
      measurementUnitError={undefined}
      amountPerPackageError={undefined}
      readOnly={false}
    />
  )
}

describe('MeasurementFields', () => {
  it('user can turn Track in measurement on', async () => {
    // Given an item tracked in packages
    const user = userEvent.setup()
    const props = renderFields({ targetUnit: 'package' })

    // When the user turns the switch on
    const toggle = screen.getByRole('switch', { name: /track in measurement/i })
    expect(toggle).toHaveAttribute('id', 'targetUnit')
    expect(toggle).not.toBeChecked()
    await user.click(toggle)

    // Then the caller hears "on"
    expect(props.onTargetUnitChange).toHaveBeenCalledWith(true)
  })

  it('the unit and amount fields are disabled while tracked in packages', () => {
    // Given an item tracked in packages
    renderFields({ targetUnit: 'package' })

    // Then both fields are disabled, and keep their ids
    const unit = screen.getByLabelText('Measurement Unit', { exact: true })
    expect(unit).toHaveAttribute('id', 'measurementUnit')
    expect(unit).toBeDisabled()
    const amount = screen.getByLabelText(/amount per package/i)
    expect(amount).toHaveAttribute('id', 'amountPerPackage')
    expect(amount).toBeDisabled()
  })

  it('the unit and amount fields are enabled while tracked in a measurement unit', () => {
    renderFields({ targetUnit: 'measurement' })
    expect(
      screen.getByLabelText('Measurement Unit', { exact: true }),
    ).toBeEnabled()
    expect(screen.getByLabelText(/amount per package/i)).toBeEnabled()
  })

  it('shows the errors only while tracked in a measurement unit', () => {
    // Given both errors, while tracked in a measurement unit
    const errors = {
      measurementUnitNames: {},
      amountPerPackage: '',
      measurementUnitError: 'Measurement unit is required.',
      amountPerPackageError: 'Amount per package is required.',
    }
    const { unmount } = render(
      <MeasurementFields
        ids={IDS}
        targetUnit="measurement"
        onTargetUnitChange={vi.fn()}
        onMeasurementUnitNamesChange={vi.fn()}
        onAmountPerPackageChange={vi.fn()}
        readOnly={false}
        {...errors}
      />,
    )

    // Then both errors show
    expect(
      screen.getByText('Measurement unit is required.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Amount per package is required.'),
    ).toBeInTheDocument()
    unmount()

    // When the item is tracked in packages, with the same errors
    render(
      <MeasurementFields
        ids={IDS}
        targetUnit="package"
        onTargetUnitChange={vi.fn()}
        onMeasurementUnitNamesChange={vi.fn()}
        onAmountPerPackageChange={vi.fn()}
        readOnly={false}
        {...errors}
      />,
    )

    // Then neither error shows
    expect(
      screen.queryByText('Measurement unit is required.'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('Amount per package is required.'),
    ).not.toBeInTheDocument()
  })

  it('user can pick a measurement unit from the list', async () => {
    // Given an empty unit field
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<UnitHost onChange={onChange} />)

    // When the user types "m" and picks "mL · 毫升"
    await user.type(
      screen.getByRole('combobox', { name: 'Measurement Unit' }),
      'm',
    )
    await user.click(screen.getByRole('option', { name: 'mL · 毫升' }))

    // Then the caller gets both languages of the row
    expect(onChange).toHaveBeenLastCalledWith({ en: 'mL', tw: '毫升' })
  })

  it('user can type the amount per package', async () => {
    const user = userEvent.setup()
    const props = renderFields({ amountPerPackage: '' })
    await user.type(screen.getByLabelText(/amount per package/i), '5')
    expect(props.onAmountPerPackageChange).toHaveBeenCalledWith('5')
  })

  it('the label shows the unit', () => {
    // Given the unit mL
    renderFields()

    // Then the amount label names it
    expect(screen.getByLabelText('Amount per Package (mL)')).toBeInTheDocument()
  })

  it('user cannot change anything when read only', () => {
    renderFields({ readOnly: true })
    expect(
      screen.getByRole('switch', { name: /track in measurement/i }),
    ).toBeDisabled()
    expect(
      screen.getByLabelText('Measurement Unit', { exact: true }),
    ).toHaveAttribute('readonly')
    expect(screen.getByLabelText(/amount per package/i)).toHaveAttribute(
      'readonly',
    )
  })

  // Template fill form, plan task F.5: the "Was" lines (design T7, T8).
  // No line under the Track in measurement switch (T8).
  describe('the "Was" lines', () => {
    it('shows "Was: g · 克" under Measurement Unit and names it', () => {
      renderFields({ was: { measurementUnit: 'Was: g · 克' } })
      expect(screen.getByText('Was: g · 克')).toBeInTheDocument()
      expect(
        screen.getByLabelText('Measurement Unit', { exact: true }),
      ).toHaveAccessibleDescription(/Was: g · 克/)
    })

    it('shows the amount per package line and names it on the input', () => {
      renderFields({ was: { amountPerPackage: 'Was: 500' } })
      const line = screen.getByText('Was: 500')
      expect(line).toHaveClass('text-xs', 'text-foreground-muted')
      expect(
        screen.getByLabelText(/amount per package/i),
      ).toHaveAccessibleDescription('Was: 500')
    })

    it('no line without was, and none under the switch', () => {
      renderFields({ was: {} })
      expect(screen.queryByText(/^Was:/)).not.toBeInTheDocument()
      expect(screen.getByLabelText(/amount per package/i)).not.toHaveAttribute(
        'aria-describedby',
      )
      expect(
        screen.getByRole('switch', { name: /track in measurement/i }),
      ).not.toHaveAccessibleDescription(/Was:/)
    })
  })
})
