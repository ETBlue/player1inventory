import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './ItemSearchTail.stories'

const {
  BlockedRow,
  BothSections,
  GroupNote,
  InLocationOnly,
  NotStockedHereOnly,
  NotStockedHereReadOnly,
  Pending,
} = composeStories(stories)

describe('ItemSearchTail stories smoke tests', () => {
  it('BothSections renders both dividers and one action button per row', () => {
    render(<BothSections />)
    expect(screen.getByText('1 not in this list')).toBeInTheDocument()
    expect(
      screen.getByText('2 not stocked at your current location'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Apply Costco: Bread' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Add to My Home: Milk Powder' }),
    ).toBeInTheDocument()
  })

  it('InLocationOnly omits the not-stocked-here divider', () => {
    render(<InLocationOnly />)
    expect(screen.getByText('1 not in this list')).toBeInTheDocument()
    expect(
      screen.queryByText(/not stocked at your current location/),
    ).not.toBeInTheDocument()
  })

  it('NotStockedHereOnly omits the not-in-this-list divider', () => {
    render(<NotStockedHereOnly />)
    expect(
      screen.getByText('2 not stocked at your current location'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/not in this list/)).not.toBeInTheDocument()
  })

  it('NotStockedHereReadOnly lists the rows with no action button', () => {
    render(<NotStockedHereReadOnly />)
    expect(
      screen.getByText('2 not stocked at your current location'),
    ).toBeInTheDocument()
    expect(screen.getByText('Milk Powder')).toBeInTheDocument()
    expect(screen.getByText('Oat Milk')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('an Add to location action wins over notStockedHereReadOnly', () => {
    render(
      <NotStockedHereReadOnly
        addToLocationAction={{ label: 'Add to My Home', onAction: () => {} }}
      />,
    )
    expect(
      screen.getByRole('button', { name: 'Add to My Home: Milk Powder' }),
    ).toBeInTheDocument()
  })

  it('GroupNote renders the section with explanatory text and no group button', () => {
    render(<GroupNote />)
    // The section still renders — the item IS here, just filed elsewhere
    expect(screen.getByText('1 not in this list')).toBeInTheDocument()
    expect(screen.getByText('In Costco')).toBeInTheDocument()
    // ...but it is not actionable, and only bucket 3's buttons exist
    expect(
      screen.queryByRole('button', { name: /Bread/ }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Add to My Home: Milk Powder' }),
    ).toBeInTheDocument()
  })

  it('BlockedRow shows a note in place of one row button', () => {
    render(<BlockedRow />)
    expect(
      screen.getByRole('button', { name: 'Add to recipe: Bread' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Add to recipe: Cup' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('Not consumable, so it cannot be added to a recipe.'),
    ).toBeInTheDocument()
  })

  it('Pending disables every action button in the section', () => {
    render(<Pending />)
    // The pending row itself — Button would disable this one anyway via its
    // internal `isLoading || disabled`, so it cannot prove the prop works...
    expect(
      screen.getByRole('button', { name: 'Add to My Home: Milk Powder' }),
    ).toBeDisabled()
    // ...the SIBLING is the one that proves it: nothing else disables it.
    expect(
      screen.getByRole('button', { name: 'Add to My Home: Oat Milk' }),
    ).toBeDisabled()
  })

  it('calls onAction with the row item when a button is clicked', () => {
    const onAction = vi.fn()
    render(<BothSections groupAction={{ label: 'Apply Costco', onAction }} />)
    screen.getByRole('button', { name: 'Apply Costco: Bread' }).click()
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Bread' }),
    )
  })
})
