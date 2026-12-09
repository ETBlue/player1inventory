import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as stories from './NotesDeletedToo.stories'

// `setup.ts` stubs `useNotesDeletedWithQuery` with no data, and
// `MockedProvider` takes effect only in real Storybook. So this file gives
// the hook the count each story mocks, read from the story's name.
const answer = { count: 0 }
vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  return {
    ...original,
    useNotesDeletedWithQuery: () => ({
      data: { notesDeletedWith: answer.count },
      loading: false,
      error: undefined,
    }),
  }
})

// composeStories does not run a story's `beforeEach`, so each test sets the
// data mode itself.
const { NotesAtOtherLocations, NoNotes } = composeStories(stories)

afterEach(() => localStorage.removeItem('data-mode'))

describe('NotesDeletedToo stories smoke tests', () => {
  it('NotesAtOtherLocations ends the text with "Its notes are deleted too."', () => {
    localStorage.setItem('data-mode', 'cloud')
    answer.count = 2
    render(<NotesAtOtherLocations />)
    expect(screen.getByText(/Delete Costco\?/)).toHaveTextContent(
      'Delete Costco? It is removed from 3 items. Its notes are deleted too.',
    )
  })

  it('NoNotes shows only the dialog text, in a live region that is empty', () => {
    localStorage.setItem('data-mode', 'cloud')
    answer.count = 0
    const { container } = render(<NoNotes />)
    expect(screen.getByText(/Delete Costco\?/)).toHaveTextContent(
      'Delete Costco? It is removed from 3 items.',
    )
    const live = container.querySelector('[data-notes-deleted-too]')
    expect(live).toHaveAttribute('aria-live', 'polite')
    expect(live).toBeEmptyDOMElement()
  })
})
