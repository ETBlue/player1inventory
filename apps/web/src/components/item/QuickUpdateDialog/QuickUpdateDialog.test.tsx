import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  planItemSettingsChange,
  type QuickUpdateSettingsAccess,
  type QuickUpdateSettingsChange,
} from '@/lib/itemSettingsChange'
import { elementAt } from '@/test/narrow'
import {
  EDITABLE_SETTINGS,
  LOADING_SETTINGS,
  READ_ONLY_SETTINGS,
} from '@/test/quickUpdateSettings'
import { expectDocumentOrder, sizeClasses } from '@/test/utils'
import type { PantryItem } from '@/types'
import { QuickUpdateDialog } from '.'

// Fixtures: a package-unit item whose only varying field is consumeAmount.
// `consumeAmount: 0` is a real stored value, not a hypothetical — items can
// carry it, and it is exactly the value that used to kill this dialog's
// steppers.
const makeItem = (overrides: Partial<PantryItem> = {}): PantryItem => ({
  id: 'item-1',
  name: 'Yogurt (plain)',
  packageUnit: 'gallon',
  targetUnit: 'package',
  tagIds: [],
  targetQuantity: 4,
  refillThreshold: 1,
  packedQuantity: 1,
  unpackedQuantity: 1,
  consumeAmount: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
})

// Measurement-unit counterpart: the tracking unit is `L`, so the target and
// refill steppers move by the fractional consumeAmount rather than by whole
// packages.
const makeMeasurementItem = (overrides: Partial<PantryItem> = {}): PantryItem =>
  makeItem({
    targetUnit: 'measurement',
    measurementUnit: 'L',
    amountPerPackage: 1,
    consumeAmount: 0.25,
    targetQuantity: 2,
    refillThreshold: 0.5,
    packedQuantity: 1,
    unpackedQuantity: 0.5,
    ...overrides,
  })

interface QuickUpdatePayload {
  packedQuantity: number
  unpackedQuantity: number
  targetQuantity: number
  refillThreshold: number
  isActive: boolean
  dueDate?: Date | undefined
}

// The spy the tests hand `renderDialog`, typed with the prop signature
// (`QuickUpdateDialogProps.onSubmit`, QuickUpdateDialog.tsx:40) instead of a
// bare `vi.fn(async () => {})`. An implementation with no parameters gives
// `mock.calls` the element type `[]`, so `calls[0][0]` was `TS2493` and the
// four reads below each carried an `as QuickUpdatePayload` cast of a value the
// compiler believed was `undefined`. With the real signature the payload type
// comes out of the call itself and the casts are gone.
const submitSpy = () =>
  vi.fn<(updates: QuickUpdatePayload) => Promise<void>>(async () => {})

const renderDialog = (
  item: PantryItem,
  onSubmit: (
    updates: QuickUpdatePayload,
    settings?: QuickUpdateSettingsChange,
  ) => Promise<void> = async () => {},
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

const unpackedInput = () =>
  screen.getByRole('spinbutton', { name: 'Unpacked (gallon)' })

const packedInput = () =>
  screen.getByRole('spinbutton', { name: 'Packed (gallon)' })

const targetInput = (unit = 'gallon') =>
  screen.getByRole('spinbutton', { name: `Target quantity (${unit})` })

const refillInput = (unit = 'gallon') =>
  screen.getByRole('spinbutton', { name: `Refill threshold (${unit})` })

// The progress bar's stock status is only ever expressed as a fill colour, so
// the class is the only observable. The dialog renders through a Radix portal,
// so the lookup has to start at document.body, not at render()'s node.
const STATUS_CLASSES = {
  ok: 'bg-status-ok-background-muted',
  warning: 'bg-status-warning-background-muted',
  error: 'bg-status-error-background-muted',
  inactive: 'bg-status-inactive-background-muted',
} as const

const progressStatus = (): string | null => {
  for (const [status, className] of Object.entries(STATUS_CLASSES)) {
    if (document.body.querySelector(`.${className}`)) return status
  }
  return null
}

describe('QuickUpdateDialog — stepper fallback for consumeAmount 0', () => {
  it('user can increase the unpacked quantity on an item with consumeAmount 0', async () => {
    // Given an item stored with consumeAmount 0 and 1 unpacked
    const user = userEvent.setup()
    renderDialog(makeItem())

    // When the user clicks +
    await user.click(screen.getByRole('button', { name: 'Increase unpacked' }))

    // Then the quantity rises by the fallback step of 1
    expect(unpackedInput()).toHaveValue(2)
  })

  it('user can decrease the unpacked quantity on an item with consumeAmount 0', async () => {
    // Given an item stored with consumeAmount 0 and 1 unpacked
    const user = userEvent.setup()
    renderDialog(makeItem({ unpackedQuantity: 1 }))

    // When the user clicks −
    await user.click(screen.getByRole('button', { name: 'Decrease unpacked' }))

    // Then the quantity falls by the fallback step of 1, and stops at 0
    expect(unpackedInput()).toHaveValue(0)
    expect(
      screen.getByRole('button', { name: 'Decrease unpacked' }),
    ).toBeDisabled()
  })

  it('user sees a valid step on the unpacked input of an item with consumeAmount 0', () => {
    // Given an item stored with consumeAmount 0
    renderDialog(makeItem())

    // When the dialog renders
    // Then the number input carries a usable step, never the invalid step="0"
    expect(unpackedInput()).toHaveAttribute('step', '1')
    expect(unpackedInput()).not.toHaveAttribute('step', '0')
  })

  it('user still steps by the configured amount when consumeAmount is set', async () => {
    // Given an item with a configured consumeAmount of 2 — the control that
    // proves the fallback did not flatten every item to a step of 1
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 2, unpackedQuantity: 4 }))
    expect(unpackedInput()).toHaveAttribute('step', '2')

    // When the user clicks + and then −
    await user.click(screen.getByRole('button', { name: 'Increase unpacked' }))

    // Then each click moves the quantity by 2
    expect(unpackedInput()).toHaveValue(6)
    await user.click(screen.getByRole('button', { name: 'Decrease unpacked' }))
    expect(unpackedInput()).toHaveValue(4)
  })
})

describe('QuickUpdateDialog — stock settings row', () => {
  it('user sees the stored target and refill threshold in the new inputs', () => {
    // Given an item with targetQuantity 4 and refillThreshold 1
    renderDialog(makeItem())

    // When the dialog opens
    // Then both stock settings are shown, labelled with the tracking unit
    expect(targetInput()).toHaveValue(4)
    expect(refillInput()).toHaveValue(1)
    expect(screen.getByText('0 means no target')).toBeInTheDocument()
    expect(screen.getByText('Warns on low stock')).toBeInTheDocument()
  })

  it('user sees the measurement unit on the stock settings labels', () => {
    // Given a measurement-unit item tracked in L
    renderDialog(makeMeasurementItem())

    // When the dialog opens
    // Then the target and refill inputs are labelled in L, not in packages
    expect(targetInput('L')).toHaveValue(2)
    expect(refillInput('L')).toHaveValue(0.5)
  })

  it('user can submit new target and refill values alongside the quantities', async () => {
    // Given an item with targetQuantity 4 and refillThreshold 1
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(makeItem(), onSubmit)

    // When the user types new stock settings and presses Update
    await user.clear(targetInput())
    await user.type(targetInput(), '6')
    await user.clear(refillInput())
    await user.type(refillInput(), '2')
    await user.click(screen.getByRole('button', { name: 'Update' }))

    // Then all four values travel in one submit, with the switch as it was
    expect(onSubmit).toHaveBeenCalledWith({
      packedQuantity: 1,
      unpackedQuantity: 1,
      targetQuantity: 6,
      refillThreshold: 2,
      isActive: true,
    })
  })
})

describe('QuickUpdateDialog — stock settings stepping', () => {
  it('user steps the target by whole packages on a package-unit item', async () => {
    // Given a package-unit item whose consumeAmount is 2 — the discriminating
    // fixture: a target that stepped by consumeAmount would move by 2
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 2 }))
    expect(targetInput()).toHaveAttribute('step', '1')

    // When the user clicks + then −
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )

    // Then the target moves by exactly one package
    expect(targetInput()).toHaveValue(5)
    await user.click(
      screen.getByRole('button', { name: 'Decrease target quantity' }),
    )
    expect(targetInput()).toHaveValue(4)
  })

  it('user steps the target by the consume amount on a measurement item', async () => {
    // Given a measurement item with consumeAmount 0.25 and target 2
    const user = userEvent.setup()
    renderDialog(makeMeasurementItem())
    expect(targetInput('L')).toHaveAttribute('step', '0.25')

    // When the user clicks +
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )

    // Then the target moves by the fractional consume amount
    expect(targetInput('L')).toHaveValue(2.25)
  })

  it('user steps the refill threshold by the consume amount in both unit modes', async () => {
    // Given a package-unit item with consumeAmount 2 and refillThreshold 1
    const user = userEvent.setup()
    const { unmount } = renderDialog(makeItem({ consumeAmount: 2 }))
    expect(refillInput()).toHaveAttribute('step', '2')

    // When the user clicks +
    await user.click(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    )

    // Then the refill threshold moves by the consume amount, not by 1
    expect(refillInput()).toHaveValue(3)
    unmount()

    // And the same holds for a measurement item
    renderDialog(makeMeasurementItem())
    expect(refillInput('L')).toHaveAttribute('step', '0.25')
    await user.click(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    )
    expect(refillInput('L')).toHaveValue(0.75)
  })

  it('user cannot push the target or refill threshold below zero', async () => {
    // Given an item already at target 1 / refill 1 with a step of 1
    const user = userEvent.setup()
    renderDialog(makeItem({ targetQuantity: 1, refillThreshold: 1 }))

    // When the user clicks − on both
    await user.click(
      screen.getByRole('button', { name: 'Decrease target quantity' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'Decrease refill threshold' }),
    )

    // Then both stop at 0 and their − buttons are disabled
    expect(targetInput()).toHaveValue(0)
    expect(refillInput()).toHaveValue(0)
    expect(
      screen.getByRole('button', { name: 'Decrease target quantity' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Decrease refill threshold' }),
    ).toBeDisabled()
  })

  it('user clamps at zero when a step would overshoot below it', async () => {
    // Given a measurement item whose target and refill sit below one step
    const user = userEvent.setup()
    renderDialog(
      makeMeasurementItem({ targetQuantity: 0.1, refillThreshold: 0.1 }),
    )

    // When the user clicks − on both — one 0.25 step would land at −0.15
    await user.click(
      screen.getByRole('button', { name: 'Decrease target quantity' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'Decrease refill threshold' }),
    )

    // Then both clamp at 0 rather than going negative
    expect(targetInput('L')).toHaveValue(0)
    expect(refillInput('L')).toHaveValue(0)
  })
})

