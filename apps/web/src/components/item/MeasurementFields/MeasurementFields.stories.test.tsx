import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './MeasurementFields.stories'

const { Packages, Measurement, MeasurementWithErrors, ReadOnly, WithWasLines } =
  composeStories(stories)

describe('MeasurementFields stories smoke tests', () => {
  it('Packages shows the switch off and the amount field disabled', () => {
    render(<Packages />)
    expect(
      screen.getByRole('switch', { name: /track in measurement/i }),
    ).not.toBeChecked()
    expect(screen.getByLabelText(/amount per package/i)).toBeDisabled()
  })

  it('Measurement shows mL and 250', () => {
    render(<Measurement />)
    expect(
      screen.getByLabelText('Measurement Unit', { exact: true }),
    ).toHaveValue('mL')
    expect(screen.getByLabelText('Amount per Package (mL)')).toHaveValue(250)
  })

  it('MeasurementWithErrors shows both errors', () => {
    render(<MeasurementWithErrors />)
    expect(
      screen.getByText('Measurement unit is required.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Amount per package is required.'),
    ).toBeInTheDocument()
  })

  it('ReadOnly shows a disabled switch and read-only fields', () => {
    render(<ReadOnly />)
    expect(
      screen.getByRole('switch', { name: /track in measurement/i }),
    ).toBeDisabled()
    expect(screen.getByLabelText(/amount per package/i)).toHaveAttribute(
      'readonly',
    )
  })

  it('WithWasLines shows both "Was" lines, each naming its field', () => {
    render(<WithWasLines />)
    expect(
      screen.getByLabelText('Measurement Unit', { exact: true }),
    ).toHaveAccessibleDescription(/Was: g · 克/)
    expect(
      screen.getByLabelText('Amount per Package (mL)'),
    ).toHaveAccessibleDescription('Was: 500')
  })
})
