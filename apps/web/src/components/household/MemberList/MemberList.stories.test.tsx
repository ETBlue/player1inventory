import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './MemberList.stories'

const {
  AsOwner,
  AsOwnerOnPhone,
  AsManager,
  AsMember,
  AsOwnerWithNoLocationRoles,
  AsMemberWithNoLocationRoles,
  AsOwnerWaitingForAccept,
  AsLastPerson,
  AsMemberLeaveWaitsForServer,
} = composeStories(stories)

describe('MemberList stories smoke tests', () => {
  it('AsOwner shows the role menu, with Transfer ownership in it, and Remove', async () => {
    render(<AsOwner />)
    expect(
      screen.getByRole('button', { name: 'Remove Mona' }),
    ).toBeInTheDocument()
    await userEvent
      .setup()
      .click(screen.getByRole('combobox', { name: 'Household role of mia' }))
    expect(
      within(screen.getByRole('listbox')).getByRole('option', {
        name: 'Transfer ownership…',
      }),
    ).toBeInTheDocument()
  })

  it('AsOwnerOnPhone puts the name and role in row 1 and the note in row 2', () => {
    render(<AsOwnerOnPhone />)
    const item = screen.getByText('Olive Lin').closest('li')
    const main = item?.querySelector<HTMLElement>('[data-member-row="main"]')
    const details = item?.querySelector<HTMLElement>(
      '[data-member-row="details"]',
    )
    if (!main || !details) throw new Error('no two rows')
    expect(within(main).getByText('Owner')).toBeInTheDocument()
    expect(
      within(details).getByText(
        'The owner cannot leave. Transfer ownership first.',
      ),
    ).toBeInTheDocument()
  })

  it('AsManager shows Remove on the member row only, and Leave', () => {
    render(<AsManager />)
    expect(
      screen.getByRole('button', { name: 'Remove mia' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Remove Olive Lin' }),
    ).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Leave household' }),
    ).toBeInTheDocument()
  })

  it('AsMember shows the roles and Leave, and no Remove', () => {
    render(<AsMember />)
    expect(screen.getByText('Owner')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Leave household' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull()
  })

  it('AsOwnerWithNoLocationRoles marks the member with no location role', () => {
    render(<AsOwnerWithNoLocationRoles />)
    const mia = screen.getByText('mia').closest('li') as HTMLElement
    expect(mia).toHaveTextContent('No location roles')
    expect(
      within(mia).getByRole('link', { name: 'Give a location role' }),
    ).toBeInTheDocument()
    expect(screen.getAllByText('No location roles')).toHaveLength(1)
  })

  it('AsMemberWithNoLocationRoles shows the mark with no link', () => {
    render(<AsMemberWithNoLocationRoles />)
    const mia = screen.getByText('mia').closest('li') as HTMLElement
    expect(mia).toHaveTextContent('No location roles')
    expect(within(mia).queryByRole('link')).toBeNull()
  })

  it('AsOwnerWaitingForAccept shows the waiting row and no Transfer', async () => {
    render(<AsOwnerWaitingForAccept />)
    const mona = screen.getByText('Mona').closest('li') as HTMLElement
    expect(mona).toHaveTextContent('Waiting for Mona to accept')
    expect(
      within(mona).getByRole('button', { name: 'Cancel the offer to Mona' }),
    ).toBeInTheDocument()
    // No role menu offers a transfer while one is open
    await userEvent
      .setup()
      .click(screen.getByRole('combobox', { name: 'Household role of mia' }))
    expect(
      within(screen.getByRole('listbox')).queryByRole('option', {
        name: /Transfer/,
      }),
    ).toBeNull()
  })

  it('AsLastPerson warns in the Leave confirm', async () => {
    render(<AsLastPerson />)
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Leave household' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'Leaving deletes the household and everything in it.',
    )
  })

  it('AsMemberLeaveWaitsForServer shows Leave switched off', () => {
    render(<AsMemberLeaveWaitsForServer />)
    expect(
      screen.getByRole('button', { name: 'Leave household' }),
    ).toBeDisabled()
  })
})
