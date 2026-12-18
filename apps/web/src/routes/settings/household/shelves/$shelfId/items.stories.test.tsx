import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './items.stories'

const { FilterShelf, EmptySelectionShelf, SelectionShelfWithItems } =
  composeStories(stories)

describe('ShelfItemsTab stories smoke tests', () => {
  it('FilterShelf renders not applicable message', async () => {
    render(<FilterShelf />)
    expect(
      await screen.findByText(/filter shelves include items automatically/i),
    ).toBeInTheDocument()
  })

  it('EmptySelectionShelf renders the empty state', async () => {
    render(<EmptySelectionShelf />)
    expect(await screen.findByText(/no items yet/i)).toBeInTheDocument()
  })

  it('SelectionShelfWithItems renders assigned item names', async () => {
    render(<SelectionShelfWithItems />)
    expect(await screen.findByText(/milk/i)).toBeInTheDocument()
  })

  it('SelectionShelfWithItems shows Select all and a top bar Save that is off until a change', async () => {
    render(<SelectionShelfWithItems />)
    expect(await screen.findByLabelText('Select all shown')).toBeInTheDocument()
    const save = await within(await screen.findByRole('main')).findByRole(
      'button',
      { name: 'Save' },
    )
    expect(save).toBeDisabled()
  })
})
