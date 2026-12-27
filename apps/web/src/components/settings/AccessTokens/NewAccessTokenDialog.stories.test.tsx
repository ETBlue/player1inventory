import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NewAccessTokenDialog.stories'

const { NewTokenDialog, HouseholdsLoading, TokenShownOnce, TokenRevealed } =
  composeStories(stories)

describe('NewAccessTokenDialog stories smoke tests', () => {
  it('NewTokenDialog starts on 90 days and the active household', () => {
    render(<NewTokenDialog />)
    expect(screen.getByRole('combobox', { name: 'Expires' })).toHaveTextContent(
      '90 days',
    )
    expect(
      screen.getByRole('combobox', { name: 'Household' }),
    ).toHaveTextContent('the Lin home')
  })

  it('HouseholdsLoading keeps Create off', () => {
    render(<HouseholdsLoading />)
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled()
  })

  it('TokenShownOnce shows the token and the Claude Code command hidden', async () => {
    await TokenShownOnce.run()
    expect(screen.getByLabelText('Your token')).toHaveValue('••••••••')
    expect(screen.getByLabelText('Claude Code command')).toHaveValue(
      'claude mcp add --transport http p1i http://localhost:4000/mcp ' +
        '--header "Authorization: Bearer ••••••••"',
    )
    for (const name of [
      'Show token',
      'Show command',
      'Copy token',
      'Copy server URL',
      'Copy command',
      'Done',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
  })

  it('TokenRevealed shows the made-up token and the real command', async () => {
    await TokenRevealed.run()
    expect(screen.getByLabelText('Your token')).toHaveValue(
      'p1i_pat_DEMOonlyNotARealToken0000000000000000000',
    )
    expect(screen.getByLabelText('Claude Code command')).toHaveValue(
      'claude mcp add --transport http p1i http://localhost:4000/mcp ' +
        '--header "Authorization: Bearer ' +
        'p1i_pat_DEMOonlyNotARealToken0000000000000000000"',
    )
  })
})
