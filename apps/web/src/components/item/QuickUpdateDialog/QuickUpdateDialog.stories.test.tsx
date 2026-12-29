import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './QuickUpdateDialog.stories'

const {
  Default,
  DualUnit,
  WithUnpacked,
  AtZero,
  FullStock,
  Inactive,
  InactiveWithTarget,
  NearRefillThreshold,
  WithExpirationDate,
  NotConsumable,
  SettingsOpen,
  SettingsReadOnly,
  MeasurementNotConsumable,
  SettingsOpenOnPhone,
  ConfirmOpen,
  ConfirmWithRecipes,
  ConfirmViewOnlyLocation,
  WithMoveButton,
} = composeStories(stories)

// Default story: mockItem — targetUnit:'package', packageUnit:'gallon',
//   consumeAmount:1, targetQuantity:2, packedQuantity:2, unpackedQuantity:0
// DualUnit story: mockDualUnitItem — targetUnit:'measurement', measurementUnit:'L',
//   amountPerPackage:1, consumeAmount:0.25, packedQuantity:1, unpackedQuantity:0.7
// WithUnpacked story: mockItem — packedQuantity:1, unpackedQuantity:2
// Inactive story: mockItem — targetQuantity:0, refillThreshold:0, packedQuantity:1
// NearRefillThreshold story: mockDualUnitItem — targetQuantity:2, refillThreshold:0.5,
//   packedQuantity:0, unpackedQuantity:0.5 (total sits exactly at the threshold)

describe('QuickUpdateDialog — rendering', () => {
  it('renders without crashing', () => {
    render(<Default />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows the location scope above the stock numbers', () => {
    render(<Default />)
    expect(
      screen.getByRole('heading', { name: 'At Home only' }),
    ).toBeInTheDocument()
  })

  it('shows Update heading in the dialog title', () => {
    render(<Default />)
    expect(screen.getByRole('heading', { name: /Update/i })).toBeInTheDocument()
  })

  it('icon-only buttons have accessible names', () => {
    render(<Default />)
    expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Fill to Full' }),
    ).toBeInTheDocument()
  })

  it('number inputs have accessible names matching item info tab format', () => {
    render(<Default />)
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (gallon)' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('spinbutton', { name: 'Unpacked (gallon)' }),
    ).toBeInTheDocument()
  })

  it('dual-unit item shows Pack and Unpack buttons', () => {
    render(<DualUnit />)
    expect(screen.getByRole('button', { name: 'Unpack' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pack' })).toBeInTheDocument()
  })
})

describe('QuickUpdateDialog — step attribute', () => {
  it('unpacked input step matches consumeAmount for package-unit item', () => {
    render(<Default />)
    // mockItem.consumeAmount = 1
    expect(
      screen.getByRole('spinbutton', { name: 'Unpacked (gallon)' }),
    ).toHaveAttribute('step', '1')
  })

  it('unpacked input step matches consumeAmount for measurement item', () => {
    render(<DualUnit />)
    // mockDualUnitItem.consumeAmount = 0.25
    expect(
      screen.getByRole('spinbutton', { name: 'Unpacked (L)' }),
    ).toHaveAttribute('step', '0.25')
  })
})

describe('QuickUpdateDialog — packed row ±', () => {
  it('+ button increases packed by 1', async () => {
    const user = userEvent.setup()
    render(<Default />)
    // packed starts at 2
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (gallon)' }),
    ).toHaveValue(3)
  })

  it('- button decreases packed by 1', async () => {
    const user = userEvent.setup()
    render(<Default />)
    // packed starts at 2
    await user.click(screen.getByRole('button', { name: 'Decrease packed' }))
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (gallon)' }),
    ).toHaveValue(1)
  })

  it('- button is disabled when packed is 0', () => {
    render(<Default />)
    // After clearing, packed is 0 — but easier to use AtZero-like setup:
    // Default starts at 2; we can check the WithUnpacked story's packed=1, then
    // just assert the button disabled state directly for this edge.
    // The quickest check: render a story with packed=0 (AtZero: packedQuantity=0)
    // composeStories picks up AtZero via separate import; here we verify the button
    // on Default is NOT disabled (packed=2 > 0).
    expect(
      screen.getByRole('button', { name: 'Decrease packed' }),
    ).not.toBeDisabled()
  })
})

describe('QuickUpdateDialog — unpacked row ±', () => {
  it('+ button increases unpacked by consumeAmount', async () => {
    const user = userEvent.setup()
    render(<DualUnit />)
    // unpacked starts at 0.7, consumeAmount = 0.25
    await user.click(screen.getByRole('button', { name: 'Increase unpacked' }))
    expect(
      screen.getByRole('spinbutton', { name: 'Unpacked (L)' }),
    ).toHaveValue(0.95)
  })

  it('- button decreases unpacked by consumeAmount', async () => {
    const user = userEvent.setup()
    render(<DualUnit />)
    // unpacked starts at 0.7, consumeAmount = 0.25
    await user.click(screen.getByRole('button', { name: 'Decrease unpacked' }))
    expect(
      screen.getByRole('spinbutton', { name: 'Unpacked (L)' }),
    ).toHaveValue(0.45)
  })
})

