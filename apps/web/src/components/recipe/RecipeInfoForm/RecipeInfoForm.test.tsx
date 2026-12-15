import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Recipe } from '@/types'
import { RecipeInfoForm } from '.'

// Wraps the real lock to tell whether a `run` is still active. This is the
// only way to see the lock's unlock before React draws it.
const runState = vi.hoisted(() => ({ active: 0 }))
vi.mock('@/components/shared/FormLock', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/components/shared/FormLock')>()
  return {
    ...actual,
    useFormLock: () => {
      const lock = actual.useFormLock()
      return {
        ...lock,
        run: async <T,>(save: () => Promise<T>) => {
          runState.active += 1
          try {
            return await lock.run(save)
          } finally {
            runState.active -= 1
          }
        },
      }
    },
  }
})

const baseRecipe: Recipe = {
  id: 'recipe-1',
  name: 'Pasta Dinner',
  items: [],
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
}

describe('RecipeInfoForm', () => {
  it('shows required error when name is empty', () => {
    render(
      <RecipeInfoForm recipe={{ ...baseRecipe, name: '' }} onSave={vi.fn()} />,
    )
    expect(screen.getByText('This field is required.')).toBeInTheDocument()
  })

  it('save button is disabled when name is empty', () => {
    render(
      <RecipeInfoForm recipe={{ ...baseRecipe, name: '' }} onSave={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('calls onSave with trimmed name', async () => {
    const onSave = vi.fn()
    const user = userEvent.setup()
    render(<RecipeInfoForm recipe={baseRecipe} onSave={onSave} />)
    const input = screen.getByLabelText('Name')
    await user.clear(input)
    await user.type(input, '  Pasta Night  ')
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledWith({
      name: 'Pasta Night',
      names: { en: 'Pasta Night' },
    })
  })

  it('calls onDirtyChange when dirty state changes', async () => {
    const onDirtyChange = vi.fn()
    const user = userEvent.setup()
    render(
      <RecipeInfoForm
        recipe={baseRecipe}
        onSave={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    )
    const input = screen.getByLabelText('Name')
    await user.type(input, 'X')
    expect(onDirtyChange).toHaveBeenCalledWith(true)
  })

  // docs/global/bugs/2026-12-07-bug-save-looks-done-before-it-starts.md
  it('user sees Save spinning from the moment they save, before the page reports the save as running', async () => {
    // Given a recipe page whose save has not finished, and whose `isPending`
    // has not turned on yet (TanStack Query reports it one task later)
    const user = userEvent.setup()
    const slot = document.createElement('div')
    document.body.append(slot)
    render(
      <RecipeInfoForm
        recipe={baseRecipe}
        onSave={() => new Promise<void>(() => {})}
        isPending={false}
        saveSlot={slot}
      />,
    )
    await user.type(screen.getByLabelText('Name'), ' Night')

    // When the user presses Save in the top bar
    const save = screen.getByRole('button', { name: /save/i })
    await user.click(save)

    // Then Save spins: it does not look done while the save runs
    expect(save).toBeDisabled()
    expect(save.querySelector('.animate-spin')).not.toBeNull()
    slot.remove()
  })
})

// The form lock (design guide, *Patterns › Forms*, *While a save runs*)
describe('RecipeInfoForm — form lock', () => {
  it('user cannot change the fields or save again while a save runs', async () => {
    // Given a save that has not finished
    const user = userEvent.setup()
    let finish: () => void = () => {}
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    render(<RecipeInfoForm recipe={baseRecipe} onSave={onSave} />)
    const name = screen.getByLabelText('Name')
    await user.type(name, 'X')

    // When the user presses Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the name field is read only: typing and a second Enter do nothing
    expect(name).toHaveAttribute('readonly')
    await user.type(name, 'Y{Enter}')
    expect((name as HTMLInputElement).value).not.toContain('Y')
    expect(onSave).toHaveBeenCalledTimes(1)

    // And the field is editable again once the save has settled
    finish()
    await waitFor(() => expect(name).not.toHaveAttribute('readonly'))
  })

  it('user can type again after a refused save', async () => {
    // Given a save that is refused
    const user = userEvent.setup()
    const onSave = vi.fn().mockRejectedValue(new Error('refused'))
    render(<RecipeInfoForm recipe={baseRecipe} onSave={onSave} />)
    const name = screen.getByLabelText('Name')
    await user.type(name, 'X')

    // When the user presses Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the text is kept and the field is editable again
    await waitFor(() => expect(name).not.toHaveAttribute('readonly'))
    expect((name as HTMLInputElement).value).toContain('X')
  })

  it('user sees onSaved run before the lock ends, and not after a refused save', async () => {
    // Given an onSaved that records whether the lock's run is still active
    // (a save left pending by an earlier test must not count)
    runState.active = 0
    const user = userEvent.setup()
    const onSave = vi.fn().mockResolvedValue(undefined)
    let runActiveInOnSaved: boolean | undefined
    const onSaved = vi.fn(() => {
      runActiveInOnSaved = runState.active > 0
    })
    render(
      <RecipeInfoForm recipe={baseRecipe} onSave={onSave} onSaved={onSaved} />,
    )
    await user.type(screen.getByLabelText('Name'), 'X')

    // When the user presses Save and it works
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then onSaved ran while the lock was still on
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(runActiveInOnSaved).toBe(true)
  })

  it('user does not see onSaved run after a refused save', async () => {
    // Given a save that is refused
    const user = userEvent.setup()
    const onSave = vi.fn().mockRejectedValue(new Error('refused'))
    const onSaved = vi.fn()
    render(
      <RecipeInfoForm recipe={baseRecipe} onSave={onSave} onSaved={onSaved} />,
    )
    await user.type(screen.getByLabelText('Name'), 'X')

    // When the user presses Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then onSaved is not called
    await waitFor(() =>
      expect(screen.getByLabelText('Name')).not.toHaveAttribute('readonly'),
    )
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('user sees the field read only when the Save button is outside the form', async () => {
    // Given a Save button portalled out of the form
    const user = userEvent.setup()
    const slot = document.createElement('div')
    document.body.append(slot)
    const onSave = vi.fn(() => new Promise<void>(() => {}))
    render(
      <RecipeInfoForm recipe={baseRecipe} onSave={onSave} saveSlot={slot} />,
    )
    const name = screen.getByLabelText('Name')
    await user.type(name, 'X')

    // When the user presses that Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the lock reaches the fields: the portal is inside the provider
    expect(name).toHaveAttribute('readonly')
    slot.remove()
  })
})
