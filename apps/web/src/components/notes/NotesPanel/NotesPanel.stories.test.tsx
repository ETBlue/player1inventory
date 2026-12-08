import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NotesPanel.stories'

const { NoNoteParticipant, OneNote, TwoNotes, Viewer, LongNote } =
  composeStories(stories)

describe('NotesPanel stories smoke tests', () => {
  it('NoNoteParticipant is a Notes region with Add a note', () => {
    render(<NoNoteParticipant />)
    const region = screen.getByRole('region', { name: 'Notes' })
    expect(
      within(region).getByRole('button', { name: 'Add a note' }),
    ).toBeInTheDocument()
  })

  it('OneNote shows the location note', () => {
    render(<OneNote />)
    expect(screen.getByText(/freezer door/)).toBeInTheDocument()
  })

  it('TwoNotes puts the location note first', () => {
    render(<TwoNotes />)
    const headings = screen
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
    expect(headings).toEqual(['Location note', 'Note for Costco here'])
  })

  it('Viewer shows only the note that exists, and the read-only line', () => {
    render(<Viewer />)
    expect(screen.getByText(/big bags/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Location note' })).toBeNull()
    expect(
      screen.getByText('You can read this note, but not change it.'),
    ).toBeInTheDocument()
  })

  it('LongNote scrolls inside the panel', () => {
    render(<LongNote />)
    expect(screen.getByRole('region', { name: 'Notes' })).toHaveClass(
      'overflow-y-auto',
    )
  })
})
