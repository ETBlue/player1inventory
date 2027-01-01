import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_PACKAGE_UNIT } from '@/types'
import { GroupCard } from './GroupCard'

describe('GroupCard', () => {
  it('exposes the group name as an accessible button', () => {
    // Given a group card with a name
    render(<GroupCard name="Pasta" itemCount={9} onClick={() => {}} />)

    // Then the clickable element is reachable as a button named after the group
    const button = screen.getByRole('button', { name: /Pasta/ })
    expect(button).toBeInTheDocument()
    expect(button).toHaveAttribute('tabIndex', '0')
  })

  it('user with a screen reader hears the totals and counts after the group name', () => {
    // Given a group card with totals, an active count and stock counts
    render(
      <GroupCard
        name="Pasta"
        itemCount={5}
        activeCount={2}
        outOfStockCount={1}
        lowStockCount={1}
        onClick={() => {}}
        totalPackedQuantity={5}
        totalTargetInPacks={9}
      />,
    )

    // Then the button's name is still only the group name, so a search by
    // name finds it
    const button = screen.getByRole('button', { name: 'Pasta' })

    // And its description holds the totals and the counts, so a screen
    // reader says them after the name
    expect(button).toHaveAccessibleDescription(
      '5 / 9 pack 2 / 5 active 1 empty 1 low stock',
    )
  })

  it('keeps descendant text queryable inside the button', () => {
    // Given a group card with packed totals and a unit
    render(
      <GroupCard
        name="Pasta"
        itemCount={9}
        onClick={() => {}}
        totalPackedQuantity={5}
        totalTargetInPacks={9}
      />,
    )

    // Then descendant text inside the button is still found by getByText.
    // The unit trails the totals inside the SAME metadata span — group
    // totals are pack-counted, so it is the explicit DEFAULT_PACKAGE_UNIT.
    expect(screen.getByText('5 / 9 pack')).toBeInTheDocument()
  })

  it('user sees the pack unit trailing the totals in the same text node', () => {
    // Given a group card with packed totals
    render(
      <GroupCard
        name="Pasta"
        itemCount={9}
        onClick={() => {}}
        totalPackedQuantity={12}
        totalTargetInPacks={20}
      />,
    )

    // When the metadata line renders
    // Then the unit is part of that line's own text, not a separate badge
    // element — group totals are pack-counted, so it is DEFAULT_PACKAGE_UNIT
    expect(
      screen.getByText(`12 / 20 ${DEFAULT_PACKAGE_UNIT}`),
    ).toBeInTheDocument()
    expect(screen.queryByText('pack')).not.toBeInTheDocument()
  })

  it('user can activate the card by clicking it', async () => {
    const user = userEvent.setup()
    const handleClick = vi.fn()

    // Given a group card
    render(<GroupCard name="Pasta" itemCount={9} onClick={handleClick} />)

    // When the user clicks the card
    await user.click(screen.getByRole('button', { name: /Pasta/ }))

    // Then onClick fires
    expect(handleClick).toHaveBeenCalledTimes(1)
  })

  it('user can activate the card with Enter and Space', async () => {
    const user = userEvent.setup()
    const handleClick = vi.fn()

    // Given a focused group card
    render(<GroupCard name="Pasta" itemCount={9} onClick={handleClick} />)
    screen.getByRole('button', { name: /Pasta/ }).focus()

    // When the user presses Enter then Space
    await user.keyboard('{Enter}')
    await user.keyboard(' ')

    // Then onClick fires for each activation
    expect(handleClick).toHaveBeenCalledTimes(2)
  })

  // NEGATIVE CONTROL, not coverage. GroupCard passes no refillThreshold to its
  // bar on purpose: a group mixes items with different thresholds, so one tick
  // would mean nothing. This test only records that decision. It stays green
  // whether or not any caller code exists, because nothing here draws a tick.
  it('negative control: a group bar draws no refill tick, even with a refill total', () => {
    // Given a group card with pack totals and a non-zero refill total
    render(
      <GroupCard
        name="Pasta"
        itemCount={9}
        onClick={() => {}}
        totalPackedQuantity={5}
        totalTargetInPacks={9}
        totalRefillInPacks={3}
      />,
    )

    // Then the bar has no refill tick and no "Refill when below" text
    expect(screen.queryByTestId('refill-marker')).not.toBeInTheDocument()
    expect(screen.queryByText(/Refill when below/)).not.toBeInTheDocument()
  })

  // The bar's colour class tells "inactive" (grey) from a status colour. With
  // a total target of 0 and stock above 0 the bar is ONE full fill, so the
  // class of that fill is the group's status.
  it('user sees a group of active items with no target keep its status colour', () => {
    // Given a group whose items are all active and have no target (target 0)
    const { container } = render(
      <GroupCard
        name="Cleaning"
        itemCount={2}
        activeCount={2}
        onClick={() => {}}
        totalPackedQuantity={3}
        totalTargetInPacks={0}
        totalRefillInPacks={0}
      />,
    )

    // Then the bar is not grey: it shows the "ok" colour
    expect(
      container.querySelector('.bg-status-ok-accessory-emphasized'),
    ).toBeInTheDocument()
    expect(
      container.querySelector('.bg-status-inactive-accessory-emphasized'),
    ).not.toBeInTheDocument()
  })

  it('user sees a group with no active item as inactive', () => {
    // Given a group whose two items are both turned off here
    const { container } = render(
      <GroupCard
        name="Cleaning"
        itemCount={2}
        activeCount={0}
        onClick={() => {}}
        totalPackedQuantity={3}
        totalTargetInPacks={0}
        totalRefillInPacks={0}
      />,
    )

    // Then the bar is grey
    expect(
      container.querySelector('.bg-status-inactive-accessory-emphasized'),
    ).toBeInTheDocument()
    expect(screen.getByText('0 / 2 active')).toBeInTheDocument()
  })
})