describe('QuickUpdateDialog — live preview of stock settings', () => {
  it('user sees the progress status turn low as soon as the refill threshold is raised', async () => {
    // Given 2 packs in stock against a refill threshold of 1 — healthy
    const user = userEvent.setup()
    renderDialog(
      makeItem({ packedQuantity: 2, unpackedQuantity: 0, refillThreshold: 1 }),
    )
    expect(progressStatus()).toBe('ok')

    // When the user raises the refill threshold to meet the current total
    await user.click(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    )

    // Then the preview warns before anything is saved
    expect(refillInput()).toHaveValue(2)
    expect(progressStatus()).toBe('warning')
  })

  it('user sees an active item keep its colour when the target reaches 0', async () => {
    // Given an active item with a target of 1 and 1 pack in stock. Before
    // the "Active here" switch, target 0 meant inactive; now only the switch
    // does (owner answer Q4: an active item with no target reads `1 / 0`).
    const user = userEvent.setup()
    renderDialog(
      makeItem({
        targetQuantity: 1,
        refillThreshold: 0,
        packedQuantity: 1,
        unpackedQuantity: 0,
        isActive: true,
      }),
    )
    expect(progressStatus()).toBe('ok')

    // When the user drops the target to 0
    await user.click(
      screen.getByRole('button', { name: 'Decrease target quantity' }),
    )

    // Then the preview is still not grey, and the switch is still on
    expect(targetInput()).toHaveValue(0)
    expect(progressStatus()).toBe('ok')
    expect(screen.getByRole('switch', { name: 'Active at Home' })).toBeChecked()
  })

  it('user sees the progress bar re-scale to the edited target', async () => {
    // Given a package-unit item with a stored target of 4 — a 4-segment bar
    const user = userEvent.setup()
    renderDialog(makeItem({ packedQuantity: 1, unpackedQuantity: 0 }))
    expect(document.body.querySelectorAll('[data-segment]')).toHaveLength(4)

    // When the user raises the target
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )

    // Then the bar gains a segment before anything is saved
    expect(document.body.querySelectorAll('[data-segment]')).toHaveLength(5)
  })

  it('user sees the edited target in the quantity label before saving', async () => {
    // Given an item with a stored target of 4
    const user = userEvent.setup()
    renderDialog(makeItem({ packedQuantity: 1, unpackedQuantity: 0 }))
    expect(screen.getByText('1 / 4 gallon')).toBeInTheDocument()

    // When the user raises the target
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )

    // Then the label tracks the edited target, not the stored one
    expect(screen.getByText('1 / 5 gallon')).toBeInTheDocument()
  })

  it('user fills to the edited target, not the stored one', async () => {
    // Given an item stored with a target of 4 and 1 pack in stock
    const user = userEvent.setup()
    renderDialog(makeItem({ packedQuantity: 1, unpackedQuantity: 0 }))

    // When the user raises the target to 6 and clicks Fill to Full
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )
    expect(targetInput()).toHaveValue(6)
    await user.click(screen.getByRole('button', { name: 'Fill to Full' }))

    // Then the packed quantity fills to the edited target
    expect(packedInput()).toHaveValue(6)
  })

  it('user sees the refill tick move as soon as the refill threshold is edited', async () => {
    // Given a stored threshold of 2 against 1 packed, 0 unpacked and a
    // target of 6 — every number on screen differs from the threshold
    const user = userEvent.setup()
    renderDialog(
      makeItem({
        targetQuantity: 6,
        refillThreshold: 2,
        packedQuantity: 1,
        unpackedQuantity: 0,
      }),
    )
    expect(screen.getByTestId('refill-marker')).toHaveAttribute(
      'data-threshold',
      '2',
    )

    // When the user raises the refill threshold by one step
    await user.click(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    )

    // Then the tick follows the unsaved value, not the stored one
    expect(refillInput()).toHaveValue(3)
    expect(screen.getByTestId('refill-marker')).toHaveAttribute(
      'data-threshold',
      '3',
    )
    expect(screen.getByText('Refill when below 3')).toBeInTheDocument()
  })
})

describe('QuickUpdateDialog — reopening the dialog', () => {
  it('user sees the stored stock settings again after reopening', async () => {
    // Given a dialog whose target has been edited but not saved
    const user = userEvent.setup()
    const item = makeItem()
    const { rerender } = render(
      <QuickUpdateDialog
        item={item}
        isOpen={true}
        onClose={() => {}}
        onSubmit={async () => {}}
        settingsAccess={EDITABLE_SETTINGS}
      />,
    )
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    )
    expect(targetInput()).toHaveValue(5)
    expect(refillInput()).toHaveValue(2)

    // When the dialog is closed and reopened
    rerender(
      <QuickUpdateDialog
        item={item}
        isOpen={false}
        onClose={() => {}}
        onSubmit={async () => {}}
        settingsAccess={EDITABLE_SETTINGS}
      />,
    )
    rerender(
      <QuickUpdateDialog
        item={item}
        isOpen={true}
        onClose={() => {}}
        onSubmit={async () => {}}
        settingsAccess={EDITABLE_SETTINGS}
      />,
    )

    // Then the abandoned edits are gone and the stored values are back
    expect(targetInput()).toHaveValue(4)
    expect(refillInput()).toHaveValue(1)
  })
})

describe('QuickUpdateDialog — Update button covers all four values', () => {
  it('user sees Update disabled while nothing has changed', () => {
    // Given a freshly opened dialog
    renderDialog(makeItem())

    // Then Update is disabled
    expect(screen.getByRole('button', { name: 'Update' })).toBeDisabled()
  })

  it('user can save after changing only the target', async () => {
    // Given a freshly opened dialog
    const user = userEvent.setup()
    renderDialog(makeItem())

    // When only the target changes
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )

    // Then Update becomes available
    expect(screen.getByRole('button', { name: 'Update' })).not.toBeDisabled()
  })

  it('user can save after changing only the refill threshold', async () => {
    // Given a freshly opened dialog
    const user = userEvent.setup()
    renderDialog(makeItem())

    // When only the refill threshold changes
    await user.click(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    )

    // Then Update becomes available
    expect(screen.getByRole('button', { name: 'Update' })).not.toBeDisabled()
  })
})

