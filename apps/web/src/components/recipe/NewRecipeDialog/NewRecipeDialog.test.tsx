import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { db } from '@/db'
import { watchUnhandledRejections } from '@/test/unhandledRejections'
import type { Recipe } from '@/types'
import { NewRecipeDialog } from './NewRecipeDialog'

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@tanstack/react-router')>()
  return { ...original, useNavigate: () => mockNavigate }
})

const mockNavigate = vi.fn()

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  )
}

describe('NewRecipeDialog', () => {
  beforeEach(async () => {
    await db.recipes.clear()
    mockNavigate.mockClear()
  })

  it('renders when open is true', () => {
    // Given the dialog is open
    renderWithClient(<NewRecipeDialog open={true} onOpenChange={vi.fn()} />)

    // Then the dialog is visible
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('calls onOpenChange(false) when cancel is clicked', async () => {
    // Given the dialog is open
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    renderWithClient(
      <NewRecipeDialog open={true} onOpenChange={onOpenChange} />,
    )

    // When user clicks Cancel
    await user.click(screen.getByRole('button', { name: /cancel/i }))

    // Then onOpenChange is called with false
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('pre-fills the name input when initialName is provided', () => {
    // Given the dialog is open with an initialName
    renderWithClient(
      <NewRecipeDialog
        open={true}
        onOpenChange={vi.fn()}
        initialName="Pasta"
      />,
    )

    // Then the name input is pre-filled
    expect(screen.getByRole('textbox')).toHaveValue('Pasta')
  })

  it('calls onSuccess with the created recipe when provided', async () => {
    // Given the dialog is open with an onSuccess callback
    const user = userEvent.setup()
    const onSuccess = vi.fn()
    renderWithClient(
      <NewRecipeDialog
        open={true}
        onOpenChange={vi.fn()}
        onSuccess={onSuccess}
      />,
    )

    // When user types a name and submits
    await user.type(screen.getByRole('textbox'), 'Pasta')
    await user.click(screen.getByRole('button', { name: /new recipe/i }))

    // Then onSuccess is called with the recipe
    await vi.waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Pasta' }) as Recipe,
      )
    })
  })

  it('navigates to recipe detail page when onSuccess is not provided', async () => {
    // Given the dialog is open without onSuccess
    const user = userEvent.setup()
    renderWithClient(<NewRecipeDialog open={true} onOpenChange={vi.fn()} />)

    // When user types a name and submits
    await user.type(screen.getByRole('textbox'), 'Soup')
    await user.click(screen.getByRole('button', { name: /new recipe/i }))

    // Then navigate is called to the recipe detail page
    await vi.waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        expect.objectContaining({ to: '/settings/household/recipes/$id' }),
      )
    })
  })

  // A failed save (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
  // Before the fix `handleSubmit` awaited `mutateAsync` with no catch: an
  // unhandled rejection, and nothing on screen said the recipe was not made.
  it('user sees a message when creating the recipe fails', async () => {
    const rejections = watchUnhandledRejections()
    try {
      // Given the dialog is open, and a database that refuses the new recipe
      const user = userEvent.setup()
      const onOpenChange = vi.fn()
      const onSuccess = vi.fn()
      renderWithClient(
        <>
          <NewRecipeDialog
            open={true}
            onOpenChange={onOpenChange}
            onSuccess={onSuccess}
          />
          <Toaster />
        </>,
      )
      vi.spyOn(db.recipes, 'add').mockRejectedValueOnce(new Error('disk full'))

      // When the user types a name and submits
      await user.type(screen.getByRole('textbox'), 'Pasta')
      await user.click(screen.getByRole('button', { name: /new recipe/i }))

      // Then a message says so, and the dialog stays open with the name
      expect(
        await screen.findByText('Could not save the change. Please try again.'),
      ).toBeInTheDocument()
      expect(screen.getByRole('textbox')).toHaveValue('Pasta')
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(onSuccess).not.toHaveBeenCalled()
      await vi.waitFor(() =>
        expect(
          screen.getByRole('button', { name: /new recipe/i }),
        ).toBeEnabled(),
      )
      await rejections.settle()
      expect(rejections.list).toEqual([])
    } finally {
      rejections.stop()
      vi.restoreAllMocks()
    }
  })

  it('user sees the name read only while the create waits', async () => {
    try {
      // Given a create that does not end yet
      const add = vi
        .spyOn(db.recipes, 'add')
        .mockImplementationOnce(
          () =>
            new Promise<string>(() => {}) as ReturnType<typeof db.recipes.add>,
        )
      const user = userEvent.setup()
      const onOpenChange = vi.fn()
      renderWithClient(
        <NewRecipeDialog open={true} onOpenChange={onOpenChange} />,
      )
      const input = screen.getByRole('textbox')
      await user.type(input, 'Pasta')

      // When the user presses the create button
      await user.click(screen.getByRole('button', { name: /new recipe/i }))

      // Then the name is read only, Cancel and the close button are off,
      // and the create button spins
      await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
      expect(input).toHaveAttribute('readonly')
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
      const create = screen.getByRole('button', { name: /new recipe/i })
      expect(create.querySelector('.animate-spin')).not.toBeNull()
      // And typing, a second Enter and Escape do nothing
      await user.type(input, 'X{Enter}')
      expect(input).toHaveValue('Pasta')
      expect(add).toHaveBeenCalledTimes(1)
      await user.keyboard('{Escape}')
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('user whose create is refused can fix the name and create again', async () => {
    try {
      // Given a create that will be refused
      let refuse: (err: unknown) => void = () => {}
      vi.spyOn(db.recipes, 'add').mockImplementationOnce(
        () =>
          new Promise<string>((_resolve, reject) => {
            refuse = reject
          }) as ReturnType<typeof db.recipes.add>,
      )
      const user = userEvent.setup()
      const onSuccess = vi.fn()
      renderWithClient(
        <NewRecipeDialog
          open={true}
          onOpenChange={vi.fn()}
          onSuccess={onSuccess}
        />,
      )
      const input = screen.getByRole('textbox')
      await user.type(input, 'Pasta')
      await user.click(screen.getByRole('button', { name: /new recipe/i }))
      await waitFor(() => expect(input).toHaveAttribute('readonly'))

      // When the create is refused
      await act(async () => {
        refuse(new Error('refused'))
      })

      // Then the name is kept and editable again
      await waitFor(() => expect(input).not.toHaveAttribute('readonly'))
      expect(input).toHaveValue('Pasta')
      // And the user can fix the name and create again
      await user.type(input, 's')
      await user.click(screen.getByRole('button', { name: /new recipe/i }))
      await waitFor(() =>
        expect(onSuccess).toHaveBeenCalledWith(
          expect.objectContaining({ name: 'Pastas' }),
        ),
      )
    } finally {
      vi.restoreAllMocks()
    }
  })
})
