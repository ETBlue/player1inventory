import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { locationNote } from '@/test/noteFixtures'
import { NotesPanel } from './NotesPanel'

// The button and the panel, wired the way `useNotesPanel` wires them
function Harness() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={ref} type="button" onClick={() => setOpen(true)}>
        Open notes
      </button>
      {open && (
        <NotesPanel
          id="p"
          canEdit
          returnFocusRef={ref}
          onClose={() => setOpen(false)}
          entries={[
            {
              key: 'location',
              heading: 'Location note',
              note: locationNote,
              onSave: vi.fn(async () => {}),
            },
          ]}
        />
      )}
    </>
  )
}

describe('NotesPanel', () => {
  it('moves the focus to its heading when it opens', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Open notes' }))
    expect(screen.getByRole('heading', { name: 'Notes' })).toHaveFocus()
  })

  it('gives the focus back to the button when ✕ closes it', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Open notes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close notes' }))
    expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Open notes' })).toHaveFocus()
  })

  it('Escape closes it, but not while a note is being edited', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Open notes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit note' }))
    await userEvent.keyboard('{Escape}')
    // The first Escape cancels the editor only
    expect(screen.getByRole('region', { name: 'Notes' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    screen.getByRole('heading', { name: 'Notes' }).focus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Open notes' })).toHaveFocus()
  })

  it('shows the read-only line only when asked (a known viewer)', () => {
    const entries = [
      { key: 'location', heading: 'Location note', note: locationNote },
    ]
    const { rerender } = render(
      <NotesPanel id="p" canEdit={false} onClose={vi.fn()} entries={entries} />,
    )
    // The note is there, the line is not (roles loading, or no role)
    expect(screen.getByText(/freezer door/)).toBeInTheDocument()
    expect(
      screen.queryByText('You can read this note, but not change it.'),
    ).toBeNull()
    rerender(
      <NotesPanel
        id="p"
        canEdit={false}
        showReadOnlyNote
        onClose={vi.fn()}
        entries={entries}
      />,
    )
    expect(
      screen.getByText('You can read this note, but not change it.'),
    ).toBeInTheDocument()
  })
})
