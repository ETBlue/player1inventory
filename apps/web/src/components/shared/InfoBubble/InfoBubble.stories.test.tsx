import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './InfoBubble.stories'

const { Closed, InALine } = composeStories(stories)

describe('InfoBubble stories', () => {
  it('user can open the bubble with a tap or a click', async () => {
    const user = userEvent.setup()
    render(<Closed />)
    expect(screen.queryByText(/does not weigh/)).not.toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'About the Both ways section' }),
    )
    expect(await screen.findByText(/does not weigh/)).toBeVisible()
  })

  it('user can open the bubble with the keyboard and close it with Escape', async () => {
    const user = userEvent.setup()
    render(<InALine />)
    await user.tab()
    expect(
      screen.getByRole('button', { name: 'About the Both ways section' }),
    ).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(await screen.findByText(/decide for yourself/)).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByText(/decide for yourself/)).not.toBeInTheDocument()
  })

  it('user can open the bubble with a mouse hover', async () => {
    const user = userEvent.setup()
    render(<Closed />)
    await user.hover(
      screen.getByRole('button', { name: 'About the Both ways section' }),
    )
    expect(await screen.findByText(/does not weigh/)).toBeVisible()
  })
})