describe('QuickUpdateDialog — Enter submits', () => {
  it('user can press Enter in a number field to update', async () => {
    // Given a dialog with a changed target
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(makeItem(), onSubmit)
    await user.clear(targetInput())
    await user.type(targetInput(), '6')

    // When they press Enter in the field
    await user.keyboard('{Enter}')

    // Then the dialog saves, the same as Update
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(elementAt(onSubmit.mock.calls, 0)[0].targetQuantity).toBe(6)
  })

  it('user who presses Enter while nothing changed saves nothing', async () => {
    // Given a freshly opened dialog: Update is off
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(makeItem(), onSubmit)
    expect(screen.getByRole('button', { name: 'Update' })).toBeDisabled()

    // When they press Enter in a field
    await user.click(targetInput())
    await user.keyboard('{Enter}')

    // Then nothing is sent
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('an Enter while an IME composes does not update', async () => {
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(makeItem(), onSubmit)
    await user.clear(targetInput())
    await user.type(targetInput(), '6')

    fireEvent.keyDown(targetInput(), { key: 'Enter', isComposing: true })
    fireEvent.keyDown(targetInput(), { key: 'Enter', keyCode: 229 })

    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('QuickUpdateDialog — title', () => {
  it('user sees the item name title-cased and the rest of the title not', () => {
    // Given the dialog is open for an item
    renderDialog(makeItem())

    // When the title renders — the leading word is translated, the name is not
    const title = screen.getByRole('heading', { name: 'Update Yogurt (plain)' })

    // Then `capitalize` wraps ONLY the name (repo Name Display Convention);
    // interpolating the name into one translated string and moving the class
    // onto the whole title would title-case the translated word too.
    expect(title.className).not.toContain('capitalize')
    expect(title.querySelector('.capitalize')).toHaveTextContent(
      'Yogurt (plain)',
    )
  })
})

describe('QuickUpdateDialog — stock settings layout', () => {
  it('user reads Packed, Unpacked and Expires on above the progress bar, with Target and Refill below it', () => {
    // Given the dialog is open for a date-mode item, so all six rows render
    renderDialog(
      makeItem({ expirationMode: 'date', dueDate: new Date('2026-09-01') }),
    )

    // When the four stepper inputs, the due date input, and the progress-bar
    // row are located. Fill to Full is the trailing control of the
    // progress-bar row, so it stands in for the row itself.
    const fillToFull = screen.getByRole('button', { name: 'Fill to Full' })

    // Then each element precedes the next in document order — the two
    // quantities the user edits most often lead, Expires on follows them,
    // and Target/Refill sit below the progress bar they configure.
    expectDocumentOrder([
      ['Packed', packedInput()],
      ['Unpacked', unpackedInput()],
      ['Expires on', screen.getByLabelText(/expires on/i)],
      ['progress bar (Fill to Full)', fillToFull],
      ['Target', targetInput()],
      ['Refill below', refillInput()],
    ])
  })

  it('user reads the same order with the Expires on row absent', () => {
    // Given an item NOT in date mode — the row is not rendered, so the
    // remaining five rows must still hold their order. This is the case the
    // date-mode fixture above cannot cover.
    renderDialog(makeItem())
    expect(screen.queryByLabelText(/expires on/i)).not.toBeInTheDocument()

    // When the five rendered rows are located
    const fillToFull = screen.getByRole('button', { name: 'Fill to Full' })

    // Then Packed and Unpacked still lead, and Target/Refill still follow
    // the progress bar
    expectDocumentOrder([
      ['Packed', packedInput()],
      ['Unpacked', unpackedInput()],
      ['progress bar (Fill to Full)', fillToFull],
      ['Target', targetInput()],
      ['Refill below', refillInput()],
    ])
  })

  it('user sees the progress bar share the steppers grid as a full-width row', () => {
    // Given the dialog is open
    renderDialog(makeItem())

    // When the grid ancestor of the progress row is resolved. Fill to Full
    // sits inside StockProgressRow's own `grid`, so walk up one more level
    // to reach the dialog body grid the steppers live in.
    const bodyGrid = packedInput().closest('.grid')
    const fillToFull = screen.getByRole('button', { name: 'Fill to Full' })
    const progressRow = fillToFull.closest('.grid')
    const spanningCell = progressRow?.parentElement

    // Then the progress row is wrapped in a cell of that same grid, and the
    // cell spans all three columns — a cell in only column 1 would squeeze
    // the bar into the label column's width
    expect(progressRow).not.toBe(bodyGrid)
    expect(spanningCell?.parentElement).toBe(bodyGrid)
    expect(spanningCell).toHaveClass('col-span-3')
  })

  it('user sees all four steppers share one grid so their columns line up', () => {
    // Given the dialog is open
    renderDialog(makeItem())

    // When the grid ancestor of the first and last stepper is resolved
    const packedGrid = packedInput().closest('.grid')
    const refillGrid = refillInput().closest('.grid')

    // Then it is the SAME element — two adjacent grids would size their
    // columns independently and the steppers would not align
    expect(packedGrid).not.toBeNull()
    expect(refillGrid).toBe(packedGrid)
  })

  it('user sees every grid row keep three cells, also with no Unpack for a non-consumable item', () => {
    // Given a non-consumable item: its Amount row has no Unpack button
    renderDialog(makeItem({ consumable: false }))

    // When the grid's cells are counted, without the full-width bar row
    const grid = targetInput().closest('.grid') as HTMLElement
    const cells = Array.from(grid.children).filter(
      (cell) => !cell.classList.contains('col-span-3'),
    )

    // Then every row has three cells, so Target and Refill start in
    // column 1. Without the empty end cell the Target label would land in
    // column 3 of the Amount row.
    expect(cells.length % 3).toBe(0)
    const targetCell = cells.find((cell) => cell.contains(targetInput()))
    expect(cells.indexOf(targetCell as Element) % 3).toBe(1)
  })

  it('user sees the Expires on row join the same grid as the four steppers', () => {
    // Given a date-mode item, so the Expires on row renders
    renderDialog(makeItem({ expirationMode: 'date' }))

    // When the grid ancestor of the due date input is resolved
    const packedGrid = packedInput().closest('.grid')
    const dueDateGrid = screen.getByLabelText(/expires on/i).closest('.grid')

    // Then it is the SAME grid as the four steppers — a wrapping element
    // around the row would put it in a grid of its own (or none at all)
    // and break the column alignment this row exists to achieve
    expect(dueDateGrid).not.toBeNull()
    expect(dueDateGrid).toBe(packedGrid)
  })

  it('user sees the shortened row labels for the two stock settings', () => {
    // Given the dialog is open
    renderDialog(makeItem())

    // When the label column renders
    // Then the visible labels read "Target" and "Refill below" — the longer
    // strings the item form uses would widen the shared label column
    expect(screen.getByText('Target')).toBeInTheDocument()
    expect(screen.getByText('Refill below')).toBeInTheDocument()
  })
})

describe('QuickUpdateDialog — Expires on field', () => {
  const dueDateInput = () => screen.getByLabelText(/expires on/i)

  it('user sees the field only when the item is in date mode', () => {
    // Given three items differing only in expirationMode
    const { unmount: unmountDate } = renderDialog(
      makeItem({ expirationMode: 'date' }),
    )
    expect(dueDateInput()).toBeInTheDocument()
    unmountDate()

    const { unmount: unmountDisabled } = renderDialog(
      makeItem({ expirationMode: 'disabled' }),
    )
    expect(screen.queryByLabelText(/expires on/i)).not.toBeInTheDocument()
    unmountDisabled()

    renderDialog(makeItem({ expirationMode: 'days from purchase' }))
    expect(screen.queryByLabelText(/expires on/i)).not.toBeInTheDocument()
  })

  it('user sees the stored due date pre-filled', () => {
    // Given a date-mode item with a stored due date
    renderDialog(
      makeItem({ expirationMode: 'date', dueDate: new Date('2026-09-01') }),
    )

    // Then the input shows it as YYYY-MM-DD
    expect(dueDateInput()).toHaveValue('2026-09-01')
  })

  it('user can edit the due date and have it submitted', async () => {
    // Given a date-mode item with a stored due date
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(
      makeItem({ expirationMode: 'date', dueDate: new Date('2026-09-01') }),
      onSubmit,
    )

    // When the user edits the date and presses Update
    fireEvent.change(dueDateInput(), { target: { value: '2026-10-15' } })
    await user.click(screen.getByRole('button', { name: 'Update' }))

    // Then the new date reaches the submit payload
    expect(onSubmit).toHaveBeenCalledTimes(1)
    const payload = elementAt(onSubmit.mock.calls)[0]
    expect('dueDate' in payload).toBe(true)
    expect(payload.dueDate).toEqual(new Date('2026-10-15'))
  })

  it('user can clear the due date and have the cleared value submitted', async () => {
    // Given a date-mode item with a stored due date
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(
      makeItem({ expirationMode: 'date', dueDate: new Date('2026-09-01') }),
      onSubmit,
    )

    // When the user clears the date and presses Update
    fireEvent.change(dueDateInput(), { target: { value: '' } })
    await user.click(screen.getByRole('button', { name: 'Update' }))

    // Then the submit payload carries the KEY, explicitly undefined — the
    // signal that clears the stored value (see toUpdateItemInput /
    // upsertItemStock, which read "key absent" as leave-alone and "key
    // present, even as undefined" as clear). `toEqual`/`toHaveBeenCalledWith`
    // treat `{ dueDate: undefined }` and an object missing the key as equal,
    // so this must check `in` directly rather than deep-equality alone.
    expect(onSubmit).toHaveBeenCalledTimes(1)
    const payload = elementAt(onSubmit.mock.calls)[0]
    expect('dueDate' in payload).toBe(true)
    expect(payload.dueDate).toBeUndefined()
  })

  it('user sees Update stay disabled until the due date actually changes', () => {
    // Given a date-mode item with a stored due date
    renderDialog(
      makeItem({ expirationMode: 'date', dueDate: new Date('2026-09-01') }),
    )
    expect(screen.getByRole('button', { name: 'Update' })).toBeDisabled()

    // When the user edits the date
    fireEvent.change(dueDateInput(), { target: { value: '2026-10-15' } })

    // Then Update becomes available
    expect(screen.getByRole('button', { name: 'Update' })).not.toBeDisabled()

    // And reverting to the stored value disables it again
    fireEvent.change(dueDateInput(), { target: { value: '2026-09-01' } })
    expect(screen.getByRole('button', { name: 'Update' })).toBeDisabled()
  })

  it('user submits the dueDate key echoing the stored value when only another field changed, as long as the item is in date mode', async () => {
    // Given a date-mode item whose due date is untouched — the discriminating
    // fixture: if the key were included only when the date field itself was
    // edited (rather than whenever the mode gates it), this would fail.
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(
      makeItem({ expirationMode: 'date', dueDate: new Date('2026-09-01') }),
      onSubmit,
    )

    // When only the target quantity changes
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )
    await user.click(screen.getByRole('button', { name: 'Update' }))

    // Then the payload still carries the (unchanged) dueDate
    expect(onSubmit).toHaveBeenCalledTimes(1)
    const payload = elementAt(onSubmit.mock.calls)[0]
    expect('dueDate' in payload).toBe(true)
    expect(payload.dueDate).toEqual(new Date('2026-09-01'))
  })

  it('user submits NO dueDate key at all when the item is not in date mode', async () => {
    // Given an item NOT in date mode but carrying a leftover stored due date
    // (e.g. the mode was switched away from 'date' on the Info tab without
    // clearing this location's date) — a stored value that a buggy
    // unconditional payload would echo or clear, either of which is wrong:
    // the key must be absent entirely so neither happens.
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(
      makeItem({
        expirationMode: 'disabled',
        dueDate: new Date('2026-09-01'),
      }),
      onSubmit,
    )

    // When the user changes an unrelated field and presses Update
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )
    await user.click(screen.getByRole('button', { name: 'Update' }))

    // Then the payload has no dueDate key at all
    expect(onSubmit).toHaveBeenCalledTimes(1)
    const payload = elementAt(onSubmit.mock.calls)[0]
    expect('dueDate' in payload).toBe(false)
  })
})

describe('QuickUpdateDialog — progress row button size', () => {
  it('user sees the Clear and Fill arrows as the same square as the steppers', () => {
    // Given the dialog is open
    renderDialog(makeItem())

    // When the arrow buttons and one stepper button are located
    const clear = screen.getByRole('button', { name: 'Clear' })
    const fill = screen.getByRole('button', { name: 'Fill to Full' })
    const increase = screen.getByRole('button', { name: 'Increase packed' })

    // Then all three carry the same h-/w- size classes. This dialog passes no
    // `size` to StockProgressRow or to QuantityStepper, so both fall back to
    // 'sm' (h-7 w-7). Comparing the arrows to the stepper — not to a
    // hardcoded 'h-7' — keeps the guard alive if the dialog later moves to
    // the other size.
    expect(sizeClasses(increase)).not.toHaveLength(0)
    expect(sizeClasses(clear)).toEqual(sizeClasses(increase))
    expect(sizeClasses(fill)).toEqual(sizeClasses(increase))
  })
})

// A failed save (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
// Before the fix the dialog caught the rejection and showed nothing, so it
// looked frozen.
describe('QuickUpdateDialog — a failed save', () => {
  it('user sees a message when the update fails, and the numbers are kept', async () => {
    // Given the dialog, and a save that fails
    const user = userEvent.setup()
    const onSubmit = vi.fn<(updates: QuickUpdatePayload) => Promise<void>>(
      async () => {
        throw new Error('disk full')
      },
    )
    renderDialog(makeItem(), onSubmit)

    // When the user changes the packed quantity and presses Update
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    await user.click(screen.getByRole('button', { name: 'Update' }))

    // Then the dialog says the change was not saved
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not save the change. Please try again.',
    )
    // And the typed numbers stay, and Update can be pressed again
    expect(packedInput()).toHaveValue(2)
    expect(screen.getByRole('button', { name: 'Update' })).toBeEnabled()

    // When the next try works, the message goes away
    onSubmit.mockImplementationOnce(async () => {})
    await user.click(screen.getByRole('button', { name: 'Update' }))
    expect(onSubmit).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('QuickUpdateDialog — a non-consumable item', () => {
  it('user sees no opened packs and no due date, and the stored date is kept', async () => {
    // Given cups (not consumable) in date mode, with a stored due date
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(
      makeItem({
        consumable: false,
        expirationMode: 'date',
        dueDate: new Date('2026-09-01'),
      }),
      onSubmit,
    )

    // Then there is no Unpacked row, no Unpack or Pack, and no Expires on
    expect(
      screen.queryByRole('button', { name: /^unpack$/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /^pack$/i }),
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/unpacked/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/expires on/i)).not.toBeInTheDocument()

    // When the user changes the amount and presses Update
    await user.click(screen.getByRole('button', { name: /increase amount/i }))
    await user.click(screen.getByRole('button', { name: 'Update' }))

    // Then the payload has no dueDate key, so the stored date is kept
    const payload = elementAt(onSubmit.mock.calls)[0]
    expect(Object.keys(payload)).not.toContain('dueDate')
    expect(payload.packedQuantity).toBe(2)
    // And the opened stock the old row held (1) is saved as 0
    expect(payload.unpackedQuantity).toBe(0)
  })

  it('the same item, consumable, shows the opened packs (the control)', () => {
    renderDialog(makeItem({ expirationMode: 'date' }))
    expect(
      screen.getByRole('button', { name: /^unpack$/i }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText(/expires on/i)).toBeInTheDocument()
  })

  it('user sees one square per piece, not the progress bar, for a non-consumable item', async () => {
    // Given cups, not consumable: 3 of 5, refill below 2
    const user = userEvent.setup()
    renderDialog(
      makeItem({
        consumable: false,
        packageUnit: 'cup',
        packedQuantity: 3,
        unpackedQuantity: 0,
        targetQuantity: 5,
        refillThreshold: 2,
      }),
    )

    // Then the row draws 5 squares, 3 filled
    const filled = () =>
      screen
        .getAllByTestId('count-square')
        .filter((s) => s.dataset.filled === 'true')
    expect(screen.getAllByTestId('count-square')).toHaveLength(5)
    expect(filled()).toHaveLength(3)

    // When the user adds one before saving, the squares follow
    await user.click(screen.getByRole('button', { name: /increase amount/i }))
    expect(filled()).toHaveLength(4)
  })

  it('user sees one "Amount" field in the package unit, and Target and Refill in it too', () => {
    // Given cups still tracked in ml (only a hand-edited file can give this)
    renderDialog(
      makeItem({
        consumable: false,
        packageUnit: 'cup',
        targetUnit: 'measurement',
        measurementUnit: 'ml',
        amountPerPackage: 250,
        packedQuantity: 3,
        unpackedQuantity: 0,
        targetQuantity: 5,
        refillThreshold: 2,
      }),
    )

    // Then the one stock field is "Amount (cup)", not "Packed"
    expect(
      screen.getByRole('spinbutton', { name: 'Amount (cup)' }),
    ).toHaveValue(3)
    expect(
      screen.queryByRole('spinbutton', { name: /packed/i }),
    ).not.toBeInTheDocument()
    // And Target and Refill are in cups, stepping by whole pieces
    expect(targetInput('cup')).toHaveAttribute('step', '1')
    expect(refillInput('cup')).toHaveAttribute('step', '1')
  })

  it('user sees the stock row say the package unit, like the card', () => {
    // Given cups with no package unit set (stored as ''): the card says
    // "pack"
    renderDialog(
      makeItem({
        consumable: false,
        packageUnit: '',
        packedQuantity: 3,
        unpackedQuantity: 0,
        targetQuantity: 5,
      }),
    )
    expect(screen.getByText('3 / 5 pack')).toBeInTheDocument()
  })

  it('user sees the progress bar, not squares, for a consumable item', () => {
    renderDialog(makeItem({ consumable: true }))
    expect(screen.queryAllByTestId('count-square')).toHaveLength(0)
    expect(screen.getByTestId('refill-marker')).toBeInTheDocument()
  })
})

// Since 2026-12-04 "Active here" sits under Refill with no hint (design
// `docs/features/items/2026-12-04-quick-edit-settings-ux-design.md`,
// decision Q2). It is the same switch as on the item Stock tab
// (`ActiveHereSwitch`). For a few hours that day it was a checkbox.
describe('QuickUpdateDialog — the Active here switch', () => {
  const activeSwitch = () =>
    screen.getByRole('switch', { name: 'Active at Home' })

  it('user sees the switch on for an active item and off for an inactive item with a target', () => {
    // Given an inactive item that keeps a target of 4
    const { unmount } = renderDialog(makeItem({ isActive: false }))

    // Then the switch is off, and the target is still shown
    expect(activeSwitch()).not.toBeChecked()
    expect(targetInput()).toHaveValue(4)
    unmount()

    // Given the same item, active
    renderDialog(makeItem({ isActive: true }))

    // Then the switch is on
    expect(activeSwitch()).toBeChecked()
  })

  it('user sees the switch named by its label, with no description', () => {
    // Given the dialog is open
    renderDialog(makeItem())

    // Then the switch has its visible label as its name, and no hint
    expect(activeSwitch()).not.toHaveAccessibleDescription()
    expect(
      screen.queryByText(
        'Off: the item shows as inactive at Home. Its target and refill stay.',
      ),
    ).not.toBeInTheDocument()
  })

  it('user can turn an item off here and keep its target and refill', async () => {
    // Given an active item with target 4 and refill 1
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(makeItem({ isActive: true }), onSubmit)
    expect(screen.getByRole('button', { name: 'Update' })).toBeDisabled()

    // When the user turns the switch off and changes nothing else
    await user.click(activeSwitch())

    // Then Update is enabled by the switch alone
    expect(screen.getByRole('button', { name: 'Update' })).not.toBeDisabled()

    // When the user presses Update
    await user.click(screen.getByRole('button', { name: 'Update' }))

    // Then the save carries the switch off, and the target and refill as
    // they were
    expect(onSubmit).toHaveBeenCalledWith({
      packedQuantity: 1,
      unpackedQuantity: 1,
      targetQuantity: 4,
      refillThreshold: 1,
      isActive: false,
    })
  })

  it('user can turn an inactive item on again with its target', async () => {
    // Given an inactive item that kept a target of 4
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(makeItem({ isActive: false }), onSubmit)

    // When the user turns the switch on and presses Update
    await user.click(activeSwitch())
    await user.click(screen.getByRole('button', { name: 'Update' }))

    // Then the save carries the switch on and the same target
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ isActive: true, targetQuantity: 4 }),
    )
  })

  it('user sees the bar turn grey before Update when the switch is turned off', async () => {
    // Given an active item with 2 packs against a target of 4 — healthy
    const user = userEvent.setup()
    renderDialog(
      makeItem({ isActive: true, packedQuantity: 2, unpackedQuantity: 0 }),
    )
    expect(progressStatus()).toBe('ok')

    // When the user turns the switch off
    await user.click(activeSwitch())

    // Then the bar is grey before anything is saved, and the label keeps
    // the target
    expect(progressStatus()).toBe('inactive')
    expect(screen.getByText('2 / 4 gallon')).toBeInTheDocument()

    // When the user turns it on again
    await user.click(activeSwitch())

    // Then the colour comes back
    expect(progressStatus()).toBe('ok')
  })

  it('user can still edit the target and refill while the switch is off', async () => {
    // Given an inactive item
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    renderDialog(makeItem({ isActive: false }), onSubmit)

    // When the user raises the target and the refill threshold
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    )
    await user.click(screen.getByRole('button', { name: 'Update' }))

    // Then both are saved, and the switch stays off (owner answer 2)
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        targetQuantity: 5,
        refillThreshold: 2,
        isActive: false,
      }),
    )
  })

  it('user sees the switch below the target and the refill threshold', () => {
    // Given the dialog is open
    renderDialog(makeItem())

    // Then the switch comes after the two stock setting rows
    expectDocumentOrder([
      [
        'progress bar (Fill to Full)',
        screen.getByRole('button', { name: 'Fill to Full' }),
      ],
      ['Target', targetInput()],
      ['Refill below', refillInput()],
      ['Active at Home', activeSwitch()],
    ])
  })
})

