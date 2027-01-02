import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './MoveStockDialog.stories'

const {
  Default,
  IntoPlace,
  OnlyInto,
  OnlyOut,
  SameDate,
  DateChoice,
  NewTarget,
  InactiveTarget,
  NotConsumable,
  StockChanged,
} = composeStories(stories)

const moveButton = () => screen.getByRole('button', { name: 'Move' })
const directionGroup = () => screen.queryByRole('group', { name: 'Direction' })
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
      fromLocationId: 'house',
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

  describe('the direction (owner request 2027-01-01)', () => {
    it('user sees the picked target as a card in the "Move to" trigger, not twice', () => {
      // Given "Out of House" with Go bag picked (it holds 1 bottle)
      render(<SameDate />)

      // Then the trigger shows Go bag's path and numbers, once
      const to = screen.getByRole('combobox', { name: 'Move to' })
      expect(within(to).getByText('House › Go bag (Dad)')).toBeInTheDocument()
      expect(within(to).getByText('1 / 2 bottle')).toBeInTheDocument()
      expect(screen.getAllByText('1 / 2 bottle')).toHaveLength(1)
      // And the caret sits in the middle of the card, not at its top (jsdom
      // has no layout, so this checks the class; the screenshots show it)
      expect(to).toHaveClass('items-center')
      expect(to).not.toHaveClass('items-start')
      // And no line says a direction is off
      expect(
        screen.queryByText(/to move out|you can change has/),
      ).not.toBeInTheDocument()
    })

    it('user sees "Out of House" picked first, with both directions named', () => {
      // Given a place that holds water, and other places that hold some
      render(<Default />)

      // Then two buttons name House; "Out of House" is picked
      const group = directionGroup() as HTMLElement
      expect(
        within(group).getByRole('button', { name: 'Out of House' }),
      ).toHaveAttribute('aria-pressed', 'true')
      expect(
        within(group).getByRole('button', { name: 'Into House' }),
      ).toHaveAttribute('aria-pressed', 'false')
      // And From is House, fixed; "Move to" is the select
      expect(
        screen.getByRole('combobox', { name: 'Move to' }),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('combobox', { name: 'Move from' }),
      ).not.toBeInTheDocument()
    })

    it('user can move stock into the picked place from another place', async () => {
      // Given "Into House" with Car picked (Car holds 2 bottles, House 6)
      const user = userEvent.setup()
      const onMove = vi.fn(async () => {})
      render(<IntoPlace onMove={onMove} />)

      // Then "Move from" is the select, and its trigger shows Car as a card
      // (name, numbers and bar), so Car's numbers show once, in the trigger
      const from = screen.getByRole('combobox', { name: 'Move from' })
      expect(within(from).getByText('Car')).toBeInTheDocument()
      expect(within(from).getByText('2 / 2 bottle')).toBeInTheDocument()
      expect(screen.getAllByText('2 / 2 bottle')).toHaveLength(1)
      expect(
        screen.queryByRole('combobox', { name: 'Move to' }),
      ).not.toBeInTheDocument()

      // When the user presses Move all
      await user.click(screen.getByRole('button', { name: 'Move all' }))

      // Then the amount is capped at what Car holds (2), not House (6)
      expect(
        screen.getByRole('spinbutton', { name: /^packed \(bottle\)/i }),
      ).toHaveValue(2)
      expect(morePacked()).toBeDisabled()

      // And the date question names House, the target
      expect(screen.getByText(/^House already has/)).toBeInTheDocument()

      // When the user presses Move
      await user.click(moveButton())

      // Then the move goes from Car to House
      expect(onMove).toHaveBeenCalledWith(
        expect.objectContaining({
          fromLocationId: 'car',
          toLocationId: 'house',
          packedQuantity: 2,
        }),
      )
    })

    it('user sees only the places that hold the item in "Move from"', async () => {
      // Given "Into House", nothing picked by the person
      const user = userEvent.setup()
      render(<OnlyInto />)

      // When the user opens "Move from"
      await user.click(screen.getByRole('combobox', { name: 'Move from' }))

      // Then only Go bag and Car (which hold water) are offered
      expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
        'House › Go bag (Dad)',
        'Car',
      ])
    })

    it('user sees "Out of House" off, with why, when House holds none, and "Move from" starts on the first place with stock', async () => {
      // Given House holds no water, and the person has picked nothing
      const user = userEvent.setup()
      render(<OnlyInto />)

      // Then both direction buttons show: "Into House" picked, "Out of
      // House" off and named by the line that says why
      const group = directionGroup() as HTMLElement
      const out = within(group).getByRole('button', { name: 'Out of House' })
      expect(out).toBeDisabled()
      expect(out).toHaveAccessibleDescription('House has no water to move out.')
      expect(
        within(group).getByRole('button', { name: 'Into House' }),
      ).toHaveAttribute('aria-pressed', 'true')
      // And "Move from" starts on Go bag, the first place in the list that
      // holds water (owner review of #774, round 3)
      const from = screen.getByRole('combobox', { name: 'Move from' })
      expect(from).toHaveTextContent('Go bag')
      expect(from).not.toHaveTextContent('Pick a location')
      // And an amount can be set at once, up to Go bag's 1
      await user.click(morePacked())
      expect(morePacked()).toBeDisabled()
      expect(moveButton()).toBeEnabled()

      // When the user picks Car instead
      await user.click(from)
      await user.click(screen.getByRole('option', { name: 'Car' }))

      // Then Car stays picked, and the amount goes up to Car's 2
      expect(from).toHaveTextContent('Car')
      await user.click(morePacked())
      await user.click(morePacked())
      expect(morePacked()).toBeDisabled()
      expect(moveButton()).toBeEnabled()
    })

    it('user sees "Into House" off, with why, when no other place holds the item', () => {
      // Given no other place holds water
      render(<OnlyOut />)

      // Then "Into House" is off and says why; "Out of House" is picked
      const group = directionGroup() as HTMLElement
      const into = within(group).getByRole('button', { name: 'Into House' })
      expect(into).toBeDisabled()
      expect(into).toHaveAccessibleDescription(
        'No other location you can change has water.',
      )
      expect(
        within(group).getByRole('button', { name: 'Out of House' }),
      ).toBeEnabled()
      // And "Move to" is the select
      expect(
        screen.getByRole('combobox', { name: 'Move to' }),
      ).toBeInTheDocument()
    })

    it('user can switch the direction: "Move from" starts on the first place with stock, and the amount starts again', async () => {
      // Given "Out of House" with Go bag picked and 3 bottles set
      const user = userEvent.setup()
      render(<SameDate />)
      await user.click(morePacked())
      await user.click(morePacked())
      await user.click(morePacked())

      // When the user presses "Into House"
      await user.click(screen.getByRole('button', { name: 'Into House' }))

      // Then "Move from" starts on Go bag, the first place that holds
      // water, and the amount is 0 again
      expect(
        screen.getByRole('combobox', { name: 'Move from' }),
      ).toHaveTextContent('Go bag')
      expect(
        screen.getByRole('spinbutton', { name: /^packed \(bottle\)/i }),
      ).toHaveValue(0)
      expect(moveButton()).toBeDisabled()
    })
  })
})
