// The quick edit dialog's settings UX (owner requests of 2026-12-04; design
// `docs/features/items/2026-12-04-quick-edit-settings-ux-design.md`). One
// file for the five requests: the phone scroll, the Active here switch,
// Consumable for every item, the Advanced Stock Settings section and the
// scope of the settings (since 2026-12-06 in the section headings, not in a
// line of its own).
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  planItemSettingsChange,
  type QuickUpdateSettingsAccess,
  type QuickUpdateSettingsChange,
  type QuickUpdateStockValues,
} from '@/lib/itemSettingsChange'
import { elementAt } from '@/test/narrow'
import {
  EDITABLE_SETTINGS,
  READ_ONLY_SETTINGS,
} from '@/test/quickUpdateSettings'
import { expectDocumentOrder } from '@/test/utils'
import type { PantryItem } from '@/types'
import { QuickUpdateDialog } from '.'

const makeItem = (overrides: Partial<PantryItem> = {}): PantryItem => ({
  id: 'item-1',
  name: 'Flour',
  packageUnit: 'bag',
  targetUnit: 'package',
  tagIds: [],
  targetQuantity: 4,
  refillThreshold: 1,
  packedQuantity: 1,
  unpackedQuantity: 0,
  consumeAmount: 1,
  locationId: 'loc-kitchen',
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
})

// Milk, tracked in ml, 500 ml per bottle. Its numbers are not whole
// bottles, so a dialog that does not convert them shows the wrong numbers.
const makeMilk = (overrides: Partial<PantryItem> = {}): PantryItem =>
  makeItem({
    name: 'Milk',
    packageUnit: 'bottle',
    measurementUnit: 'ml',
    amountPerPackage: 500,
    targetUnit: 'measurement',
    consumeAmount: 100,
    targetQuantity: 1000,
    refillThreshold: 500,
    packedQuantity: 2,
    unpackedQuantity: 250,
    ...overrides,
  })

// Rice, tracked in bags of 1000 g, with a measurement unit ready.
const makeRice = (overrides: Partial<PantryItem> = {}): PantryItem =>
  makeItem({
    name: 'Rice',
    measurementUnit: 'g',
    amountPerPackage: 1000,
    consumeAmount: 0.1,
    targetQuantity: 2,
    refillThreshold: 1,
    ...overrides,
  })

// The real plan builder, with the item stocked here AND in "my Garage": a
// plan that only converted this location would show one row.
const realPlanSettings = (item: PantryItem): QuickUpdateSettingsAccess => ({
  ...EDITABLE_SETTINGS,
  plan: (next) =>
    planItemSettingsChange({
      item,
      next,
      recipes: [],
      stocks: [
        {
          locationId: 'loc-kitchen',
          unpackedQuantity: item.unpackedQuantity,
          targetQuantity: item.targetQuantity,
          refillThreshold: item.refillThreshold,
        },
        {
          locationId: 'loc-garage',
          unpackedQuantity: item.unpackedQuantity,
          targetQuantity: item.targetQuantity * 1.5,
          refillThreshold: item.refillThreshold,
        },
      ],
      locations: [
        { id: 'loc-kitchen', name: 'Kitchen' },
        { id: 'loc-garage', name: 'my Garage' },
      ],
      language: 'en',
    }),
})

const submitSpy = () =>
  vi.fn<
    (
      updates: QuickUpdateStockValues,
      settings?: QuickUpdateSettingsChange,
    ) => Promise<void>
  >(async () => {})

const renderDialog = (
  item: PantryItem,
  onSubmit: ReturnType<typeof submitSpy> = submitSpy(),
  settingsAccess: QuickUpdateSettingsAccess = EDITABLE_SETTINGS,
) =>
  render(
    <QuickUpdateDialog
      item={item}
      isOpen={true}
      onClose={() => {}}
      onSubmit={onSubmit}
      settingsAccess={settingsAccess}
    />,
  )

type User = ReturnType<typeof userEvent.setup>

