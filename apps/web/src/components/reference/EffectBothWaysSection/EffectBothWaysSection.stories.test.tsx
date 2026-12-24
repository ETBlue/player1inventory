import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './EffectBothWaysSection.stories'

const { Lowers, RaisesAuthorisedOnly } = composeStories(stories)

describe('EffectBothWaysSection stories', () => {
  it('user sees a real heading that says what the items also do', async () => {
    render(<Lowers />)
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Both ways: 2 items also raise inflammatory markers',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/The app does not weigh one against the other/),
    ).toBeInTheDocument()
    expect(screen.getByText('Aged Cheese')).toBeInTheDocument()
  })

  it('user sees the evidence level in use under an "↑" pick', async () => {
    render(<RaisesAuthorisedOnly />)
    expect(
      await screen.findByRole('heading', {
        name: 'Both ways: 2 items also lower alertness',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /Only links with evidence of authorised claim or stronger/,
      ),
    ).toBeInTheDocument()
  })
})
