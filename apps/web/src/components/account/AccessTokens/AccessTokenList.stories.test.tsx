import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './AccessTokenList.stories'

const {
  Empty,
  SeveralTokens,
  ActiveOfMixed,
  RevokedAndExpired,
  NothingRevoked,
  NoAccess,
  ManyTokens,
} = composeStories(stories)

describe('AccessTokenList stories smoke tests', () => {
  it('Empty says there is no token', () => {
    render(<Empty />)
    expect(
      screen.getByRole('heading', { name: 'Active tokens (0)' }),
    ).toBeInTheDocument()
    expect(screen.getByText('No tokens yet.')).toBeInTheDocument()
  })

  it('SeveralTokens lists three tokens with a Revoke button each', () => {
    render(<SeveralTokens />)
    expect(screen.getAllByRole('button', { name: /^Revoke / })).toHaveLength(3)
    expect(screen.getByText(/Never expires · Never used/)).toBeInTheDocument()
  })

  it('ActiveOfMixed shows only the open token', () => {
    render(<ActiveOfMixed />)
    expect(screen.getByText('Claude Code on my laptop')).toBeInTheDocument()
    expect(screen.queryByText('Old agent')).toBeNull()
    expect(screen.queryByText('Trial')).toBeNull()
  })

  it('RevokedAndExpired shows both states and no Revoke button', () => {
    render(<RevokedAndExpired />)
    expect(screen.getByText('Revoked')).toBeInTheDocument()
    expect(screen.getByText('Expired')).toBeInTheDocument()
    expect(screen.queryAllByRole('button', { name: /^Revoke / })).toHaveLength(
      0,
    )
    expect(screen.queryByText('Claude Code on my laptop')).toBeNull()
  })

  it('NothingRevoked says so', () => {
    render(<NothingRevoked />)
    expect(
      screen.getByText('No revoked or expired tokens.'),
    ).toBeInTheDocument()
  })

  it('NoAccess names the household', () => {
    render(<NoAccess />)
    expect(screen.getByText('No access to Lake cabin')).toBeInTheDocument()
  })

  it('ManyTokens offers Show all', () => {
    render(<ManyTokens />)
    expect(
      screen.getByRole('button', { name: 'Show all (7)' }),
    ).toBeInTheDocument()
  })
})
