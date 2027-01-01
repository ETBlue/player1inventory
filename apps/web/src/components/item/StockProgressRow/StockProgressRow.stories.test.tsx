import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './StockProgressRow.stories'

const { Ok, DefaultSize, Low, Inactive, MeasurementUnit, NotConsumable } =
  composeStories(stories)

const STATUS_CLASSES = {
  ok: 'bg-status-ok-accessory-emphasized',
  warning: 'bg-status-warning-accessory-emphasized',
  error: 'bg-status-error-accessory-emphasized',
  inactive: 'bg-status-inactive-accessory-emphasized',
} as const

describe('StockProgressRow stories smoke tests', () => {
  it('Ok renders the ok status fill and the quantity label', () => {
    const { container } = render(<Ok />)
    expect(container.querySelector(`.${STATUS_CLASSES.ok}`)).not.toBeNull()
    // The unit trails the quantity inside ONE span — it is no longer a
    // separate badge element, so it is queried as part of the same string.
    expect(screen.getByText('3 / 4 pack')).toBeInTheDocument()
    // The refill tick is drawn and announced
    expect(screen.getByTestId('refill-marker')).toHaveAttribute(
      'data-threshold',
      '2',
    )
    expect(screen.getByText('Refill when below 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Fill to Full' })).toBeEnabled()
  })

  // Regression guard for the "stepper submits the enclosing form" bug (Task 4
  // / Minor 7 of the 2026-08-27 review) — StockProgressRow's Clear/Fill
  // buttons have the same hazard as QuantityStepper's: an untyped <button>
  // inside ItemForm's real <form> defaults to type="submit".
  it('Clear and Fill to Full are both type="button"', () => {
    render(<Ok />)
    expect(screen.getByRole('button', { name: 'Clear' })).toHaveAttribute(
      'type',
      'button',
    )
    expect(
      screen.getByRole('button', { name: 'Fill to Full' }),
    ).toHaveAttribute('type', 'button')
  })

  it('DefaultSize renders the arrows one size up from Ok', () => {
    const { unmount } = render(<Ok />)
    expect(screen.getByRole('button', { name: 'Clear' })).toHaveClass(
      'h-7',
      'w-7',
    )
    unmount()

    render(<DefaultSize />)
    expect(screen.getByRole('button', { name: 'Clear' })).toHaveClass(
      'h-8',
      'w-8',
    )
    expect(screen.getByRole('button', { name: 'Fill to Full' })).toHaveClass(
      'h-8',
      'w-8',
    )
  })

  it('Low renders the warning status fill', () => {
    const { container } = render(<Low />)
    expect(container.querySelector(`.${STATUS_CLASSES.warning}`)).not.toBeNull()
    expect(screen.getByText('1 / 4 pack')).toBeInTheDocument()
  })

  it('Inactive renders the inactive status fill and disables Fill to Full', () => {
    const { container } = render(<Inactive />)
    expect(
      container.querySelector(`.${STATUS_CLASSES.inactive}`),
    ).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Fill to Full' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeEnabled()
  })

  it('MeasurementUnit shows the measurement unit trailing the label', () => {
    render(<MeasurementUnit />)
    // Loose-stock reading with a measurement unit: "1 (+0.5) / 2 L"
    expect(screen.getByText('1 (+0.5) / 2 L')).toBeInTheDocument()
    // The refill tick sits inside the first segment (0.75 L at 1 L a pack)
    expect(screen.getByTestId('refill-marker')).toHaveAttribute(
      'data-threshold',
      '0.75',
    )
    expect(screen.getByText('Refill when below 0.75')).toBeInTheDocument()
    // And no stray bare-unit node is left behind by the removed badge
    expect(screen.queryByText('L')).not.toBeInTheDocument()
  })

  it('NotConsumable draws one square per piece', () => {
    render(<NotConsumable />)
    const squares = screen.getAllByTestId('count-square')
    expect(squares).toHaveLength(5)
    expect(squares.filter((s) => s.dataset.filled === 'true')).toHaveLength(3)
    expect(screen.getByText('3 / 5 cup')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fill to Full' })).toBeEnabled()
  })
})
