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
})
