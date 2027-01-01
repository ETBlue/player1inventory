import { composeStories } from '@storybook/react'
import { render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './items.stories'

const { Default, WithItems, NonConsumableItems } = composeStories(stories)

describe('Settings recipe detail items tab stories smoke tests', () => {
  it('Default renders the items tab with unassigned items visible', async () => {
    render(<Default />)
    expect(
      await screen.findByText(/romaine lettuce/i, {}, { timeout: 3000 }),
    ).toBeInTheDocument()
  })

  it('WithItems renders an item assigned to the recipe', async () => {
    render(<WithItems />)
    // Wait for the ASSIGNED state, not just the name. The story creates the
    // item and then assigns it, so the row can first render unassigned and
    // then move to the assigned group, which mounts a new node. Waiting for
    // the name alone found the first node, which was gone a moment later
    // (seen in full-suite runs after households H5 task F.5 added a render).
    await waitFor(() =>
      expect(
        screen.getByRole('checkbox', { name: 'Remove Chicken Breast' }),
      ).toBeChecked(),
    )
  })

  it('NonConsumableItems marks the linked item and leaves out the other non-consumable item', async () => {
    render(<NonConsumableItems />)
    expect(
      await screen.findByText(
        'Not used in cooking: this item is not consumable.',
        {},
        { timeout: 3000 },
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText('Plate')).not.toBeInTheDocument()
  })

  it('WithItems shows the unit of each item in its card, no Select all, and a top bar Save that is off until a change', async () => {
    render(<WithItems />)
    expect(
      within(await screen.findByRole('link', { name: /broccoli/i })).getByText(
        'g',
      ),
    ).toBeInTheDocument()
    // The list is not filtered, so there is no Select all
    expect(screen.queryByLabelText('Select all shown')).not.toBeInTheDocument()
    const save = await within(await screen.findByRole('main')).findByRole(
      'button',
      { name: 'Save' },
    )
    expect(save).toBeDisabled()
  })
})
