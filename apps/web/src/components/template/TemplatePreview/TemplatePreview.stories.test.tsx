import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplatePreview.stories'

const {
  Default,
  CatalogOnly,
  NothingToAdd,
  AddFailed,
  WorshipGoods,
  PetSupplies,
  Medicines,
  GoBagPack,
  HomeStockpilePack,
  PicksAndGoBag,
  GoBagInside,
} = composeStories(stories)

describe('TemplatePreview stories smoke tests', () => {
  it('Default lists the new items, the stock line and the store that gets links', () => {
    render(<Default />)
    // Milk is in the household, so 3 of the 4 picks are new
    expect(screen.getByText('3 new items')).toBeInTheDocument()
    expect(
      screen.getByText(/1 picked item is already in the household/),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        '3 items will be stocked at My Home, with nothing on hand.',
      ),
    ).toBeInTheDocument()
    const links = screen.getByTestId('preview-vendor-links')
    expect(within(links).getByText('PX Mart')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled()
  })

  it('CatalogOnly says no item will be stocked', () => {
    render(<CatalogOnly />)
    expect(screen.getByText(/No item will be stocked/)).toBeInTheDocument()
  })

  it('NothingToAdd turns Add off', () => {
    render(<NothingToAdd />)
    expect(screen.getByText(/Nothing to add/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
  })

  it('AddFailed shows the error as an alert', () => {
    render(<AddFailed />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The rows added so far stay',
    )
  })

  // Owner review of #697 (2026-12-19): worship goods are their own kind
  it('WorshipGoods lists the worship stores apart from the household stores', () => {
    render(<WorshipGoods />)
    const lines = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(lines).toContain('Worship supplies: PX Mart, Showba')
    expect(lines).toContain('Household: PX Mart, POYA, Showba')
  })

  // Baby, kids and pets batch (2026-12-21): pet goods are their own kind
  it('PetSupplies lists the pet stores apart from the household stores', () => {
    render(<PetSupplies />)
    const lines = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(lines).toContain('Pet supplies: PX Mart, Costco, PetPark')
    expect(lines).toContain('Household: PX Mart, Costco, POYA, IKEA')
  })

  // Medicine, drinks and kitchen batch (2026-12-23): a pharmacist sells
  // medicines, so only the pharmacy gets them
  it('Medicines lists only the pharmacy for medicines', () => {
    render(<Medicines />)
    const lines = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(lines).toContain('Medicines: Great Tree Pharmacy')
    expect(lines).toContain('Personal care: PX Mart, POYA, Great Tree Pharmacy')
  })

  it('user sees the new go bag location and each target with its rule', () => {
    render(<GoBagPack />)
    expect(screen.getByTestId('preview-new-location')).toHaveTextContent(
      'A new location, Go bag, will be created.',
    )
    // The new location turns its warnings on (decision N9)
    expect(
      screen.getByTestId('preview-new-location-warnings'),
    ).toHaveTextContent(
      'Go bag will show its three warnings: expiring soon, not checked for 180 days, and low stock.',
    )
    // 3 new items and the household's flashlight, all at the go bag
    expect(
      screen.getByText(
        '4 items will be stocked at Go bag, with nothing on hand.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        '1 item the household has will be stocked at Go bag too.',
      ),
    ).toBeInTheDocument()
    const targets = screen.getByTestId('preview-pack-targets')
    // 2 × 600 mL × 3 people = 3,600 mL, 6 bottles (units show as stored, as on a card)
    expect(within(targets).getByText('3,600 mL (6 bottle)')).toBeInTheDocument()
    expect(
      within(targets).getByText('1,200 mL per person × 3'),
    ).toBeInTheDocument()
    // The rows with no sourced amount sit in one group, under ONE note
    const own = within(targets).getByRole('list', {
      name: 'Set your own amount',
    })
    expect(within(own).getAllByRole('listitem')).toHaveLength(3)
    expect(
      within(targets).getAllByText(
        'The guides give no amount for these items. The target is 1 per person × 3 people, and 1 per bag for a tool.',
      ),
    ).toHaveLength(1)
    expect(within(own).queryByText(/per person|per bag/)).toBeNull()
    // The water row keeps its rule, in the group of sourced amounts
    expect(
      within(
        within(targets).getByRole('list', {
          name: 'Amounts from the national guides',
        }),
      ).getByText('1,200 mL per person × 3'),
    ).toBeInTheDocument()
    // The water line names its sources
    expect(
      within(targets).getByText(/^Source: In Case of Crisis/),
    ).toBeInTheDocument()
  })

  it('user sees the home water as litres per person a day', () => {
    render(<HomeStockpilePack />)
    const targets = screen.getByTestId('preview-pack-targets')
    expect(within(targets).getByText('84 L (42 bottle)')).toBeInTheDocument()
    expect(
      within(targets).getByText('3 L per person a day × 7 days × 4'),
    ).toBeInTheDocument()
    expect(
      within(targets).getByText(
        'The guides give no amount for these items. The target is 1 per person × 4 people, and 1 for the home for a tool.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByTestId('preview-new-location')).toBeNull()
  })

  it('user sees each part counted at its own place: the picks at My Home, the pack at Go bag', () => {
    render(<PicksAndGoBag />)
    expect(
      screen.getByText(
        '2 items will be stocked at My Home, with nothing on hand.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByTestId('preview-pack-stock')).toHaveTextContent(
      '2 items will be stocked at Go bag, with nothing on hand.',
    )
    expect(
      screen.getByText(
        '1 item the household has will be stocked at Go bag too.',
      ),
    ).toBeInTheDocument()
  })

  it('user sees the new sub-location named with its parent', () => {
    render(<GoBagInside />)
    expect(screen.getByTestId('preview-new-location')).toHaveTextContent(
      'A new sub-location, Go bag, will be created inside Car.',
    )
  })

  it('user sees no warnings line when the pack uses a location the household has', () => {
    render(<HomeStockpilePack />)
    expect(screen.getByText(/Targets at My Home/)).toBeInTheDocument()
    expect(screen.queryByTestId('preview-new-location-warnings')).toBeNull()
  })
})
