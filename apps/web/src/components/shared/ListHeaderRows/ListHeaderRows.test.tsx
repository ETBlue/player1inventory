import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ListHeaderRows } from '.'

const row2 = <div data-testid="row2">sort and search</div>

describe('ListHeaderRows', () => {
  it('puts row 1 inside a Toolbar, then row 2, then one 1px line', () => {
    render(
      <ListHeaderRows
        data-testid="rows"
        row1={<button type="button">Add</button>}
        row2={row2}
      />,
    )
    const rows = screen.getByTestId('rows')
    const [first, second, line] = Array.from(rows.children)
    // Row 1 has the Toolbar look: surface background and a 2px line
    expect(first).toHaveClass('bg-background-surface', 'border-b-2')
    expect(first).toContainElement(screen.getByRole('button', { name: 'Add' }))
    expect(second).toBe(screen.getByTestId('row2'))
    expect(line).toHaveClass('h-px', 'bg-accessory-default')
    expect(rows.children).toHaveLength(3)
  })

  it('renders the Select mode bar INSTEAD of row 1', () => {
    render(
      <ListHeaderRows
        data-testid="rows"
        row1={<button type="button">Add</button>}
        selectBar={<section aria-label="Selected items">2 selected</section>}
        row2={row2}
      />,
    )
    expect(
      screen.queryByRole('button', { name: 'Add' }),
    ).not.toBeInTheDocument()
    const rows = screen.getByTestId('rows')
    expect(rows.firstElementChild).toBe(
      screen.getByRole('region', { name: 'Selected items' }),
    )
    // Row 2 stays in Select mode (owner answer P3)
    expect(screen.getByTestId('row2')).toBeInTheDocument()
  })

  it('renders only row 2 and the line when there is no row 1', () => {
    render(<ListHeaderRows data-testid="rows" row2={row2} />)
    const rows = screen.getByTestId('rows')
    expect(rows.children).toHaveLength(2)
    expect(rows.lastElementChild).toHaveClass('h-px')
  })

  it('stays at the top of its scroll area with sticky, over a page background', () => {
    render(<ListHeaderRows data-testid="rows" row2={row2} sticky />)
    expect(screen.getByTestId('rows')).toHaveClass(
      'sticky',
      'top-0',
      'z-10',
      'bg-background-base',
    )
  })

  it('is not sticky by default', () => {
    render(<ListHeaderRows data-testid="rows" row2={row2} />)
    expect(screen.getByTestId('rows')).not.toHaveClass('sticky')
  })
})
