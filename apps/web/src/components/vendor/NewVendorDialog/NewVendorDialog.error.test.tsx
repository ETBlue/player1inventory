import { CombinedGraphQLErrors } from '@apollo/client/errors'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NewVendorDialog } from './NewVendorDialog'

// A failed `createVendor` used to leave the dialog open with no message:
// `handleSubmit` awaited `mutateAsync` with no `catch`, so the rejection was
// unhandled (households H5, review of task F.6). The dialog now shows a toast
// and stays open, so the user can try again.

const toastError = vi.fn()
vi.mock('sonner', () => ({
  toast: { error: (...args: unknown[]) => toastError(...args) },
}))

const mutateAsync = vi.fn()
vi.mock('@/hooks/useVendors', () => ({
  useCreateVendor: () => ({ mutateAsync, isPending: false }),
}))

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@tanstack/react-router')>()
  return { ...original, useNavigate: () => vi.fn() }
})

function forbidden() {
  return new CombinedGraphQLErrors({
    errors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }],
  })
}

async function submit(name: string) {
  const user = userEvent.setup()
  const onOpenChange = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NewVendorDialog open={true} onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  )
  await user.type(screen.getByRole('textbox'), name)
  await user.click(screen.getByRole('button', { name: /new vendor/i }))
  return { onOpenChange }
}

describe('NewVendorDialog when creating fails', () => {
  beforeEach(() => {
    toastError.mockReset()
    mutateAsync.mockReset()
  })

  it('user sees an error message when the server refuses to create a vendor', async () => {
    // Given the server refuses the create with FORBIDDEN
    mutateAsync.mockRejectedValue(forbidden())

    // When the user submits a name
    const { onOpenChange } = await submit('Lidl')

    // Then a toast says why, and the dialog stays open
    await vi.waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        'Only a household owner or manager can add a vendor.',
      ),
    )
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('user sees a general error message when creating a vendor fails for another reason', async () => {
    // Given the create fails with a plain error
    mutateAsync.mockRejectedValue(new Error('network down'))

    // When the user submits a name
    await submit('Lidl')

    // Then a general toast names the vendor
    await vi.waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        'Could not add Lidl. Please try again.',
      ),
    )
  })
})

describe('NewVendorDialog while the create runs', () => {
  beforeEach(() => {
    toastError.mockReset()
    mutateAsync.mockReset()
  })

  it('user sees the name read only while the create waits', async () => {
    // Given a create that waits
    mutateAsync.mockImplementation(() => new Promise(() => {}))

    // When the user submits a name
    const { onOpenChange } = await submit('Lidl')

    // Then the name is read only, Cancel and the close button are off, and
    // the create button spins
    const input = screen.getByRole('textbox')
    expect(input).toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
    const create = screen.getByRole('button', { name: /new vendor/i })
    expect(create.querySelector('.animate-spin')).not.toBeNull()
    // And typing, a second Enter and Escape do nothing
    const user = userEvent.setup()
    await user.type(input, 'X{Enter}')
    expect(input).toHaveValue('Lidl')
    expect(mutateAsync).toHaveBeenCalledTimes(1)
    await user.keyboard('{Escape}')
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('user whose create is refused can fix the name and create again', async () => {
    // Given a create that will be refused, then one that works
    let refuse!: (err: unknown) => void
    const first = new Promise((_, reject) => {
      refuse = reject
    })
    mutateAsync
      .mockImplementationOnce(() => first)
      .mockResolvedValueOnce({ id: 'v1', name: 'Lidl!' })
    const { onOpenChange } = await submit('Lidl')
    const input = screen.getByRole('textbox')
    expect(input).toHaveAttribute('readonly')

    // When the create is refused
    await act(async () => {
      refuse(new Error('network down'))
      await first.catch(() => {})
    })

    // Then the name is editable again, with the typed text
    expect(input).not.toHaveAttribute('readonly')
    expect(input).toHaveValue('Lidl')
    // And the user can fix it and create again: the dialog closes
    const user = userEvent.setup()
    await user.type(input, '!')
    await user.click(screen.getByRole('button', { name: /new vendor/i }))
    expect(mutateAsync).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })
})
