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
  NotConsumable,
  AmountConfirm,
  TagsAndVendors,
  TagsDialog,
  TagsAndVendorsPicked,
  TagsAndVendorsConfirm,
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
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (bag)' }),
    ).toHaveValue(1)
    expect(
      screen.getByRole('spinbutton', { name: 'Unpacked (bag)' }),
    ).toHaveValue(0)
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
    // Packed stays on; Unpacked is hidden, with the reason
    expect(screen.getByRole('spinbutton', { name: /^packed/i })).toBeEnabled()
    expect(
      screen.getByText(/unpacked can be changed only when/i),
    ).toBeInTheDocument()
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
    expect(
      within(confirm).getByRole('heading', {
        name: 'Changes at Home only',
      }),
    ).toBeInTheDocument()
    expect(within(confirm).getByText('and 2 more')).toBeInTheDocument()
  })

  it('NotConsumable shows one Amount field', async () => {
    await NotConsumable.run()
    expect(
      screen.getByRole('spinbutton', { name: 'Amount (bag)' }),
    ).toHaveAttribute('placeholder', 'Mixed')
    expect(
      screen.queryByRole('spinbutton', { name: /^unpacked/i }),
    ).not.toBeInTheDocument()
  })

  it('AmountConfirm lists Packed and the log note', async () => {
    await AmountConfirm.run()
    const confirm = await screen.findByRole('alertdialog')
    expect(within(confirm).getByText('Packed')).toBeInTheDocument()
    expect(
      within(confirm).getByText(/gets a stock count entry in its log/i),
    ).toBeInTheDocument()
  })

  it('TagsAndVendors shows a compact row per section with "No changes"', async () => {
    await TagsAndVendors.run()
    expect(
      screen.getByRole('heading', {
        name: 'Vendors (applies to every location)',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Edit tags' }),
    ).toHaveAccessibleDescription('No changes')
  })

  it('TagsDialog shows ticked, empty and dash rows in the child dialog', async () => {
    await TagsDialog.run()
    const dialog = await screen.findByRole('dialog', { name: 'Edit tags' })
    expect(
      within(dialog).getByRole('checkbox', { name: 'fridge' }),
    ).toBeChecked()
    expect(
      within(dialog).getByRole('checkbox', { name: 'dairy' }),
    ).toHaveAttribute('aria-checked', 'mixed')
  })

  it('TagsAndVendorsPicked sums up the picks in each row', async () => {
    await TagsAndVendorsPicked.run()
    expect(
      screen.getByRole('button', { name: 'Edit vendors' }),
    ).toHaveAccessibleDescription('Add: iHerb')
  })

  it('TagsAndVendorsConfirm lists the tags and the vendor to change', async () => {
    await TagsAndVendorsConfirm.run()
    const confirm = await screen.findByRole('alertdialog')
    expect(within(confirm).getByText('Add tags')).toBeInTheDocument()
    expect(within(confirm).getByText('Remove tags')).toBeInTheDocument()
    expect(within(confirm).getByText('Add vendors')).toBeInTheDocument()
    expect(within(confirm).getByText('iHerb')).toBeInTheDocument()
  })
})
