import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './LocationWarningList.stories'

const {
  OneWarning,
  TwoWarningsOnOneItem,
  AllThreeWarnings,
  ExpiringTurnedOff,
  Empty,
  Loading,
} = composeStories(stories)

const rowOf = (name: string) =>
  screen.getByRole('link', { name }).closest('li') as HTMLElement

describe('LocationWarningList stories', () => {
  it('user sees one item with its warning mark, as a link', () => {
    render(<OneWarning />)
    expect(
      screen.getByRole('heading', { name: 'Needs attention at House' }),
    ).toBeInTheDocument()
    expect(screen.getByText('1 item: 1 not checked')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Rice' })).toHaveAttribute(
      'href',
      '/items/rice',
    )
    expect(rowOf('Rice')).toHaveTextContent(/^Rice\s*Not checked$/)
  })

  it('user sees an item with two warnings once, with both marks', () => {
    render(<TwoWarningsOnOneItem />)
    // One list, no section per warning
    expect(screen.getAllByRole('list')).toHaveLength(1)
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getAllByRole('link', { name: 'Milk' })).toHaveLength(1)
    const milk = rowOf('Milk')
    expect(within(milk).getByText('Not checked')).toBeInTheDocument()
    expect(within(milk).getByText('Low stock')).toBeInTheDocument()
    // The count line counts Milk once as an item, and once per warning
    expect(
      screen.getByText('3 items: 2 not checked, 2 low'),
    ).toBeInTheDocument()
    // An item in the Go bag names it
    expect(rowOf('Batteries')).toHaveTextContent(
      /^Batteries in Go bag\s*Low stock$/,
    )
  })

  it('user sees not checked before low, by name inside each', () => {
    render(<TwoWarningsOnOneItem />)
    const names = screen.getAllByRole('link').map((link) => link.textContent)
    expect(names).toEqual(['Milk', 'Rice', 'Batteries'])
  })

  it('user sees an item with all three warnings first, with three marks', () => {
    render(<AllThreeWarnings />)
    const rows = screen.getAllByRole('listitem')
    expect(
      rows.map((row) => within(row).getByRole('link').textContent),
    ).toEqual(['Eggs', 'Milk', 'Apples'])
    const milk = rowOf('Milk')
    expect(
      ['Expiring', 'Not checked', 'Low stock'].map(
        (text) => within(milk).getByText(text).textContent,
      ),
    ).toEqual(['Expiring', 'Not checked', 'Low stock'])
    expect(
      screen.getByText('3 items: 2 expiring, 2 not checked, 1 low'),
    ).toBeInTheDocument()
    // Each warning has its own colour (owner review of #773, round 2)
    expect(within(milk).getByText('Expiring')).toHaveClass(
      'bg-status-error-background-inverse',
      'text-status-error-foreground',
    )
    expect(within(milk).getByText('Not checked')).toHaveClass(
      'border-importance-neutral-background',
      'text-importance-neutral-foreground',
    )
    expect(within(milk).getByText('Low stock')).toHaveClass(
      'bg-status-warning-background-inverse',
      'text-status-warning-foreground',
    )
  })

  it('user sees no mark and no count for a warning that is off', () => {
    render(<ExpiringTurnedOff />)
    expect(
      screen.getByText('2 items: 1 not checked, 2 low'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Expiring')).toBeNull()
    // Eggs had only the warning that is off, so it is not listed
    expect(screen.queryByRole('link', { name: 'Eggs' })).toBeNull()
    expect(
      within(rowOf('Milk')).getAllByText(/Not checked|Low stock/),
    ).toHaveLength(2)
  })

  it('user sees an empty list say so, naming the location', () => {
    render(<Empty />)
    expect(screen.getByText('Nothing at House.')).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('user sees Loading while the items load', () => {
    render(<Loading />)
    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })
})
