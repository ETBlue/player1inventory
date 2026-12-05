import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ListHeaderRows.stories'

const {
  TwoRows,
  SelectBarReplacesRow1,
  Row2Only,
  Sticky,
  SelectModeAllSubrowsOpen,
  ViewOnlyNote,
} = composeStories(stories)

describe('ListHeaderRows stories smoke tests', () => {
  it('TwoRows shows Add in row 1 and Select in row 2', () => {
    render(<TwoRows />)
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument()
  })

  it('SelectBarReplacesRow1 shows the bar and no Add', () => {
    render(<SelectBarReplacesRow1 />)
    expect(
      screen.getByRole('region', { name: 'Selected items' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Add' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('checkbox', { name: 'Select all shown' }),
    ).toHaveAttribute('aria-checked', 'mixed')
  })

  it('ViewOnlyNote: one line between the note and row 2, none above the note', () => {
    render(<ViewOnlyNote />)
    const note = screen.getByText(/view only/i).closest('p') as HTMLElement
    // Row 1 is right above the note (its own 2px line), no extra line
    expect(note.previousElementSibling).toHaveClass('border-b-2')
    expect(note.nextElementSibling).toHaveAttribute('data-subrow-line')
    expect(note.nextElementSibling?.nextElementSibling).toContainElement(
      screen.getByRole('button', { name: 'Filters' }),
    )
  })

  it('Row2Only shows the list controls', () => {
    render(<Row2Only />)
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument()
  })

  it('Sticky keeps the rows on top of the list', () => {
    render(<Sticky />)
    const filters = screen.getByRole('button', { name: 'Filters' })
    expect(filters.closest('.sticky')).not.toBeNull()
  })

  it('SelectModeAllSubrowsOpen: every subrow starts with a line, and no two lines touch', async () => {
    render(<SelectModeAllSubrowsOpen />)
    const search = await screen.findByPlaceholderText(/search items/i)
    const selectAll = screen.getByRole('checkbox', { name: 'Select all shown' })
    const children = Array.from(screen.getByTestId('rows').children)
    const isLine = (el: Element | undefined) =>
      el?.classList.contains('h-px') ?? false

    // Each subrow has a subrow line right before it
    // The input has its own `w-full` wrapper inside the search row
    const searchRow = search.closest('.px-3') as HTMLElement
    const selectAllRow = selectAll.parentElement as HTMLElement
    const status = screen.getByText(/showing \d+ of \d+ items/i)
      .parentElement as HTMLElement
    const filterRow = status.previousElementSibling as HTMLElement
    for (const subrow of [filterRow, searchRow, selectAllRow]) {
      expect(subrow.previousElementSibling).toHaveAttribute('data-subrow-line')
    }
    // Three subrow lines, then the header's own line at the very end
    expect(
      children.filter((el) => el.hasAttribute('data-subrow-line')),
    ).toHaveLength(3)
    expect(isLine(children[children.length - 1])).toBe(true)
    // No line follows another line
    children.forEach((el, i) => {
      if (isLine(el)) expect(isLine(children[i + 1])).toBe(false)
    })
  })
})
