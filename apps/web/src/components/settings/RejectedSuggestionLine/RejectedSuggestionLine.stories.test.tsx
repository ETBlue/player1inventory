import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './RejectedSuggestionLine.stories'

const { Manager, ReadOnly, TemplateProposal, UnitFromGoneAccount } =
  composeStories(stories)

describe('RejectedSuggestionLine stories smoke tests', () => {
  it('Manager shows the text, the sender, the date and Restore', async () => {
    // Given a rejected suggestion
    const user = userEvent.setup()
    render(<Manager />)

    // Then it says what was rejected, by whom and when
    expect(screen.getByText('鮮奶')).toBeInTheDocument()
    expect(
      screen.getByText(/Sent by Bea Member · rejected on Dec 10, 2026/),
    ).toBeInTheDocument()

    // When Restore is pressed, the callback runs
    await user.click(
      screen.getByRole('button', {
        name: 'Restore the suggestion for the TW name of Milk',
      }),
    )
    expect(Manager.args.onRestore).toHaveBeenCalledTimes(1)

    // And Delete forever asks first, then calls back
    await user.click(
      screen.getByRole('button', {
        name: 'Delete the suggestion for the TW name of Milk forever',
      }),
    )
    expect(
      await screen.findByText('Delete this suggestion forever?'),
    ).toBeInTheDocument()
    expect(Manager.args.onDelete).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Delete forever' }))
    expect(Manager.args.onDelete).toHaveBeenCalledTimes(1)
  })

  it('TemplateProposal says it came from the template, with Restore only', async () => {
    render(<TemplateProposal />)
    expect(screen.getByText('好市多')).toBeInTheDocument()
    expect(
      screen.getByText(
        /From the template · rejected by Olive Owner on Dec 11, 2026/,
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'Restore the template proposal for the TW name of Costco',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /forever/ })).toBeNull()
  })

  it('ReadOnly has no Restore', () => {
    render(<ReadOnly />)
    expect(screen.getByText('鮮奶')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('UnitFromGoneAccount names the item and a deleted account', () => {
    render(<UnitFromGoneAccount />)
    expect(screen.getByText('Package unit of Juice')).toBeInTheDocument()
    expect(screen.getByText(/Sent by a deleted account/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'Restore the suggestion for the TW name of bottle, the package unit of Juice',
      }),
    ).toBeInTheDocument()
  })
})
