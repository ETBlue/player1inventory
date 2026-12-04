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
