import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { NoteEditor } from './NoteEditor'

describe('NoteEditor', () => {
  it('user can save the text they typed', async () => {
    const onSave = vi.fn(async () => {})
    render(
      <NoteEditor
        label="Add a note"
        initialText=""
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    await userEvent.type(screen.getByLabelText('Add a note'), 'Buy milk')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith('Buy milk')
  })

  it('shows no text that explains editing: the field and Save say it', () => {
    render(
      <NoteEditor
        label="Add a note"
        initialText=""
        onSave={vi.fn(async () => {})}
        onCancel={vi.fn()}
      />,
    )
    // The field keeps its name for a screen reader…
    const field = screen.getByRole('textbox', { name: 'Add a note' })
    // …but the label is not shown, and there is no hint in the field
    expect(screen.getByText('Add a note')).toHaveClass('sr-only')
    expect(field).not.toHaveAttribute('placeholder')
  })

  it('Escape is Cancel, and does not reach a parent', async () => {
    const onCancel = vi.fn()
    const parentKey = vi.fn()
    document.addEventListener('keydown', parentKey)
    render(
      <NoteEditor
        label="Edit note"
        initialText="x"
        onSave={vi.fn(async () => {})}
        onCancel={onCancel}
      />,
    )
    screen.getByLabelText('Edit note').focus()
    await userEvent.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(parentKey).not.toHaveBeenCalled()
    document.removeEventListener('keydown', parentKey)
  })

  it('an Escape while an IME composes is not Cancel, and does not reach the panel', () => {
    // Given a note being typed with an IME, and a key listener above the
    // editor (a stand-in for the panel, whose own Escape closes it)
    const onCancel = vi.fn()
    const panelKey = vi.fn()
    document.addEventListener('keydown', panelKey)
    render(
      <NoteEditor
        label="Add a note"
        initialText=""
        onSave={vi.fn(async () => {})}
        onCancel={onCancel}
      />,
    )
    const field = screen.getByRole('textbox', { name: 'Add a note' })
    fireEvent.change(field, { target: { value: '買牛奶' } })

    // When Escape comes while the IME composes (it only cancels the
    // composition), also as Safari's keyCode 229
    fireEvent.keyDown(field, { key: 'Escape', isComposing: true })
    fireEvent.keyDown(field, { key: 'Escape', keyCode: 229 })

    // Then the editor stays with the draft, and the panel does not close
    expect(onCancel).not.toHaveBeenCalled()
    expect(panelKey).not.toHaveBeenCalled()
    expect(field).toHaveValue('買牛奶')

    // And a plain Escape after the composition is Cancel (the positive
    // control)
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(1)
    document.removeEventListener('keydown', panelKey)
  })

  it('user can save the note with Ctrl+Enter or ⌘+Enter', async () => {
    // Given a note being edited
    const onSave = vi.fn(async () => {})
    render(
      <NoteEditor
        label="Edit note"
        initialText=""
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    const field = screen.getByRole('textbox', { name: 'Edit note' })
    await userEvent.type(field, 'Buy milk')

    // When they press Ctrl+Enter
    await userEvent.keyboard('{Control>}{Enter}{/Control}')

    // Then the note is saved, with no new line added
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenLastCalledWith('Buy milk')

    // And ⌘+Enter (macOS) saves too
    await userEvent.keyboard('{Meta>}{Enter}{/Meta}')
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(2))
    expect(onSave).toHaveBeenLastCalledWith('Buy milk')
  })

  it('user can add a new line with Enter or Shift+Enter, which does not save', async () => {
    const onSave = vi.fn(async () => {})
    render(
      <NoteEditor
        label="Edit note"
        initialText=""
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    const field = screen.getByRole('textbox', { name: 'Edit note' })
    await userEvent.type(field, 'a{Enter}b{Shift>}{Enter}{/Shift}c')
    expect(field).toHaveValue('a\nb\nc')
    expect(onSave).not.toHaveBeenCalled()
  })

  it('a Ctrl+Enter while an IME composes does not save', () => {
    const onSave = vi.fn(async () => {})
    render(
      <NoteEditor
        label="Edit note"
        initialText="x"
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    const field = screen.getByRole('textbox', { name: 'Edit note' })
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true, isComposing: true })
    fireEvent.keyDown(field, { key: 'Enter', metaKey: true, keyCode: 229 })
    expect(onSave).not.toHaveBeenCalled()
  })

  it('names the save shortcut for a screen reader', () => {
    render(
      <NoteEditor
        label="Edit note"
        initialText=""
        onSave={vi.fn(async () => {})}
        onCancel={vi.fn()}
      />,
    )
    expect(screen.getByRole('textbox', { name: 'Edit note' })).toHaveAttribute(
      'aria-keyshortcuts',
      'Control+Enter Meta+Enter',
    )
  })

  it('keeps the draft when the save is refused', async () => {
    const onSave = vi.fn(async (_text: string) => {
      throw new Error('refused')
    })
    render(
      <NoteEditor
        label="Edit note"
        initialText="Old"
        onSave={async (t) => {
          await onSave(t).catch(() => {})
        }}
        onCancel={vi.fn()}
      />,
    )
    const field = screen.getByLabelText('Edit note')
    await userEvent.clear(field)
    await userEvent.type(field, 'New draft')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith('New draft')
    expect(field).toHaveValue('New draft')
  })

  it('reports when the draft differs from the saved text, and false when it closes', async () => {
    // Given an editor of the saved text "Milk"
    const onDirtyChange = vi.fn()
    const { unmount } = render(
      <NoteEditor
        label="Edit note"
        initialText="Milk"
        onSave={vi.fn(async () => {})}
        onCancel={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    )
    // Then it starts clean
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)

    // When a letter is typed, the draft is dirty
    const field = screen.getByLabelText('Edit note')
    await userEvent.type(field, '!')
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)

    // When it is removed again, the draft equals the saved text
    await userEvent.type(field, '{Backspace}')
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)

    // When the editor closes with a change, it reports false
    await userEvent.type(field, '?')
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)
    unmount()
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
  })
})

