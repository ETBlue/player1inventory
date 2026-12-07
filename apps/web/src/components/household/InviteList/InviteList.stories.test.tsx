import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './InviteList.stories'

const { AsOwner, AsOwnerOnPhone, AsManager, Empty } = composeStories(stories)

describe('InviteList stories smoke tests', () => {
  it('AsOwner shows Revoke on both invites', () => {
    render(<AsOwner />)
    expect(screen.getAllByRole('button', { name: 'Revoke' })).toHaveLength(2)
    expect(screen.getByText('No location roles')).toBeInTheDocument()
  })

  it('AsOwnerOnPhone puts Copy link and Revoke in a row under the text', () => {
    render(<AsOwnerOnPhone />)
    const card = screen.getByText('No location roles').closest('li')
    const actions = card?.querySelector<HTMLElement>(
      '[data-invite-row="actions"]',
    )
    if (!actions) throw new Error('no actions row')
    expect(
      within(actions).getByRole('button', { name: 'Copy link' }),
    ).toBeInTheDocument()
    expect(
      within(actions).getByRole('button', { name: 'Revoke' }),
    ).toBeInTheDocument()
  })

  it('AsManager shows Revoke on the member invite only', () => {
    render(<AsManager />)
    expect(screen.getAllByRole('button', { name: 'Revoke' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Copy link' })).toHaveLength(2)
  })

  it('Empty says there are no open invites', () => {
    render(<Empty />)
    expect(screen.getByText('No open invites.')).toBeInTheDocument()
  })
})