// The spy for the tests below: the dialog hands the stock values and, only
// when a setting changed, the settings change as a second argument.
const settingsSubmitSpy = () =>
  vi.fn<
    (
      updates: QuickUpdatePayload,
      settings?: QuickUpdateSettingsChange,
    ) => Promise<void>
  >(async () => {})

const settingsToggle = () =>
  screen.getByRole('button', {
    name: 'Stock settings (applies to every location)',
  })

const openSettings = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(settingsToggle())
}

const consumableSwitch = () =>
  screen.getByRole('switch', { name: 'Consumable' })
const packageUnitInput = () => screen.getByLabelText('Package Unit')
const consumeAmountInput = () => screen.getByLabelText(/amount per consume/i)
const updateButton = () => screen.getByRole('button', { name: 'Update' })

// The confirm that opens on Update when a setting changed (plan task Q.7).
const confirmDialog = () => screen.getByRole('alertdialog')
const applyConfirm = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    within(confirmDialog()).getByRole('button', { name: 'Apply' }),
  )
}

describe('QuickUpdateDialog — stock settings section', () => {
  it('user sees the Stock settings section closed when the dialog opens, and again closed after close and reopen', async () => {
    // Given the dialog open on an item
    const user = userEvent.setup()
    const item = makeItem({ consumeAmount: 1 })
    const props = {
      item,
      onClose: () => {},
      onSubmit: async () => {},
      settingsAccess: EDITABLE_SETTINGS,
    }
    const { rerender } = render(<QuickUpdateDialog {...props} isOpen />)

    // Then the section is closed, and its fields are not rendered
    expect(settingsToggle()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Package Unit')).not.toBeInTheDocument()

    // When the user opens it
    await openSettings(user)
    expect(settingsToggle()).toHaveAttribute('aria-expanded', 'true')

    // And closes and reopens the dialog
    rerender(<QuickUpdateDialog {...props} isOpen={false} />)
    rerender(<QuickUpdateDialog {...props} isOpen />)

    // Then the section is closed again
    expect(settingsToggle()).toHaveAttribute('aria-expanded', 'false')
  })

  it('user can open the section and see the three fields with the stored values', async () => {
    // Given a consumable item with a package unit and a consume amount
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 2, packageUnit: 'gallon' }))

    // When the user opens the section
    await openSettings(user)

    // Then the three fields show the stored values
    expect(consumableSwitch()).toBeChecked()
    expect(packageUnitInput()).toHaveValue('gallon')
    expect(consumeAmountInput()).toHaveValue(2)
  })

  it('user sees the Opened row and Expires on hidden as soon as Consumable is turned off, and back with their values when it is turned on again', async () => {
    // Given a consumable item in date mode with opened stock and a due date
    const user = userEvent.setup()
    renderDialog(
      makeItem({
        consumeAmount: 1,
        unpackedQuantity: 1,
        expirationMode: 'date',
        dueDate: new Date('2026-09-15'),
      }),
    )
    await openSettings(user)

    // When the user turns Consumable off
    await user.click(consumableSwitch())

    // Then the Unpacked row and Expires on are gone, and Packed reads Amount
    expect(
      screen.queryByRole('spinbutton', { name: 'Unpacked (gallon)' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Expires on')).not.toBeInTheDocument()
    expect(
      screen.getByRole('spinbutton', { name: 'Amount (gallon)' }),
    ).toBeInTheDocument()

    // When the user turns it on again
    await user.click(consumableSwitch())

    // Then both rows are back with their values
    expect(unpackedInput()).toHaveValue(1)
    expect(screen.getByLabelText('Expires on')).toHaveValue('2026-09-15')
  })

  it('user sees the target and refill rounded up when Consumable is turned off', async () => {
    // Given a package item with a fractional target and refill threshold
    const user = userEvent.setup()
    renderDialog(
      makeItem({
        consumeAmount: 0.5,
        targetQuantity: 2.5,
        refillThreshold: 0.5,
      }),
    )
    await openSettings(user)

    // When the user turns Consumable off
    await user.click(consumableSwitch())

    // Then the target and refill are whole pieces, rounded up
    expect(targetInput()).toHaveValue(3)
    expect(refillInput()).toHaveValue(1)

    // And turning it on again puts the typed numbers back
    await user.click(consumableSwitch())
    expect(targetInput()).toHaveValue(2.5)
    expect(refillInput()).toHaveValue(0.5)
  })

  it('user gets the numbers they typed back, not the stored ones, when Consumable is turned off and on again', async () => {
    // Given a package item stored with target 2 and refill 1
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(
      makeItem({
        consumeAmount: 0.5,
        targetQuantity: 2,
        refillThreshold: 1,
      }),
      onSubmit,
    )

    // When the user raises both, then turns Consumable off and on again
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    )
    await openSettings(user)
    await user.click(consumableSwitch())
    await user.click(consumableSwitch())

    // Then the typed numbers are back (3 and 1.5, not the stored 2 and 1)
    expect(targetInput()).toHaveValue(3)
    expect(refillInput()).toHaveValue(1.5)

    // And Update hands over those numbers and no setting
    await user.click(updateButton())
    const [stock, settings] = elementAt(onSubmit.mock.calls, 0)
    expect(stock.targetQuantity).toBe(3)
    expect(stock.refillThreshold).toBe(1.5)
    expect(settings).toBeUndefined()
  })

  it('user sees the new package unit in the Packed label before saving', async () => {
    // Given an item counted in gallons
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 1 }))
    await openSettings(user)

    // When the user types a new package unit
    await user.clear(packageUnitInput())
    await user.type(packageUnitInput(), 'bottle')

    // Then the Packed label and its field name use it at once
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (bottle)' }),
    ).toBeInTheDocument()
  })

  it('user can save a stock change with no settings, and no settings are handed over', async () => {
    // Given the dialog
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(makeItem({ consumeAmount: 1 }), onSubmit)

    // When the user changes only the packed amount and presses Update
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    await user.click(updateButton())

    // Then no settings change is handed over
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(elementAt(onSubmit.mock.calls, 0)[1]).toBeUndefined()
  })

  it('user sees Update stay off when a setting is typed back to its stored value', async () => {
    // Given the dialog with the section open
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 1 }))
    await openSettings(user)

    // When the user changes the package unit and then types the old one back
    await user.clear(packageUnitInput())
    await user.type(packageUnitInput(), 'bottle')
    expect(updateButton()).toBeEnabled()
    await user.clear(packageUnitInput())
    await user.type(packageUnitInput(), 'gallon')

    // Then Update is off: nothing changed
    expect(updateButton()).toBeDisabled()
  })

  it('user sees Update stay off after typing 1.0 over a stored 1', async () => {
    // Given an item with a consume amount of 1
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 1 }))
    await openSettings(user)

    // When the user types 1.0 into Amount per Consume. `fireEvent.change`
    // sets the whole text at once: user-event types it key by key, and
    // jsdom drops the half-typed '1.' of a number field.
    fireEvent.change(consumeAmountInput(), { target: { value: '1.0' } })

    // Then the field keeps the typed text, and Update stays off
    expect(consumeAmountInput()).toHaveDisplayValue('1.0')
    expect(updateButton()).toBeDisabled()
  })

  it('user sees Update off while the consume amount is empty or not valid', async () => {
    // Given an item with a consume amount of 1
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 1 }))
    await openSettings(user)

    // When the user empties Amount per Consume
    await user.clear(consumeAmountInput())

    // Then Update is off and the field says why
    expect(updateButton()).toBeDisabled()
    expect(screen.getByText('Must be greater than 0.')).toBeInTheDocument()

    // When the user types 0
    await user.type(consumeAmountInput(), '0')

    // Then Update is still off
    expect(updateButton()).toBeDisabled()

    // When the user types a valid amount
    await user.clear(consumeAmountInput())
    await user.type(consumeAmountInput(), '2')

    // Then Update is on
    expect(updateButton()).toBeEnabled()
  })

  it('user can save a stock change on an item stored with consume amount 0', async () => {
    // Given an old item stored with consume amount 0 (shows the error)
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(makeItem({ consumeAmount: 0 }), onSubmit)

    // When the user changes only the packed amount
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))

    // Then Update is on, and no setting is handed over
    expect(updateButton()).toBeEnabled()
    await user.click(updateButton())
    expect(elementAt(onSubmit.mock.calls, 0)[1]).toBeUndefined()
  })

  it('user sees only the changed setting handed over', async () => {
    // Given the dialog with the section open
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(makeItem({ consumeAmount: 1 }), onSubmit)
    await openSettings(user)

    // When the user changes only the package unit and presses Update
    await user.clear(packageUnitInput())
    await user.type(packageUnitInput(), 'bottle')
    await user.click(updateButton())
    await applyConfirm(user)

    // Then only the package unit is handed over, with a plan
    const settings = elementAt(onSubmit.mock.calls, 0)[1]
    expect(settings?.updates).toEqual({
      packageUnitNames: { en: 'bottle' },
    })
    expect(settings?.plan).toEqual({
      adjustments: [],
      conversions: [],
      toNonConsumable: false,
      removedFromRecipes: 0,
    })
  })

  it("user sees a member's fields read only, with the note, and can still open the section", async () => {
    // Given a household member
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 1 }), undefined, READ_ONLY_SETTINGS)

    // When the member opens the section
    await openSettings(user)

    // Then the three fields cannot be changed, and the note says why
    expect(consumableSwitch()).toBeDisabled()
    expect(packageUnitInput()).toHaveAttribute('readonly')
    expect(consumeAmountInput()).toHaveAttribute('readonly')
    expect(
      screen.getByRole('button', { name: 'Increase consume amount' }),
    ).toBeDisabled()
    expect(
      screen.getByText('Only a household owner or manager can change this.'),
    ).toBeInTheDocument()
  })

  it('user does not see the read-only note while the role loads', async () => {
    // Given a person whose role is not known yet (canEdit false, no note)
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 1 }), undefined, {
      ...READ_ONLY_SETTINGS,
      showReadOnlyNote: false,
    })
    await openSettings(user)

    // Then the fields are read only, with no note
    expect(consumableSwitch()).toBeDisabled()
    expect(
      screen.queryByText('Only a household owner or manager can change this.'),
    ).not.toBeInTheDocument()
  })

  it('user can turn Consumable off on a package item here', async () => {
    // Given a consumable item tracked in packages (the control)
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 1 }))
    await openSettings(user)

    // When the user turns Consumable off
    await user.click(consumableSwitch())

    // Then it is off
    expect(consumableSwitch()).not.toBeChecked()
  })

  it('user can turn Consumable on again for a non-consumable item here', async () => {
    // Given a non-consumable item (the control)
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(makeItem({ consumeAmount: 1, consumable: false }), onSubmit)
    await openSettings(user)

    // When the user turns Consumable on and presses Update
    expect(consumableSwitch()).not.toBeChecked()
    await user.click(consumableSwitch())
    await user.click(updateButton())
    await applyConfirm(user)

    // Then only Consumable is handed over
    expect(elementAt(onSubmit.mock.calls, 0)[1]?.updates).toEqual({
      consumable: true,
    })
  })

  it('user can step the consume amount by 0.1 in the dialog, and only it is handed over', async () => {
    // Given a package item with a consume amount of 0.2
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(makeItem({ consumeAmount: 0.2 }), onSubmit)
    await openSettings(user)

    // When the user presses + once and Update
    await user.click(
      screen.getByRole('button', { name: 'Increase consume amount' }),
    )
    expect(consumeAmountInput()).toHaveValue(0.3)
    await user.click(updateButton())
    await applyConfirm(user)

    // Then exactly 0.3 is handed over, and nothing else
    expect(elementAt(onSubmit.mock.calls, 0)[1]?.updates).toEqual({
      consumeAmount: 0.3,
    })
  })

  it('user steps the consume amount by a tenth of a package in the dialog for a measurement item', async () => {
    // Given an item tracked in ml, 500 ml per bottle, consume amount 100
    const user = userEvent.setup()
    renderDialog(
      makeMeasurementItem({
        measurementUnit: 'ml',
        amountPerPackage: 500,
        consumeAmount: 100,
      }),
    )
    await openSettings(user)

    // When the user presses − once
    await user.click(
      screen.getByRole('button', { name: 'Decrease consume amount' }),
    )

    // Then the amount moves by 50 (a tenth of a bottle)
    expect(consumeAmountInput()).toHaveValue(50)
  })

  it('user sees − off when the consume amount is below one step', async () => {
    // Given an item tracked in ml, 500 ml per bottle, consume amount 30
    const user = userEvent.setup()
    renderDialog(
      makeMeasurementItem({
        measurementUnit: 'ml',
        amountPerPackage: 500,
        consumeAmount: 30,
      }),
    )
    await openSettings(user)

    // Then − is off (30 − 50 is below 0.01), and + is on
    expect(
      screen.getByRole('button', { name: 'Decrease consume amount' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Increase consume amount' }),
    ).toBeEnabled()
  })

  it('user sees Update off again after stepping the consume amount up and back down', async () => {
    // Given a package item with a consume amount of 0.2
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 0.2 }))
    await openSettings(user)

    // When the user presses + and then −
    await user.click(
      screen.getByRole('button', { name: 'Increase consume amount' }),
    )
    expect(updateButton()).toBeEnabled()
    await user.click(
      screen.getByRole('button', { name: 'Decrease consume amount' }),
    )

    // Then the value is 0.2 again, and Update is off
    expect(consumeAmountInput()).toHaveValue(0.2)
    expect(updateButton()).toBeDisabled()
  })

  it('user sees Update off while a setting changed and the recipes are not read yet', async () => {
    // Given the recipes and the stock rows are still loading
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 1 }), undefined, LOADING_SETTINGS)
    await openSettings(user)

    // When the user changes the package unit
    await user.clear(packageUnitInput())
    await user.type(packageUnitInput(), 'bottle')

    // Then Update is off
    expect(updateButton()).toBeDisabled()
  })

  it('user can still save a stock-only change while the recipes are not read yet', async () => {
    // Given the recipes and the stock rows are still loading
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(makeItem({ consumeAmount: 1 }), onSubmit, LOADING_SETTINGS)

    // When the user changes only the packed amount
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))

    // Then Update is on and saves the stock
    expect(updateButton()).toBeEnabled()
    await user.click(updateButton())
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('user sees why the settings cannot be saved when a read failed', async () => {
    // Given a read the plan needs failed
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 1 }), undefined, {
      ...LOADING_SETTINGS,
      readsFailed: true,
    })
    await openSettings(user)

    // Then the section says so
    expect(
      screen.getByText(/Could not load this item's recipes or stock/),
    ).toBeInTheDocument()
  })

  it('user keeps typed values when the item changes while the dialog is open', async () => {
    // Given the dialog open, with a typed packed amount and package unit
    const user = userEvent.setup()
    const props = {
      onClose: () => {},
      onSubmit: async () => {},
      settingsAccess: EDITABLE_SETTINGS,
      isOpen: true,
    }
    const { rerender } = render(
      <QuickUpdateDialog {...props} item={makeItem({ consumeAmount: 1 })} />,
    )
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    await openSettings(user)
    await user.clear(packageUnitInput())
    await user.type(packageUnitInput(), 'bottle')

    // When the item changes underneath (a live update from another tab)
    rerender(
      <QuickUpdateDialog
        {...props}
        item={makeItem({ consumeAmount: 1, packedQuantity: 5 })}
      />,
    )

    // Then what the user typed stays
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (bottle)' }),
    ).toHaveValue(2)
    expect(packageUnitInput()).toHaveValue('bottle')
  })

  it('user sees no recipe change in the plan when the consume amount is stepped back to a stored value with float noise', async () => {
    // Given an item stored with a noisy consume amount, in a recipe at 1, and
    // the real plan builder
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    const item = makeItem({ consumeAmount: 0.30000000000000004 })
    const settingsAccess: QuickUpdateSettingsAccess = {
      ...EDITABLE_SETTINGS,
      plan: (next) =>
        planItemSettingsChange({
          item,
          next: {
            ...next,
            targetUnit: item.targetUnit,
            amountPerPackage: item.amountPerPackage,
          },
          recipes: [
            {
              id: 'recipe-1',
              name: 'Soup',
              items: [{ itemId: item.id, defaultAmount: 1 }],
            },
          ],
          stocks: [],
          locations: [],
          language: 'en',
        }),
    }
    renderDialog(item, onSubmit, settingsAccess)
    await openSettings(user)

    // When the user steps the consume amount up and back down (no change),
    // changes the package unit, and presses Update
    await user.click(
      screen.getByRole('button', { name: 'Increase consume amount' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'Decrease consume amount' }),
    )
    await user.clear(packageUnitInput())
    await user.type(packageUnitInput(), 'box')
    await user.click(updateButton())
    await applyConfirm(user)

    // Then only the package unit is handed over, and the plan does not
    // rewrite the recipe for a consume amount that is not saved
    const settings = elementAt(onSubmit.mock.calls, 0)[1]
    expect(settings?.updates).toEqual({ packageUnitNames: { en: 'box' } })
    expect(settings?.plan.adjustments).toEqual([])
  })

  it('user sees the consume amount stepper the same size as the other steppers', async () => {
    // Given the dialog with the section open
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 1 }))
    await openSettings(user)

    // Then its buttons match the Packed stepper's, and so does the input
    const plus = screen.getByRole('button', { name: 'Increase consume amount' })
    const packedPlus = screen.getByRole('button', { name: 'Increase packed' })
    expect(sizeClasses(plus)).toEqual(sizeClasses(packedPlus))
    expect(sizeClasses(consumeAmountInput())).toEqual(
      sizeClasses(packedInput()),
    )
  })
})