describe('NoteEditor — the form lock', () => {
  it('user sees the fields read only while the save waits', async () => {
    // Given a typed note, and a save that does not end yet
    const onSave = vi.fn((_text: string) => new Promise<void>(() => {}))
    const onCancel = vi.fn()
    const user = userEvent.setup()
    render(
      <NoteEditor
        label="Edit note"
        initialText="Milk"
        onSave={onSave}
        onCancel={onCancel}
      />,
    )
    const field = screen.getByRole('textbox', { name: 'Edit note' })
    await user.type(field, '!')
    const save = screen.getByRole('button', { name: 'Save' })

    // When the user presses Save
    await user.click(save)

    // Then the text is read only (not disabled) and looks locked, Cancel
    // is off, and Save spins
    expect(field).toHaveAttribute('readonly')
    expect(field).toHaveAttribute('data-locked')
    expect(field).not.toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(save.querySelector('.animate-spin')).not.toBeNull()
    // And typing and a second Ctrl+Enter do nothing
    await user.type(field, '?')
    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(field).toHaveValue('Milk!')
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('Escape does not cancel the note while the save waits', async () => {
    // Given a save that does not end yet, started with Ctrl+Enter, and a key
    // listener above the editor (a stand-in for the panel)
    const onCancel = vi.fn()
    const panelKey = vi.fn()
    const user = userEvent.setup()
    render(
      <NoteEditor
        label="Edit note"
        initialText="Milk"
        onSave={() => new Promise<void>(() => {})}
        onCancel={onCancel}
      />,
    )
    const field = screen.getByRole('textbox', { name: 'Edit note' })
    await user.type(field, '!')
    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(field).toHaveAttribute('readonly')

    // When the user presses Escape (the listener counts only this key)
    document.addEventListener('keydown', panelKey)
    await user.keyboard('{Escape}')

    // Then the editor is not cancelled, and the panel does not close
    expect(onCancel).not.toHaveBeenCalled()
    expect(panelKey).not.toHaveBeenCalled()
    expect(field).toHaveValue('Milk!')
    document.removeEventListener('keydown', panelKey)
  })

  it('user whose save is refused can fix the text and save again', async () => {
    // Given a save that the card will refuse: the card catches the error
    // and keeps the editor open, so `onSave` resolves
    let refuse: () => void = () => {}
    const onSave = vi
      .fn<(text: string) => Promise<void>>()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            refuse = resolve
          }),
      )
      .mockResolvedValueOnce(undefined)
    const user = userEvent.setup()
    render(
      <NoteEditor
        label="Edit note"
        initialText="Milk"
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    const field = screen.getByRole('textbox', { name: 'Edit note' })
    await user.type(field, '!')
    const save = screen.getByRole('button', { name: 'Save' })
    await user.click(save)
    expect(field).toHaveAttribute('readonly')

    // When the save is refused
    await act(async () => {
      refuse()
    })

    // Then the text is kept and editable again, and the focus is back on Save
    expect(field).toHaveValue('Milk!')
    expect(field).not.toHaveAttribute('readonly')
    expect(save).toHaveFocus()
    // And the user can fix it and save again
    await user.type(field, '?')
    await user.click(save)
    expect(onSave).toHaveBeenCalledTimes(2)
    expect(onSave).toHaveBeenLastCalledWith('Milk!?')
  })
})
