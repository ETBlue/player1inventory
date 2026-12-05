import { act, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import type { Item, LocalizedNames } from '@/types'
import { TrackingUnitFilterDropdown } from '.'

function item(
  id: string,
  unit?: LocalizedNames,
  extra: Partial<Item> = {},
): Item {
  return {
    id,
    name: id,
    tagIds: [],
    targetUnit: unit ? 'measurement' : 'package',
    ...(unit ? { measurementUnitNames: unit } : {}),
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...extra,
  }
}

// Two package items (one with no targetUnit), grams written two ways,
// millilitres, and a unit known only by its TW name.
const items = [
  item('bag'),
  item('old', undefined, { targetUnit: undefined as unknown as 'package' }),
  item('rice', { en: 'g', tw: '克' }),
  item('flour', { en: 'G' }),
  item('milk', { en: 'ml', tw: '毫升' }),
  item('tea', { tw: '克' }),
]

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage('en')
  })
})

describe('TrackingUnitFilterDropdown', () => {
  it('user can pick Packages or one measurement unit', async () => {
    const onChange = vi.fn()
    render(
      <TrackingUnitFilterDropdown
        value={{ kind: 'all' }}
        onChange={onChange}
        items={items}
      />,
    )
    const user = userEvent.setup()

    // When the user opens the menu
    await user.click(screen.getByRole('button', { name: 'Unit' }))

    // Then All, Packages and one choice per unit in use show, with counts.
    // "g" and "G" are one unit; the TW-only 克 is its own choice.
    const choices = screen.getAllByRole('menuitemradio')
    expect(choices.map((c) => c.textContent)).toEqual([
      'All(6)',
      'Packages(2)',
      'g(2)',
      'ml(1)',
      '克(1)',
    ])
    expect(screen.getByText('Measurement')).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: /All/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )

    // When the user picks g
    await user.click(screen.getByRole('menuitemradio', { name: /^g/ }))

    // Then the filter is the whole unit map, lower case
    expect(onChange).toHaveBeenCalledWith({
      kind: 'measurement',
      unit: { en: 'g', tw: '克' },
    })
  })

  it('user sees unit names in the app language, told apart when they match', async () => {
    // Given a TW app: 克 is the name of both the g unit and the TW-only unit
    await act(async () => {
      await i18n.changeLanguage('tw')
    })
    render(
      <TrackingUnitFilterDropdown
        value={{ kind: 'all' }}
        onChange={vi.fn()}
        items={items}
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '單位' }))

    // Then the two 克 choices carry their other name
    const labels = screen
      .getAllByRole('menuitemradio')
      .map((c) => c.textContent)
    expect(labels).toContain('克 (g)(2)')
    expect(labels).toContain('克(1)')
    expect(labels).toContain('毫升(1)')
  })

  it('user sees the active choice on the button', () => {
    const { rerender } = render(
      <TrackingUnitFilterDropdown
        value={{ kind: 'package' }}
        onChange={vi.fn()}
        items={items}
      />,
    )
    expect(
      screen.getByRole('button', { name: 'Unit: Packages' }),
    ).toBeInTheDocument()

    rerender(
      <TrackingUnitFilterDropdown
        value={{ kind: 'measurement', unit: { en: 'ml', tw: '毫升' } }}
        onChange={vi.fn()}
        items={items}
      />,
    )
    expect(screen.getByRole('button', { name: 'Unit: ml' })).toBeInTheDocument()
  })

  it('keeps the chosen unit in the menu when no item uses it', async () => {
    render(
      <TrackingUnitFilterDropdown
        value={{ kind: 'measurement', unit: { en: 'oz' } }}
        onChange={vi.fn()}
        items={[item('bag')]}
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Unit: oz' }))
    expect(screen.getByRole('menuitemradio', { name: /oz/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
  })
})