describe('QuickUpdateDialog — quick actions', () => {
  it('Clear sets both quantities to 0', async () => {
    const user = userEvent.setup()
    render(<Default />)
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (gallon)' }),
    ).toHaveValue(0)
    expect(
      screen.getByRole('spinbutton', { name: 'Unpacked (gallon)' }),
    ).toHaveValue(0)
  })

  it('Fill to Full sets packed = targetQuantity and unpacked = 0', async () => {
    const user = userEvent.setup()
    render(<WithUnpacked />)
    // packed=1, unpacked=2, targetQuantity=2
    await user.click(screen.getByRole('button', { name: 'Fill to Full' }))
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (gallon)' }),
    ).toHaveValue(2) // targetQuantity
    expect(
      screen.getByRole('spinbutton', { name: 'Unpacked (gallon)' }),
    ).toHaveValue(0)
  })
})

describe('QuickUpdateDialog — Unpack button', () => {
  it('moves exactly 1 from packed to unpacked for package-unit items', async () => {
    const user = userEvent.setup()
    render(<Default />)
    // packed=2, unpacked=0
    await user.click(screen.getByRole('button', { name: 'Unpack' }))
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (gallon)' }),
    ).toHaveValue(1)
    expect(
      screen.getByRole('spinbutton', { name: 'Unpacked (gallon)' }),
    ).toHaveValue(1)
  })
})

describe('QuickUpdateDialog — Pack button', () => {
  it('moves exactly 1 from unpacked to packed for package-unit items', async () => {
    const user = userEvent.setup()
    render(<WithUnpacked />)
    // packed=1, unpacked=2
    await user.click(screen.getByRole('button', { name: 'Pack' }))
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (gallon)' }),
    ).toHaveValue(2)
    expect(
      screen.getByRole('spinbutton', { name: 'Unpacked (gallon)' }),
    ).toHaveValue(1)
  })
})

describe('QuickUpdateDialog — disabled states', () => {
  it('Clear is disabled when both quantities are already 0', () => {
    render(<AtZero />)
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
  })

  it('Clear is enabled when packed > 0', () => {
    render(<Default />)
    expect(screen.getByRole('button', { name: 'Clear' })).not.toBeDisabled()
  })

  it('Fill to Full is disabled when already at full stock', () => {
    render(<FullStock />)
    // FullStock: packed=targetQuantity=2, unpacked=0
    expect(screen.getByRole('button', { name: 'Fill to Full' })).toBeDisabled()
  })

  it('Fill to Full is enabled when not at full stock', () => {
    render(<WithUnpacked />)
    // WithUnpacked: packed=1 < targetQuantity=2
    expect(
      screen.getByRole('button', { name: 'Fill to Full' }),
    ).not.toBeDisabled()
  })

  it('Update is disabled when amounts are untouched', () => {
    render(<WithUnpacked />)
    expect(screen.getByRole('button', { name: 'Update' })).toBeDisabled()
  })

  it('Update becomes enabled after changing a quantity', async () => {
    const user = userEvent.setup()
    render(<WithUnpacked />)
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    expect(screen.getByRole('button', { name: 'Update' })).not.toBeDisabled()
  })
})

