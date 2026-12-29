import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './MoveStockDialog.stories'

const {
  Default,
  SameDate,
  DateChoice,
  NewTarget,
  InactiveTarget,
  NotConsumable,
  StockChanged,
} = composeStories(stories)

const moveButton = () => screen.getByRole('button', { name: 'Move' })
const morePacked = () =>
  screen.getByRole('button', { name: /increase packed/i })

describe('MoveStockDialog', () => {
  it('user sees Move off until a target and an amount are set', async () => {
    // Given the dialog with no target picked
    const user = userEvent.setup()
    render(<Default />)

    // Then Move is off, also after an amount is set
    expect(moveButton()).toBeDisabled()
    await user.click(morePacked())
    expect(moveButton()).toBeDisabled()
  })

  it('user can move an amount to the picked place', async () => {
    // Given the dialog with Go bag picked
    const user = userEvent.setup()
    const onMove = vi.fn(async () => {})
    render(<SameDate onMove={onMove} />)

    // Then the date the bag gets is named, with no choice
    expect(screen.getByText(/Go bag \(Dad\) will have/)).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()

    // When the user sets 2 bottles and presses Move
    await user.click(morePacked())
    await user.click(morePacked())
    await user.click(moveButton())

    // Then the move is handed over, with no date choice and no new row
    expect(onMove).toHaveBeenCalledWith({
      toLocationId: 'bag',
      packedQuantity: 2,
      unpackedQuantity: 0,
    })
  })

  it('user can fill the amount with Move all, capped at what the source holds', async () => {
    // Given 6 bottles at House
    const user = userEvent.setup()
    render(<SameDate />)

    // When the user presses Move all
    await user.click(screen.getByRole('button', { name: 'Move all' }))

    // Then the field holds 6 and + is off
    expect(
      screen.getByRole('spinbutton', { name: /^packed \(bottle\)/i }),
    ).toHaveValue(6)
    expect(morePacked()).toBeDisabled()
  })

  it('user sees three date choices with "Keep the earliest" picked', async () => {
    // Given Car holds water with a later date
    const user = userEvent.setup()
    const onMove = vi.fn(async () => {})
    render(<DateChoice onMove={onMove} />)

    // Then three choices show, each with the date it gives
    const earliest = screen.getByRole('radio', { name: /Keep the earliest/ })
    expect(earliest).toBeChecked()
    expect(
      screen.getByRole('radio', { name: /Keep Car's date/ }),
    ).not.toBeChecked()
    expect(
      screen.getByRole('radio', { name: /Use the moved stock's date/ }),
    ).toBeInTheDocument()

    // When the user picks Car's date and moves 1
    await user.click(screen.getByRole('radio', { name: /Keep Car's date/ }))
    await user.click(morePacked())
    await user.click(moveButton())

    // Then the choice is handed over
    expect(onMove).toHaveBeenCalledWith(
      expect.objectContaining({ toLocationId: 'car', dateChoice: 'TARGET' }),
    )
  })

  it('user sets the target and refill level for a new place', async () => {
    // Given Office never held water
    const user = userEvent.setup()
    const onMove = vi.fn(async () => {})
    render(<NewTarget onMove={onMove} />)

    // Then the dialog asks for them, both 0 at first
    expect(screen.getByText(/is new at Office/)).toBeInTheDocument()
    const target = screen.getByRole('spinbutton', { name: /target quantity/i })
    expect(target).toHaveValue(0)

    // When the user sets a target of 3 and moves 1
    await user.click(
      screen.getByRole('button', { name: /increase target quantity/i }),
    )
    await user.click(
      screen.getByRole('button', { name: /increase target quantity/i }),
    )
    await user.click(
      screen.getByRole('button', { name: /increase target quantity/i }),
    )
    await user.click(morePacked())
    await user.click(moveButton())

    // Then the new row's settings are handed over
    expect(onMove).toHaveBeenCalledWith(
      expect.objectContaining({
        toLocationId: 'office',
        newTargetQuantity: 3,
        newRefillThreshold: 0,
      }),
    )
  })

  it('user sees the place is inactive and may make it active', async () => {
    // Given water is not active at Cabin
    const user = userEvent.setup()
    const onMove = vi.fn(async () => {})
    render(<InactiveTarget onMove={onMove} />)

    // Then the line and the hint name Cabin, and the box is off
    expect(screen.getByText(/is not active at Cabin/)).toBeInTheDocument()
    expect(
      screen.getByText(/Cabin shows no expiry or low stock warning/),
    ).toBeInTheDocument()
    const box = screen.getByRole('checkbox', { name: /active at Cabin/ })
    expect(box).not.toBeChecked()

    // When the user ticks it and moves 1
    await user.click(box)
    await user.click(morePacked())
    await user.click(moveButton())

    // Then makeActive is handed over
    expect(onMove).toHaveBeenCalledWith(
      expect.objectContaining({ toLocationId: 'cabin', makeActive: true }),
    )
  })

  it('a non-consumable item has one Amount field and no date', () => {
    render(<NotConsumable />)
    expect(
      screen.getByRole('spinbutton', { name: /amount \(bottle\)/i }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('spinbutton', { name: /unpacked/i }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/will have/)).not.toBeInTheDocument()
  })

  it('user sees why a refused move failed, and the amount stays', async () => {
    // Given a move that someone else's change refuses
    const user = userEvent.setup()
    render(<StockChanged />)

    // When the user moves 2
    await user.click(morePacked())
    await user.click(morePacked())
    await user.click(moveButton())

    // Then the dialog says so and keeps the amount
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Someone changed the stock of water. Check it and move again.',
    )
    expect(
      screen.getByRole('spinbutton', { name: /^packed \(bottle\)/i }),
    ).toHaveValue(2)
  })
})
