import { composeStories } from '@storybook/react'
import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ItemCard.variants.stories'

const {
  TagsHidden,
  MultipleTags,
  VendorsAndRecipesCollapsed,
  VendorsAndRecipesExpanded,
  ActiveTagFilter,
  ActiveVendorFilter,
  NonConsumable,
  ActiveAndInactiveStock,
} = composeStories(stories)

describe('ItemCard variants stories smoke tests', () => {
  it('TagsHidden renders without error', async () => {
    render(<TagsHidden />)
    await waitFor(() =>
      expect(screen.getByText('Yogurt (plain)')).toBeInTheDocument(),
    )
  })

  it('MultipleTags renders without error', async () => {
    render(<MultipleTags />)
    await waitFor(() =>
      expect(screen.getByText('Yogurt (plain)')).toBeInTheDocument(),
    )
  })

  it('VendorsAndRecipesCollapsed renders without error', async () => {
    render(<VendorsAndRecipesCollapsed />)
    await waitFor(() =>
      expect(screen.getByText('Yogurt (plain)')).toBeInTheDocument(),
    )
  })

  it('VendorsAndRecipesExpanded renders without error', async () => {
    render(<VendorsAndRecipesExpanded />)
    await waitFor(() =>
      expect(screen.getByText('Yogurt (plain)')).toBeInTheDocument(),
    )
  })

  it('ActiveTagFilter renders without error', async () => {
    render(<ActiveTagFilter />)
    await waitFor(() =>
      expect(screen.getByText('Yogurt (plain)')).toBeInTheDocument(),
    )
  })

  it('ActiveVendorFilter renders without error', async () => {
    render(<ActiveVendorFilter />)
    await waitFor(() =>
      expect(screen.getByText('Yogurt (plain)')).toBeInTheDocument(),
    )
  })

  it('NonConsumable renders the count squares', async () => {
    render(<NonConsumable />)
    await waitFor(() =>
      expect(screen.getAllByTestId('count-square')).toHaveLength(6),
    )
    expect(screen.getByText('4 / 6 cup')).toBeInTheDocument()
  })

  it('ActiveAndInactiveStock shows the inactive packed color', async () => {
    const { container } = render(<ActiveAndInactiveStock />)
    await waitFor(() =>
      expect(screen.getByText('Brown rice')).toBeInTheDocument(),
    )
    expect(
      container.querySelector('.bg-status-inactive-background-emphasized'),
    ).toBeInTheDocument()
    expect(
      container.querySelector('.bg-status-inactive-accessory-muted'),
    ).toBeInTheDocument()
  })
})