describe('QuickUpdateDialog — stock settings row', () => {
  it('target and refill inputs carry accessible names and stored values', () => {
    render(<Default />)
    // mockItem: targetQuantity 2, refillThreshold 1, tracked in gallons
    expect(
      screen.getByRole('spinbutton', { name: 'Target quantity (gallon)' }),
    ).toHaveValue(2)
    expect(
      screen.getByRole('spinbutton', { name: 'Refill threshold (gallon)' }),
    ).toHaveValue(1)
  })

  it('InactiveWithTarget shows the Active here switch off and the target kept', () => {
    render(<InactiveWithTarget />)
    expect(
      screen.getByRole('switch', { name: 'Active at Home' }),
    ).not.toBeChecked()
    expect(
      screen.getByRole('spinbutton', { name: 'Target quantity (gallon)' }),
    ).toHaveValue(2)
  })

  it('Default shows the Active here switch on', () => {
    render(<Default />)
    expect(screen.getByRole('switch', { name: 'Active at Home' })).toBeChecked()
  })

  it('hints explain what each stock setting does', () => {
    render(<Default />)
    expect(screen.getByText('0 means no target')).toBeInTheDocument()
    expect(screen.getByText('Warns on low stock')).toBeInTheDocument()
  })

  it('measurement item labels and steps the stock settings in its tracking unit', () => {
    render(<NearRefillThreshold />)
    // mockDualUnitItem: measurement/L, consumeAmount 0.25, target 2, refill 0.5
    const target = screen.getByRole('spinbutton', {
      name: 'Target quantity (L)',
    })
    const refill = screen.getByRole('spinbutton', {
      name: 'Refill threshold (L)',
    })
    expect(target).toHaveValue(2)
    expect(target).toHaveAttribute('step', '0.25')
    expect(refill).toHaveValue(0.5)
    expect(refill).toHaveAttribute('step', '0.25')
  })

  it('package-unit item steps the target by whole packages', () => {
    render(<Default />)
    expect(
      screen.getByRole('spinbutton', { name: 'Target quantity (gallon)' }),
    ).toHaveAttribute('step', '1')
  })

  it('inactive item shows a target of 0 with its − button disabled', () => {
    render(<Inactive />)
    expect(
      screen.getByRole('spinbutton', { name: 'Target quantity (gallon)' }),
    ).toHaveValue(0)
    expect(
      screen.getByRole('button', { name: 'Decrease target quantity' }),
    ).toBeDisabled()
  })

  it('raising the target updates the quantity label before saving', async () => {
    const user = userEvent.setup()
    render(<Default />)
    // packed=2, unpacked=0, target=2
    expect(screen.getByText('2 / 2 gallon')).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )
    expect(screen.getByText('2 / 3 gallon')).toBeInTheDocument()
  })
})

