import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { TagType } from '@/types'
import { TagColor } from '@/types'
import { EditTagTypeDialog } from '.'

// A picked AI name is written by `applyNames` AFTER the dialog's own save.
// The dialog closes only when both worked (form lock design D1).
const apply = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/useNameProposalFills', () => ({
  useNameProposalFills: () => ({
    onPick: () => () => {},
    plan: ({ names }: { names: unknown }) => ({
      maps: { names },
      fills: [{ id: 'fill' }],
    }),
    apply,
  }),
}))

const tagType: TagType = {
  id: 'type-1',
  name: 'Category',
  color: TagColor.blue,
}

async function saveWithName(onClose: () => void) {
  const user = userEvent.setup()
  render(
    <EditTagTypeDialog
      tagType={tagType}
      onSave={vi.fn().mockResolvedValue(undefined)}
      onClose={onClose}
    />,
  )
  const dialog = screen.getByRole('dialog')
  const name = within(dialog).getByLabelText('Name')
  await user.type(name, ' 2')
  await user.click(within(dialog).getByRole('button', { name: 'Save' }))
  return { dialog, name }
}

describe('EditTagTypeDialog — applyNames', () => {
  it('user sees the dialog stay shut until the picked name is applied', async () => {
    // Given an applyNames that has not finished
    let finish: () => void = () => {}
    apply.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    const onClose = vi.fn()

    // When the user saves
    await saveWithName(onClose)

    // Then the dialog has not asked to close yet
    expect(onClose).not.toHaveBeenCalled()

    // And it closes once applyNames is done
    finish()
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('user keeps the dialog open, unlocked, with the text when applyNames fails', async () => {
    // Given an applyNames that fails
    apply.mockRejectedValue(new Error('refused'))
    const onClose = vi.fn()

    // When the user saves
    const { dialog, name } = await saveWithName(onClose)

    // Then the dialog stays open, the text is kept and the buttons work again
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Cancel' }),
      ).toBeEnabled(),
    )
    expect(onClose).not.toHaveBeenCalled()
    expect(name).toHaveValue('Category 2')
    expect(name).not.toHaveAttribute('readonly')
  })
})
