import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NotesButton.stories'

const { NoNoteParticipant, NewNote, ViewerWithNote, RecipeCard } =
  composeStories(stories)

describe('NotesButton stories smoke tests', () => {
  it('NoNoteParticipant shows a closed Notes button', () => {
    render(<NoNoteParticipant />)
    expect(screen.getByRole('button', { name: 'Notes' })).toHaveAttribute(
      'aria-expanded',
      'false',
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

  it('RecipeCard names the recipe', () => {
    render(<RecipeCard />)
    expect(
      screen.getByRole('button', { name: 'Notes for Curry, new' }),
    ).toBeInTheDocument()
  })
})
