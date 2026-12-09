import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { HouseholdRole } from '@/generated/graphql'
import i18n from '@/i18n'
import { WithRouterContext } from '@/test/routerContext'
import { MemberList, type MemberRow, memberActions } from '.'

// `memberActions` (households H5b, task G.9): which buttons a row gets, from
// the CALLER's role and the ROW's role. The page test checks the same rules
// through the real page; this one checks every pair.

const row = (role: HouseholdRole, isMe = false): MemberRow => ({
  userId: `u-${role}-${isMe}`,
  displayName: role,
  role,
  isMe,
})

describe('memberActions', () => {
  it.each([
    // caller, row role, is me, role control, remove, leave, transfer
    ['owner', 'owner', true, false, false, false, false],
    ['owner', 'manager', false, true, true, false, true],
    ['owner', 'member', false, true, true, false, true],
    ['manager', 'owner', false, false, false, false, false],
    ['manager', 'manager', false, false, false, false, false],
    ['manager', 'manager', true, false, false, true, false],
    ['manager', 'member', false, false, true, false, false],
    ['member', 'owner', false, false, false, false, false],
    ['member', 'manager', false, false, false, false, false],
    ['member', 'member', false, false, false, false, false],
    ['member', 'member', true, false, false, true, false],
  ] as const)('caller %s on a %s row (me: %s): role %s, remove %s, leave %s, transfer %s', (caller, rowRole, isMe, setRole, remove, leave, transfer) => {
    expect(memberActions(caller, row(rowRole, isMe))).toEqual({
      canSetRole: setRole,
      canRemove: remove,
      canLeave: leave,
      canTransfer: transfer,
    })
  })

  it('offers nothing while the caller role is loading', () => {
    expect(memberActions(undefined, row('member', true))).toEqual({
      canSetRole: false,
      canRemove: false,
      canLeave: false,
      canTransfer: false,
    })
    expect(memberActions(undefined, row('member'))).toEqual({
      canSetRole: false,
      canRemove: false,
      canLeave: false,
      canTransfer: false,
    })
  })
})

