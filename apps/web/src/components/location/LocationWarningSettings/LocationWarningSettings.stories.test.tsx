import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './LocationWarningSettings.stories'

const { AllOff, AllOn, ReadOnly } = composeStories(stories)

describe('LocationWarningSettings stories', () => {
  it('user can turn on "Not checked" and sees the days, 180 by default', async () => {
    render(<AllOff />)
    expect(
      screen.queryByRole('textbox', { name: 'Days without a check' }),
    ).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('switch', { name: 'Not checked for a while' }),
    )
    expect(
      screen.getByRole('textbox', { name: 'Days without a check' }),
    ).toHaveValue('180')
  })

  it('user sees an error for days out of range', async () => {
    render(<AllOn />)
    const days = screen.getByRole('textbox', { name: 'Days without a check' })
    await userEvent.clear(days)
    await userEvent.type(days, '0')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a whole number from 1 to 365.',
    )
  })

  it('user who is not an organizer sees the switches turned off, with a note naming the location', () => {
    render(<ReadOnly />)
    const expiring = screen.getByRole('switch', { name: 'Expiring soon' })
    expect(expiring).toBeChecked()
    expect(expiring).toBeDisabled()
    expect(
      screen.getByText('Only an organizer of Go bag can change the warnings.'),
    ).toBeInTheDocument()
  })
})
