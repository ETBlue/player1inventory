import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import * as stories from './notes.stories'

const { TwoLocations, NoNoteYet } = composeStories(stories)

describe('Vendor Notes tab stories smoke tests', APP_TEST_TIMEOUT, () => {
  it('TwoLocations shows the Cabin note with Edit', async () => {
    render(<TwoLocations />)
    const card = await screen.findByRole(
      'article',
      { name: 'Note for Costco at Cabin' },
      APP_LOAD_WAIT,
    )
    expect(
      within(card).getByText('Buy two packs of coffee for the Cabin.'),
    ).toBeInTheDocument()
    expect(
      within(card).getByRole('button', { name: 'Edit note' }),
    ).toBeInTheDocument()
  })

  it('NoNoteYet offers Add a note at Cabin', async () => {
    render(<NoNoteYet />)
    const card = await screen.findByRole(
      'article',
      { name: 'Note for Costco at Cabin' },
      APP_LOAD_WAIT,
    )
    expect(
      within(card).getByRole('button', { name: 'Add a note' }),
    ).toBeInTheDocument()
  })
})
