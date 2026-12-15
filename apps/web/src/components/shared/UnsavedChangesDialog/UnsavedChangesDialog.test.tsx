import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { UnsavedChangesDialog } from '.'

function renderDialog(save: () => Promise<boolean>) {
  const onCancel = vi.fn()
  const onLeave = vi.fn()
  render(
    <UnsavedChangesDialog
      open
      onCancel={onCancel}
      onLeave={onLeave}
      saveControl={{ canSave: true, save }}
    />,
  )
  return { onCancel, onLeave }
}

describe('UnsavedChangesDialog — form lock', () => {
  it('user cannot press Cancel, Discard or Save, or press Escape, while the save runs', async () => {
    // Given a save that has not finished
    const user = userEvent.setup()
    const save = vi.fn(() => new Promise<boolean>(() => {}))
    const { onCancel, onLeave } = renderDialog(save)

    // When the user presses Save in the dialog
    await user.click(screen.getByRole('button', { name: 'Save' }))

    // Then all three buttons are disabled
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Discard' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()

    // And Escape does not close the dialog
    await user.keyboard('{Escape}')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(onCancel).not.toHaveBeenCalled()
    expect(onLeave).not.toHaveBeenCalled()
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('user leaves the page once, after a good save', async () => {
    // Given a save that works
    const user = userEvent.setup()
    const { onLeave } = renderDialog(() => Promise.resolve(true))

    // When the user presses Save
    await user.click(screen.getByRole('button', { name: 'Save' }))

    // Then the page is left once
    await waitFor(() => expect(onLeave).toHaveBeenCalledTimes(1))
  })

  it('user stays and can press the buttons again after a failed save', async () => {
    // Given a save that fails
    const user = userEvent.setup()
    const { onLeave } = renderDialog(() => Promise.resolve(false))

    // When the user presses Save
    await user.click(screen.getByRole('button', { name: 'Save' }))

    // Then the dialog stays and its buttons work again
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Discard' })).toBeEnabled(),
    )
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled()
    expect(onLeave).not.toHaveBeenCalled()
  })
})
