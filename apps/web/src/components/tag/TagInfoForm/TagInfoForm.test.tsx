import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Tag, TagType } from '@/types'
import { TagColor } from '@/types'
import { TagInfoForm } from '.'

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

// `parentId` is omitted, not set to `undefined`. `Tag.parentId` is optional
// and `exactOptionalPropertyTypes` rejects an explicit `undefined`.
// TagInfoForm.tsx:44 reads `tag.parentId ?? NO_PARENT`, so absent and
// `undefined` behave the same.
const baseTag: Tag = {
  id: 'tag-1',
  name: 'Dairy',
  typeId: 'type-1',
}

const tagTypes: TagType[] = [
  { id: 'type-1', name: 'Category', color: TagColor.blue },
]

describe('TagInfoForm', () => {
  it('user gets the focus in the name field when the form opens', () => {
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
      />,
    )
    expect(document.getElementById('tag-name')).toHaveFocus()
  })

  it('user keeps the focus in the title search when the form mounts late (slow network)', () => {
    // Given the person opened the title switcher and is in its search box
    // before the form's data came (bug doc
    // docs/global/bugs/2026-12-28-bug-neon-locations-timeout.md)
    const { rerender } = render(<input aria-label="Search tags" />)
    const search = screen.getByRole('textbox', { name: 'Search tags' })
    search.focus()

    // When the form mounts
    rerender(
      <>
        <input aria-label="Search tags" />
        <TagInfoForm
          tag={baseTag}
          tagTypes={tagTypes}
          parentOptions={[]}
          onSave={vi.fn()}
        />
      </>,
    )

    // Then the search box keeps the focus
    expect(search).toHaveFocus()
  })

  it('shows required error when name is empty', () => {
    render(
      <TagInfoForm
        tag={{ ...baseTag, name: '' }}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
      />,
    )
    expect(screen.getByText('This field is required.')).toBeInTheDocument()
  })

  it('does not show error when name has content', () => {
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
      />,
    )
    expect(
      screen.queryByText('This field is required.'),
    ).not.toBeInTheDocument()
  })

  it('save button is disabled when name is empty', () => {
    render(
      <TagInfoForm
        tag={{ ...baseTag, name: '' }}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('save button is disabled when not dirty', () => {
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('calls onSave with trimmed name, typeId, and parentId', async () => {
    const onSave = vi.fn()
    const user = userEvent.setup()
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={onSave}
      />,
    )
    const input = screen.getByLabelText('Name')
    await user.clear(input)
    await user.type(input, '  Produce  ')
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledWith({
      name: 'Produce',
      names: { en: 'Produce' },
      typeId: 'type-1',
      parentId: undefined,
    })
  })

  it('calls onDirtyChange(true) when name changes', async () => {
    const onDirtyChange = vi.fn()
    const user = userEvent.setup()
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    )
    const input = screen.getByLabelText('Name')
    await user.type(input, 'X')
    expect(onDirtyChange).toHaveBeenCalledWith(true)
  })

  it('type select is disabled when typeReadonly is true', () => {
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
        typeReadonly={true}
      />,
    )
    // The Select trigger button for tag type should be disabled
    expect(screen.getByRole('combobox', { name: /type/i })).toBeDisabled()
  })

  it('type select is enabled when typeReadonly is false', () => {
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
        typeReadonly={false}
      />,
    )
    expect(screen.getByRole('combobox', { name: /type/i })).not.toBeDisabled()
  })

  it('type select is enabled when typeReadonly is omitted', () => {
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
      />,
    )
    expect(screen.getByRole('combobox', { name: /type/i })).not.toBeDisabled()
  })

  it('calls onDirtyChange(false) after save', async () => {
    const onDirtyChange = vi.fn()
    const user = userEvent.setup()
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    )
    const input = screen.getByLabelText('Name')
    await user.type(input, 'X')
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
  })
})

