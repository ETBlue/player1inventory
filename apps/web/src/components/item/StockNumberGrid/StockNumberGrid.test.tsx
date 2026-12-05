import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StockNumberGrid, StockNumberRow } from '.'

describe('StockNumberGrid', () => {
  it('is one 3-column grid', () => {
    render(
      <StockNumberGrid data-testid="grid">
        <StockNumberRow label="Target" control={<input aria-label="t" />} />
      </StockNumberGrid>,
    )
    expect(screen.getByTestId('grid')).toHaveClass(
      'grid',
      'grid-cols-[auto_auto_auto]',
      'items-center',
      'gap-2',
    )
  })

  it('gives a row with no end an empty third cell, so the grid keeps 3 columns', () => {
    render(
      <StockNumberGrid data-testid="grid">
        <StockNumberRow label="Target" control={<input aria-label="t" />} />
        <StockNumberRow label="Refill" control={<input aria-label="r" />} />
      </StockNumberGrid>,
    )
    const cells = Array.from(screen.getByTestId('grid').children)
    expect(cells).toHaveLength(6)
    // The rows' cells are direct children: the row is a fragment
    expect(cells[1]).toBe(screen.getByLabelText('t'))
    expect(cells[4]).toBe(screen.getByLabelText('r'))
    expect(cells[2]?.childNodes).toHaveLength(0)
  })

  it('puts end in column 3', () => {
    render(
      <StockNumberGrid data-testid="grid">
        <StockNumberRow
          label="Target"
          control={<input aria-label="t" />}
          end={<button type="button">Reset</button>}
        />
      </StockNumberGrid>,
    )
    const cells = Array.from(screen.getByTestId('grid').children)
    expect(cells[2]).toBe(screen.getByRole('button', { name: 'Reset' }))
  })

  it('shows the label as muted text, or as a label for an input', () => {
    render(
      <StockNumberGrid>
        <StockNumberRow label="Target" control={<input aria-label="t" />} />
        <StockNumberRow
          label="Expires on"
          labelFor="due"
          control={<input id="due" type="date" />}
        />
      </StockNumberGrid>,
    )
    expect(screen.getByText('Target')).toHaveClass(
      'text-sm',
      'text-foreground-muted',
    )
    expect(screen.getByLabelText('Expires on')).toHaveAttribute('id', 'due')
  })

  it('puts below in a cell that spans all 3 columns', () => {
    render(
      <StockNumberGrid data-testid="grid">
        <StockNumberRow
          label="Target"
          control={<input aria-label="t" />}
          below={<p>Use a whole number.</p>}
        />
      </StockNumberGrid>,
    )
    const cells = Array.from(screen.getByTestId('grid').children)
    expect(cells).toHaveLength(4)
    expect(cells[3]).toHaveClass('col-span-3')
    expect(cells[3]).toHaveTextContent('Use a whole number.')
  })
})
