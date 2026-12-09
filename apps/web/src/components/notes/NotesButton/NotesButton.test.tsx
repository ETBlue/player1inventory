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
    expect(screen.getByRole('button', { name: 'Notes' })).toBeInTheDocument()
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
})