describe('QuickUpdateDialog — confirm', () => {
  // Changes the package unit to "bottle": a setting change with an empty
  // plan (no recipe, no other location).
  const changePackageUnit = async (
    user: ReturnType<typeof userEvent.setup>,
  ) => {
    await openSettings(user)
    await user.clear(packageUnitInput())
    await user.type(packageUnitInput(), 'bottle')
  }

  const CLOUD_TEXT =
    'Stock settings are shared by every location in this household. The change applies to all of them.'
  const LOCAL_TEXT =
    'Stock settings are shared by every location. The change applies to all of them.'

  it('user sees no confirm when only the stock changed', async () => {
    // Given the dialog
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(makeItem({ consumeAmount: 1 }), onSubmit)

    // When the user changes only the packed amount and presses Update
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    await user.click(updateButton())

    // Then the stock is saved at once, with no confirm
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('user sees the confirm, with the household wording, when a setting changed', async () => {
    // Given a cloud owner (the settings are shared by the household)
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(makeItem({ consumeAmount: 1 }), onSubmit, {
      ...EDITABLE_SETTINGS,
      scope: 'household',
    })

    // When the user changes the package unit and presses Update
    await changePackageUnit(user)
    await user.click(updateButton())

    // Then the confirm asks first, with the household wording, and nothing
    // is saved yet
    expect(confirmDialog()).toHaveAccessibleName(
      'Change settings for all locations?',
    )
    // The sentence, then the changed field under its group heading
    // (owner request 6, decision Q14)
    expect(confirmDialog()).toHaveAccessibleDescription(
      `${CLOUD_TEXT} Stock Settings (applies to every location) Package Unit`,
    )
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('user sees the local wording in local mode', async () => {
    // Given local mode (the settings are shared by this device's locations)
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 1 }))

    // When the user changes the package unit and presses Update
    await changePackageUnit(user)
    await user.click(updateButton())

    // Then the confirm uses the local wording, not the household one
    // The sentence, then the changed field under its group heading
    // (owner request 6, decision Q14)
    expect(confirmDialog()).toHaveAccessibleDescription(
      `${LOCAL_TEXT} Stock Settings (applies to every location) Package Unit`,
    )
    expect(
      within(confirmDialog()).queryByText(CLOUD_TEXT),
    ).not.toBeInTheDocument()
  })

  it('user can cancel the confirm, keep every value and write nothing', async () => {
    // Given the confirm open after a stock change and a setting change
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(makeItem({ consumeAmount: 1 }), onSubmit)
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    await changePackageUnit(user)
    await user.click(updateButton())
    expect(confirmDialog()).toBeInTheDocument()

    // When the user presses Cancel
    await user.click(
      within(confirmDialog()).getByRole('button', { name: 'Cancel' }),
    )

    // Then the confirm closes, the quick edit dialog keeps every value, and
    // nothing is written
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (bottle)' }),
    ).toHaveValue(2)
    expect(packageUnitInput()).toHaveValue('bottle')
    expect(onSubmit).not.toHaveBeenCalled()

    // And Escape closes a second confirm the same way
    await user.click(updateButton())
    expect(confirmDialog()).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('user can apply, and the settings and the stock are handed over together', async () => {
    // Given the confirm open after a stock change and a setting change
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(makeItem({ consumeAmount: 1 }), onSubmit)
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    await changePackageUnit(user)
    await user.click(updateButton())

    // When the user presses Apply
    await applyConfirm(user)

    // Then ONE call hands over the stock and the changed setting with its plan
    expect(onSubmit).toHaveBeenCalledTimes(1)
    const [stock, settings] = elementAt(onSubmit.mock.calls, 0)
    expect(stock.packedQuantity).toBe(2)
    expect(settings?.updates).toEqual({
      packageUnitNames: { en: 'bottle' },
    })
    expect(settings?.plan).toEqual({
      adjustments: [],
      conversions: [],
      toNonConsumable: false,
      removedFromRecipes: 0,
    })
  })

  it("user sees the recipes the item leaves and each location's numbers in the confirm", async () => {
    // Given a consumable item with NO package unit, in two recipes, stocked
    // with fractions at this location and at "my Garage", and the real plan
    // builder
    const user = userEvent.setup()
    const item = makeItem({
      consumeAmount: 0.5,
      packageUnit: '',
      unpackedQuantity: 0.5,
      targetQuantity: 2.5,
      refillThreshold: 1.5,
    })
    const settingsAccess: QuickUpdateSettingsAccess = {
      ...EDITABLE_SETTINGS,
      plan: (next) =>
        planItemSettingsChange({
          item,
          next: {
            ...next,
            targetUnit: item.targetUnit,
            amountPerPackage: item.amountPerPackage,
          },
          recipes: [
            {
              id: 'recipe-1',
              name: 'soup',
              items: [{ itemId: item.id, defaultAmount: 1 }],
            },
            {
              id: 'recipe-2',
              name: 'stew',
              items: [{ itemId: item.id, defaultAmount: 0.5 }],
            },
          ],
          stocks: [
            {
              locationId: 'loc-kitchen',
              unpackedQuantity: 0.5,
              targetQuantity: 2.5,
              refillThreshold: 1.5,
            },
            {
              locationId: 'loc-garage',
              unpackedQuantity: 0.5,
              targetQuantity: 3.5,
              refillThreshold: 0.5,
            },
          ],
          locations: [
            { id: 'loc-kitchen', name: 'Kitchen' },
            { id: 'loc-garage', name: 'my Garage' },
          ],
          language: 'en',
        }),
    }
    renderDialog(item, settingsSubmitSpy(), settingsAccess)

    // When the user turns Consumable off and presses Update
    await openSettings(user)
    await user.click(consumableSwitch())
    await user.click(updateButton())

    // Then the confirm names the recipes the item leaves, and the default
    // package unit in the conversion line ("pack", not an empty unit)
    const confirm = confirmDialog()
    expect(confirm).toHaveAccessibleDescription(
      expect.stringContaining('It will be removed from 2 recipes'),
    )
    expect(confirm).toHaveAccessibleDescription(
      expect.stringContaining('Now counting whole pack.'),
    )
    // And one row per location, each with its before numbers, and the new
    // Target and Refill as fields filled with the suggested values (shelf
    // design C29; this item has no active location row, so both rows are
    // editable). The header row has no cells, so it gives an empty list.
    const rowText = within(confirm)
      .getAllByRole('row')
      .map((row) =>
        within(row)
          .queryAllByRole('cell')
          .map((cell) => cell.textContent),
      )
    expect(rowText).toContainEqual(['Kitchen', '0.5 → 0', '2.5 →', '1.5 →'])
    expect(rowText).toContainEqual(['my Garage', '0.5 → 0', '3.5 →', '0.5 →'])
    const field = (name: string) =>
      within(confirm).getByRole('spinbutton', { name })
    expect(field('New target quantity at Kitchen')).toHaveValue(3)
    expect(field('New refill threshold at Kitchen')).toHaveValue(2)
    expect(field('New target quantity at my Garage')).toHaveValue(4)
    expect(field('New refill threshold at my Garage')).toHaveValue(1)
  })

  it('user sees each recipe amount that changes in the confirm', async () => {
    // Given an item in a recipe at 3, with consume amount 1, and the real
    // plan builder
    const user = userEvent.setup()
    const item = makeItem({ consumeAmount: 1 })
    const settingsAccess: QuickUpdateSettingsAccess = {
      ...EDITABLE_SETTINGS,
      plan: (next) =>
        planItemSettingsChange({
          item,
          next: {
            ...next,
            targetUnit: item.targetUnit,
            amountPerPackage: item.amountPerPackage,
          },
          recipes: [
            {
              id: 'recipe-1',
              name: 'soup',
              items: [{ itemId: item.id, defaultAmount: 3 }],
            },
          ],
          stocks: [],
          locations: [],
          language: 'en',
        }),
    }
    renderDialog(item, settingsSubmitSpy(), settingsAccess)

    // When the user steps the consume amount to 1.1 and presses Update
    await openSettings(user)
    await user.click(
      screen.getByRole('button', { name: 'Increase consume amount' }),
    )
    await user.click(updateButton())

    // Then the confirm says what changed and lists the recipe row
    const confirm = confirmDialog()
    expect(confirm).toHaveAccessibleDescription(
      expect.stringContaining('Amount per consume changed from 1 to 1.1.'),
    )
    const soupRow = within(confirm).getByRole('row', { name: /soup/ })
    expect(
      within(soupRow)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['soup', '3', '3.3'])
  })

  it('user is back on Update after closing the confirm with Cancel or Escape', async () => {
    // Given the confirm open after a setting change
    const user = userEvent.setup()
    renderDialog(makeItem({ consumeAmount: 1 }), settingsSubmitSpy())
    await changePackageUnit(user)
    await user.click(updateButton())

    // When the user presses Cancel
    await user.click(
      within(confirmDialog()).getByRole('button', { name: 'Cancel' }),
    )

    // Then focus goes back to Update in the quick edit dialog, not to the
    // page body (the confirm has no trigger for Radix to return to)
    await waitFor(() => expect(updateButton()).toHaveFocus())

    // And the same after Escape
    await user.click(updateButton())
    expect(confirmDialog()).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(updateButton()).toHaveFocus())
  })

  it('user sees a gap between the confirm sentence and the change lines', async () => {
    // Given a change whose plan rewrites recipes (Consumable off, in a recipe)
    const user = userEvent.setup()
    const item = makeItem({ consumeAmount: 1 })
    renderDialog(item, settingsSubmitSpy(), {
      ...EDITABLE_SETTINGS,
      plan: () => ({
        adjustments: [],
        conversions: [],
        toNonConsumable: true,
        removedFromRecipes: 1,
      }),
    })
    await openSettings(user)
    await user.click(consumableSwitch())
    await user.click(updateButton())

    // Then the recipe line sits in a block with a top margin, so it does not
    // run into the confirm sentence
    const line = within(confirmDialog()).getByText(
      /It will be removed from 1 recipe/,
    )
    expect(line.parentElement).toHaveClass('mt-2', 'block')
  })

  it('user sees Apply spin, with Cancel and Escape off, while the save runs', async () => {
    // Given a save that does not end yet
    const user = userEvent.setup()
    let finish: () => void = () => {}
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    renderDialog(makeItem({ consumeAmount: 1 }), onSubmit)
    await changePackageUnit(user)
    await user.click(updateButton())

    // When the user presses Apply
    await applyConfirm(user)

    // Then the confirm stays open, Apply is busy, and Cancel and Escape are off
    const apply = within(confirmDialog()).getByRole('button', {
      name: 'Apply',
    })
    expect(apply).toBeDisabled()
    expect(
      within(confirmDialog()).getByRole('button', { name: 'Cancel' }),
    ).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(confirmDialog()).toBeInTheDocument()

    // And when the save ends, the confirm closes
    finish()
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
  })

  it('user sees a failed save message in the dialog, with every value kept, and can try again', async () => {
    // Given the first save fails and the second works
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    onSubmit.mockRejectedValueOnce(new Error('network'))
    const plan = vi.fn(() => ({
      adjustments: [],
      conversions: [],
      toNonConsumable: false,
      removedFromRecipes: 0,
    }))
    renderDialog(makeItem({ consumeAmount: 1 }), onSubmit, {
      ...EDITABLE_SETTINGS,
      plan,
    })
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    await changePackageUnit(user)
    await user.click(updateButton())

    // When the user presses Apply and the save fails
    await applyConfirm(user)

    // Then the confirm closes, and the quick edit dialog says why and keeps
    // every value
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not save the change. Please try again.',
    )
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (bottle)' }),
    ).toHaveValue(2)
    expect(packageUnitInput()).toHaveValue('bottle')

    // When the user tries again
    await user.click(updateButton())
    await applyConfirm(user)

    // Then a NEW plan was built for the second confirm, and the save is sent
    // again
    expect(plan).toHaveBeenCalledTimes(2)
    expect(onSubmit).toHaveBeenCalledTimes(2)
    expect(elementAt(onSubmit.mock.calls, 1)[1]?.updates).toEqual({
      packageUnitNames: { en: 'bottle' },
    })
  })

  it('a member never sees the confirm', async () => {
    // Given a household member (the three settings are read only)
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(makeItem({ consumeAmount: 1 }), onSubmit, READ_ONLY_SETTINGS)
    await openSettings(user)

    // When the member tries to type a package unit, changes the stock and
    // presses Update
    await user.type(packageUnitInput(), 'x')
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    await user.click(updateButton())

    // Then no confirm shows, and only the stock is handed over
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(elementAt(onSubmit.mock.calls, 0)[1]).toBeUndefined()
  })

  it('user cannot open the confirm while the changed consume amount is not valid', async () => {
    // Given the dialog with an emptied consume amount (a setting change that
    // is not valid)
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(makeItem({ consumeAmount: 1 }), onSubmit)
    await openSettings(user)
    await user.clear(consumeAmountInput())

    // When the user presses Update
    await user.click(updateButton())

    // Then Update is off, so no confirm opens and nothing is handed over
    expect(updateButton()).toBeDisabled()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

// The editable conversion table in the confirm (shelf design C29 to C34,
// plan PR E, task E.3).
describe('QuickUpdateDialog — the editable confirm table', () => {
  // A consumable item stocked with fractions here (Kitchen, the active
  // location) and at "my Garage", with the real plan builder.
  const item = makeItem({
    consumeAmount: 0.5,
    locationId: 'loc-kitchen',
    unpackedQuantity: 0.5,
    targetQuantity: 2.5,
    refillThreshold: 1.5,
  })
  const accessFor = (
    overrides: Partial<QuickUpdateSettingsAccess> = {},
  ): QuickUpdateSettingsAccess => ({
    ...EDITABLE_SETTINGS,
    plan: (next) =>
      planItemSettingsChange({
        item,
        next: {
          ...next,
          targetUnit: item.targetUnit,
          amountPerPackage: item.amountPerPackage,
        },
        recipes: [],
        stocks: [
          {
            locationId: 'loc-kitchen',
            unpackedQuantity: 0.5,
            targetQuantity: 2.5,
            refillThreshold: 1.5,
          },
          {
            locationId: 'loc-garage',
            unpackedQuantity: 0.5,
            targetQuantity: 3.5,
            refillThreshold: 0.5,
          },
        ],
        locations: [
          { id: 'loc-kitchen', name: 'Kitchen' },
          { id: 'loc-garage', name: 'my Garage' },
        ],
        language: 'en',
      }),
    ...overrides,
  })

  // The cells of the confirm's row whose first cell starts with `name`.
  const confirmRow = (name: string) => {
    const row = within(confirmDialog())
      .getAllByRole('row')
      .find((r) => r.querySelector('td')?.textContent?.startsWith(name))
    if (!row) throw new Error(`no confirm row for ${name}`)
    return within(row)
      .getAllByRole('cell')
      .map((cell) => cell.textContent)
  }

  const turnOffAndConfirm = async (
    user: ReturnType<typeof userEvent.setup>,
  ) => {
    await openSettings(user)
    await user.click(consumableSwitch())
    await user.click(updateButton())
  }

  const garageTarget = () =>
    within(confirmDialog()).getByRole('spinbutton', {
      name: 'New target quantity at my Garage',
    })
  const applyButton = () =>
    within(confirmDialog()).getByRole('button', { name: 'Apply' })

  it('user sees the active row show the target typed in the dialog, not the stored one', async () => {
    // Given the item with target 2.5 here
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(item, onSubmit, accessFor())

    // When the user turns Consumable off (the target rounds up to 3), then
    // raises the target to 5 in the dialog, and presses Update
    await openSettings(user)
    await user.click(consumableSwitch())
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )
    await user.click(updateButton())

    // Then the Kitchen row shows 5, the number the save writes, as text with
    // the note
    expect(confirmRow('Kitchen')).toEqual([
      'KitchenSet in the quick edit.',
      '0.5 → 0',
      '2.5 → 5',
      '1.5 → 2',
    ])
    await applyConfirm(user)
    const [stock, settings] = elementAt(onSubmit.mock.calls, 0)
    expect(stock.targetQuantity).toBe(5)
    // And the first write sends the same numbers for the Kitchen, so both
    // writes agree
    expect(settings?.stockConversions).toContainEqual(
      expect.objectContaining({
        locationId: 'loc-kitchen',
        after: { unpackedQuantity: 0, targetQuantity: 5, refillThreshold: 2 },
      }),
    )
  })
  it("user can edit another location's target, and the edited number is handed over", async () => {
    // Given the confirm open after turning Consumable off
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(item, onSubmit, accessFor())
    await turnOffAndConfirm(user)

    // When the user types 6 as the garage target and presses Apply
    await user.clear(garageTarget())
    await user.type(garageTarget(), '6')
    await applyConfirm(user)

    // Then the garage row is handed over with 6, opened stock 0 and the
    // suggested refill; the kitchen row carries the dialog's own numbers
    const [, settings] = elementAt(onSubmit.mock.calls, 0)
    expect(settings?.stockConversions).toEqual([
      expect.objectContaining({
        locationId: 'loc-kitchen',
        after: { unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 2 },
      }),
      expect.objectContaining({
        locationId: 'loc-garage',
        after: { unpackedQuantity: 0, targetQuantity: 6, refillThreshold: 1 },
      }),
    ])
  })

  it('user sees Apply off while a field is not a whole number', async () => {
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(item, onSubmit, accessFor())
    await turnOffAndConfirm(user)

    // When the user types a fraction
    await user.clear(garageTarget())
    await user.type(garageTarget(), '1.5')

    // Then the field says why and Apply is off
    expect(garageTarget()).toHaveAccessibleDescription(
      'Enter a whole number, 0 or more.',
    )
    expect(applyButton()).toBeDisabled()
    await user.click(applyButton())
    expect(onSubmit).not.toHaveBeenCalled()

    // And a whole number turns Apply on again
    await user.clear(garageTarget())
    await user.type(garageTarget(), '2')
    expect(applyButton()).toBeEnabled()
  })

  it('location viewer sees their row read only and Apply off, and nothing is handed over', async () => {
    // Given the person can only view the garage
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(
      item,
      onSubmit,
      accessFor({ canEditLocation: (id) => id !== 'loc-garage' }),
    )
    await turnOffAndConfirm(user)

    // Then the garage row is text with the reason, and Apply is off
    expect(confirmRow('my Garage')).toEqual([
      'my GarageYou can view my Garage, but not change it.',
      '0.5 → 0',
      '3.5 → 4',
      '0.5 → 1',
    ])
    expect(applyButton()).toBeDisabled()
    await user.click(applyButton())
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it.each([
    ['loading', 'Loading data…'],
    [
      'failed',
      'Could not load your locations, so this cannot be saved. Reload the page to try again.',
    ],
  ] as const)('user sees why Apply is off while the location roles are %s, and no view-only note', async (roles, text) => {
    // Given the location roles are not known yet (cloud: GetLocations has
    // not answered, or failed with nothing cached): canEditLocation is false
    const user = userEvent.setup()
    const onSubmit = settingsSubmitSpy()
    renderDialog(
      item,
      onSubmit,
      accessFor({ canEditLocation: () => false, locationRoles: roles }),
    )
    await turnOffAndConfirm(user)

    // Then the garage row says why, not "view only", and Apply is off
    expect(confirmRow('my Garage')[0]).toBe(`my Garage${text}`)
    expect(
      within(confirmDialog()).queryByText(
        'You can view my Garage, but not change it.',
      ),
    ).not.toBeInTheDocument()
    expect(applyButton()).toBeDisabled()
  })
  it('user sees the converted amounts read only while Apply waits', async () => {
    // Given a save that does not end yet
    const user = userEvent.setup()
    const onSubmit = vi.fn(() => new Promise<void>(() => {}))
    renderDialog(item, onSubmit, accessFor())
    await turnOffAndConfirm(user)
    await user.clear(garageTarget())
    await user.type(garageTarget(), '5')

    // When the user presses Apply
    await user.click(applyButton())

    // Then the converted amount is read only, and typing does nothing
    expect(garageTarget()).toHaveAttribute('readonly')
    await user.type(garageTarget(), '9')
    expect(garageTarget()).toHaveValue(5)
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
})

describe('QuickUpdateDialog — the form lock', () => {
  function deferred() {
    let resolve!: () => void
    let reject!: (err: unknown) => void
    const promise = new Promise<void>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  const renderWithClose = (
    onSubmit: (updates: QuickUpdatePayload) => Promise<void>,
    onClose = vi.fn(),
  ) =>
    render(
      <QuickUpdateDialog
        item={makeItem({ consumeAmount: 1 })}
        isOpen={true}
        onClose={onClose}
        onSubmit={onSubmit}
        settingsAccess={EDITABLE_SETTINGS}
      />,
    )

  it('user sees the fields read only while the save waits', async () => {
    // Given a save that does not end yet
    const user = userEvent.setup()
    const onSubmit = vi.fn(() => new Promise<void>(() => {}))
    renderWithClose(onSubmit)
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))

    // When the user presses Update
    await user.click(updateButton())

    // Then the numbers are read only, the buttons are off, and Update spins
    expect(packedInput()).toHaveAttribute('readonly')
    expect(packedInput()).not.toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Increase packed' }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
    expect(updateButton().querySelector('.animate-spin')).not.toBeNull()
    // And typing does nothing
    await user.type(packedInput(), '7')
    expect(packedInput()).toHaveValue(2)
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('user sees Escape not close the dialog while the save waits', async () => {
    // Given a stock change, and a save that does not end yet
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderWithClose(
      vi.fn(() => new Promise<void>(() => {})),
      onClose,
    )
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    await user.click(updateButton())

    // When the user presses Escape
    await user.keyboard('{Escape}')

    // Then the dialog stays open
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('user whose save is refused can fix the text and save again', async () => {
    // Given a stock change, and a save that will be refused
    const user = userEvent.setup()
    const first = deferred()
    const onSubmit = vi
      .fn<(updates: QuickUpdatePayload) => Promise<void>>()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValueOnce(undefined)
    renderWithClose(onSubmit)
    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    await user.click(updateButton())
    expect(packedInput()).toHaveAttribute('readonly')

    // When the save is refused
    await act(async () => {
      first.reject(new Error('refused'))
      await first.promise.catch(() => {})
    })

    // Then the number is kept and editable again
    expect(packedInput()).toHaveValue(2)
    expect(packedInput()).not.toHaveAttribute('readonly')
    // And the user can fix it and save again
    await user.clear(packedInput())
    await user.type(packedInput(), '3')
    await user.click(updateButton())
    expect(onSubmit).toHaveBeenCalledTimes(2)
    expect(elementAt(onSubmit.mock.calls, 1)[0].packedQuantity).toBe(3)
  })
})

describe('QuickUpdateDialog — the Move button (move stock M2.5)', () => {
  const renderWithMove = () => {
    const moveAction = vi.fn(
      (state: { disabled: boolean; disabledHint?: string }) => (
        <button type="button" disabled={state.disabled}>
          Move…
        </button>
      ),
    )
    render(
      <QuickUpdateDialog
        item={makeItem({ packedQuantity: 2 })}
        isOpen={true}
        onClose={() => {}}
        onSubmit={async () => {}}
        settingsAccess={EDITABLE_SETTINGS}
        moveAction={moveAction}
      />,
    )
    return moveAction
  }

  it('user sees Move on while the dialog has no edits', () => {
    // Given the dialog with no edits
    renderWithMove()

    // Then Move is on
    expect(screen.getByRole('button', { name: 'Move…' })).toBeEnabled()
  })

  it('user sees Move off, with the reason, once a number changed', async () => {
    // Given the dialog
    const user = userEvent.setup()
    const moveAction = renderWithMove()

    // When the user changes the packed amount
    await user.click(screen.getByRole('button', { name: /increase packed/i }))

    // Then Move is off and says why: a move would not carry the edit
    expect(screen.getByRole('button', { name: 'Move…' })).toBeDisabled()
    expect(moveAction).toHaveBeenLastCalledWith({
      disabled: true,
      disabledHint: 'Save or discard your changes before you move stock.',
    })
  })
})
