import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './CopyField.stories'

const { Secret, Plain, LongWithHelp, Copied } = composeStories(stories)

describe('CopyField stories smoke tests', () => {
  it('Secret shows dots and a Show toggle that is not pressed', () => {
    render(<Secret />)
    expect(screen.getByLabelText('Your token')).toHaveValue('••••••••')
    expect(screen.getByRole('button', { name: 'Show token' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(
      screen.getByRole('button', { name: 'Copy token' }),
    ).toBeInTheDocument()
  })

  it('Plain shows the value with Copy only', () => {
    render(<Plain />)
    expect(screen.getByLabelText('Server URL')).toHaveValue(
      'https://api.example.com/mcp',
    )
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('LongWithHelp hides only the token part, and names its help line', () => {
    render(<LongWithHelp />)
    const field = screen.getByLabelText('Claude Code command')
    expect(field).toHaveValue(
      'claude mcp add --transport http p1i https://api.example.com/mcp --header "Authorization: Bearer ••••••••"',
    )
    expect(field).toHaveAccessibleDescription(
      'Paste it in a terminal to add this server to Claude Code.',
    )
  })

  it('Copied shows the status line', () => {
    render(<Copied />)
    expect(screen.getByRole('status')).toHaveTextContent('Server URL copied.')
  })
})
