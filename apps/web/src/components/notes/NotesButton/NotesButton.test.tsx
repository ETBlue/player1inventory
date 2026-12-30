import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { NotesButton } from './NotesButton'

// Who sees the notes button (notes design L10): a participant or organizer
// always, a viewer only when a note exists.
function renderButton(props: { canEdit: boolean; hasNote: boolean }) {
  return render(
    <div>
      <span>toolbar</span>
      <NotesButton
        {...props}
        isNew={false}
        expanded={false}
        controlsId="panel"
        onClick={vi.fn()}
      />
    </div>,
  )
}

describe('NotesButton', () => {
  it('location viewer sees the button when a note exists', () => {
    renderButton({ canEdit: false, hasNote: true })
    expect(screen.getByRole('button', { name: 'Notes' })).toBeInTheDocument()
  })

  it('location viewer gets no button when there is no note', () => {
    renderButton({ canEdit: false, hasNote: false })
    // Something present first, so the absence is not an empty render
    expect(screen.getByText('toolbar')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /notes/i })).toBeNull()
  })

  it('location participant sees the button with no note, to add the first one', () => {
    renderButton({ canEdit: true, hasNote: false })
    expect(
      screen.getByRole('button', { name: 'Notes, empty' }),
    ).toBeInTheDocument()
  })

  // Empty and "has a note" (owner review of #763 round 6, 2026-12-30): the
  // SAME outline icon in both states. A note inverts the button (its fill),
  // and the name says "empty" when no note shows.
  it('user sees an outline icon and "empty" in the name when there is no note', () => {
    renderButton({ canEdit: true, hasNote: false })
    const button = screen.getByRole('button', { name: 'Notes, empty' })
    expect(button).toHaveAttribute('data-note-state', 'empty')
    expect(button.querySelector('svg')).not.toHaveClass('fill-current')
  })

  it('user sees the same outline icon on an inverted button and no "empty" in the name when there is a note', () => {
    renderButton({ canEdit: true, hasNote: true })
    const button = screen.getByRole('button', { name: 'Notes' })
    expect(button).toHaveAttribute('data-note-state', 'filled')
    expect(button).toHaveClass('bg-importance-neutral-background')
    expect(button.querySelector('svg')).not.toHaveClass('fill-current')
  })

  it('user sees "empty" in the name of a recipe card button with no note', () => {
    render(
      <NotesButton
        canEdit
        hasNote={false}
        isNew={false}
        expanded={false}
        controlsId="panel"
        onClick={vi.fn()}
        size="sm"
        placeName="Curry"
      />,
    )
    const button = screen.getByRole('button', {
      name: 'Notes for Curry, empty',
    })
    expect(button.querySelector('svg')).not.toHaveClass('fill-current')
  })

  it('names the panel in aria-controls only while it is open', () => {
    const { rerender } = render(
      <NotesButton
        canEdit
        hasNote
        isNew={false}
        expanded={false}
        controlsId="panel"
        onClick={vi.fn()}
      />,
    )
    expect(screen.getByRole('button')).not.toHaveAttribute('aria-controls')
    rerender(
      <NotesButton
        canEdit
        hasNote
        isNew={false}
        expanded
        controlsId="panel"
        onClick={vi.fn()}
      />,
    )
    expect(screen.getByRole('button')).toHaveAttribute('aria-controls', 'panel')
    expect(screen.getByRole('button')).toHaveAttribute('aria-expanded', 'true')
  })

  it('location viewer sees the button when only a description shows, and the icon stays empty', () => {
    // Given a viewer, no note, but a description in the panel
    render(
      <NotesButton
        canEdit={false}
        hasNote={false}
        hasAbout
        isNew={false}
        expanded={false}
        controlsId="panel"
        onClick={vi.fn()}
      />,
    )
    // Then the button shows, and it still says "empty": the filled icon
    // means a note (owner, Q4)
    const button = screen.getByRole('button', { name: 'Notes, empty' })
    expect(button).toHaveAttribute('data-note-state', 'empty')
    expect(button.querySelector('svg')).not.toHaveClass('fill-current')
  })
})
