import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { locationNote } from '@/test/noteFixtures'
import { NotesPanel } from './NotesPanel'

// The button and the panel, wired the way `useNotesPanel` wires them: the
// button toggles, and the page content comes after the panel in a <main>
function Harness({ placement }: { placement?: 'overlay' | 'inline' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  return (
    <main>
      <div>
        <button ref={ref} type="button" onClick={() => setOpen((o) => !o)}>
          Open notes
        </button>
        {open && (
          <NotesPanel
            id="p"
            canEdit
            returnFocusRef={ref}
            onClose={() => setOpen(false)}
            {...(placement ? { placement } : {})}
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
        <span data-testid="row2">Sort</span>
      </div>
      <ul data-testid="list">
        <li>
          <button type="button">Milk</button>
        </li>
      </ul>
    </main>
  )
}

describe('NotesPanel', () => {
  it('is a region named Notes with no heading row and no close button', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Open notes' }))
    expect(screen.getByRole('region', { name: 'Notes' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Notes' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Close notes' })).toBeNull()
  })

  it('moves the focus into the panel when it opens', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Open notes' }))
    expect(screen.getByRole('region', { name: 'Notes' })).toHaveFocus()
  })

  it('Escape closes it, but not while a note is being edited', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Open notes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit note' }))
    await userEvent.keyboard('{Escape}')
    // The first Escape cancels the editor only
    expect(screen.getByRole('region', { name: 'Notes' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    screen.getByRole('region', { name: 'Notes' }).focus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Open notes' })).toHaveFocus()
  })

  it('an Escape that ends an IME composition does not close it', async () => {
    // A field in the panel that does not stop the key itself must not lose
    // the panel to the IME's Escape (isComposing, or Safari's keyCode 229)
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Open notes' }))
    const panel = screen.getByRole('region', { name: 'Notes' })

    fireEvent.keyDown(panel, { key: 'Escape', isComposing: true })
    fireEvent.keyDown(panel, { key: 'Escape', keyCode: 229 })

    expect(screen.getByRole('region', { name: 'Notes' })).toBeInTheDocument()
  })

  it('user can close the top bar panel by clicking the page behind it', async () => {
    // Given the panel open from the top bar (an overlay)
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Open notes' }))
    // When the user clicks the dimmed page under the panel
    await userEvent.click(screen.getByTestId('notes-backdrop'))
    // Then it closes, and the focus is back on the button
    expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Open notes' })).toHaveFocus()
  })

  it('makes the page behind the top bar panel inert while it is open', async () => {
    render(<Harness />)
    // Nothing is inert before it opens
    expect(screen.getByTestId('list')).not.toHaveAttribute('inert')
    await userEvent.click(screen.getByRole('button', { name: 'Open notes' }))
    // Everything after the panel is inert; the button before it is not
    expect(screen.getByTestId('row2')).toHaveAttribute('inert')
    expect(screen.getByTestId('list')).toHaveAttribute('inert')
    expect(
      screen.getByRole('button', { name: 'Open notes' }),
    ).not.toHaveAttribute('inert')
    // And the button closes it again: the page comes back
    await userEvent.click(screen.getByRole('button', { name: 'Open notes' }))
    expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull()
    expect(screen.getByTestId('row2')).not.toHaveAttribute('inert')
    expect(screen.getByTestId('list')).not.toHaveAttribute('inert')
  })

  it('an inline panel (a list item) stays in the flow: no backdrop, nothing inert', async () => {
    render(<Harness placement="inline" />)
    await userEvent.click(screen.getByRole('button', { name: 'Open notes' }))
    expect(screen.getByRole('region', { name: 'Notes' })).toBeInTheDocument()
    expect(screen.queryByTestId('notes-backdrop')).toBeNull()
    expect(screen.getByTestId('list')).not.toHaveAttribute('inert')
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

  it('dims the page with the same backdrop token as a dialog', async () => {
    // Given the top bar panel open, and a dialog open
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Open notes' }))
    // (the dialog second: an open modal dialog hides the rest of the page)
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Some dialog</DialogTitle>
        </DialogContent>
      </Dialog>,
    )

    // Then both backdrops are `bg-overlay`: one token, its alpha built in,
    // and no opacity added by either caller (design-tokens/CLAUDE.md)
    const notesBackdrop = screen.getByTestId('notes-backdrop')
    const dialogBackdrop = document.querySelector(
      '[data-state="open"].fixed.inset-0',
    )
    expect(notesBackdrop).toHaveClass('bg-overlay')
    expect(dialogBackdrop).toHaveClass('bg-overlay')
    for (const el of [notesBackdrop, dialogBackdrop]) {
      expect(el?.className).not.toMatch(/bg-overlay\/\d+/)
    }
  })
})
