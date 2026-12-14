import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NotesSeparator.stories'

const { BetweenNotesAndDescriptions } = composeStories(stories)

describe('NotesSeparator stories smoke tests', () => {
  it('BetweenNotesAndDescriptions shows a line that screen readers skip', () => {
    render(<BetweenNotesAndDescriptions />)
    const line = screen.getByText('Bring the big bags.').nextElementSibling
    expect(line).toHaveAttribute('data-notes-separator')
    expect(line).toHaveAttribute('aria-hidden', 'true')
  })
})
