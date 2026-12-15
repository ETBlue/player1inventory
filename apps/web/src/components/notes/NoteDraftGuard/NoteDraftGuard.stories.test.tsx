import { composeStories } from '@storybook/react-vite'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NoteDraftGuard.stories'

const {
  OneLocation,
  TwoLocations,
  DescriptionDraft,
  DescriptionDraftsAtTwoLocations,
  NoDraft,
} = composeStories(stories)

describe('NoteDraftGuard stories', () => {
  it('OneLocation names the location, with Cancel and Discard and no Save', async () => {
    render(<OneLocation />)
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Unsaved note',
    })
    expect(dialog).toHaveTextContent('Your note at My Home is not saved.')
    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('button', { name: 'Discard' }),
    ).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull()
  })

  it('TwoLocations names both locations', async () => {
    render(<TwoLocations />)
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Unsaved note',
    })
    expect(dialog).toHaveTextContent(
      'Your notes at My Home, Cabin are not saved.',
    )
  })

  it('DescriptionDraft speaks of changes, not of a note', async () => {
    render(<DescriptionDraft />)
    expect(
      await screen.findByRole('alertdialog', { name: 'Unsaved changes' }),
    ).toHaveTextContent(
      'Your changes at My Home are not saved. If you leave, they are lost.',
    )
  })

  it('DescriptionDraftsAtTwoLocations names both locations', async () => {
    render(<DescriptionDraftsAtTwoLocations />)
    expect(
      await screen.findByRole('alertdialog', { name: 'Unsaved changes' }),
    ).toHaveTextContent(
      'Your changes at My Home, Cabin are not saved. If you leave, they are lost.',
    )
  })

  it('NoDraft shows no dialog', async () => {
    render(<NoDraft />)
    // The page has rendered, so the guard has too
    await screen.findByText('A page with a note editor')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})
