import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NotesButton.stories'

const {
  NoNoteParticipant,
  WithNote,
  NewNote,
  ViewerWithNote,
  RecipeCardEmpty,
  RecipeCard,
  WithWarning,
  NewNoteWithWarning,
  WarningNoNote,
  OpenWithNote,
} = composeStories(stories)

describe('NotesButton stories smoke tests', () => {
  it('NoNoteParticipant shows a closed, empty Notes button', () => {
    render(<NoNoteParticipant />)
    const button = screen.getByRole('button', { name: 'Notes, empty' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveAttribute('data-note-state', 'empty')
  })

  it('WithNote shows the Notes button with a note', () => {
    render(<WithNote />)
    expect(screen.getByRole('button', { name: 'Notes' })).toHaveAttribute(
      'data-note-state',
      'filled',
    )
  })

  it('NewNote says "new" and shows the dot', () => {
    render(<NewNote />)
    expect(
      screen.getByRole('button', { name: 'Notes, new' }),
    ).toBeInTheDocument()
    expect(screen.getByTestId('notes-new-dot')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
  })

  it('ViewerWithNote shows the button to a viewer', () => {
    render(<ViewerWithNote />)
    expect(screen.getByRole('button', { name: 'Notes' })).toBeInTheDocument()
  })

  it('RecipeCardEmpty names the recipe and says "empty"', () => {
    render(<RecipeCardEmpty />)
    expect(
      screen.getByRole('button', { name: 'Notes for Curry, empty' }),
    ).toHaveAttribute('data-note-state', 'empty')
  })

  it('RecipeCard names the recipe', () => {
    render(<RecipeCard />)
    expect(
      screen.getByRole('button', { name: 'Notes for Curry, new' }),
    ).toBeInTheDocument()
  })

  it('WithWarning shows the warning dot and says "needs attention"', () => {
    render(<WithWarning />)
    const button = screen.getByRole('button', {
      name: 'Notes, needs attention',
    })
    expect(button).toContainElement(screen.getByTestId('warning-dot'))
  })

  it('NewNoteWithWarning shows ONE dot, split in half', () => {
    render(<NewNoteWithWarning />)
    const button = screen.getByRole('button', {
      name: 'Notes, new, needs attention',
    })
    // One dot: the split warning dot, never a second "new" dot
    const dot = within(button).getByTestId('warning-dot')
    expect(dot).toHaveAttribute('data-split', 'true')
    expect(dot).toHaveClass(
      'from-importance-primary-background',
      'to-status-warning-background',
    )
    expect(within(button).queryByTestId('notes-new-dot')).toBeNull()
  })

  it('NewNote alone shows a full "new" dot, not split', () => {
    render(<NewNote />)
    expect(screen.getByTestId('notes-new-dot')).toHaveClass(
      'bg-importance-primary-background',
    )
    expect(screen.queryByTestId('warning-dot')).toBeNull()
  })

  it('the button is inverted only while its panel is open', () => {
    render(<OpenWithNote />)
    const button = screen.getByRole('button', { name: 'Notes' })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(button).toHaveClass('bg-importance-neutral-background')
  })

  it('a note alone keeps the closed button outline', () => {
    render(<WithNote />)
    const button = screen.getByRole('button', { name: 'Notes' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).not.toHaveClass('bg-importance-neutral-background')
  })

  it('a warning alone keeps the outline button', () => {
    render(<WarningNoNote />)
    const button = screen.getByRole('button', {
      name: 'Notes, empty, needs attention',
    })
    expect(within(button).getByTestId('warning-dot')).toBeInTheDocument()
    expect(button).not.toHaveClass('bg-importance-neutral-background')
    expect(button).toHaveClass('border-importance-neutral-background')
  })

  it('no note keeps the outline button', () => {
    render(<NoNoteParticipant />)
    const button = screen.getByRole('button', { name: 'Notes, empty' })
    expect(button).not.toHaveClass('bg-importance-neutral-background')
    expect(button).toHaveClass('border-importance-neutral-background')
  })

  it('WithNote shows no warning dot', () => {
    render(<WithNote />)
    expect(screen.queryByTestId('warning-dot')).not.toBeInTheDocument()
  })
})
