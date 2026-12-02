import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  type ConversionEdits,
  conversionEditErrors,
  editsFromPlan,
  type ItemSettingsPlan,
} from '@/lib/itemSettingsChange'
import {
  ItemSettingsChangeTables,
  type ItemSettingsChangeTablesProps,
} from './ItemSettingsChangeSummary'

// The editable conversion table (shelf design C29, C30, C33, C34; plan PR E,
// task E.2).

// Consumable goes off at two locations.
const nonConsumablePlan: ItemSettingsPlan = {
  adjustments: [],
  conversions: [
    {
      locationId: 'loc-home',
      locationName: 'Home',
      before: {
        unpackedQuantity: 0.5,
        targetQuantity: 2.5,
        refillThreshold: 1.2,
      },
      after: { unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 2 },
    },
    {
      locationId: 'loc-office',
      locationName: 'Office',
      before: {
        unpackedQuantity: 0.3,
        targetQuantity: 1,
        refillThreshold: 0.5,
      },
      after: { unpackedQuantity: 0, targetQuantity: 1, refillThreshold: 1 },
    },
  ],
  toNonConsumable: true,
  removedFromRecipes: 0,
}

// A plain unit switch: packs to grams.
const unitSwitchPlan: ItemSettingsPlan = {
  adjustments: [],
  conversions: [
    {
      locationId: 'loc-home',
      locationName: 'Home',
      before: { unpackedQuantity: 0.5, targetQuantity: 2, refillThreshold: 1 },
      after: {
        unpackedQuantity: 250,
        targetQuantity: 1000,
        refillThreshold: 500,
      },
    },
  ],
  toNonConsumable: false,
  removedFromRecipes: 0,
}

// The table with its edits in state, the way a dialog holds them.
function EditableTable({
  plan,
  onEditsChange,
  ...rest
}: Omit<ItemSettingsChangeTablesProps, 'edits' | 'onEditsChange' | 'errors'> & {
  plan: ItemSettingsPlan
  onEditsChange?: (edits: ConversionEdits) => void
}) {
  const [edits, setEdits] = useState(() => editsFromPlan(plan))
  return (
    <ItemSettingsChangeTables
      plan={plan}
      edits={edits}
      errors={conversionEditErrors(plan, edits)}
      onEditsChange={(next) => {
        setEdits(next)
        onEditsChange?.(next)
      }}
      {...rest}
    />
  )
}

// The text of each cell of the table row that holds `name`.
function rowCells(name: string): string[] {
  const row = screen.getByRole('cell', {
    name: new RegExp(`^${name}`),
  }).parentElement
  if (!row) throw new Error(`no table row holds the cell "${name}"`)
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent ?? '')
}