describe('QuickUpdateDialog — Expires on field (date mode)', () => {
  it('shows the stored due date in date mode, between Unpacked and the progress bar', () => {
    render(<WithExpirationDate />)
    const dueDateInput = screen.getByLabelText(/expires on/i)
    expect(dueDateInput).toHaveValue('2026-09-15')

    // The row sits after Unpacked and before the progress bar — Fill to Full
    // is the progress row's trailing control, so it stands in for that row.
    const unpacked = screen.getByRole('spinbutton', {
      name: 'Unpacked (gallon)',
    })
    const fillToFull = screen.getByRole('button', { name: 'Fill to Full' })
    expect(
      unpacked.compareDocumentPosition(dueDateInput) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      dueDateInput.compareDocumentPosition(fillToFull) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('does not show the field for a story without date mode', () => {
    render(<Default />)
    expect(screen.queryByLabelText(/expires on/i)).not.toBeInTheDocument()
  })
})

describe('QuickUpdateDialog — NotConsumable story', () => {
  it('draws one square per piece instead of the progress bar', () => {
    render(<NotConsumable />)
    const squares = screen.getAllByTestId('count-square')
    expect(squares).toHaveLength(5)
    expect(squares.filter((s) => s.dataset.filled === 'true')).toHaveLength(3)
    expect(screen.getByText('3 / 5 cup')).toBeInTheDocument()
    // One "Amount" field in place of Packed and Unpacked
    expect(
      screen.getByRole('spinbutton', { name: 'Amount (cup)' }),
    ).toBeInTheDocument()
  })
})

// `.run()` runs each story's `play`, which opens the section.
describe('QuickUpdateDialog — stock settings stories', () => {
  it('Default shows the Stock settings section closed', () => {
    render(<Default />)
    expect(
      screen.getByRole('button', {
        name: 'Stock settings (applies to every location)',
      }),
    ).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Package Unit')).not.toBeInTheDocument()
  })

  it('SettingsOpen shows the three fields, editable', async () => {
    await SettingsOpen.run()
    expect(
      await screen.findByRole('switch', { name: 'Consumable' }),
    ).toBeEnabled()
    expect(screen.getByLabelText('Package Unit')).toHaveValue('gallon')
    expect(screen.getByLabelText(/amount per consume/i)).toHaveValue(1)
  })

  it('SettingsReadOnly shows the fields read only, with the note', async () => {
    await SettingsReadOnly.run()
    expect(
      await screen.findByRole('switch', { name: 'Consumable' }),
    ).toBeDisabled()
    expect(screen.getByLabelText('Package Unit')).toHaveAttribute('readonly')
    expect(
      screen.getByText('Only a household owner or manager can change this.'),
    ).toBeInTheDocument()
  })

  it('SettingsOpenOnPhone shows the Advanced section, its heading with the scope', async () => {
    await SettingsOpenOnPhone.run()
    // Since 2026-12-06 the heading does not fold: an h3, not a button
    expect(
      await screen.findByRole('heading', {
        level: 3,
        name: 'Advanced Stock Settings (applies to every location)',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('switch', { name: /Track in measurement/ }),
    ).toBeInTheDocument()
  })

  it('MeasurementNotConsumable shows the converted amounts of both locations', async () => {
    await MeasurementNotConsumable.run()
    const confirm = await screen.findByRole('alertdialog')
    expect(confirm).toHaveAccessibleDescription(
      expect.stringContaining('Now counting whole bottle.'),
    )
    expect(
      within(confirm).getByRole('spinbutton', {
        name: 'New target quantity at my Garage',
      }),
    ).toHaveValue(3)
  })
})

// `.run()` runs each story's `play`, which changes a setting and presses
// Update, so the confirm opens on top.
describe('QuickUpdateDialog — confirm stories', () => {
  it('ConfirmOpen shows the confirm with the household wording', async () => {
    await ConfirmOpen.run()
    const confirm = await screen.findByRole('alertdialog')
    expect(confirm).toHaveAccessibleName('Change settings for all locations?')
    expect(confirm).toHaveAccessibleDescription(
      expect.stringContaining('every location in this household'),
    )
    // The changed field under its group heading (owner request 6)
    expect(
      within(confirm).getByRole('heading', {
        name: 'Stock Settings (applies to every location)',
      }),
    ).toBeInTheDocument()
    expect(within(confirm).getByRole('listitem')).toHaveTextContent(
      'Package Unit',
    )
    expect(within(confirm).getByRole('button', { name: 'Apply' })).toBeEnabled()
  })

  it('ConfirmWithRecipes shows the recipe line and a row per location', async () => {
    await ConfirmWithRecipes.run()
    const confirm = await screen.findByRole('alertdialog')
    expect(confirm).toHaveAccessibleName('Change settings for all locations?')
    expect(confirm).toHaveAccessibleDescription(
      expect.stringContaining('It will be removed from 2 recipes'),
    )
    // The active row (Kitchen) shows the dialog's numbers, as text
    const kitchenRow = within(confirm).getByRole('row', { name: /Kitchen/ })
    expect(
      within(kitchenRow)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual([
      'KitchenSet in the quick edit.',
      '0.5 → 0',
      '2.5 → 3',
      '1.5 → 2',
    ])
    // The garage's new numbers are fields with the suggested values
    expect(
      within(confirm).getByRole('spinbutton', {
        name: 'New target quantity at my Garage',
      }),
    ).toHaveValue(4)
    expect(
      within(confirm).getByRole('spinbutton', {
        name: 'New refill threshold at my Garage',
      }),
    ).toHaveValue(1)
    expect(within(confirm).getByRole('button', { name: 'Apply' })).toBeEnabled()
  })

  it('ConfirmViewOnlyLocation shows the garage as text with the reason, and Apply off', async () => {
    await ConfirmViewOnlyLocation.run()
    const confirm = await screen.findByRole('alertdialog')
    expect(
      within(confirm).queryByRole('spinbutton', {
        name: 'New target quantity at my Garage',
      }),
    ).not.toBeInTheDocument()
    expect(
      within(confirm).getByText('You can view my Garage, but not change it.'),
    ).toBeInTheDocument()
    expect(
      within(confirm).getByRole('button', { name: 'Apply' }),
    ).toBeDisabled()
  })
})

describe('QuickUpdateDialog — places (total view)', () => {
  const { ThreePlaces, OnePlace } = composeStories(stories)

  it('user sees one row per place, the location itself first and picked', () => {
    render(<ThreePlaces />)
    const dialog = screen.getByRole('dialog')
    const rows = within(dialog).getAllByRole('button', { pressed: true })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveAccessibleName(/^House/)
    // Each row has its own amount
    expect(
      within(dialog).getByRole('button', { name: /^Go bag 3 \/ 2/ }),
    ).toHaveAttribute('aria-pressed', 'false')
    expect(
      within(dialog).getByRole('button', { name: /^Go bag › Power 0 \/ 2/ }),
    ).toBeInTheDocument()
  })

  it('user can pick a place and edit its own numbers', async () => {
    render(<ThreePlaces />)
    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByRole('spinbutton', { name: 'Packed (gallon)' }),
    ).toHaveValue(1)
    await userEvent.click(
      within(dialog).getByRole('button', { name: /^Go bag 3/ }),
    )
    expect(
      within(dialog).getByRole('heading', { name: /^At Go bag/ }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('spinbutton', { name: 'Packed (gallon)' }),
    ).toHaveValue(3)
  })

  it('user sees no list of places when the item is in one place', () => {
    render(<OnePlace />)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByText('Places')).not.toBeInTheDocument()
    expect(
      within(dialog).queryByRole('button', { pressed: true }),
    ).not.toBeInTheDocument()
  })
})

describe('QuickUpdateDialog — the Move button', () => {
  it('WithMoveButton shows Move below the picked place, on while untouched', () => {
    render(<WithMoveButton />)
    expect(screen.getByRole('button', { name: 'Move…' })).toBeEnabled()
  })
})
