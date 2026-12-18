import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './FilterGroup.stories'

const { WaitingPicked, RejectedPicked } = composeStories(stories)

describe('FilterGroup stories smoke tests', () => {
  it('WaitingPicked marks Waiting as pressed, in a named group', () => {
    render(<WaitingPicked />)
    expect(screen.getByRole('group', { name: 'Show' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Waiting' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Rejected' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('user can pick another value', async () => {
    const user = userEvent.setup()
    render(<RejectedPicked />)
    await user.click(screen.getByRole('button', { name: 'Waiting' }))
    expect(screen.getByRole('button', { name: 'Waiting' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})