describe('ItemSettingsChangeTables', () => {
  it('shows text and no input without edits, as before', () => {
    // Given a non-consumable plan and no edit props
    render(<ItemSettingsChangeTables plan={nonConsumablePlan} />)

    // Then the table is text only
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(rowCells('Home')).toEqual(['Home', '0.5 → 0', '2.5 → 3', '1.2 → 2'])
  })

  it('shows no input for a plain unit switch, even with edits', () => {
    // Given a unit switch plan and the edit props
    render(<EditableTable plan={unitSwitchPlan} />)

    // Then its rows stay text: decimals are valid there
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(rowCells('Home')).toEqual([
      'Home',
      '0.5 → 250',
      '2 → 1000',
      '1 → 500',
    ])
  })

  it('user sees the suggested numbers in fields named by their location', () => {
    render(<EditableTable plan={nonConsumablePlan} />)

    expect(
      screen.getByRole('spinbutton', { name: 'New target quantity at Home' }),
    ).toHaveValue(3)
    expect(
      screen.getByRole('spinbutton', { name: 'New refill threshold at Home' }),
    ).toHaveValue(2)
    expect(
      screen.getByRole('spinbutton', { name: 'New target quantity at Office' }),
    ).toHaveValue(1)
    // Unpacked stays text
    expect(screen.getByText('0.5 → 0')).toBeInTheDocument()
  })

  it('user can type a new target, and only that cell changes', async () => {
    const user = userEvent.setup()
    const onEditsChange = vi.fn()
    render(
      <EditableTable plan={nonConsumablePlan} onEditsChange={onEditsChange} />,
    )

    // When the person types 5 as the home target
    const field = screen.getByRole('spinbutton', {
      name: 'New target quantity at Home',
    })
    await user.clear(field)
    await user.type(field, '5')

    // Then only that cell holds the new text
    expect(onEditsChange).toHaveBeenLastCalledWith({
      'loc-home': { targetQuantity: '5', refillThreshold: '2' },
      'loc-office': { targetQuantity: '1', refillThreshold: '1' },
    })
    expect(field).toHaveValue(5)
  })

  it('user sees an error under a field that is not a whole number', async () => {
    const user = userEvent.setup()
    render(<EditableTable plan={nonConsumablePlan} />)

    // When the person types a fraction as the office refill point
    const field = screen.getByRole('spinbutton', {
      name: 'New refill threshold at Office',
    })
    await user.clear(field)
    await user.type(field, '1.5')

    // Then the field is invalid and names the error
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveAccessibleDescription(
      'Enter a whole number, 0 or more.',
    )
    // And the other fields have no error
    expect(
      screen.getByRole('spinbutton', { name: 'New target quantity at Office' }),
    ).not.toHaveAttribute('aria-invalid')
    expect(
      screen.getAllByText('Enter a whole number, 0 or more.'),
    ).toHaveLength(1)
  })

  it('shows the error UNDER the field, in a block that may wrap', async () => {
    // C29: under the field. A 390 px phone must not scroll the table
    // sideways for the error text, so it may not sit in a no-wrap line.
    const user = userEvent.setup()
    render(<EditableTable plan={nonConsumablePlan} />)
    const field = screen.getByRole('spinbutton', {
      name: 'New target quantity at Home',
    })
    await user.clear(field)
    await user.type(field, '1.5')

    const error = screen.getByText('Enter a whole number, 0 or more.')
    // Its own block, right after the line that holds the field, and not an
    // item of that line (a flex row puts it BESIDE the field)
    expect(error.previousElementSibling).toContainElement(field)
    expect(error.parentElement?.className ?? '').not.toMatch(/\bflex\b/)
    // After the field in the page order
    expect(
      field.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // And free to wrap, inside a cell that does not force one line
    expect(error.className).toMatch(/whitespace-normal/)
    expect(error.closest('td')?.className).not.toMatch(/whitespace-nowrap/)
  })

  it('user sees a location they can only view as text, with the reason', () => {
    // Given the person is a viewer at the office
    render(
      <EditableTable
        plan={nonConsumablePlan}
        lockedLocationIds={['loc-office']}
      />,
    )

    // Then the office row has no field and says why
    expect(
      screen.queryByRole('spinbutton', {
        name: 'New target quantity at Office',
      }),
    ).not.toBeInTheDocument()
    expect(rowCells('Office')).toEqual([
      'OfficeYou can view this location, but not change it.',
      '0.3 → 0',
      '1 → 1',
      '0.5 → 1',
    ])
    // And the home row is still editable
    expect(
      screen.getByRole('spinbutton', { name: 'New target quantity at Home' }),
    ).toBeInTheDocument()
  })

  it("shows the caller's note on a locked row in place of the view-only one", () => {
    // The location roles are still loading (C33): not "view only" yet
    render(
      <ItemSettingsChangeTables
        plan={nonConsumablePlan}
        lockedLocationIds={['loc-office']}
        lockedNote="Loading data…"
      />,
    )
    expect(screen.getByText('Loading data…')).toBeInTheDocument()
    expect(
      screen.queryByText('You can view this location, but not change it.'),
    ).not.toBeInTheDocument()
  })

  it('shows a view-only location as text in a plain unit switch too', () => {
    render(
      <ItemSettingsChangeTables
        plan={unitSwitchPlan}
        lockedLocationIds={['loc-home']}
      />,
    )
    expect(
      screen.getByText('You can view this location, but not change it.'),
    ).toBeInTheDocument()
  })

  it('user sees a read-only row with the values and the note the caller gives', () => {
    // Given the home row is set by the dialog itself (quick edit, C34)
    render(
      <EditableTable
        plan={nonConsumablePlan}
        readOnlyRows={[
          {
            locationId: 'loc-home',
            after: {
              unpackedQuantity: 0,
              targetQuantity: 5,
              refillThreshold: 4,
            },
            note: 'Set in the quick edit.',
          },
        ]}
      />,
    )

    // Then the home row shows the caller's values as text, with the note
    expect(
      screen.queryByRole('spinbutton', { name: 'New target quantity at Home' }),
    ).not.toBeInTheDocument()
    expect(rowCells('Home')).toEqual([
      'HomeSet in the quick edit.',
      '0.5 → 0',
      '2.5 → 5',
      '1.2 → 4',
    ])
  })
})
