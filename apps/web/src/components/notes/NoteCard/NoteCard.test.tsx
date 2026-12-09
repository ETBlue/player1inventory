import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { PlaceNote } from '@/hooks/useLocationNotes'
import { hoursAgo } from '@/test/noteFixtures'
import { NoteChangedError } from '@/types'
import { NoteCard } from './NoteCard'

const first: PlaceNote = {
  target: { kind: 'location' },
  text: 'Old text',
  updatedAt: hoursAgo(5),
  updatedBy: { name: 'Ana', deleted: false, isMe: false },
}
const theirs: PlaceNote = {
  target: { kind: 'location' },
  text: 'Ben changed it',
  updatedAt: hoursAgo(0.1),
  updatedBy: { name: 'Ben', deleted: false, isMe: false },
}

// The parent of the card: like the hook, it reads the notes again on
// NoteChangedError (design L9), so the card gets the other person's note.
function Harness({
  onSave,
}: {
  onSave: (text: string, base: Date | null) => Promise<void>
}) {
  const [note, setNote] = useState<PlaceNote>(first)
  return (
    <NoteCard
      heading="Location note"
      note={note}
      canEdit
      onSave={async (text, base) => {
        try {
          await onSave(text, base)
        } catch (err) {
          if (err instanceof NoteChangedError) setNote(theirs)
          throw err
        }
      }}
    />
  )
}

describe('NoteCard', () => {
  it('user keeps their draft and sees the new note when someone else changed it', async () => {
    // Given the save is refused once because Ben changed the note
    const onSave = vi
      .fn<(text: string, base: Date | null) => Promise<void>>()
      .mockRejectedValueOnce(new NoteChangedError())
      .mockResolvedValueOnce(undefined)
    render(<Harness onSave={onSave} />)

    // When the user edits and saves
    await userEvent.click(screen.getByRole('button', { name: 'Edit note' }))
    const field = screen.getByLabelText('Edit note')
    await userEvent.clear(field)
    await userEvent.type(field, 'My draft')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    // Then the draft stays, the message says why, and Ben's note shows
    expect(screen.getByLabelText('Edit note')).toHaveValue('My draft')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Someone changed this note.',
    )
    expect(screen.getByText('Ben changed it')).toBeInTheDocument()
    expect(onSave.mock.calls[0]?.[1]).toEqual(first.updatedAt)

    // And the next Save is checked against Ben's note, the one now shown
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave.mock.calls[1]).toEqual(['My draft', theirs.updatedAt])
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('user can add the first note, sent with no base time', async () => {
    const onSave = vi.fn(async () => {})
    render(<NoteCard heading="Location note" canEdit onSave={onSave} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add a note' }))
    await userEvent.type(screen.getByLabelText('Add a note'), 'Hello')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith('Hello', null)
  })

  it('Cancel leaves the stored note as it was', async () => {
    const onSave = vi.fn(async () => {})
    render(
      <NoteCard heading="Location note" note={first} canEdit onSave={onSave} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Edit note' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getByText('Old text')).toBeInTheDocument()
  })
})
