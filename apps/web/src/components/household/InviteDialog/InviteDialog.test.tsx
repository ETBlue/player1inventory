import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { InviteDialog } from '.'

// The invite form when the location list is missing (review of households
// H5b task G.9). Before, a failed read left Create disabled with no reason,
// and an empty household showed only the "Location roles" heading.

function renderForm(props: Partial<Parameters<typeof InviteDialog>[0]>) {
  render(
    <InviteDialog
      onClose={vi.fn()}
      canInviteManager
      locations={[]}
      onCreate={vi.fn()}
      {...props}
    />,
  )
}

describe('InviteDialog', () => {
  it('user sees why Create is off when the locations cannot be read', () => {
    renderForm({ locations: undefined, locationsError: true })

    expect(screen.getByRole('status')).toHaveTextContent(
      'Could not load the locations. Try again.',
    )
    expect(
      screen.getByRole('button', { name: 'Create invite link' }),
    ).toBeDisabled()
  })

  it('user in a household with no location is told so, and can still invite', () => {
    renderForm({ locations: [] })

    expect(
      screen.getByText('This household has no locations yet.'),
    ).toBeInTheDocument()
    // An invite with no location role is allowed (O14-A)
    expect(
      screen.getByRole('button', { name: 'Create invite link' }),
    ).toBeEnabled()
  })

  it('shows neither text while the locations load', () => {
    // A control for the two tests above
    renderForm({ locations: undefined })
    expect(screen.queryByText(/Could not load the locations/)).toBeNull()
    expect(screen.queryByText(/no locations yet/)).toBeNull()
  })

  it('the copy fallback copies from the link field inside the dialog', async () => {
    // Given no Clipboard API, only the old copy command. The dialog keeps
    // focus inside itself, so the copy must run from its own field, not from
    // a text area added to the page body (review of G.9). jsdom cannot show
    // what a browser copies; this pins which element is focused and selected.
    renderForm({
      locations: [],
      onCreate: vi.fn(async () => ({
        __typename: 'HouseholdInvite' as const,
        id: 'inv-new',
        token: 'tok-abc',
        householdRole: 'member' as const,
        locationRoles: [],
        createdByName: 'Olive',
        expiresAt: '2026-11-25T12:00:00.000Z',
      })),
    })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Create invite link' }))
    const field = await screen.findByLabelText('Invite link')
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    })
    let focused: Element | null = null
    Object.defineProperty(document, 'execCommand', {
      value: () => {
        focused = document.activeElement
        return true
      },
      configurable: true,
      writable: true,
    })
    try {
      await user.click(screen.getByRole('button', { name: 'Copy link' }))
      expect(focused).toBe(field)
      expect(await screen.findByRole('status')).toHaveTextContent('Link copied')
    } finally {
      Reflect.deleteProperty(document, 'execCommand')
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('user finds Copy link in the row of the link, and Done alone at the right of the footer', async () => {
    renderForm({
      onCreate: vi.fn(async () => ({
        __typename: 'HouseholdInvite' as const,
        id: 'inv-new',
        token: 'tok-abc',
        householdRole: 'member' as const,
        locationRoles: [],
        createdByName: 'Olive',
        expiresAt: '2026-11-25T12:00:00.000Z',
      })),
    })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Create invite link' }))
    const field = await screen.findByLabelText('Invite link')

    // Copy link is in the row of the link field
    expect(field.closest('[data-copy-row]')).toContainElement(
      screen.getByRole('button', { name: 'Copy link' }),
    )
    // It shows only "Copy", and its name still says "Copy link"
    expect(screen.getByRole('button', { name: 'Copy link' })).toHaveTextContent(
      /^Copy$/,
    )

    // Done is the only footer button, pushed to the right
    const done = screen.getByRole('button', { name: 'Done' })
    const footer = done.parentElement as HTMLElement
    expect(within(footer).getAllByRole('button')).toEqual([done])
    expect(footer).toHaveClass('justify-end')
  })

  it('user sees the choices locked while the invite is created', async () => {
    // Given a create that does not end yet
    const onClose = vi.fn()
    const onCreate = vi.fn(() => new Promise<never>(() => {}))
    renderForm({
      locations: [{ id: 'loc-1', name: 'Home' }],
      onCreate,
      onClose,
    })
    const user = userEvent.setup()

    // When the user presses Create invite link
    await user.click(screen.getByRole('button', { name: 'Create invite link' }))

    // Then both choices, Cancel and the close button are off, and the
    // button spins
    expect(
      screen.getByRole('combobox', { name: 'Household role' }),
    ).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Home' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
    const create = screen.getByRole('button', { name: 'Create invite link' })
    expect(create.querySelector('.animate-spin')).not.toBeNull()
    // And Escape does nothing
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    expect(onCreate).toHaveBeenCalledTimes(1)
  })

  it('user whose invite is refused can change a choice and try again', async () => {
    // Given a create that will be refused
    let refuse: (err: unknown) => void = () => {}
    const onCreate = vi.fn(
      () =>
        new Promise<never>((_resolve, reject) => {
          refuse = reject
        }),
    )
    renderForm({ locations: [{ id: 'loc-1', name: 'Home' }], onCreate })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Create invite link' }))
    const home = screen.getByRole('combobox', { name: 'Home' })
    expect(home).toBeDisabled()

    // When the create is refused
    await act(async () => {
      refuse(new Error('refused'))
    })

    // Then the choices work again
    expect(home).toBeEnabled()
    await user.click(home)
    await user.click(screen.getByRole('option', { name: 'Viewer' }))
    await user.click(screen.getByRole('button', { name: 'Create invite link' }))
    expect(onCreate).toHaveBeenLastCalledWith('member', [
      { locationId: 'loc-1', role: 'viewer' },
    ])
  })
})
