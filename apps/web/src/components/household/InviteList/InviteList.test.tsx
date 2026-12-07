import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { InviteFieldsFragment } from '@/generated/graphql'
import { InviteList } from '.'

// The layout of one open invite (owner request 2026-12-07, issue #542).

const invite: InviteFieldsFragment = {
  __typename: 'HouseholdInvite',
  id: 'inv-1',
  token: 'tok-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcd',
  householdRole: 'member',
  locationRoles: [
    {
      __typename: 'InviteLocationRole',
      locationId: 'loc-kitchen',
      locationName: 'my Kitchen',
      role: 'participant',
    },
  ],
  createdByName: 'Olive Lin',
  expiresAt: '2026-11-25T12:00:00.000Z',
}

function renderList(onCopy = vi.fn(async () => true)) {
  render(
    <InviteList
      invites={[invite]}
      isOwner
      onCopy={onCopy}
      onRevoke={vi.fn(async () => {})}
    />,
  )
  const card = screen.getByText('my Kitchen: Participant').closest('li')
  const text = card?.querySelector<HTMLElement>('[data-invite-row="text"]')
  const actions = card?.querySelector<HTMLElement>(
    '[data-invite-row="actions"]',
  )
  if (!card || !text || !actions) throw new Error('no two rows')
  return { card, text, actions }
}

describe('InviteList', () => {
  it('user sees Copy link and Revoke in a second row under the invite text, on a phone', () => {
    // Given one open invite
    const { text, actions } = renderList()
    // Then the text block holds no button
    expect(within(text).queryByRole('button')).toBeNull()
    // And both buttons are in the actions row
    expect(
      within(actions).getByRole('button', { name: 'Copy link' }),
    ).toBeInTheDocument()
    expect(
      within(actions).getByRole('button', { name: 'Revoke' }),
    ).toBeInTheDocument()
    // And the actions row comes after the text
    expect(
      text.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('the card stacks the two rows below lg, and puts them side by side from lg', () => {
    const { text } = renderList()
    const card = text.parentElement
    // A column below lg: the buttons are never a right column on a phone
    expect(card?.className).toMatch(/(^| )flex-col( |$)/)
    expect(card?.className).toMatch(/(^| )lg:flex-row( |$)/)
  })

  it('user sees the link field under both rows when the copy fails', async () => {
    // Given a copy that fails
    const { card } = renderList(vi.fn(async () => false))
    // When they press Copy link
    await userEvent
      .setup()
      .click(within(card).getByRole('button', { name: 'Copy link' }))
    // Then the link shows in a read-only field, outside the actions row
    const field = await within(card).findByRole('textbox', {
      name: 'Invite link',
    })
    expect(field.closest('[data-invite-row]')).toBeNull()
  })
})
