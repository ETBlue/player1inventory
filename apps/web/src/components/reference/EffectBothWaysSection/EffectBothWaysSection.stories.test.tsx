import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './EffectBothWaysSection.stories'

const { Lowers, RaisesAuthorisedOnly } = composeStories(stories)

describe('EffectBothWaysSection stories', () => {
  it('user sees a real heading that says what the items also do', async () => {
    const user = userEvent.setup()
    render(<Lowers />)
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Both ways: 2 items also raise inflammatory markers',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('Aged Cheese')).toBeInTheDocument()
    // The intro is in the info bubble, not in the page
    expect(
      screen.queryByText(/The app does not weigh one against the other/),
    ).not.toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'About the Both ways section' }),
    )
    expect(
      await screen.findByText(/The app does not weigh one against the other/),
    ).toBeVisible()
  })

  it('user sees the evidence level in use under an "↑" pick', async () => {
    const user = userEvent.setup()
    render(<RaisesAuthorisedOnly />)
    expect(
      await screen.findByRole('heading', {
        name: 'Both ways: 2 items also lower alertness',
      }),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'About the Both ways section' }),
    )
    expect(
      await screen.findByText(
        /Only links with evidence of authorised claim or stronger/,
      ),
    ).toBeInTheDocument()
  })
})
