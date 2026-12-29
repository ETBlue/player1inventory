import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { BulkLinkDialog, type BulkLinkDialogGroup } from '.'

const GROUPS: BulkLinkDialogGroup[] = [
  {
    id: 'kind',
    heading: 'kind',
    rows: [
      { id: 'dairy', label: 'dairy', start: 'some' },
      { id: 'snack', label: 'snack', start: 'none' },
      { id: 'fridge', label: 'fridge', start: 'all' },
    ],
  },
]

function renderDialog(choices = {}) {
  const onDone = vi.fn()
  const onCancel = vi.fn()
  render(
    <BulkLinkDialog
      open
      title="Edit tags"
      groups={GROUPS}
      choices={choices}
      onDone={onDone}
      onCancel={onCancel}
    />,
  )
  return { onDone, onCancel }
}

describe('BulkLinkDialog', () => {
  it('user who presses Done hands over the picks, kept ones included', async () => {
    const user = userEvent.setup()
    const { onDone } = renderDialog({ dairy: 'add' })
    await user.click(screen.getByRole('checkbox', { name: 'snack' }))
    await user.click(screen.getByRole('checkbox', { name: 'fridge' }))
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone).toHaveBeenCalledWith({
      dairy: 'add',
      snack: 'add',
      fridge: 'remove',
    })
  })

  it('user who taps a row back to its start hands over no pick for it', async () => {
    const user = userEvent.setup()
    const { onDone } = renderDialog()
    await user.click(screen.getByRole('checkbox', { name: 'snack' }))
    await user.click(screen.getByRole('checkbox', { name: 'snack' }))
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone).toHaveBeenCalledWith({})
  })

  it('user who presses Cancel hands over nothing', async () => {
    const user = userEvent.setup()
    const { onDone, onCancel } = renderDialog()
    await user.click(screen.getByRole('checkbox', { name: 'snack' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onDone).not.toHaveBeenCalled()
  })
})
