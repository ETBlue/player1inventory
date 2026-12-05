import { composeStories } from '@storybook/react'
import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './BulkEditDialog.stories'

const {
  AllSame,
  AllMixed,
  DifferentUnits,
  ConsumableOffWithConversions,
  MemberView,
  Confirm,
} = composeStories(stories)

describe('BulkEditDialog stories', () => {
  it('AllSame shows the common value in each field', async () => {
    await AllSame.run()
    expect(
      screen.getByRole('heading', { name: 'Edit 3 items' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('spinbutton', { name: /target quantity/i }),
    ).toHaveValue(2)
  })

  it('AllMixed shows Mixed', async () => {
    await AllMixed.run()
    expect(
      screen.getByRole('spinbutton', { name: /target quantity/i }),
    ).toHaveAttribute('placeholder', 'Mixed')
  })

  it('DifferentUnits shows the numbers off with the note', async () => {
    await DifferentUnits.run()
    // Under Target and Refill, and again under Amount per Consume
    expect(
      screen.getAllByText(/these items are tracked in different units/i),
    ).toHaveLength(2)
  })

  it('ConsumableOffWithConversions opens the converted amounts step', async () => {
    await ConsumableOffWithConversions.run()
    const step = await screen.findByRole('alertdialog', {
      name: 'Converted amounts',
    })
    expect(within(step).getByRole('heading', { name: 'flour' })).toBeVisible()
  })

  it('MemberView shows the member note and no catalog section', async () => {
    await MemberView.run()
    expect(
      screen.getByText(
        'Only a household owner or manager can change item settings.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('switch', { name: 'Consumable' }),
    ).not.toBeInTheDocument()
  })

  it('Confirm shows the groups and "and 2 more"', async () => {
    await Confirm.run()
    const confirm = await screen.findByRole('alertdialog')
    expect(within(confirm).getByText('Only at Home.')).toBeInTheDocument()
    expect(within(confirm).getByText('and 2 more')).toBeInTheDocument()
  })
})
