import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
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
} = composeStories(stories)

describe('NotesButton stories smoke tests', () => {
  it('NoNoteParticipant shows a closed, empty Notes button', () => {
    render(<NoNoteParticipant />)
    const button = screen.getByRole('button', { name: 'Notes, empty' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveAttribute('data-note-state', 'empty')
  })

  it('WithNote shows the filled Notes button', () => {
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

  it('NewNoteWithWarning keeps both dots apart', () => {
    render(<NewNoteWithWarning />)
    expect(
      screen.getByRole('button', { name: 'Notes, new, needs attention' }),
    ).toBeInTheDocument()
    expect(screen.getByTestId('notes-new-dot')).toHaveClass('left-1')
    expect(screen.getByTestId('warning-dot')).toBeInTheDocument()
  })

  it('WithNote shows no warning dot', () => {
    render(<WithNote />)
    expect(screen.queryByTestId('warning-dot')).not.toBeInTheDocument()
  })
})
