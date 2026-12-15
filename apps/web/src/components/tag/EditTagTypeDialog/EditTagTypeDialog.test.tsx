import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { TagType } from '@/types'
import { TagColor } from '@/types'
import { EditTagTypeDialog } from '.'

const tagType: TagType = {
  id: 'type-1',
  name: 'Category',
  color: TagColor.blue,
}

async function editName(user: ReturnType<typeof userEvent.setup>) {
  const dialog = screen.getByRole('dialog')
  const name = within(dialog).getByLabelText('Name')
  await user.type(name, ' 2')
  return { dialog, name }
}

describe('EditTagTypeDialog', () => {
  it('user sees the dialog close after a good save', async () => {
    // Given the dialog and a save that works
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onSave = vi.fn().mockResolvedValue(undefined)
    render(
      <EditTagTypeDialog tagType={tagType} onSave={onSave} onClose={onClose} />,
    )

    // When the user changes the name and presses Save
    const { dialog } = await editName(user)
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    // Then the save ran and the dialog asked to close
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('user keeps the dialog open with the text after a refused save', async () => {
    // Given a save that is refused
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onSave = vi.fn().mockRejectedValue(new Error('refused'))
    render(
      <EditTagTypeDialog tagType={tagType} onSave={onSave} onClose={onClose} />,
    )

    // When the user changes the name and presses Save
    const { dialog, name } = await editName(user)
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    // Then the dialog stays open, with the text, and the buttons work again
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Cancel' }),
      ).toBeEnabled(),
    )
    expect(onClose).not.toHaveBeenCalled()
    expect(name).toHaveValue('Category 2')
  })

  describe('while the save runs', () => {
    async function openLocked() {
      const user = userEvent.setup()
      const onClose = vi.fn()
      const onSave = vi.fn(() => new Promise<void>(() => {}))
      render(
        <EditTagTypeDialog
          tagType={tagType}
          onSave={onSave}
          onClose={onClose}
        />,
      )
      const { dialog, name } = await editName(user)
      await user.click(within(dialog).getByRole('button', { name: 'Save' }))
      return { user, onClose, dialog, name }
    }

    it('user cannot close the dialog with a click outside', async () => {
      // Given a running save
      const { onClose } = await openLocked()

      // When the user clicks outside the dialog (a raw pointer event: Radix
      // turns off the pointer events of the page behind it)
      fireEvent.pointerDown(document.body)
      fireEvent.click(document.body)

      // Then the dialog stays
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(onClose).not.toHaveBeenCalled()
    })

    it('user cannot close the dialog with Escape, the close button or Cancel', async () => {
      // Given a running save
      const { user, onClose, dialog } = await openLocked()

      // When the user presses Escape
      await user.keyboard('{Escape}')

      // Then the dialog stays, and the close button and Cancel are disabled
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(
        within(dialog).getByRole('button', { name: 'Close' }),
      ).toBeDisabled()
      expect(
        within(dialog).getByRole('button', { name: 'Cancel' }),
      ).toBeDisabled()
      expect(onClose).not.toHaveBeenCalled()
    })

    it('user sees the name field read only', async () => {
      // Given a running save
      const { name } = await openLocked()

      // Then the field is read only
      expect(name).toHaveAttribute('readonly')
    })
  })
})
