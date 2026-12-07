import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './AccessTokensCard.stories'

const {
  Empty,
  SeveralTokens,
  RevokedAndExpired,
  NoAccess,
  ManyTokens,
  Compact,
} = composeStories(stories)

describe('AccessTokensCard stories smoke tests', () => {
  it('Empty says there is no token', () => {
    render(<Empty />)
    expect(
      screen.getByRole('heading', { name: 'Access tokens' }),
    ).toBeInTheDocument()
    expect(screen.getByText('No tokens yet.')).toBeInTheDocument()
  })

  it('SeveralTokens lists three tokens with a Revoke button each', () => {
    render(<SeveralTokens />)
    expect(screen.getAllByRole('button', { name: /^Revoke / })).toHaveLength(3)
    expect(screen.getByText(/Never expires · Never used/)).toBeInTheDocument()
  })

  it('RevokedAndExpired shows both states and one Revoke button', () => {
    render(<RevokedAndExpired />)
    expect(screen.getByText('Revoked')).toBeInTheDocument()
    expect(screen.getByText('Expired')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Revoke / })).toHaveLength(1)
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

  it('Compact has a full-width New token button', () => {
    render(<Compact />)
    expect(screen.getByRole('button', { name: 'New token' })).toHaveClass(
      'w-full',
    )
  })
})
