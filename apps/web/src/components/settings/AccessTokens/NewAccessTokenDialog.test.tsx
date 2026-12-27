import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CreatedAccessToken } from '@/hooks/useAccessTokens'
import type { HouseholdChoice } from '@/hooks/useMyHouseholds'
import { NewAccessTokenDialog } from '.'

// The form lock of the new token dialog (form lock plan, task 5): from the
// press of Create until the create settles, the form is locked.

const households: HouseholdChoice[] = [
  {
    __typename: 'HouseholdChoice',
    id: 'hh-lin',
    name: 'the Lin home',
    role: 'owner',
    isActive: true,
  },
]

function renderDialog(onCreate: () => Promise<CreatedAccessToken>) {
  const onClose = vi.fn()
  render(
    <NewAccessTokenDialog
      onClose={onClose}
      households={households}
      onCreate={onCreate}
    />,
  )
  return { onClose, user: userEvent.setup() }
}

describe('NewAccessTokenDialog while the create runs', () => {
  it('user sees the form locked while the token is created', async () => {
    // Given a typed name, and a create that does not end yet
    const onCreate = vi.fn(() => new Promise<CreatedAccessToken>(() => {}))
    const { onClose, user } = renderDialog(onCreate)
    const name = screen.getByLabelText('Name')
    await user.type(name, 'Claude')

    // When the user presses Create
    await user.click(screen.getByRole('button', { name: 'Create' }))

    // Then the name is read only, the two choices, Cancel and the close
    // button are off, and Create spins
    expect(name).toHaveAttribute('readonly')
    expect(screen.getByRole('combobox', { name: 'Expires' })).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Household' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
    const create = screen.getByRole('button', { name: 'Create' })
    expect(create.querySelector('.animate-spin')).not.toBeNull()
    // And typing, a second Enter and Escape do nothing
    await user.type(name, 'X{Enter}')
    expect(name).toHaveValue('Claude')
    expect(onCreate).toHaveBeenCalledTimes(1)
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('user whose create is refused can fix the name and create again', async () => {
    // Given a create that will be refused
    let refuse: (err: unknown) => void = () => {}
    const onCreate = vi.fn(
      () =>
        new Promise<CreatedAccessToken>((_resolve, reject) => {
          refuse = reject
        }),
    )
    const { user } = renderDialog(onCreate)
    const name = screen.getByLabelText('Name')
    await user.type(name, 'Claude')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(name).toHaveAttribute('readonly')

    // When the create is refused
    await act(async () => {
      refuse(new Error('refused'))
    })

    // Then the name is kept and editable again
    expect(name).not.toHaveAttribute('readonly')
    await user.type(name, ' 2')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(onCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'Claude 2' }),
    )
  })
})

// Bug doc `docs/global/bugs/2026-12-26-bug-new-account-household-list.md`:
// on a brand-new account the household list arrives after the dialog
// opened. The select must then start on that household, and Create must
// send its id, never `""`.
describe('NewAccessTokenDialog when the household list arrives late', () => {
  it.each([
    ['an empty list', [] as HouseholdChoice[]],
    ['no list yet', undefined],
  ])('user with %s at first creates the token for the household that arrives', async (_label, first) => {
    // Given the dialog opened before the household list had the household
    const onCreate = vi.fn(async () => ({
      token: {} as CreatedAccessToken['token'],
      plainToken: 'p1i_pat_x',
    }))
    const props = { onClose: vi.fn(), onCreate }
    const { rerender } = render(
      <NewAccessTokenDialog {...props} households={first} />,
    )
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Name'), 'Claude')

    // When the list arrives with the new household
    rerender(<NewAccessTokenDialog {...props} households={households} />)

    // Then the select shows it, and Create sends its id
    expect(
      screen.getByRole('combobox', { name: 'Household' }),
    ).toHaveTextContent('the Lin home')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ householdId: 'hh-lin' }),
    )
  })
})
