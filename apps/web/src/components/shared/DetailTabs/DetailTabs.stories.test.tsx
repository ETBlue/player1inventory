import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './DetailTabs.stories'

const { ItemPage, SettingsPage } = composeStories(stories)

describe('DetailTabs stories smoke tests', () => {
  it('ItemPage shows the six tabs by name, Info open', async () => {
    render(<ItemPage />)
    const nav = await screen.findByRole('navigation', { name: 'Item sections' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual([
      'Info',
      'Stock',
      'Tags',
      'Vendors',
      'Recipes',
      'Log',
    ])
    expect(within(nav).getByRole('link', { name: 'Info' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('SettingsPage marks the open tab with the darker line', async () => {
    render(<SettingsPage />)
    const nav = await screen.findByRole('navigation', { name: 'Tag sections' })
    const items = within(nav).getByRole('link', { name: 'Items' })
    const info = within(nav).getByRole('link', { name: 'Info' })
    // The open tab: `data-status="active"`, which turns on the
    // `data-[status=active]:border-foreground-muted` line
    expect(items).toHaveAttribute('data-status', 'active')
    expect(items).toHaveClass('data-[status=active]:border-foreground-muted')
    expect(items).toHaveAttribute(
      'href',
      '/settings/household/tags/dairy/items',
    )
    expect(info).not.toHaveAttribute('data-status')
  })
})
