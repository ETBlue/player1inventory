import { act, render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AddNameDialog } from './AddNameDialog'

function deferred() {
  let resolve!: () => void
  let reject!: (err: unknown) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

// A caller like the item Vendors tab: `onAdd` awaits the create, catches a
// refusal (the caller shows the toast) and closes the dialog after a good
// create.
function Harness({
  create,
  onClose,
}: {
  create: () => Promise<void>
  onClose: () => void
}) {
  const [name, setName] = useState('')
  const [open, setOpen] = useState(true)
  return (
    <AddNameDialog
      open={open}
      title="New vendor"
      submitLabel="Add vendor"
      name={name}
      onNameChange={setName}
      onAdd={async () => {
        try {
          await create()
        } catch {
          return
        }
        setOpen(false)
      }}
      onClose={onClose}
    />
  )
}

function renderDialog(inputClassName?: string) {
  render(
    <AddNameDialog
      open
      title="New"
      submitLabel="Add"
      name="iHerb"
      onNameChange={vi.fn()}
      onAdd={vi.fn()}
      onClose={vi.fn()}
      {...(inputClassName !== undefined ? { inputClassName } : {})}
    />,
  )
  return screen.getByRole('textbox', { name: /^name$/i })
}

describe('AddNameDialog', () => {
  it('shows the name as typed when no input class is given', () => {
    // Given a vendor or location dialog, which passes no class
    // (Name Display Convention: these names keep their own casing)
    const input = renderDialog()

    // Then the input does not capitalize the name
    expect(input).not.toHaveClass('capitalize')
  })

  it('passes the input class to the name input', () => {
    // Given a tag or recipe dialog, which passes "capitalize"
    const input = renderDialog('capitalize')

    // Then the input capitalizes the name
    expect(input).toHaveClass('capitalize')
  })

  it('user sees the name read only while the add waits', async () => {
    const user = userEvent.setup()
    // Given a typed name, and a create that waits
    const create = vi.fn(() => new Promise<void>(() => {}))
    const onClose = vi.fn()
    render(<Harness create={create} onClose={onClose} />)
    const input = screen.getByRole('textbox', { name: /^name$/i })
    await user.type(input, 'Costco')

    // When the user presses Add
    await user.click(screen.getByRole('button', { name: 'Add vendor' }))

    // Then the name is read only, Cancel and the close button are off, and
    // Add spins
    expect(input).toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
    const add = screen.getByRole('button', { name: 'Add vendor' })
    expect(add.querySelector('.animate-spin')).not.toBeNull()
    // And typing, a second Enter and Escape do nothing
    await user.type(input, 'X{Enter}')
    expect(input).toHaveValue('Costco')
    expect(create).toHaveBeenCalledTimes(1)
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('user whose add is refused can fix the name and add again', async () => {
    const user = userEvent.setup()
    // Given a typed name, and a create that will be refused
    const first = deferred()
    const create = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValueOnce(undefined)
    render(<Harness create={create} onClose={vi.fn()} />)
    const input = screen.getByRole('textbox', { name: /^name$/i })
    await user.type(input, 'Costco')
    await user.click(screen.getByRole('button', { name: 'Add vendor' }))
    // (No focus check here: the dialog's focus trap keeps the focus inside
    // the dialog, so the focus cannot fall to the page body)

    // When the create is refused
    await act(async () => {
      first.reject(new Error('refused'))
      await first.promise.catch(() => {})
    })

    // Then the dialog stays open with the name, editable again
    expect(input).toHaveValue('Costco')
    expect(input).not.toHaveAttribute('readonly')
    // And the user can fix the name and add again: the dialog closes
    await user.type(input, '!')
    await user.click(screen.getByRole('button', { name: 'Add vendor' }))
    expect(create).toHaveBeenCalledTimes(2)
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })
})