// Template fill form, plan task F.6: a pick fills the name (design T1, T6,
// T12). The edit page shows "Was: …"; the Add Tag dialog (`fold={false}`)
// turns the fold on and opens it.
describe('TagInfoForm template fill (F.6)', () => {
  async function pickFrozen(user: ReturnType<typeof userEvent.setup>) {
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.clear(box)
    await user.type(box, '冷凍')
    await user.click(screen.getByRole('option', { name: 'Frozen · 冷凍' }))
    return box
  }

  it('user picks a tag template on the tag Info page and sees the old name under it', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(
      <TagInfoForm
        tag={{ ...baseTag, name: 'Cold', names: { en: 'Cold' } }}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={onSave}
        templateSuggestions
      />,
    )
    const box = await pickFrozen(user)
    expect(box).toHaveValue('Frozen')
    expect(screen.getByText('Was: Cold')).toBeInTheDocument()

    // Save moves the saved baseline, so the line goes
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ names: { en: 'Frozen', tw: '冷凍' } }),
    )
    expect(screen.queryByText(/^Was:/)).toBeNull()
  })

  it('user sees the old name again after a save that failed', async () => {
    // Given the tag Cold, and a save that fails
    const user = userEvent.setup()
    const onSave = vi.fn().mockRejectedValueOnce(new Error('offline'))
    render(
      <TagInfoForm
        tag={{ ...baseTag, name: 'Cold', names: { en: 'Cold' } }}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={onSave}
        templateSuggestions
      />,
    )
    await pickFrozen(user)
    expect(screen.getByText('Was: Cold')).toBeInTheDocument()

    // When the person saves and the save fails
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledTimes(1)

    // Then the edit is unsaved again, and so is its "Was" line
    expect(await screen.findByText('Was: Cold')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save/i })).toBeEnabled()
  })

  it('a name typed after a save shows no old name, also when the save kept the name', async () => {
    // Given the tag Cold, with a parent to choose
    const user = userEvent.setup()
    const onSave = vi.fn().mockResolvedValue(undefined)
    const { container } = render(
      <TagInfoForm
        tag={{ ...baseTag, name: 'Cold', names: { en: 'Cold' } }}
        tagTypes={tagTypes}
        parentOptions={[
          { id: 'tag-food', name: 'Food', typeId: 'type-1', depth: 0 },
        ]}
        onSave={onSave}
        templateSuggestions
      />,
    )
    // When the person picks Frozen, then types the old name back in both
    // languages (so the name is the saved one again)
    const box = await pickFrozen(user)
    expect(container.querySelector('details')).toHaveAttribute('open')
    await user.clear(screen.getByLabelText('Name (Traditional Chinese)'))
    await user.clear(box)
    await user.type(box, 'Cold')
    expect(screen.queryByText(/^Was:/)).toBeNull()

    // And changes the parent and saves: the save keeps the name
    await user.click(screen.getByRole('combobox', { name: /parent/i }))
    await user.click(await screen.findByRole('option', { name: 'Food' }))
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ names: { en: 'Cold' }, parentId: 'tag-food' }),
    )

    // Then a name typed by hand after the save shows no "Was" line: the
    // pick was before the save (design T4)
    await user.clear(box)
    await user.type(box, 'Ice')
    expect(box).toHaveValue('Ice')
    expect(screen.queryByText(/^Was:/)).toBeNull()
  })

  it('user picks a tag template in the Add Tag dialog and sees both names in the open fold', async () => {
    // Given the Add Tag form: a blank tag and no fold
    const user = userEvent.setup()
    const onSave = vi.fn()
    const { container } = render(
      <TagInfoForm
        tag={{ id: '', name: '', typeId: 'type-1' }}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={onSave}
        fold={false}
        templateSuggestions
      />,
    )
    expect(container.querySelector('details')).toBeNull()

    // When the person picks Frozen
    await pickFrozen(user)

    // Then the fold is on and open, with the TW name, and no "Was" line
    expect(container.querySelector('details')).toHaveAttribute('open')
    expect(screen.getByLabelText('Name (Traditional Chinese)')).toHaveValue(
      '冷凍',
    )
    expect(screen.queryByText(/^Was:/)).toBeNull()

    // And the create sends both names
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ names: { en: 'Frozen', tw: '冷凍' } }),
    )
  })

  // docs/global/bugs/2026-12-07-bug-save-looks-done-before-it-starts.md
  it('user sees Save spinning from the moment they save, before the page reports the save as running', async () => {
    // Given a page whose save has not finished, and whose `isPending` has
    // not turned on yet (TanStack Query reports it one task later)
    const user = userEvent.setup()
    const slot = document.createElement('div')
    document.body.append(slot)
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={() => new Promise<void>(() => {})}
        isPending={false}
        saveSlot={slot}
      />,
    )
    await user.type(screen.getByLabelText('Name'), 'X')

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
describe('TagInfoForm — form lock', () => {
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
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={onSave}
      />,
    )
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
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={onSave}
      />,
    )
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
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={onSave}
        onSaved={onSaved}
      />,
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
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={onSave}
        onSaved={onSaved}
      />,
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
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={onSave}
        saveSlot={slot}
      />,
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