describe('MemberList', () => {
  it('shows names as stored and calls onRemove only after the confirm', async () => {
    // Given the owner and a member whose name has its own casing
    const onRemove = vi.fn(async () => {})
    render(
      <MemberList
        members={[
          { userId: 'u1', displayName: 'Olive', role: 'owner', isMe: true },
          { userId: 'u2', displayName: 'mia lin', role: 'member', isMe: false },
        ]}
        callerRole="owner"
        onSetRole={vi.fn()}
        onRemove={onRemove}
        onLeave={vi.fn(async () => {})}
      />,
    )
    const user = userEvent.setup()

    // Then the name is shown as stored, with no capitalize class above it
    const name = screen.getByText('mia lin')
    expect(name.closest('.capitalize')).toBeNull()

    // When the owner presses Remove, nothing is removed yet
    await user.click(screen.getByRole('button', { name: 'Remove mia lin' }))
    expect(onRemove).not.toHaveBeenCalled()

    // And after the confirm, it is
    const dialog = screen.getByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }))
    expect(onRemove).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u2' }),
    )
  })

  it('the remove confirm warns about other invites only for a manager (O20)', async () => {
    // Given the owner, a manager and a member
    render(
      <MemberList
        members={[
          { userId: 'u1', displayName: 'Olive', role: 'owner', isMe: true },
          { userId: 'u2', displayName: 'Max', role: 'manager', isMe: false },
          { userId: 'u3', displayName: 'Bob', role: 'member', isMe: false },
        ]}
        callerRole="owner"
        onSetRole={vi.fn()}
        onRemove={vi.fn(async () => {})}
        onLeave={vi.fn(async () => {})}
      />,
    )
    const user = userEvent.setup()
    const warning =
      'Open invites made by others stay open. If this person may have copied one, revoke it.'

    // When the owner opens the confirm for the manager, it has the warning:
    // a manager could see the token of every open member invite
    await user.click(screen.getByRole('button', { name: 'Remove Max' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(warning)
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Cancel',
      }),
    )

    // And the confirm for a member does not: a member sees no tokens
    await user.click(screen.getByRole('button', { name: 'Remove Bob' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('Remove Bob from this household?')
    expect(dialog).not.toHaveTextContent(warning)
  })

  // Households H5c task H.6, owner decision O28-A.
  describe('e-mail addresses', () => {
    it('shows each person’s e-mail as read-only text, and nothing for none', () => {
      render(
        <MemberList
          members={[
            {
              userId: 'u1',
              displayName: 'Olive',
              role: 'owner',
              isMe: false,
              email: 'olive@example.com',
            },
            { userId: 'u2', displayName: 'Bob', role: 'member', isMe: true },
          ]}
          callerRole="member"
          onSetRole={vi.fn()}
          onRemove={vi.fn(async () => {})}
          onLeave={vi.fn(async () => {})}
        />,
      )
      const olive = screen.getByText('Olive').closest('li') as HTMLElement
      expect(olive).toHaveTextContent('olive@example.com')
      const bob = screen.getByText('Bob').closest('li') as HTMLElement
      expect(bob).not.toHaveTextContent('@')
    })
  })

  describe('No location roles', () => {
    const members: MemberRow[] = [
      {
        userId: 'u1',
        displayName: 'Olive',
        role: 'owner',
        isMe: true,
        hasLocationRole: true,
      },
      {
        userId: 'u2',
        displayName: 'mia lin',
        role: 'member',
        isMe: false,
        hasLocationRole: false,
      },
      {
        userId: 'u3',
        displayName: 'Bob',
        role: 'member',
        isMe: false,
        hasLocationRole: true,
      },
      // Not known (a row from a caller that does not pass the field): no
      // mark, because the list cannot say the person has no role.
      { userId: 'u4', displayName: 'Ana', role: 'member', isMe: false },
    ]

    function renderList(canGiveLocationRole = false) {
      render(
        <WithRouterContext>
          <MemberList
            members={members}
            callerRole="owner"
            onSetRole={vi.fn()}
            onRemove={vi.fn(async () => {})}
            onLeave={vi.fn(async () => {})}
            canGiveLocationRole={canGiveLocationRole}
          />
        </WithRouterContext>,
      )
    }

    const rowOf = (name: string) => {
      const row = screen.getByText(name).closest('li')
      if (!row) throw new Error(`no row for ${name}`)
      return row as HTMLElement
    }

    it('shows the mark and the link only on a row with no location role', () => {
      renderList(true)

      // The row with no location role has the mark and the link
      const mia = rowOf('mia lin')
      expect(mia).toHaveTextContent('No location roles')
      expect(
        within(mia).getByRole('link', { name: 'Give a location role' }),
      ).toHaveAttribute('href', '/settings/household/locations')

      // The rows with a location role have neither
      for (const name of ['Olive', 'Bob', 'Ana']) {
        expect(rowOf(name)).not.toHaveTextContent('No location roles')
        expect(within(rowOf(name)).queryByRole('link')).toBeNull()
      }
    })

    it('shows the mark but no link to a person who cannot give a role', () => {
      // A household member: they read the mark too (design guide, *Read
      // only, never hidden*, 2026-12-09), but cannot give a location role
      renderList()
      expect(rowOf('mia lin')).toHaveTextContent('No location roles')
      expect(screen.getAllByText('No location roles')).toHaveLength(1)
      expect(screen.queryByRole('link')).toBeNull()
    })
  })

  // Households H6b task K.7: transfer, the owner's note and the O37-A
  // warning.
  describe('transfer ownership', () => {
    const members: MemberRow[] = [
      { userId: 'u1', displayName: 'Olive', role: 'owner', isMe: true },
      { userId: 'u2', displayName: 'Max', role: 'manager', isMe: false },
      { userId: 'u3', displayName: 'mia lin', role: 'member', isMe: false },
    ]

    function renderList(
      props: Partial<React.ComponentProps<typeof MemberList>> = {},
    ) {
      const onTransfer = vi.fn(async () => {})
      const onCancelTransfer = vi.fn(async () => {})
      render(
        <MemberList
          members={members}
          callerRole="owner"
          onSetRole={vi.fn()}
          onRemove={vi.fn(async () => {})}
          onLeave={vi.fn(async () => {})}
          householdName="The Lin home"
          onTransfer={onTransfer}
          onCancelTransfer={onCancelTransfer}
          {...props}
        />,
      )
      return { onTransfer, onCancelTransfer }
    }

    const rowOf = (name: string) => {
      const found = screen.getByText(name).closest('li')
      if (!found) throw new Error(`no row for ${name}`)
      return found as HTMLElement
    }

    /** Open the role menu of `name` and return its options. */
    async function openRoleMenu(
      user: ReturnType<typeof userEvent.setup>,
      name: string,
    ) {
      await user.click(
        screen.getByRole('combobox', { name: `Household role of ${name}` }),
      )
      return within(screen.getByRole('listbox'))
    }

    it('user sees Transfer ownership as the last option of each role menu (issue #542)', async () => {
      // Given the owner's list with two other people
      renderList()
      const user = userEvent.setup()
      for (const name of ['Max', 'mia lin']) {
        // When they open that person's role menu
        const menu = await openRoleMenu(user, name)
        // Then it offers Member, Manager, then Transfer ownership…
        expect(menu.getAllByRole('option').map((o) => o.textContent)).toEqual([
          'Member',
          'Manager',
          'Transfer ownership…',
        ])
        await user.keyboard('{Escape}')
      }
      // And no row has a Transfer button any more
      expect(
        screen.queryByRole('button', { name: /Transfer ownership/ }),
      ).toBeNull()
      // And the owner's own row has no role menu at all
      expect(within(rowOf('Olive')).queryByRole('combobox')).toBeNull()
    })

    it('the Cancel button of an offer is named with its visible word, in both languages', () => {
      // WCAG 2.5.3 Label in Name: a person using voice control says what
      // they see, so the accessible name must contain the visible word.
      // jsdom renders English only, so the tw texts are checked here.
      for (const lng of ['en', 'tw']) {
        const t = i18n.getFixedT(lng)
        const k = 'settings.household.members'
        expect(t(`${k}.cancelOfferLabel`, { name: 'Mia' })).toContain(
          t(`${k}.cancelOffer`),
        )
      }
    })

    it('user can pick Transfer ownership in the role menu; it asks first, and sends only after the confirm', async () => {
      const onSetRole = vi.fn()
      const { onTransfer } = renderList({ onSetRole })
      const user = userEvent.setup()

      // When the owner picks Transfer ownership… in mia's role menu
      const menu = await openRoleMenu(user, 'mia lin')
      await user.click(
        menu.getByRole('option', { name: 'Transfer ownership…' }),
      )
      expect(onTransfer).not.toHaveBeenCalled()

      // Then the confirm opens (one task later), labelled, and says what
      // happens
      const dialog = await screen.findByRole('alertdialog', {
        name: 'Transfer ownership',
      })
      // And the role did not change
      expect(onSetRole).not.toHaveBeenCalled()
      expect(dialog).toHaveTextContent(
        'Offer The Lin home to mia lin? You become a manager when they accept.',
      )
      await user.click(
        within(dialog).getByRole('button', { name: 'Transfer ownership' }),
      )
      expect(onTransfer).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'u3' }),
      )
    })

    it('Cancel in the confirm sends nothing', async () => {
      const { onTransfer } = renderList()
      const user = userEvent.setup()
      const menu = await openRoleMenu(user, 'Max')
      await user.click(
        menu.getByRole('option', { name: 'Transfer ownership…' }),
      )
      await user.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Cancel',
        }),
      )
      expect(onTransfer).not.toHaveBeenCalled()
      // And the focus goes back to the role menu it came from
      await waitFor(() =>
        expect(
          screen.getByRole('combobox', { name: 'Household role of Max' }),
        ).toHaveFocus(),
      )
    })

    it('user can open the transfer confirm with the keyboard only', async () => {
      // Given the owner's list
      renderList()
      const user = userEvent.setup()
      // When they focus Max's role menu, open it with Enter, go down to
      // Transfer ownership… and press Enter
      screen.getByRole('combobox', { name: 'Household role of Max' }).focus()
      await user.keyboard('{Enter}')
      await screen.findByRole('listbox')
      await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
      // Then the confirm is open, with the focus in it
      const dialog = await screen.findByRole('alertdialog', {
        name: 'Transfer ownership',
      })
      await waitFor(() =>
        expect(dialog).toContainElement(document.activeElement as HTMLElement),
      )
    })

    it('with a pending offer, that row says who it waits for and has Cancel; no row offers a transfer', async () => {
      const { onCancelTransfer } = renderList({
        pendingTransfer: { toUserId: 'u2', toName: 'Max' },
      })
      const user = userEvent.setup()

      const max = rowOf('Max')
      expect(max).toHaveTextContent('Waiting for Max to accept')
      const cancel = within(max).getByRole('button', {
        name: 'Cancel the offer to Max',
      })
      expect(rowOf('mia lin')).not.toHaveTextContent('Waiting for')
      // One pending offer at a time: no role menu offers a transfer
      for (const name of ['Max', 'mia lin']) {
        const menu = await openRoleMenu(user, name)
        expect(menu.getAllByRole('option')).toHaveLength(2)
        expect(menu.queryByRole('option', { name: /Transfer/ })).toBeNull()
        await user.keyboard('{Escape}')
      }

      await user.click(cancel)
      expect(onCancelTransfer).toHaveBeenCalledOnce()
    })

    it('a pending offer to a person not in the list still shows, with Cancel', async () => {
      const { onCancelTransfer } = renderList({
        pendingTransfer: { toUserId: 'u-gone', toName: 'Zed' },
      })
      const user = userEvent.setup()
      expect(screen.getByText('Waiting for Zed to accept')).toBeInTheDocument()
      await user.click(
        screen.getByRole('button', { name: 'Cancel the offer to Zed' }),
      )
      expect(onCancelTransfer).toHaveBeenCalledOnce()
    })

    it('while an offer or a cancel runs, the Transfer option and Cancel are off', async () => {
      renderList({ transferBusy: true })
      const user = userEvent.setup()
      const menu = await openRoleMenu(user, 'Max')
      expect(
        menu.getByRole('option', { name: 'Transfer ownership…' }),
      ).toHaveAttribute('aria-disabled', 'true')
      await user.keyboard('{Escape}')
      cleanup()
      renderList({
        transferBusy: true,
        pendingTransfer: { toUserId: 'u2', toName: 'Max' },
      })
      expect(
        screen.getByRole('button', { name: 'Cancel the offer to Max' }),
      ).toBeDisabled()
    })

    it("the owner's own row says why they cannot leave", () => {
      renderList()
      expect(rowOf('Olive')).toHaveTextContent(
        'The owner cannot leave. Transfer ownership first.',
      )
      // Only on the owner's own row
      expect(rowOf('Max')).not.toHaveTextContent('cannot leave')
    })

    it.each([
      'manager',
      'member',
    ] as const)('household %s sees the waiting offer, read only, with no Cancel', (callerRole) => {
      // Since 2026-12-09 every household role reads the open offer (design
      // guide, *Read only, never hidden*). Only the owner may cancel it, so
      // the page passes `onCancelTransfer` to the owner only
      render(
        <MemberList
          members={members.map((p) => ({ ...p, isMe: p.userId === 'u3' }))}
          callerRole={callerRole}
          onSetRole={vi.fn()}
          onRemove={vi.fn(async () => {})}
          onLeave={vi.fn(async () => {})}
          pendingTransfer={{ toUserId: 'u2', toName: 'Max' }}
        />,
      )
      expect(rowOf('Max')).toHaveTextContent('Waiting for Max to accept')
      expect(
        screen.queryByRole('button', { name: 'Cancel the offer to Max' }),
      ).toBeNull()
    })

    it('a manager sees no Transfer ownership and no owner note', () => {
      render(
        <MemberList
          members={members.map((p) => ({ ...p, isMe: p.userId === 'u2' }))}
          callerRole="manager"
          onSetRole={vi.fn()}
          onRemove={vi.fn(async () => {})}
          onLeave={vi.fn(async () => {})}
          onTransfer={vi.fn(async () => {})}
          onCancelTransfer={vi.fn(async () => {})}
        />,
      )
      expect(screen.getByText('Max')).toBeInTheDocument()
      // A manager has no role menu, so nowhere to pick Transfer
      expect(screen.queryByRole('combobox')).toBeNull()
      expect(screen.queryByText(/Transfer ownership/)).toBeNull()
      expect(screen.queryByText(/cannot leave/)).toBeNull()
    })
  })

  describe('leave', () => {
    const alone: MemberRow[] = [
      { userId: 'u2', displayName: 'Max', role: 'manager', isMe: true },
    ]

    it('the last person is warned that leaving deletes the household (O37-A)', async () => {
      render(
        <MemberList
          members={alone}
          callerRole="manager"
          onSetRole={vi.fn()}
          onRemove={vi.fn(async () => {})}
          onLeave={vi.fn(async () => {})}
          lastPerson
        />,
      )
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: 'Leave household' }))
      expect(screen.getByRole('alertdialog')).toHaveTextContent(
        'You are the last person in this household. Leaving deletes the household and everything in it.',
      )
    })

    it('anyone else gets the usual leave text', async () => {
      render(
        <MemberList
          members={alone}
          callerRole="manager"
          onSetRole={vi.fn()}
          onRemove={vi.fn(async () => {})}
          onLeave={vi.fn(async () => {})}
        />,
      )
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: 'Leave household' }))
      const dialog = screen.getByRole('alertdialog')
      expect(dialog).toHaveTextContent(
        'Leave this household? You lose access to all its locations.',
      )
      expect(dialog).not.toHaveTextContent('last person')
    })

    it('with leaveDisabled, Leave shows but cannot be pressed (O48)', async () => {
      const onLeave = vi.fn(async () => {})
      render(
        <MemberList
          members={alone}
          callerRole="manager"
          onSetRole={vi.fn()}
          onRemove={vi.fn(async () => {})}
          onLeave={onLeave}
          leaveDisabled
        />,
      )
      const leave = screen.getByRole('button', { name: 'Leave household' })
      expect(leave).toBeDisabled()
      await userEvent.setup().click(leave)
      expect(screen.queryByRole('alertdialog')).toBeNull()
      expect(onLeave).not.toHaveBeenCalled()
    })
  })

  // Owner request 2026-12-07: on a phone every row has the same two rows in
  // both languages. Row 1: the name and the role. Row 2: the notes and the
  // buttons. Before, the row was ONE wrapping flex line, so a short TW note
  // fit beside the name and squeezed it into a narrow column.
  describe('row layout', () => {
    function renderRows({ offerToMia = false } = {}) {
      render(
        <WithRouterContext>
          <MemberList
            members={[
              { userId: 'u1', displayName: 'Olive', role: 'owner', isMe: true },
              {
                userId: 'u2',
                displayName: 'Mona',
                role: 'manager',
                isMe: false,
                hasLocationRole: false,
              },
              { userId: 'u3', displayName: 'mia', role: 'member', isMe: false },
            ]}
            callerRole="owner"
            onSetRole={vi.fn()}
            onRemove={vi.fn(async () => {})}
            onLeave={vi.fn(async () => {})}
            canGiveLocationRole
            onTransfer={vi.fn(async () => {})}
            onCancelTransfer={vi.fn(async () => {})}
            pendingTransfer={
              offerToMia ? { toUserId: 'u3', toName: 'mia' } : null
            }
          />
        </WithRouterContext>,
      )
    }
    const rowsOf = (name: string) => {
      const item = screen.getByText(name).closest('li')
      if (!item) throw new Error(`no row for ${name}`)
      const main = item.querySelector<HTMLElement>('[data-member-row="main"]')
      const details = item.querySelector<HTMLElement>(
        '[data-member-row="details"]',
      )
      if (!main || !details) throw new Error(`no two rows for ${name}`)
      return { main, details }
    }

    it.each([
      'en',
      'tw',
    ] as const)('user sees the name and role in row 1 and the note in row 2 (%s)', async (lng) => {
      await i18n.changeLanguage(lng)
      try {
        // Given the owner's own row, which has the "cannot leave" note
        renderRows()
        const t = i18n.getFixedT(lng)
        const { main, details } = rowsOf('Olive')

        // Then row 1 holds the name and the role, and not the note
        expect(within(main).getByText('Olive')).toBeInTheDocument()
        expect(
          within(main).getByText(t('roles.household.owner')),
        ).toBeInTheDocument()
        expect(
          within(main).queryByText(
            t('settings.household.members.ownerCannotLeave'),
          ),
        ).toBeNull()
        // And row 2 holds the note
        expect(
          within(details).getByText(
            t('settings.household.members.ownerCannotLeave'),
          ),
        ).toBeInTheDocument()
      } finally {
        await i18n.changeLanguage('en')
      }
    })

    it('the card stacks its two rows below lg, so no note sits beside the name', () => {
      renderRows()
      const { main } = rowsOf('Olive')
      const card = main.parentElement
      // The card is a column below lg: row 2 is always under row 1
      expect(card?.className).toMatch(/(^| )flex-col( |$)/)
      // A wrapping line is what let a short note share row 1
      expect(card?.className).not.toMatch(/(^| )flex-wrap( |$)/)
      // The name takes the free space of row 1 and may wrap; the role keeps
      // its width
      const title = within(main).getByText('Olive')
      expect(title.className).toMatch(/(^| )flex-1( |$)/)
      expect(title.className).toMatch(/(^| )min-w-0( |$)/)
    })

    it('user sees Remove at the right end of row 1, after the role menu; the marks stay in row 2 (issue #542)', () => {
      renderRows()
      // Mona: role menu, Remove, "No location roles"
      const mona = rowsOf('Mona')
      const role = within(mona.main).getByRole('combobox', {
        name: 'Household role of Mona',
      })
      const remove = within(mona.main).getByRole('button', {
        name: 'Remove Mona',
      })
      // Remove is the last control of row 1, after the role menu
      expect(
        role.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      expect(mona.main.lastElementChild).toBe(remove)
      expect(within(mona.details).queryByRole('button')).toBeNull()
      expect(
        within(mona.details).getByText('No location roles'),
      ).toBeInTheDocument()
    })

    it('the "waiting" line of an open offer is in row 2', () => {
      // Given an offer that waits for mia
      renderRows({ offerToMia: true })
      const mia = rowsOf('mia')
      expect(
        within(mia.details).getByText('Waiting for mia to accept'),
      ).toBeInTheDocument()
      expect(
        within(mia.main).queryByText('Waiting for mia to accept'),
      ).toBeNull()
    })
  })
})
