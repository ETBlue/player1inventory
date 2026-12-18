import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './items.stories'

const { Default, WithItems } = composeStories(stories)

describe('Settings tags $id items stories smoke tests', () => {
  it('Default renders the items tab with unassigned items visible', async () => {
    render(<Default />)
    expect(await screen.findByText(/almonds/i)).toBeInTheDocument()
  })

  it('WithItems renders an item assigned to the tag', async () => {
    render(<WithItems />)
    expect(await screen.findByText(/hot cocoa/i)).toBeInTheDocument()
  })

  it('WithItems shows Select all and a top bar Save that is off until a tick', async () => {
    render(<WithItems />)
    expect(await screen.findByLabelText('Select all shown')).toBeInTheDocument()
    const save = await within(await screen.findByRole('main')).findByRole(
      'button',
      { name: 'Save' },
    )
    expect(save).toBeDisabled()
  })
})
