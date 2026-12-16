import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplatePreview.stories'

const { Default, CatalogOnly, NothingToAdd, AddFailed, OnlyNutrientChoices } =
  composeStories(stories)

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

  it('user sees the nutrient choices, and Add stays on with nothing else to add', () => {
    render(<OnlyNutrientChoices />)
    expect(
      screen.getByText('Nutrients: 2 accepted, 1 declined.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Nothing to add/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled()
  })
})