const updateButton = () => screen.getByRole('button', { name: 'Update' })
const settingsToggle = () =>
  screen.getByRole('button', {
    name: 'Stock settings (applies to every location)',
  })
const openSettings = (user: User) => user.click(settingsToggle())
const consumableSwitch = () =>
  screen.getByRole('switch', { name: 'Consumable' })
const ADVANCED_HEADING = 'Advanced Stock Settings (applies to every location)'
// Since 2026-12-06 the Advanced heading does not fold: it is a plain `h3`
const advancedHeading = () =>
  screen.getByRole('heading', { level: 3, name: ADVANCED_HEADING })
const trackSwitch = () =>
  screen.getByRole('switch', { name: /Track in measurement/ })
const targetInput = (unit: string) =>
  screen.getByRole('spinbutton', { name: `Target quantity (${unit})` })
const refillInput = (unit: string) =>
  screen.getByRole('spinbutton', { name: `Refill threshold (${unit})` })
const confirmDialog = () => screen.getByRole('alertdialog')
const applyConfirm = (user: User) =>
  user.click(within(confirmDialog()).getByRole('button', { name: 'Apply' }))

describe('QuickUpdateDialog — phone scroll (Q1)', () => {
  it('user can scroll the dialog body while Cancel and Update stay outside it', () => {
    // Given the dialog is open
    renderDialog(makeItem())

    // Then the dialog is never taller than the screen, and lays out as a
    // column
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveClass('flex', 'flex-col', 'max-h-[calc(100%-2rem)]')
    // And the body scrolls: the Stock settings toggle is inside it
    const body = settingsToggle().closest('.overflow-y-auto')
    expect(body).not.toBeNull()
    expect(body).toHaveClass('min-h-0')
    // And Update and Cancel are outside the scroll area
    expect(body?.contains(updateButton())).toBe(false)
    expect(body?.contains(screen.getByRole('button', { name: 'Cancel' }))).toBe(
      false,
    )
  })
})

// Q2, changed later on 2026-12-04: the control is a switch, the same as on
// the item Stock tab (`ActiveHereSwitch`), not a checkbox.
describe('QuickUpdateDialog — Active here switch (Q2)', () => {
  const activeBox = () =>
    screen.getByRole('switch', { name: 'Active at this location' })

  it('user sees a switch, with no description, below the refill threshold', () => {
    // Given an active item
    renderDialog(makeItem({ isActive: true }))

    // Then "Active here" is a checked switch with no description
    expect(activeBox()).toBeChecked()
    expect(activeBox()).not.toHaveAccessibleDescription()
    expect(
      screen.queryByRole('checkbox', { name: 'Active at this location' }),
    ).not.toBeInTheDocument()
    // And it comes after the refill threshold, outside the steppers' grid
    expectDocumentOrder([
      ['Target', targetInput('bag')],
      ['Refill', refillInput('bag')],
      ['Active at this location', activeBox()],
    ])
    // (start at the switch's parent, as the control may carry its own
    // layout classes)
    expect(activeBox().parentElement?.closest('.grid')).toBeNull()
  })

  it('user can turn the switch off, and Update saves the item as inactive here', async () => {
    // Given an active item
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(makeItem({ isActive: true }), onSubmit)

    // When the user clicks the label and presses Update
    await user.click(screen.getByText('Active at this location'))
    await user.click(updateButton())

    // Then the save carries isActive false
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ isActive: false }),
    )
  })
})

