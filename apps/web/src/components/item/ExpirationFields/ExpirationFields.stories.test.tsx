import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ExpirationFields.stories'

const { Disabled, SpecificDate, DaysFromPurchase, ReadOnly } =
  composeStories(stories)

describe('ExpirationFields stories smoke tests', () => {
  it('Disabled shows the mode select only', () => {
    render(<Disabled />)
    expect(
      screen.getByLabelText('Calculate Expiration based on'),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText(/Warning in/)).not.toBeInTheDocument()
  })

  it('SpecificDate shows the date hint and the warning field', () => {
    render(<SpecificDate />)
    expect(
      screen.getByText("Set each location's own expiry date on the Stock tab"),
    ).toBeInTheDocument()
    expect(screen.getByLabelText(/Warning in/)).toHaveValue(3)
  })

  it('DaysFromPurchase shows both day fields', () => {
    render(<DaysFromPurchase />)
    expect(screen.getByLabelText(/Expires in/)).toHaveValue(7)
    expect(screen.getByLabelText(/Warning in/)).toHaveValue(2)
  })

  it('ReadOnly turns the select off', () => {
    render(<ReadOnly />)
    expect(
      screen.getByLabelText('Calculate Expiration based on'),
    ).toBeDisabled()
  })
})

describe('ExpirationFields Mixed story', () => {
  const { Mixed } = composeStories(stories)

  it('Mixed shows "Mixed" in the select and in the warn field', () => {
    render(<Mixed />)
    expect(
      screen.getByLabelText('Calculate Expiration based on'),
    ).toHaveTextContent('Mixed')
    expect(screen.getByLabelText(/Warning in/)).toHaveAttribute(
      'placeholder',
      'Mixed',
    )
  })
})
