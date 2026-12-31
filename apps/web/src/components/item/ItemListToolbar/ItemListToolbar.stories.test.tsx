import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './ItemListToolbar.stories'

const {
  Default,
  Row2Variant,
  WithTagsToggle,
  WithAddButton,
  WithLeadingSlot,
  SortedByStock,
  DescendingSort,
  WithVendors,
  WithRecipes,
  WithVendorsAndRecipes,
  HideVendorFilter,
  HideRecipeFilter,
  CreateReadOnlyNote,
  FiltersAndSearchOpen,
  FilterStatusOnly,
  WithCheckedOnly,
} = composeStories(stories)

const isSubrowLine = (el: Element | null) =>
  el?.hasAttribute('data-subrow-line') ?? false

describe('ItemListToolbar stories smoke tests', () => {
  it('Default renders without error', async () => {
    render(<Default />)
    expect(
      await screen.findByRole('button', { name: /sort by criteria/i }),
    ).toBeInTheDocument()
  })

  it('Row2Variant has no background and no border', async () => {
    render(<Row2Variant />)
    const sort = await screen.findByRole('button', {
      name: /sort by criteria/i,
    })
    const toolbar = sort.closest('[data-toolbar-row]') as HTMLElement
    expect(toolbar).toHaveAttribute('data-toolbar-row', 'row2')
    expect(toolbar).not.toHaveClass('bg-background-surface')
    expect(toolbar).not.toHaveClass('border-b-2')
  })

  it('Default keeps the row 1 look', async () => {
    render(<Default />)
    const sort = await screen.findByRole('button', {
      name: /sort by criteria/i,
    })
    const toolbar = sort.closest('[data-toolbar-row]') as HTMLElement
    expect(toolbar).toHaveAttribute('data-toolbar-row', 'row1')
    expect(toolbar).toHaveClass('bg-background-surface', 'border-b-2')
  })

  // jsdom has no layout, so this pins the classes. The real check is the
  // phone-width axe scan of the pantry (`a11y.spec.ts`, target-size): with
  // Select next to Add the row is full at 390 px, and the sort trigger had
  // shrunk to 7 px (bulk edit items task B.7).
  it('the sort trigger keeps at least 24 px, and the gaps are smaller below lg', async () => {
    render(<WithAddButton />)
    const sort = await screen.findByRole('button', {
      name: /sort by criteria/i,
    })
    expect(sort).toHaveClass('min-w-6')
    const sortGroup = sort.parentElement as HTMLElement
    expect(sortGroup).toHaveClass('gap-1', 'lg:gap-2', 'lg:ml-2')
    expect(sortGroup).not.toHaveClass('ml-2')
    expect(sortGroup.parentElement).toHaveClass('gap-1', 'lg:gap-2')
  })

  it('WithTagsToggle renders without error', async () => {
    render(<WithTagsToggle />)
    expect(
      await screen.findByRole('button', { name: /sort by criteria/i }),
    ).toBeInTheDocument()
  })

  it('WithAddButton renders without error', async () => {
    render(<WithAddButton />)
    expect(
      await screen.findByRole('button', { name: /sort by criteria/i }),
    ).toBeInTheDocument()
  })

  it('WithLeadingSlot renders without error', async () => {
    render(<WithLeadingSlot />)
    expect(await screen.findByRole('combobox')).toBeInTheDocument()
  })

  it('SortedByStock renders without error', async () => {
    render(<SortedByStock />)
    expect(await screen.findByText('Stock')).toBeInTheDocument()
  })

  it('DescendingSort renders without error', async () => {
    render(<DescendingSort />)
    expect(
      await screen.findByRole('button', { name: /sort by criteria/i }),
    ).toBeInTheDocument()
  })

  it('WithVendors renders without error', async () => {
    render(<WithVendors />)
    expect(
      await screen.findByRole('button', { name: /sort by criteria/i }),
    ).toBeInTheDocument()
  })

  it('WithRecipes renders without error', async () => {
    render(<WithRecipes />)
    expect(
      await screen.findByRole('button', { name: /sort by criteria/i }),
    ).toBeInTheDocument()
  })

  it('WithVendorsAndRecipes renders without error', async () => {
    render(<WithVendorsAndRecipes />)
    expect(
      await screen.findByRole('button', { name: /sort by criteria/i }),
    ).toBeInTheDocument()
  })

  it('HideVendorFilter renders without error', async () => {
    render(<HideVendorFilter />)
    expect(
      await screen.findByRole('button', { name: /sort by criteria/i }),
    ).toBeInTheDocument()
  })

  it('HideRecipeFilter renders without error', async () => {
    render(<HideRecipeFilter />)
    expect(
      await screen.findByRole('button', { name: /sort by criteria/i }),
    ).toBeInTheDocument()
  })

  it('CreateReadOnlyNote shows the note and no Create button', async () => {
    render(<CreateReadOnlyNote />)
    expect(
      await screen.findByText(
        'Only a household owner or manager can create a new item.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /create item/i })).toBeNull()
  })

  // A11y keyboard sweep (docs/global/bugs/2026-12-03-bug-a11y-keyboard-sweep.md):
  // the three toggles showed on or off by color only, so a screen reader
  // could not tell their state
  it.each([
    'Toggle relations',
    'Toggle filters',
    'Toggle search',
  ])('user hears whether %s is on', async (name) => {
    // Given the toolbar with all three toggles
    const user = userEvent.setup()
    render(<WithTagsToggle />)
    const button = await screen.findByRole('button', { name })
    const before = button.getAttribute('aria-pressed')
    expect(['true', 'false']).toContain(before)

    // When the user presses the toggle
    await user.click(button)

    // Then its pressed state flips
    expect(button).toHaveAttribute(
      'aria-pressed',
      before === 'true' ? 'false' : 'true',
    )
  })

  // Toolbar subrow lines design: every subrow under row 2 starts with one
  // 1px line, and no subrow draws a line under itself.
  describe('subrow lines', () => {
    it('the filter row and the search row each start with a line', async () => {
      render(<FiltersAndSearchOpen />)
      const search = await screen.findByPlaceholderText(/search items/i)
      const status = screen.getByText(/showing \d+ of \d+ items/i)
        .parentElement as HTMLElement
      // The filter row comes first, the status row is part of it
      const filterRow = status.previousElementSibling
      expect(isSubrowLine(filterRow)).toBe(false)
      expect(isSubrowLine(filterRow?.previousElementSibling ?? null)).toBe(true)
      // The search row (the input has its own `w-full` wrapper inside it)
      const searchRow = search.closest('.px-3') as HTMLElement
      expect(isSubrowLine(searchRow.previousElementSibling)).toBe(true)
      // The status row is followed by the search line, not a second line
      expect(status.nextElementSibling).toBe(searchRow.previousElementSibling)
    })

    it('the status row alone (filters closed, a filter on) starts with a line', async () => {
      render(<FilterStatusOnly />)
      const status = (await screen.findByText(/showing \d+ of \d+ items/i))
        .parentElement as HTMLElement
      expect(isSubrowLine(status.previousElementSibling)).toBe(true)
    })

    it('draws no line when no subrow is open', async () => {
      const { container } = render(<Row2Variant />)
      await screen.findByRole('button', { name: /sort by criteria/i })
      expect(container.querySelectorAll('[data-subrow-line]')).toHaveLength(0)
    })
  })
  describe('Checked only is a filter', () => {
    it('user sees Filters, Checked only, then Search last in the filter group', async () => {
      render(<WithCheckedOnly />)
      const filters = await screen.findByRole('button', {
        name: /toggle filters/i,
      })
      const checkedOnly = screen.getByRole('button', {
        name: 'Show checked items only',
      })
      const search = screen.getByRole('button', { name: /toggle search/i })
      expect(filters.nextElementSibling).toBe(checkedOnly)
      expect(checkedOnly.nextElementSibling).toBe(search)
    })

    it('user sees the Showing row count it, and Clear filter turn it off', async () => {
      // Given a list of two items with Milk ticked
      const user = userEvent.setup()
      render(<WithCheckedOnly />)
      const checkedOnly = await screen.findByRole('button', {
        name: 'Show checked items only',
      })
      expect(screen.queryByText(/showing \d+ of \d+ items/i)).toBeNull()

      // When the user turns on Checked only
      await user.click(checkedOnly)

      // Then it counts as a filter: the Showing row shows 1 of 2
      expect(checkedOnly).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByText(/showing 1 of 2 items/i)).toBeInTheDocument()

      // When the user presses Clear filter, Checked only goes off too
      await user.click(screen.getByRole('button', { name: /clear/i }))
      expect(checkedOnly).toHaveAttribute('aria-pressed', 'false')
      expect(screen.queryByText(/showing \d+ of \d+ items/i)).toBeNull()
    })
  })
})