describe('QuickUpdateDialog — Consumable for every item (Q3, Q4)', () => {
  it('user can turn Consumable off on an item tracked in ml, and sees whole bottles at once', async () => {
    // Given Milk tracked in ml
    const user = userEvent.setup()
    renderDialog(makeMilk())
    await openSettings(user)

    // Then the switch is on and can be used, with no Info tab line
    expect(consumableSwitch()).toBeEnabled()
    expect(screen.queryByText(/Info tab/)).not.toBeInTheDocument()

    // When the user turns Consumable off
    await user.click(consumableSwitch())

    // Then the dialog counts bottles: 1000 ml → 2, 500 ml → 1
    expect(targetInput('bottle')).toHaveValue(2)
    expect(refillInput('bottle')).toHaveValue(1)
  })

  it('user gets the ml numbers back when Consumable is turned on again before Update', async () => {
    // Given Milk with Consumable turned off in the dialog
    const user = userEvent.setup()
    renderDialog(makeMilk())
    await openSettings(user)
    await user.click(consumableSwitch())

    // When the user turns it on again
    await user.click(consumableSwitch())

    // Then the numbers are in ml again, as stored
    expect(targetInput('ml')).toHaveValue(1000)
    expect(refillInput('ml')).toHaveValue(500)
  })

  it('user sees the converted amounts on Update, and Apply hands over packages and the divided consume amount', async () => {
    // Given Milk, stocked here and in my Garage, with the real plan
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    const item = makeMilk()
    renderDialog(item, onSubmit, realPlanSettings(item))
    await openSettings(user)

    // When the user turns Consumable off and presses Update
    await user.click(consumableSwitch())
    await user.click(updateButton())

    // Then nothing is saved yet: the converted amounts show first, with a
    // row for each location
    expect(onSubmit).not.toHaveBeenCalled()
    const confirm = confirmDialog()
    expect(confirm).toHaveAccessibleDescription(
      expect.stringContaining('Now counting whole bottle.'),
    )
    expect(within(confirm).getByText('my Garage')).toBeInTheDocument()

    // When the user applies
    await applyConfirm(user)

    // Then the item goes to packages, not consumable, 100 ml → 0.2 bottle
    const settings = elementAt(onSubmit.mock.calls, 0)[1]
    expect(settings?.updates).toEqual({
      consumable: false,
      targetUnit: 'package',
      consumeAmount: 0.2,
    })
    // And my Garage's row is in whole bottles: 1500 ml → 3
    expect(
      settings?.stockConversions.find((c) => c.locationId === 'loc-garage')
        ?.after.targetQuantity,
    ).toBe(3)
  })
})

