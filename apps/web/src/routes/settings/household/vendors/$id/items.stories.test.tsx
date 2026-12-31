import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './items.stories'

const { Default, WithItems } = composeStories(stories)

describe('Settings vendor detail items tab stories smoke tests', () => {
  it('Default renders the items tab with unassigned items visible', async () => {
    render(<Default />)
    expect(await screen.findByText(/olive oil/i)).toBeInTheDocument()
  })

  it('WithItems renders an item assigned to the vendor', async () => {
    render(<WithItems />)
    expect(await screen.findByText(/almond butter/i)).toBeInTheDocument()
  })

  it('WithItems shows no Select all on a list that is not filtered, and a top bar Save that is off until a tick', async () => {
    render(<WithItems />)
    // The rows are drawn, but Select all is not: the list is not filtered
    // (design guide *Patterns › List Toolbars*, *The select-all checkbox*)
    expect(
      (await screen.findAllByRole('checkbox', { name: /^(Add|Remove) / }))
        .length,
    ).toBeGreaterThan(0)
    expect(screen.queryByLabelText('Select all shown')).not.toBeInTheDocument()
    const save = await within(await screen.findByRole('main')).findByRole(
      'button',
      { name: 'Save' },
    )
    expect(save).toBeDisabled()
  })
})
