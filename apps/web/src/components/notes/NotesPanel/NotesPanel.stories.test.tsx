import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NotesPanel.stories'

const {
  NoNoteParticipant,
  OneNote,
  TwoNotes,
  WithDescriptions,
  ViewerDescriptionOnly,
  Viewer,
  LongNote,
  InList,
} = composeStories(stories)

describe('NotesPanel stories smoke tests', () => {
  it('NoNoteParticipant is a Notes region with Add a note', () => {
    render(<NoNoteParticipant />)
    const region = screen.getByRole('region', { name: 'Notes' })
    expect(
      within(region).getByRole('button', { name: 'Add a note' }),
    ).toBeInTheDocument()
  })

  it('OneNote shows the location note, over the list', () => {
    render(<OneNote />)
    expect(screen.getByText(/freezer door/)).toBeInTheDocument()
    // The list behind the top bar panel is inert
    expect(screen.getByText('Apples').closest('ul')).toHaveAttribute('inert')
  })

  it('TwoNotes puts the location note first', () => {
    render(<TwoNotes />)
    const headings = screen
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
    expect(headings).toEqual(['Note for Home', 'Note for Costco at Home'])
  })

  it('Viewer shows only the note that exists, and the read-only line', () => {
    render(<Viewer />)
    expect(screen.getByText(/big bags/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Note for Home' })).toBeNull()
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

  it('InList is in the list: no dimmed page, nothing inert', () => {
    render(<InList />)
    expect(
      screen.getByRole('region', { name: 'Notes for Curry' }),
    ).toBeInTheDocument()
    expect(screen.queryByTestId('notes-backdrop')).toBeNull()
    expect(screen.getByText('Apples').closest('ul')).not.toHaveAttribute(
      'inert',
    )
  })

  it('WithDescriptions shows the location and vendor descriptions and the links', () => {
    render(<WithDescriptions />)
    expect(screen.getByText(/hall cupboard/)).toBeInTheDocument()
    expect(screen.getByText(/membership card/)).toBeInTheDocument()
    expect(
      screen.getByRole('list', { name: 'Links of Costco' }),
    ).toBeInTheDocument()
  })

  it('ViewerDescriptionOnly shows the vendor card with no read-only line', () => {
    render(<ViewerDescriptionOnly />)
    expect(
      screen.getByRole('heading', { name: 'Note for Costco at Home' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('You can read this note, but not change it.'),
    ).toBeNull()
  })
})