describe('QuickUpdateDialog — Advanced Stock Settings (Q6, Q7, Q8)', () => {
  it('user sees the Advanced section as soon as the Stock settings open', async () => {
    // Given the dialog
    const user = userEvent.setup()
    renderDialog(makeRice())

    // When the user opens the Stock settings
    await openSettings(user)

    // Then the Advanced heading and its fields show
    expect(advancedHeading()).toBeInTheDocument()
    expect(trackSwitch()).not.toBeChecked()
    expect(screen.getByLabelText('Amount per Package (g)')).toHaveValue(1000)
    expect(
      screen.getByLabelText('Calculate Expiration based on'),
    ).toBeInTheDocument()
  })

  // Owner request 2026-12-06: "remove the expand/collapse from advanced
  // stock settings. the expand/collapse on stock settings controls both
  // sections at once".
  it('user sees only one fold in the dialog: Stock settings', async () => {
    // Given the dialog on a consumable item
    const user = userEvent.setup()
    renderDialog(makeRice())

    // When the user opens Stock settings (a fold inside it would only
    // exist once it is open; the Advanced fields are there, so it is)
    await openSettings(user)
    expect(trackSwitch()).toBeInTheDocument()

    // Then exactly one button folds a section, and it is Stock settings
    const folds = within(screen.getByRole('dialog'))
      .getAllByRole('button')
      .filter((button) => button.hasAttribute('aria-expanded'))
    expect(folds).toEqual([settingsToggle()])
  })

  it('user sees an Advanced field when Stock settings opens, and none after it closes', async () => {
    // Given the dialog, with Stock settings closed
    const user = userEvent.setup()
    renderDialog(makeRice())
    expect(screen.queryByLabelText(/Track in measurement/)).toBeNull()

    // When the user opens Stock settings
    await openSettings(user)

    // Then an Advanced field shows, with no second press
    expect(trackSwitch()).toBeInTheDocument()
    expect(screen.getByLabelText('Calculate Expiration based on')).toBeVisible()

    // When the user closes Stock settings
    await user.click(settingsToggle())

    // Then the Stock settings fields and the Advanced fields are gone
    expect(settingsToggle()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Package Unit')).toBeNull()
    expect(
      screen.queryByRole('switch', { name: /Track in measurement/ }),
    ).toBeNull()
    expect(screen.queryByLabelText('Calculate Expiration based on')).toBeNull()
    expect(screen.queryByRole('heading', { name: ADVANCED_HEADING })).toBeNull()
  })

  it('user reads Advanced Stock Settings as a heading, not as a button', async () => {
    // Given the dialog with Stock settings open
    const user = userEvent.setup()
    renderDialog(makeRice())
    await openSettings(user)

    // Then Advanced Stock Settings is an h3 heading
    const heading = advancedHeading()
    expect(heading.tagName).toBe('H3')
    // And no button carries its name, and the heading holds no button
    expect(screen.queryByRole('button', { name: ADVANCED_HEADING })).toBeNull()
    expect(within(heading).queryByRole('button')).toBeNull()
    // And it comes after the Stock settings fields and before the
    // Advanced fields
    expectDocumentOrder([
      ['Amount per Consume', screen.getByLabelText(/amount per consume/i)],
      ['Advanced heading', heading],
      ['Track in measurement', trackSwitch()],
    ])
  })

  it('user does not see the Advanced section while Consumable is off', async () => {
    // Given a consumable item with the settings open
    const user = userEvent.setup()
    renderDialog(makeRice())
    await openSettings(user)

    // When the user turns Consumable off
    await user.click(consumableSwitch())

    // Then the Advanced section is gone (the switch is still there, so the
    // section has rendered)
    expect(consumableSwitch()).not.toBeChecked()
    expect(
      screen.queryByRole('heading', { name: ADVANCED_HEADING }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('switch', { name: /Track in measurement/ }),
    ).not.toBeInTheDocument()
  })

  it('user can track an item in grams, sees the numbers convert, and Update shows the converted amounts', async () => {
    // Given Rice in bags of 1000 g, stocked here and in my Garage
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    const item = makeRice()
    renderDialog(item, onSubmit, realPlanSettings(item))
    await openSettings(user)

    // When the user turns Track in measurement on
    await user.click(trackSwitch())

    // Then the dialog's numbers are in grams
    expect(targetInput('g')).toHaveValue(2000)
    expect(refillInput('g')).toHaveValue(1000)

    // When the user presses Update
    await user.click(updateButton())

    // Then the converted amounts show, and nothing is saved yet
    expect(onSubmit).not.toHaveBeenCalled()
    expect(confirmDialog()).toHaveAccessibleDescription(
      expect.stringContaining('Now tracking in g.'),
    )

    // When the user applies
    await applyConfirm(user)

    // Then the unit and the consume amount (0.1 bag → 100 g) are handed
    // over, and my Garage converts too (3 bags → 3000 g)
    const settings = elementAt(onSubmit.mock.calls, 0)[1]
    expect(settings?.updates).toEqual({
      targetUnit: 'measurement',
      consumeAmount: 100,
    })
    expect(
      settings?.stockConversions.find((c) => c.locationId === 'loc-garage')
        ?.after.targetQuantity,
    ).toBe(3000)
  })

  it('user sees Update off while an item tracked in a measurement unit has no unit', async () => {
    // Given an item with no measurement unit
    const user = userEvent.setup()
    // (`makeItem` sets no measurement unit)
    renderDialog(makeItem())
    await openSettings(user)

    // When the user turns Track in measurement on
    await user.click(trackSwitch())

    // Then the two errors show and Update is off
    expect(
      screen.getByText('Measurement unit is required.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Amount per package is required.'),
    ).toBeInTheDocument()
    expect(updateButton()).toBeDisabled()
  })

  it('user can change the warning days, and only they are handed over', async () => {
    // Given an item in days-from-purchase mode
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(
      makeItem({
        expirationMode: 'days from purchase',
        estimatedDueDays: 7,
        expirationThreshold: 2,
      }),
      onSubmit,
    )
    await openSettings(user)
    expect(screen.getByLabelText(/Expires in/)).toHaveValue(7)

    // When the user types 3 days of warning and applies
    await user.clear(screen.getByLabelText(/Warning in/))
    await user.type(screen.getByLabelText(/Warning in/), '3')
    await user.click(updateButton())
    await applyConfirm(user)

    // Then only the threshold is handed over (`Object.keys`: `toEqual`
    // would not see a key whose value is `undefined`, which means "clear")
    const updates = elementAt(onSubmit.mock.calls, 0)[1]?.updates ?? {}
    expect(Object.keys(updates)).toEqual(['expirationThreshold'])
    expect(updates.expirationThreshold).toBe(3)
  })

  it("user sees a member's Advanced fields read only", async () => {
    // Given a household member
    const user = userEvent.setup()
    renderDialog(makeRice(), submitSpy(), READ_ONLY_SETTINGS)
    await openSettings(user)

    // Then the Advanced section shows, but nothing can be changed
    expect(trackSwitch()).toBeDisabled()
    expect(screen.getByLabelText('Amount per Package (g)')).toHaveAttribute(
      'readonly',
    )
    expect(
      screen.getByLabelText('Calculate Expiration based on'),
    ).toBeDisabled()
  })
})

// Owner request 2026-12-06: the scope is in the section headings, the same
// way as in the bulk edit dialog (#516). The line of decision Q11 ("These
// settings apply to every location…") is gone, because it said the same.
describe('QuickUpdateDialog — the headings say the settings apply to every location', () => {
  it.each([
    ['a cloud household', 'household' as const],
    ['local mode', 'device' as const],
  ])('user reads the scope in both section headings in %s, with no separate line', async (_label, scope) => {
    // Given the dialog in this mode
    const user = userEvent.setup()
    renderDialog(makeRice(), submitSpy(), { ...EDITABLE_SETTINGS, scope })

    // When the user opens the Stock settings
    await openSettings(user)

    // Then both headings carry the scope (each finder names the full text)
    expect(settingsToggle()).toHaveAttribute('aria-expanded', 'true')
    expect(advancedHeading()).toBeInTheDocument()
    // And the section region is named by its heading and has no description
    const region = screen.getByRole('region', {
      name: 'Stock settings (applies to every location)',
    })
    expect(region).not.toHaveAttribute('aria-describedby')
    // And no separate scope line shows (the first field is there, so the
    // section has rendered)
    expect(consumableSwitch()).toBeInTheDocument()
    expect(
      screen.queryByText(/These settings apply to every location/),
    ).not.toBeInTheDocument()
  })
})

// Owner request 2026-12-06 ("show scope in all headings"): the stock numbers
// had no heading. They are kept per location, so their heading names the
// location the dialog edits (`settingsAccess.locationName`).
describe('QuickUpdateDialog — the stock numbers say they apply to this location only', () => {
  it('user reads "At {location} (only this location)" above the stock numbers', () => {
    // Given the dialog for an item at Cabin
    renderDialog(makeItem(), submitSpy(), {
      ...EDITABLE_SETTINGS,
      locationName: 'Cabin',
    })

    // Then a heading names Cabin and the scope
    const heading = screen.getByRole('heading', {
      level: 3,
      name: 'At Cabin (only this location)',
    })
    // And it comes before the stock numbers and before the Stock settings
    // heading
    expectDocumentOrder([
      ['At Cabin', heading],
      ['Target', targetInput('bag')],
      ['Stock settings', settingsToggle()],
    ])
  })
})

// Owner request 2026-12-06: every item form section heading looks the same,
// folding or not: left-aligned, `text-sm font-medium`, and a line above it
// when content comes before it. A folding one also has its chevron.
describe('QuickUpdateDialog — the section headings look alike', () => {
  it('user sees the location heading with no line, and a line above the folding heading and the Advanced heading', async () => {
    // Given the dialog, with the Stock settings opened (Advanced shows too)
    const user = userEvent.setup()
    renderDialog(makeItem())
    await openSettings(user)

    // Then the first heading is left-aligned with no line above it
    const atHere = screen.getByRole('heading', {
      level: 3,
      name: 'At Home (only this location)',
    })
    expect(atHere).toHaveClass('text-left', 'text-sm', 'font-medium')
    expect(atHere).not.toHaveClass('border-t')
    // And the plain Advanced heading has the same look, a line above it,
    // and its own space above the line (it is in a block, so the margin
    // collapses with the gap above)
    expect(advancedHeading()).toHaveClass(
      'text-left',
      'text-sm',
      'font-medium',
      'border-t',
      'border-dashed',
      'border-accessory-default',
      'pt-1',
      'mt-6',
    )
    // And the folding heading has the same look, plus a line above it
    const toggle = settingsToggle()
    expect(toggle).toHaveClass(
      'text-left',
      'text-sm',
      'font-medium',
      'border-t',
      'border-dashed',
      'border-accessory-default',
      // The small gap between the line and the text, the same as a
      // plain heading
      'pt-1',
    )
    expect(toggle).not.toHaveClass('pt-3')
    // The trigger is a flex item, so its margin would add to the gap
    // above: the space goes on the Accordion root instead
    expect(toggle).not.toHaveClass('mt-6')
    expect(toggle.closest('[data-orientation]:not([data-state])')).toHaveClass(
      'mt-6',
    )
  })

  it('user sees a line above each group heading in the confirm', async () => {
    // Given the confirm, after a package unit change
    const user = userEvent.setup()
    renderDialog(makeItem())
    await openSettings(user)
    await user.clear(screen.getByLabelText('Package Unit'))
    await user.type(screen.getByLabelText('Package Unit'), 'box')
    await user.click(updateButton())

    // Then the group heading follows the confirm sentence, with a line
    expect(
      within(confirmDialog()).getByRole('heading', {
        level: 3,
        name: 'Stock Settings (applies to every location)',
      }),
    ).toHaveClass('text-left', 'border-t')
  })
})

// Owner request 6 (2026-12-04): "instead of listing every field plainly,
// write the content in field group with list like 'stock settings (...
// unordered list of fields)' 'advanced stock settings (... ul of fields)'".
// Design decision Q14.
describe('QuickUpdateDialog — the confirm groups the changed fields (Q14)', () => {
  // The group heading of section `name` in the confirm. Since 2026-12-06
  // it says the scope, like the section headings
  const groupHeading = (name: string) =>
    within(confirmDialog()).getByRole('heading', {
      name: `${name} (applies to every location)`,
      level: 3,
    })
  // The listed fields of one group: the list right after its heading
  const groupFields = (name: string) => {
    const list = groupHeading(name).nextElementSibling
    if (!(list instanceof HTMLElement)) throw new Error(`no list after ${name}`)
    expect(list).toHaveRole('list')
    return within(list)
      .getAllByRole('listitem')
      .map((li) => li.textContent)
  }

  it('user sees a changed package unit under Stock Settings, and no Advanced group', async () => {
    // Given the dialog
    const user = userEvent.setup()
    renderDialog(makeItem())
    await openSettings(user)

    // When the user changes only the package unit and presses Update
    await user.clear(screen.getByLabelText('Package Unit'))
    await user.type(screen.getByLabelText('Package Unit'), 'box')
    await user.click(updateButton())

    // Then the confirm has a Stock Settings heading with a list of one field
    expect(groupFields('Stock Settings')).toEqual(['Package Unit'])
    // And no Advanced Stock Settings group, because nothing changed there
    expect(
      within(confirmDialog()).queryByRole('heading', {
        name: /^Advanced Stock Settings/,
      }),
    ).not.toBeInTheDocument()
  })

  it('user sees each changed field in its own group when both groups changed', async () => {
    // Given Rice in bags of 1000 g, with a warning threshold of 2 days
    const user = userEvent.setup()
    const item = makeRice({
      expirationMode: 'date',
      expirationThreshold: 2,
    })
    renderDialog(item, submitSpy(), realPlanSettings(item))
    await openSettings(user)

    // When the user tracks it in grams (the consume amount converts too)
    // and types 3 days of warning, then presses Update
    await user.click(trackSwitch())
    await user.clear(screen.getByLabelText(/Warning in/))
    await user.type(screen.getByLabelText(/Warning in/), '3')
    await user.click(updateButton())

    // Then each group lists only its own changed fields, in form order
    expect(groupFields('Stock Settings')).toEqual(['Amount per Consume'])
    expect(groupFields('Advanced Stock Settings')).toEqual([
      'Track in measurement',
      'Warning in',
    ])
    // And the groups follow the confirm sentence, Stock Settings first
    expectDocumentOrder([
      [
        'sentence',
        within(confirmDialog()).getByText(
          'Stock settings are shared by every location. The change applies to all of them.',
        ),
      ],
      ['Stock Settings', groupHeading('Stock Settings')],
      ['Advanced Stock Settings', groupHeading('Advanced Stock Settings')],
    ])
  })
})

// Review finding 1 of 2026-12-04: the active location must follow the FINAL
// unit and package size, the same rule as every other location
// (`planItemSettingsChange`). Until the fix the dialog converted its numbers
// only when the switch moved, so a package size typed or changed after the
// switch was missed for the active location only.
describe('QuickUpdateDialog — the numbers follow the final package size', () => {
  const measurementUnitInput = () =>
    screen.getByLabelText('Measurement Unit', { exact: true })
  const amountInput = () => screen.getByLabelText(/^Amount per Package/)
  const activeAndGarage = (onSubmit: ReturnType<typeof submitSpy>) => {
    const settings = elementAt(onSubmit.mock.calls, 0)[1]
    const rowAfter = (id: string) =>
      settings?.stockConversions.find((c) => c.locationId === id)?.after
    return {
      stock: elementAt(onSubmit.mock.calls, 0)[0],
      settings,
      kitchen: rowAfter('loc-kitchen'),
      garage: rowAfter('loc-garage'),
    }
  }

  it('user turns Track in measurement on, then types the unit and the package size, and the active location is saved in grams too', async () => {
    // Given Flour in bags, with no measurement unit and no package size:
    // target 4 here (Kitchen) and 6 in my Garage
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    const item = makeItem()
    renderDialog(item, onSubmit, realPlanSettings(item))
    await openSettings(user)

    // When the user turns Track in measurement on (nothing converts yet),
    // then types g and 1000
    await user.click(trackSwitch())
    expect(targetInput('bag')).toHaveValue(4)
    await user.type(measurementUnitInput(), 'g')
    await user.keyboard('{Escape}')
    await user.type(amountInput(), '1000')

    // Then the dialog already shows the target in grams
    expect(targetInput('g')).toHaveValue(4000)
    expect(refillInput('g')).toHaveValue(1000)

    // When the user presses Update and Apply
    await user.click(updateButton())
    await applyConfirm(user)

    // Then Kitchen and my Garage are both saved in grams
    const { stock, kitchen, garage } = activeAndGarage(onSubmit)
    expect(kitchen?.targetQuantity).toBe(4000)
    expect(garage?.targetQuantity).toBe(6000)
    expect(stock.targetQuantity).toBe(4000)
    expect(stock.refillThreshold).toBe(1000)
  })

  it('user sees the numbers convert when the measurement unit is typed last', async () => {
    // Given Flour in bags, with no measurement unit and no package size
    const user = userEvent.setup()
    const item = makeItem()
    renderDialog(item, submitSpy(), realPlanSettings(item))
    await openSettings(user)

    // When the user turns the switch on, types 1000 (nothing converts: no
    // unit yet), then types g
    await user.click(trackSwitch())
    await user.type(amountInput(), '1000')
    expect(targetInput('bag')).toHaveValue(4)
    await user.type(measurementUnitInput(), 'g')

    // Then the target is in grams
    expect(targetInput('g')).toHaveValue(4000)
  })

  it('user turns Track in measurement on, then changes the package size, and the active location follows the new size', async () => {
    // Given Rice, 1000 g per bag, target 2 here and 3 in my Garage
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    const item = makeRice()
    renderDialog(item, onSubmit, realPlanSettings(item))
    await openSettings(user)

    // When the user turns the switch on (2 → 2000 g), then changes the
    // package size to 500
    await user.click(trackSwitch())
    expect(targetInput('g')).toHaveValue(2000)
    await user.clear(amountInput())
    await user.type(amountInput(), '500')

    // Then the dialog shows 2 bags of 500 g
    expect(targetInput('g')).toHaveValue(1000)

    // When the user presses Update and Apply
    await user.click(updateButton())
    await applyConfirm(user)

    // Then Kitchen is 1000 g and my Garage 1500 g, and the consume amount
    // (0.1 bag) is 50 g
    const { stock, settings, kitchen, garage } = activeAndGarage(onSubmit)
    expect(kitchen?.targetQuantity).toBe(1000)
    expect(garage?.targetQuantity).toBe(1500)
    expect(stock.targetQuantity).toBe(1000)
    expect(settings?.updates.consumeAmount).toBe(50)
  })

  it('user keeps a number typed by hand after the switch when the package size changes', async () => {
    // Given Rice, 1000 g per bag, target 2 and refill 1
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    const item = makeRice()
    renderDialog(item, onSubmit, realPlanSettings(item))
    await openSettings(user)

    // When the user turns the switch on, types a target of 2500 g by hand,
    // then changes the package size to 500
    await user.click(trackSwitch())
    await user.clear(targetInput('g'))
    await user.type(targetInput('g'), '2500')
    await user.clear(amountInput())
    await user.type(amountInput(), '500')

    // Then the typed target stays, and the refill (not typed) follows
    expect(targetInput('g')).toHaveValue(2500)
    expect(refillInput('g')).toHaveValue(500)

    // And Apply saves the typed target for the active location
    await user.click(updateButton())
    await applyConfirm(user)
    const { stock, kitchen } = activeAndGarage(onSubmit)
    expect(kitchen?.targetQuantity).toBe(2500)
    expect(kitchen?.refillThreshold).toBe(500)
    expect(stock.targetQuantity).toBe(2500)
  })
})

// Review finding 2 of 2026-12-04: moving the switch away and back must give
// the stored numbers back exactly, not the inverse scale rounded to 3 places
// (100 ml → 33.333 → 99.999).
describe('QuickUpdateDialog — the switch back gives the stored numbers', () => {
  it('user turns Track in measurement off and on again, and sees the stored numbers with Update off', async () => {
    // Given Milk tracked in ml, 3 ml per bottle: 100 ml is 33.33… bottles
    const user = userEvent.setup()
    renderDialog(
      makeMilk({
        amountPerPackage: 3,
        targetQuantity: 100,
        refillThreshold: 50,
        unpackedQuantity: 10,
        consumeAmount: 1,
      }),
    )
    await openSettings(user)

    // When the user turns the switch off, then on again
    await user.click(trackSwitch())
    // (12 significant figures, the plan's rule for every location)
    expect(targetInput('bottle')).toHaveValue(33.3333333333)
    await user.click(trackSwitch())

    // Then the stored numbers are back, and nothing counts as a change
    expect(targetInput('ml')).toHaveValue(100)
    expect(refillInput('ml')).toHaveValue(50)
    expect(
      screen.getByRole('spinbutton', { name: 'Unpacked (ml)' }),
    ).toHaveValue(10)
    expect(
      screen.getByRole('spinbutton', { name: /amount per consume/i }),
    ).toHaveValue(1)
    expect(updateButton()).toBeDisabled()
  })
})
