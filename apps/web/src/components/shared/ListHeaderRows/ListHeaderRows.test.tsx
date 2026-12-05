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

  it('puts the select-all row under row 2 and above the line', () => {
    render(
      <ListHeaderRows
        data-testid="rows"
        selectBar={<section aria-label="Selected items">1 selected</section>}
        row2={row2}
        selectAll={<div data-testid="select-all">Select all shown</div>}
      />,
    )
    const [bar, second, subrowLine, third, line] = Array.from(
      screen.getByTestId('rows').children,
    )
    expect(bar).toBe(screen.getByRole('region', { name: 'Selected items' }))
    expect(second).toBe(screen.getByTestId('row2'))
    // The select-all row is a subrow: one 1px line above it (toolbar subrow
    // lines design), and the header's own line under it. No two lines touch.
    expect(subrowLine).toHaveAttribute('data-subrow-line')
    expect(subrowLine).toHaveClass('h-px', 'bg-accessory-default')
    expect(third).toBe(screen.getByTestId('select-all'))
    expect(line).toHaveClass('h-px', 'bg-accessory-default')
    expect(line).not.toHaveAttribute('data-subrow-line')
    expect(screen.getByTestId('rows').children).toHaveLength(5)
  })

  it('puts a note between row 1 and row 2, with one line under it', () => {
    render(
      <ListHeaderRows
        data-testid="rows"
        row1={<button type="button">Done</button>}
        note={<p data-testid="note">View only</p>}
        row2={row2}
      />,
    )
    const [first, note, noteLine, second, line] = Array.from(
      screen.getByTestId('rows').children,
    )
    // Row 1 draws its own 2px line, so no line is added above the note
    // (two lines never touch). One 1px line separates the note from row 2.
    expect(first).toHaveClass('border-b-2')
    expect(note).toBe(screen.getByTestId('note'))
    expect(noteLine).toHaveAttribute('data-subrow-line')
    expect(noteLine).toHaveClass('h-px', 'bg-accessory-default')
    expect(second).toBe(screen.getByTestId('row2'))
    expect(line).toHaveClass('h-px', 'bg-accessory-default')
    expect(screen.getByTestId('rows').children).toHaveLength(5)
  })

  it('draws no note line when there is no note', () => {
    render(
      <ListHeaderRows
        data-testid="rows"
        row1={<button type="button">Done</button>}
        note={false}
        row2={row2}
      />,
    )
    const rows = screen.getByTestId('rows')
    expect(rows.querySelector('[data-subrow-line]')).toBeNull()
    expect(rows.children).toHaveLength(3)
  })

  it('keeps the page title as a sr-only h1 only while the bar replaces row 1', () => {
    const { rerender } = render(
      <ListHeaderRows
        title="Fridge"
        row1={<h1>Fridge</h1>}
        selectBar={<section aria-label="Selected items">1 selected</section>}
        row2={row2}
      />,
    )
    const titles = screen.getAllByRole('heading', { level: 1, name: 'Fridge' })
    expect(titles).toHaveLength(1)
    expect(titles[0]).toHaveClass('sr-only')

    // Without the bar, row 1 holds the title and no second h1 is added
    rerender(
      <ListHeaderRows title="Fridge" row1={<h1>Fridge</h1>} row2={row2} />,
    )
    const shown = screen.getAllByRole('heading', { level: 1, name: 'Fridge' })
    expect(shown).toHaveLength(1)
    expect(shown[0]).not.toHaveClass('sr-only')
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
