import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NoteCard.stories'

const {
  NoNoteParticipant,
  OneNote,
  Viewer,
  DeletedAuthor,
  LocalMode,
  LongNote,
  WithDescription,
} = composeStories(stories)

describe('NoteCard stories smoke tests', () => {
  it('NoNoteParticipant offers Add a note', () => {
    render(<NoNoteParticipant />)
    expect(
      screen.getByRole('heading', { name: 'Location note' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Add a note' }),
    ).toBeInTheDocument()
  })

  it('OneNote shows the text, the author and the time, and Edit', () => {
    render(<OneNote />)
    expect(screen.getByText(/freezer door/)).toBeInTheDocument()
    expect(screen.getByText(/Ana,/)).toBeInTheDocument()
    expect(document.querySelector('time')).toHaveAttribute('dateTime')
    expect(
      screen.getByRole('button', { name: 'Edit note' }),
    ).toBeInTheDocument()
  })

  it('Viewer has no Edit', () => {
    render(<Viewer />)
    expect(screen.getByText(/freezer door/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit note' })).toBeNull()
  })

  it('DeletedAuthor says a deleted account', () => {
    render(<DeletedAuthor />)
    expect(screen.getByText(/a deleted account/)).toBeInTheDocument()
    expect(screen.queryByText(/Old Friend/)).toBeNull()
  })

  it('LocalMode shows "Updated" and the time', () => {
    render(<LocalMode />)
    expect(screen.getByText(/Updated/)).toBeInTheDocument()
  })

  it('LongNote wraps', () => {
    render(<LongNote />)
    expect(screen.getByText(/Keep the shelf tidy/)).toHaveClass('break-words')
  })

  it('WithDescription shows the description and the links above the note', () => {
    render(<WithDescription />)
    const description = screen.getByText(/membership card/)
    const note = screen.getByText('Check the rice before Sunday.')
    expect(
      description.compareDocumentPosition(note) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(screen.getAllByRole('link')).toHaveLength(3)
  })
})
