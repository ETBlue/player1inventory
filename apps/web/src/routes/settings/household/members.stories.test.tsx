import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { cloudRoleStorySetup } from '@/test/cloudRoleStory'
import { expectTopBarIconButton } from '@/test/topBarButton'
import * as stories from './members.stories'

// The real generated hooks and Apollo React hooks, so the stories'
// `MockedProvider` takes effect. `setup.ts` stubs both for every other test.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

const {
  Owner,
  Manager,
  Member,
  WithOpenInvites,
  InviteDialogOpen,
  OwnerSeesNoLocationRoles,
  OwnerWaitingForAccept,
  MemberSeesWaitingOffer,
  NoOwnerBecomeOwner,
  LastPersonLeaves,
} = composeStories(stories)

// composeStories does not run a story's `beforeEach`, so each test runs it.
// Each test waits for a control that shows only once the ROLE has loaded
// (the present-first rule): while it loads, no role gets any button.

describe('Members page stories smoke tests', () => {
  it('Owner shows the role control on the member row', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<Owner />)
    expect(
      await screen.findByRole('combobox', { name: 'Household role of mia' }),
    ).toBeInTheDocument()
    // Both sections start with a section heading (owner request 2026-12-07)
    expect(
      screen.getByRole('heading', { level: 2, name: 'Current members' }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Open invites' }),
    ).toBeInTheDocument()
    // An icon with its name on a phone (the top bar rule)
    expectTopBarIconButton(
      screen.getByRole('button', { name: 'Invite someone' }),
      'Invite someone',
    )
  })

  it('Manager shows Remove on the member row and Leave', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<Manager />)
    expect(
      await screen.findByRole('button', { name: 'Remove mia' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Leave household' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Remove Olive Lin' }),
    ).toBeNull()
  })

  it('Member shows Leave and no Invite', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<Member />)
    expect(
      await screen.findByRole('button', { name: 'Leave household' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Invite someone' })).toBeNull()
  })

  it('WithOpenInvites lists both invites', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<WithOpenInvites />)
    const heading = await screen.findByText('Open invites')
    const section = heading.closest('section') as HTMLElement
    expect(await within(section).findAllByRole('listitem')).toHaveLength(2)
  })

  it('InviteDialogOpen shows the form with the locations', async () => {
    onTestFinished(cloudRoleStorySetup())
    await InviteDialogOpen.run()
    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByRole('combobox', { name: 'Garage' }),
    ).toHaveTextContent('No access')
  })

  it('OwnerSeesNoLocationRoles marks the member with no location role', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<OwnerSeesNoLocationRoles />)
    const link = await screen.findByRole('link', {
      name: 'Give a location role',
    })
    const row = link.closest('li') as HTMLElement
    expect(row).toHaveTextContent('mia')
    expect(within(row).getByText('No location roles')).toBeInTheDocument()
  })

  it('OwnerWaitingForAccept shows the waiting row with Cancel', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<OwnerWaitingForAccept />)
    const cancel = await screen.findByRole('button', {
      name: 'Cancel the offer to mia',
    })
    expect(cancel.closest('li')).toHaveTextContent('Waiting for mia to accept')
    // No row has a Transfer button (it is in the role menu since #542)
    expect(
      screen.queryByRole('button', { name: /^Transfer ownership/ }),
    ).toBeNull()
  })

  it('MemberSeesWaitingOffer shows the waiting offer with no Cancel', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<MemberSeesWaitingOffer />)
    expect(
      await screen.findByText('Waiting for Mona to accept'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Cancel the offer to Mona' }),
    ).toBeNull()
  })

  it('NoOwnerBecomeOwner says there is no owner and offers the button', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<NoOwnerBecomeOwner />)
    expect(
      await screen.findByRole('button', { name: 'Become the owner' }),
    ).toHaveAccessibleDescription('This household has no owner.')
  })

  it('LastPersonLeaves warns that leaving deletes the household', async () => {
    onTestFinished(cloudRoleStorySetup())
    await LastPersonLeaves.run()
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'You are the last person in this household. Leaving deletes the household and everything in it.',
    )
  })
})
