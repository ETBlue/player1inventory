import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './index.stories'

// CookingControlBar stories render the full /cooking route via RouterProvider.
// RouterProvider resolves asynchronously, so we use findByRole to detect the
// cooking page content rather than asserting on the initial empty render.
// The cooking page's toolbar always renders a "Done" button (initially disabled).
const { Default, AllExpanded, SortByRecent, SortDescending, WithSearch } =
  composeStories(stories)

describe('CookingControlBar stories smoke tests', () => {
  it('user sees search before the view options in row 2', async () => {
    render(<Default />)
    const search = await screen.findByRole('button', { name: 'Toggle search' })
    const row = search.parentElement as HTMLElement
    const buttons = within(row).getAllByRole('button')
    // The groups of row 2 (design guide, List Toolbars): sort, then search
    // (the filter group), then expand or collapse all (a view option)
    const expand = within(row).getByRole('button', {
      name: /expand all|collapse all/i,
    })
    expect(buttons.indexOf(expand)).toBe(buttons.indexOf(search) + 1)
    expect(buttons[buttons.length - 1]).toBe(expand)
  })

  it('Default renders without error', async () => {
    render(<Default />)
    expect(
      await screen.findByRole('button', { name: /done/i }),
    ).toBeInTheDocument()
  })

  it('AllExpanded renders without error', async () => {
    render(<AllExpanded />)
    expect(
      await screen.findByRole('button', { name: /done/i }),
    ).toBeInTheDocument()
  })

  it('SortByRecent renders without error', async () => {
    render(<SortByRecent />)
    expect(
      await screen.findByRole('button', { name: /done/i }),
    ).toBeInTheDocument()
  })

  it('SortDescending renders without error', async () => {
    render(<SortDescending />)
    expect(
      await screen.findByRole('button', { name: /done/i }),
    ).toBeInTheDocument()
  })

  it('WithSearch renders without error', async () => {
    render(<WithSearch />)
    expect(
      await screen.findByRole('button', { name: /done/i }),
    ).toBeInTheDocument()
  })

  // Toolbar line gaps follow-up (docs/features/items/2026-12-05-toolbar-subrow-lines-design.md):
  // the search row is a subrow under row 2, so it starts with ONE 1px line
  // above it and draws no line of its own. The header's own line follows it.
  it('user sees one line above the search row and no line under it but the header line', async () => {
    render(<WithSearch />)
    const input = await screen.findByPlaceholderText(/search recipes/i)
    const searchRow = input.closest('.px-3') as HTMLElement
    expect(searchRow).not.toHaveClass('border-b-2')
    const above = searchRow.previousElementSibling as HTMLElement
    expect(above).toHaveAttribute('data-subrow-line')
    expect(above).toHaveClass('h-px', 'bg-accessory-default')
    // Row 2 (the sort and search buttons) is right above that line
    expect(above.previousElementSibling).toContainElement(
      screen.getByRole('button', { name: 'Toggle search' }),
    )
    // Under the search row: the header's own line, and nothing more
    const below = searchRow.nextElementSibling as HTMLElement
    expect(below).toHaveClass('h-px', 'bg-accessory-default')
    expect(below).not.toHaveAttribute('data-subrow-line')
    expect(below.nextElementSibling).toBeNull()
  })

  // A11y keyboard sweep: the search toggle showed on or off by color only
  it('user hears whether the search toggle is on', async () => {
    // Given the cooking page with the search row closed
    const user = userEvent.setup()
    render(<Default />)
    const button = await screen.findByRole('button', { name: 'Toggle search' })
    expect(button).toHaveAttribute('aria-pressed', 'false')

    // When the user opens the search row
    await user.click(button)

    // Then the toggle says it is on
    expect(button).toHaveAttribute('aria-pressed', 'true')
  })
})
