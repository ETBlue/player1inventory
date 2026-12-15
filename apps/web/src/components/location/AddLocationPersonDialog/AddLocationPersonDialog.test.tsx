import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AddLocationPersonDialog, type AddLocationPersonDialogProps } from '.'

// The Add person dialog of a location's people page (households H5c, task
// H.5). The page decides who is listed (household members with no role here)
// and which roles are offered (the roles the caller may give).

function renderDialog(props: Partial<AddLocationPersonDialogProps> = {}) {
  const onAdd = vi.fn()
  const onClose = vi.fn()
  render(
    <AddLocationPersonDialog
      candidates={[
        { userId: 'u-mia', displayName: 'mia' },
        { userId: 'u-max', displayName: 'Max Lin' },
      ]}
      roles={['participant', 'viewer']}
      onAdd={onAdd}
      onClose={onClose}
      {...props}
    />,
  )
  return { onAdd, onClose }
}

describe('AddLocationPersonDialog', () => {
  it('lists the candidates and the given roles, and sends the choice', async () => {
    const user = userEvent.setup()
    const { onAdd } = renderDialog()
    const dialog = screen.getByRole('dialog')
    const submit = within(dialog).getByRole('button', { name: 'Add person' })
    // Nobody is chosen yet, so Add is off
    expect(submit).toBeDisabled()

    await user.click(within(dialog).getByRole('combobox', { name: 'Person' }))
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['mia', 'Max Lin'])
    await user.click(screen.getByRole('option', { name: 'Max Lin' }))

    await user.click(within(dialog).getByRole('combobox', { name: 'Role' }))
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Participant', 'Viewer'])
    await user.click(screen.getByRole('option', { name: 'Viewer' }))

    await user.click(submit)
    expect(onAdd).toHaveBeenCalledWith('u-max', 'viewer')
  })

  it('user sees a placeholder on Person until someone is chosen', () => {
    renderDialog()
    expect(screen.getByRole('combobox', { name: 'Person' })).toHaveTextContent(
      'Choose a person',
    )
  })

  it('starts on participant when it may be given', () => {
    renderDialog({ roles: ['organizer', 'participant', 'viewer'] })
    expect(screen.getByRole('combobox', { name: 'Role' })).toHaveTextContent(
      'Participant',
    )
  })

  it('user sees the choices locked while the add waits', async () => {
    const user = userEvent.setup()
    // Given a chosen person, and an add that does not end yet
    const onAdd = vi.fn(() => new Promise<void>(() => {}))
    const { onClose } = renderDialog({ onAdd })
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('combobox', { name: 'Person' }))
    await user.click(screen.getByRole('option', { name: 'mia' }))

    // When the user presses Add person
    const submit = within(dialog).getByRole('button', { name: 'Add person' })
    await user.click(submit)

    // Then both choices, Cancel and the close button are off, and Add
    // person spins
    expect(
      within(dialog).getByRole('combobox', { name: 'Person' }),
    ).toBeDisabled()
    expect(
      within(dialog).getByRole('combobox', { name: 'Role' }),
    ).toBeDisabled()
    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeDisabled()
    expect(submit.querySelector('.animate-spin')).not.toBeNull()
    // And Escape does nothing
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    expect(onAdd).toHaveBeenCalledTimes(1)
  })

  it('user whose add is refused can change the choice and add again', async () => {
    const user = userEvent.setup()
    // Given an add that will fail (the page shows the toast), then one that
    // works
    let fail: () => void = () => {}
    const onAdd = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            fail = resolve
          }),
      )
      .mockResolvedValueOnce(undefined)
    renderDialog({ onAdd })
    const dialog = screen.getByRole('dialog')
    const person = within(dialog).getByRole('combobox', { name: 'Person' })
    await user.click(person)
    await user.click(screen.getByRole('option', { name: 'mia' }))
    await user.click(within(dialog).getByRole('button', { name: 'Add person' }))
    expect(person).toBeDisabled()

    // When the add ends with the dialog still open
    await act(async () => fail())

    // Then the choices work again, and the user can add another person
    expect(person).toBeEnabled()
    await user.click(person)
    await user.click(screen.getByRole('option', { name: 'Max Lin' }))
    await user.click(within(dialog).getByRole('button', { name: 'Add person' }))
    expect(onAdd).toHaveBeenCalledTimes(2)
    expect(onAdd).toHaveBeenLastCalledWith('u-max', 'participant')
  })
})
