import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  ExpirationFields,
  type ExpirationFieldsProps,
} from './ExpirationFields'

const IDS = {
  expirationMode: 'expirationMode',
  estimatedDueDays: 'expirationDueDays',
  expirationThreshold: 'expirationThreshold',
}

function renderFields(overrides: Partial<ExpirationFieldsProps> = {}) {
  const props: ExpirationFieldsProps = {
    ids: IDS,
    expirationMode: 'disabled',
    onExpirationModeChange: vi.fn(),
    estimatedDueDays: '',
    onEstimatedDueDaysChange: vi.fn(),
    expirationThreshold: '',
    onExpirationThresholdChange: vi.fn(),
    readOnly: false,
    ...overrides,
  }
  render(<ExpirationFields {...props} />)
  return props
}

describe('ExpirationFields', () => {
  it('user sees only the mode select when expiration is off', () => {
    // Given the mode "disabled"
    renderFields()

    // Then the select shows, and no day fields
    expect(
      screen.getByLabelText('Calculate Expiration based on'),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText(/Expires in/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Warning in/)).not.toBeInTheDocument()
  })

  it('user sees the date hint and the warn field in date mode', () => {
    // Given date mode
    renderFields({ expirationMode: 'date', expirationThreshold: 3 })

    // Then the warn field shows with its value, and no days field
    expect(screen.getByLabelText(/Warning in/)).toHaveValue(3)
    expect(screen.queryByLabelText(/Expires in/)).not.toBeInTheDocument()
  })

  it('user can type the days and the warn value in days-from-purchase mode', async () => {
    // Given days-from-purchase mode
    const user = userEvent.setup()
    const props = renderFields({ expirationMode: 'days from purchase' })

    // When the user types in both fields
    await user.type(screen.getByLabelText(/Expires in/), '7')
    await user.type(screen.getByLabelText(/Warning in/), '2')

    // Then each change reaches the caller as text
    expect(props.onEstimatedDueDaysChange).toHaveBeenCalledWith('7')
    expect(props.onExpirationThresholdChange).toHaveBeenCalledWith('2')
  })

  it('user sees the fields read only for a person who may only read', () => {
    // Given read only, in days-from-purchase mode
    renderFields({
      expirationMode: 'days from purchase',
      estimatedDueDays: 7,
      readOnly: true,
    })

    // Then the select is off and the fields are read only
    expect(
      screen.getByLabelText('Calculate Expiration based on'),
    ).toBeDisabled()
    expect(screen.getByLabelText(/Expires in/)).toHaveAttribute('readonly')
    expect(screen.getByLabelText(/Warning in/)).toHaveAttribute('readonly')
  })
})

describe('ExpirationFields with Mixed values', () => {
  it('user sees "Mixed" in the mode select, and only the warn field', () => {
    // Given the picked items use different modes (bulk edit, design B9)
    renderFields({
      mixed: { expirationMode: true, expirationThreshold: true },
    })

    // Then the select shows "Mixed" and is described by it
    const select = screen.getByLabelText('Calculate Expiration based on')
    expect(select).toHaveTextContent('Mixed')
    expect(select).toHaveAccessibleDescription('Mixed')
    // "Expires in" counts only in one mode, so it is not shown; the warn
    // field is, empty, with the Mixed placeholder and description
    expect(screen.queryByLabelText(/Expires in/)).not.toBeInTheDocument()
    const warn = screen.getByLabelText(/Warning in/)
    expect(warn).toHaveAttribute('placeholder', 'Mixed')
    expect(warn).toHaveAccessibleDescription(/Mixed/)
  })

  it('user sees "Mixed" in Expires in when only the days differ', () => {
    renderFields({
      expirationMode: 'days from purchase',
      mixed: { estimatedDueDays: true },
    })
    const days = screen.getByLabelText(/Expires in/)
    expect(days).toHaveAttribute('placeholder', 'Mixed')
    expect(days).toHaveAccessibleDescription('Mixed')
    expect(screen.getByLabelText(/Warning in/)).not.toHaveAttribute(
      'placeholder',
    )
  })
})

describe('ExpirationFields in a bulk edit', () => {
  it('user sees a control the caller puts after each field', () => {
    renderFields({
      expirationMode: 'days from purchase',
      fieldEnd: {
        expirationMode: <button type="button">Reset mode</button>,
        estimatedDueDays: <button type="button">Reset days</button>,
        expirationThreshold: <button type="button">Reset warning</button>,
      },
    })
    for (const name of ['Reset mode', 'Reset days', 'Reset warning']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
  })

  it('user hears the error of each day field from its input (review L5)', () => {
    // Given days-from-purchase mode, with an error on each field
    renderFields({
      expirationMode: 'days from purchase',
      estimatedDueDays: '0',
      expirationThreshold: '-1',
      errors: {
        estimatedDueDays: 'Enter a whole number of days, 1 or more.',
        expirationThreshold: 'Enter a whole number, 0 or more.',
      },
    })

    // Then each input is invalid and names its own error
    const days = screen.getByLabelText(/Expires in/)
    expect(days).toHaveAttribute('aria-invalid', 'true')
    expect(days).toHaveAccessibleDescription(
      'Enter a whole number of days, 1 or more.',
    )
    const warn = screen.getByLabelText(/Warning in/)
    expect(warn).toHaveAttribute('aria-invalid', 'true')
    expect(warn).toHaveAccessibleDescription(
      expect.stringContaining('Enter a whole number, 0 or more.'),
    )
  })
})
