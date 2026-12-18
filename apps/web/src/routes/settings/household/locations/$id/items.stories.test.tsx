import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { APP_LOAD_WAIT } from '@/test/appLoad'
import * as stories from './items.stories'

const { WithItems, NoItems } = composeStories(stories)

describe('location Items tab stories', () => {
  it('WithItems ticks the items stocked at the cabin only', async () => {
    render(<WithItems />)
    expect(
      await screen.findByLabelText('Remove Rice', {}, APP_LOAD_WAIT),
    ).toBeChecked()
    expect(screen.getByLabelText('Add Milk')).not.toBeChecked()
  })

  it('NoItems shows the empty state naming the location', async () => {
    render(<NoItems />)
    expect(
      await screen.findByText(
        'Use search to create an item for Beach Cabin',
        {},
        APP_LOAD_WAIT,
      ),
    ).toBeInTheDocument()
  })
})
