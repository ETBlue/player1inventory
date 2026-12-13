import { composeStories } from '@storybook/react-vite'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NoteDraftGuard.stories'

const { OneLocation, TwoLocations, NoDraft } = composeStories(stories)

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

  it('NoDraft shows no dialog', async () => {
    render(<NoDraft />)
    // The page has rendered, so the guard has too
    await screen.findByText('A page with a note editor')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})
