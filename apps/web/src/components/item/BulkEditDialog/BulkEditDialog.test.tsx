import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { BulkUpdateItemsBatchInput } from '@/db/operations'
import type { BulkEditAccess } from '@/hooks/useBulkItemEdit'
import i18n from '@/i18n'
import type { BulkItem } from '@/lib/bulkItemEdit'
import { BulkLimitError, MAX_BULK_CONVERSIONS } from '@/lib/bulkUpdateErrors'
import {
  bulkItem,
  editableAccess,
  gramsItem,
  HOME,
  linkCatalog,
  memberAccess,
  OFFICE,
  stockRow,
} from '@/test/bulkEditAccess'
import { callArgs } from '@/test/narrow'
import { BulkEditDialog } from '.'

function renderDialog({
  items,
  access = editableAccess(),
  onSave = vi.fn(async (_input: BulkUpdateItemsBatchInput) => {}),
}: {
  items: BulkItem[]
  access?: BulkEditAccess
  onSave?: (input: BulkUpdateItemsBatchInput) => Promise<void>
}) {
  const onClose = vi.fn()
  render(
    <BulkEditDialog
      items={items}
      isOpen
      onClose={onClose}
      access={access}
      onSave={onSave}
    />,
  )
  return { onSave, onClose }
}

// Three items that differ in every field the dialog shows
const DIFFERENT = [
  bulkItem('rice', {
    targetQuantity: 2,
    refillThreshold: 1,
    isActive: true,
    consumable: true,
    consumeAmount: 1,
    packageUnitNames: { en: 'bag' },
    expirationMode: 'disabled',
    expirationThreshold: 2,
  }),
  bulkItem('salt', {
    targetQuantity: 3,
    refillThreshold: 2,
    isActive: false,
    consumable: false,
    consumeAmount: 2,
    packageUnitNames: { en: 'box' },
    expirationMode: 'date',
    expirationThreshold: 3,
  }),
  bulkItem('flour', {
    targetQuantity: 4,
    refillThreshold: 0,
    isActive: true,
    consumable: true,
    consumeAmount: 3,
    packageUnitNames: { en: 'sack' },
    expirationMode: 'days from purchase',
    estimatedDueDays: 30,
    expirationThreshold: 4,
  }),
]

const refillField = () =>
  screen.getByRole('spinbutton', { name: /refill threshold/i })
const targetField = () =>
  screen.getByRole('spinbutton', { name: /target quantity/i })
const updateButton = () => screen.getByRole('button', { name: 'Update' })

async function pressUpdateAndApply(user: ReturnType<typeof userEvent.setup>) {
  await user.click(updateButton())
  const confirm = await screen.findByRole('alertdialog')
  await user.click(within(confirm).getByRole('button', { name: 'Apply' }))
}

describe('BulkEditDialog', () => {
  it('user sees the title with the count and three sections', () => {
    renderDialog({ items: DIFFERENT })
    expect(
      screen.getByRole('heading', { name: 'Edit 3 items' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'At Home only' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Only at Home.')).toBeNull()
    expect(
      screen.getByRole('heading', {
        name: 'Stock Settings (applies to every location)',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        name: 'Advanced Stock Settings (applies to every location)',
      }),
    ).toBeInTheDocument()
  })

  it('user sees Target and Refill in one quick edit grid, with Reset in column 3', async () => {
    // Given three items, with Refill changed so its Reset shows
    const user = userEvent.setup()
    renderDialog({ items: DIFFERENT })
    await user.type(refillField(), '4')

    // Then both steppers sit in the SAME 3-column grid as quick edit
    const grid = targetField().closest('.grid')
    expect(grid).toHaveClass('grid-cols-[auto_auto_auto]')
    expect(refillField().closest('.grid')).toBe(grid)

    // And each row is label, stepper, end cell: Refill's Reset is the third
    // cell of its row, Target's end cell is empty (nothing changed there)
    const cells = Array.from((grid as HTMLElement).children)
    const reset = screen.getByRole('button', { name: 'Reset Refill threshold' })
    const refillStepper = cells.find((cell) => cell.contains(refillField()))
    const targetStepper = cells.find((cell) => cell.contains(targetField()))
    expect(cells.indexOf(reset)).toBe(
      cells.indexOf(refillStepper as Element) + 1,
    )
    expect(cells.indexOf(reset) % 3).toBe(2)
    const targetEnd = cells[cells.indexOf(targetStepper as Element) + 1]
    expect(targetEnd?.childNodes).toHaveLength(0)
  })

  it('user sees the three section headings left-aligned, with a line above each one but the first', () => {
    renderDialog({ items: DIFFERENT })
    const heading = (name: string) =>
      screen.getByRole('heading', { level: 3, name })
    // The first heading has nothing above it: no line
    const first = heading('At Home only')
    expect(first).toHaveClass('text-left')
    expect(first).not.toHaveClass('border-t')
    // The later headings follow the fields above them: a line each
    for (const name of [
      'Stock Settings (applies to every location)',
      'Advanced Stock Settings (applies to every location)',
    ]) {
      expect(heading(name)).toHaveClass('text-left', 'border-t')
    }
  })

  it('user sees Mixed in a field where the picked items differ', () => {
    renderDialog({ items: DIFFERENT })
    // A Mixed number field is empty, with the placeholder and the
    // description "Mixed" (a placeholder is not a label)
    expect(refillField()).toHaveValue(null)
    expect(refillField()).toHaveAttribute('placeholder', 'Mixed')
    expect(refillField()).toHaveAccessibleDescription(/mixed/i)
    expect(
      screen.getByRole('switch', { name: 'Consumable' }),
    ).toHaveAccessibleDescription(/mixed/i)
  })

  it('user who changes only Refill sends only Refill, at the active location', async () => {
    // Given three items that differ in every field
    const user = userEvent.setup()
    const { onSave } = renderDialog({ items: DIFFERENT })

    // When Refill is set to 4 and Update, then Apply, is pressed
    await user.type(refillField(), '4')
    await pressUpdateAndApply(user)

    // Then the save gets the ids, the location and Refill, and nothing else
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(callArgs(vi.mocked(onSave).mock, 0)[0]).toStrictEqual({
      itemIds: ['rice', 'salt', 'flour'],
      stock: { refillThreshold: 4 },
      locationId: HOME,
    })
  })

  it('user can press Enter in a field to Update, and the confirm opens', async () => {
    // Given a changed Refill
    const user = userEvent.setup()
    const { onSave } = renderDialog({ items: DIFFERENT })
    await user.type(refillField(), '4')

    // When they press Enter in the field
    await user.keyboard('{Enter}')

    // Then Update runs: the confirm opens, and nothing is saved yet
    const confirm = await screen.findByRole('alertdialog')
    expect(onSave).not.toHaveBeenCalled()
    await user.click(within(confirm).getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
  })

  it('user who presses Enter while nothing changed gets no confirm', async () => {
    const user = userEvent.setup()
    renderDialog({ items: DIFFERENT })
    expect(updateButton()).toBeDisabled()
    await user.click(refillField())
    await user.keyboard('{Enter}')
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('user can put a changed field back to "not changed" with Reset', async () => {
    const user = userEvent.setup()
    renderDialog({ items: DIFFERENT })

    // Given Refill changed
    await user.type(refillField(), '4')
    expect(updateButton()).toBeEnabled()

    // When Reset is pressed
    await user.click(
      screen.getByRole('button', { name: 'Reset Refill threshold' }),
    )

    // Then the field is Mixed again, and there is nothing to update
    expect(refillField()).toHaveValue(null)
    expect(refillField()).toHaveAttribute('placeholder', 'Mixed')
    expect(updateButton()).toBeDisabled()
    expect(
      screen.queryByRole('button', { name: 'Reset Refill threshold' }),
    ).not.toBeInTheDocument()
  })

  it('user sees the three numbers off with a note for items in g and ml', () => {
    renderDialog({
      items: [
        gramsItem('flour'),
        gramsItem('milk', { measurementUnitNames: { en: 'ml' } }),
      ],
    })
    expect(targetField()).toBeDisabled()
    expect(refillField()).toBeDisabled()
    expect(
      screen.getByRole('spinbutton', { name: /amount per consume/i }),
    ).toBeDisabled()
    expect(targetField()).toHaveAccessibleDescription(
      /tracked in different units/i,
    )
  })

  it('user can set one Target for a bag item and a bottle item (packs)', async () => {
    const user = userEvent.setup()
    const { onSave } = renderDialog({
      items: [
        bulkItem('rice', { packageUnitNames: { en: 'bag' } }),
        bulkItem('juice', { packageUnitNames: { en: 'bottle' } }),
      ],
    })
    // The label says "packs": the package names differ
    expect(targetField()).toBeEnabled()
    expect(screen.getAllByText('(packs)').length).toBeGreaterThan(0)

    await user.clear(targetField())
    await user.type(targetField(), '5')
    await pressUpdateAndApply(user)

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(callArgs(vi.mocked(onSave).mock, 0)[0].stock).toStrictEqual({
      targetQuantity: 5,
    })
  })

  it('user who changes Consumable sees the numbers turned off, and the typed number dropped', async () => {
    const user = userEvent.setup()
    const { onSave } = renderDialog({
      items: [bulkItem('rice'), bulkItem('salt')],
    })

    // Given a Target typed first
    await user.clear(targetField())
    await user.type(targetField(), '9')

    // When Consumable is changed
    await user.click(screen.getByRole('switch', { name: 'Consumable' }))

    // Then the numbers are off with the note, and the Target is not changed
    expect(targetField()).toBeDisabled()
    expect(targetField()).toHaveValue(2)
    expect(targetField()).toHaveAccessibleDescription(
      /change consumable first/i,
    )

    // And the save sends no number
    await pressUpdateAndApply(user)
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    const input = callArgs(vi.mocked(onSave).mock, 0)[0]
    expect(input.stock).toBeUndefined()
    expect(input.settings).toStrictEqual({ consumable: false })
  })

  it('a household member sees only "At {location}" and the note, and no catalog field', () => {
    renderDialog({ items: DIFFERENT, access: memberAccess() })

    // Something present first: the location section and its fields
    expect(
      screen.getByRole('heading', { name: 'At Home only' }),
    ).toBeInTheDocument()
    expect(refillField()).toBeInTheDocument()
    expect(
      screen.getByText(
        'Only a household owner or manager can change item settings.',
      ),
    ).toBeInTheDocument()
    // Then the catalog sections are not in the DOM at all
    expect(
      screen.queryByRole('switch', { name: 'Consumable' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', {
        name: 'Stock Settings (applies to every location)',
      }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', {
        name: 'Advanced Stock Settings (applies to every location)',
      }),
    ).not.toBeInTheDocument()
  })

  describe('Consumable off with converted amounts (B13, B14)', () => {
    // An item in grams with a fraction of a pack at two locations
    const flour = gramsItem('flour')
    const stocks = new Map([
      [
        'flour',
        [
          stockRow('flour', HOME, {
            unpackedQuantity: 250,
            targetQuantity: 750,
            refillThreshold: 250,
          }),
          stockRow('flour', OFFICE, {
            unpackedQuantity: 0,
            targetQuantity: 1250,
            refillThreshold: 500,
          }),
        ],
      ],
    ])

    it('user sees the converted amounts of every location, then the confirm', async () => {
      const user = userEvent.setup()
      const { onSave } = renderDialog({
        items: [flour, bulkItem('rice')],
        access: editableAccess({ stocksByItem: stocks }),
      })

      // When Consumable is turned off and Update is pressed
      await user.click(screen.getByRole('switch', { name: 'Consumable' }))
      await user.click(updateButton())

      // Then the step lists the item, with one row per location
      const step = await screen.findByRole('alertdialog', {
        name: 'Converted amounts',
      })
      expect(
        within(step).getByRole('heading', { name: 'flour' }),
      ).toBeInTheDocument()
      expect(
        within(step).getByRole('spinbutton', {
          name: /new target quantity at home/i,
        }),
      ).toHaveValue(2)
      expect(
        within(step).getByRole('spinbutton', {
          name: /new target quantity at office/i,
        }),
      ).toHaveValue(3)

      // When the Office target is changed and Next, then Apply, is pressed
      const office = within(step).getByRole('spinbutton', {
        name: /new target quantity at office/i,
      })
      await user.clear(office)
      await user.type(office, '4')
      await user.click(within(step).getByRole('button', { name: 'Next' }))
      const confirm = await screen.findByRole('alertdialog', {
        name: 'Change 2 items?',
      })
      await user.click(within(confirm).getByRole('button', { name: 'Apply' }))

      // Then every row is sent, with the typed number, and flour moves to
      // packages
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
      const input = callArgs(vi.mocked(onSave).mock, 0)[0]
      expect(input.settings).toStrictEqual({ consumable: false })
      expect(input.perItem).toStrictEqual([
        { itemId: 'flour', targetUnit: 'package', consumeAmount: 0.2 },
      ])
      expect(input.stockConversions).toStrictEqual([
        {
          itemId: 'flour',
          locationId: HOME,
          quantities: {
            unpackedQuantity: 0,
            targetQuantity: 2,
            refillThreshold: 1,
          },
        },
        {
          itemId: 'flour',
          locationId: OFFICE,
          quantities: {
            unpackedQuantity: 0,
            targetQuantity: 4,
            refillThreshold: 1,
          },
        },
      ])
    })

    it('user who tries again after a failed save finds the numbers typed in the step (review L4)', async () => {
      // Given a save that fails
      const user = userEvent.setup()
      const onSave = vi.fn(async () => {
        throw new Error('refused')
      })
      renderDialog({
        items: [flour, bulkItem('rice')],
        access: editableAccess({ stocksByItem: stocks }),
        onSave,
      })
      await user.click(screen.getByRole('switch', { name: 'Consumable' }))
      await user.click(updateButton())
      const step = await screen.findByRole('alertdialog', {
        name: 'Converted amounts',
      })
      const office = within(step).getByRole('spinbutton', {
        name: /new target quantity at office/i,
      })
      await user.clear(office)
      await user.type(office, '4')
      await user.click(within(step).getByRole('button', { name: 'Next' }))
      const confirm = await screen.findByRole('alertdialog', {
        name: 'Change 2 items?',
      })
      await user.click(within(confirm).getByRole('button', { name: 'Apply' }))
      expect(
        await screen.findByText('Could not save the change. Please try again.'),
      ).toBeInTheDocument()

      // When Update is pressed again
      await user.click(updateButton())

      // Then the Office target is still the typed 4, not the suggestion 3
      const again = await screen.findByRole('alertdialog', {
        name: 'Converted amounts',
      })
      expect(
        within(again).getByRole('spinbutton', {
          name: /new target quantity at office/i,
        }),
      ).toHaveValue(4)
    })

    it('user who presses Next lands on the confirm, with the focus in it (review L5)', async () => {
      const user = userEvent.setup()
      renderDialog({
        items: [flour, bulkItem('rice')],
        access: editableAccess({ stocksByItem: stocks }),
      })
      await user.click(screen.getByRole('switch', { name: 'Consumable' }))
      await user.click(updateButton())
      const step = await screen.findByRole('alertdialog', {
        name: 'Converted amounts',
      })
      await user.click(within(step).getByRole('button', { name: 'Next' }))

      // The confirm's Cancel has the focus: Enter right away never applies
      const confirm = await screen.findByRole('alertdialog', {
        name: 'Change 2 items?',
      })
      await waitFor(() =>
        expect(
          within(confirm).getByRole('button', { name: 'Cancel' }),
        ).toHaveFocus(),
      )
    })

    it('a location the person may only view locks the step', async () => {
      const user = userEvent.setup()
      renderDialog({
        items: [flour],
        access: editableAccess({
          stocksByItem: stocks,
          canEditLocation: (id) => id !== OFFICE,
        }),
      })
      await user.click(screen.getByRole('switch', { name: 'Consumable' }))
      await user.click(updateButton())

      const step = await screen.findByRole('alertdialog', {
        name: 'Converted amounts',
      })
      expect(
        within(step).getByText('You can view Office, but not change it.'),
      ).toBeInTheDocument()
      expect(within(step).getByRole('button', { name: 'Next' })).toBeDisabled()
    })
  })

  it('user sees the groups and every picked name in the confirm; 12 items show 10 and "and 2 more"', async () => {
    const user = userEvent.setup()
    const items = Array.from({ length: 12 }, (_, i) =>
      bulkItem(`item ${String(i + 1).padStart(2, '0')}`),
    )
    renderDialog({ items })

    // Given a location field and a catalog field changed (not Refill: a
    // Consumable change drops a typed number, B12)
    await user.click(screen.getByRole('switch', { name: 'Active at Home' }))
    await user.click(screen.getByRole('switch', { name: 'Consumable' }))
    await user.click(updateButton())

    const confirm = await screen.findByRole('alertdialog')
    // The title says the count; no sentence repeats it (owner request
    // 2026-12-06). A present thing first: the title
    expect(confirm).toHaveAccessibleName('Change 12 items?')
    expect(within(confirm).queryByText(/This changes/)).toBeNull()
    // The "Changes at Home" heading says it is only this location; the
    // catalog heading says every location. No separate line says it
    const atHome = within(confirm).getByRole('heading', {
      name: 'Changes at Home only',
    })
    expect(within(confirm).queryByText('Only at Home.')).toBeNull()
    const stockSettings = within(confirm).getByRole('heading', {
      name: 'Changes for every location',
    })
    expect(within(confirm).queryByText('In every location.')).toBeNull()
    const itemsHeading = within(confirm).getByRole('heading', {
      name: 'Items to change',
    })
    // The first group heading has nothing above it: no line. The later
    // ones have a line (owner request 2026-12-06)
    expect(atHome).toHaveClass('text-left')
    expect(atHome).not.toHaveClass('border-t')
    expect(stockSettings).toHaveClass('text-left', 'border-t')
    expect(itemsHeading).toHaveClass('text-left', 'border-t')
    // The names: the first 10, then "and 2 more"
    const names = within(confirm).getByRole('list', {
      name: 'Items to change',
    })
    expect(within(names).getAllByRole('listitem')).toHaveLength(11)
    expect(within(names).getByText('item 10')).toBeInTheDocument()
    expect(within(names).queryByText('item 11')).not.toBeInTheDocument()
    expect(within(names).getByText('and 2 more')).toBeInTheDocument()
  })

  it('Update is off while the recipes are loading', async () => {
    const user = userEvent.setup()
    renderDialog({
      items: DIFFERENT,
      access: editableAccess({ recipes: undefined }),
    })
    await user.type(refillField(), '4')
    // Something changed, but the reads are not done
    expect(
      screen.getByRole('button', { name: 'Reset Refill threshold' }),
    ).toBeInTheDocument()
    expect(updateButton()).toBeDisabled()
  })

  // The dialog's `isOpen` belongs to the caller, so "the dialog stays open"
  // cannot fail here; what the dialog itself decides is the message and the
  // kept values (review of tasks B.5 and B.6).
  it('a failed save shows a message and keeps the typed values', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(async () => {
      throw new Error('refused')
    })
    renderDialog({ items: DIFFERENT, onSave })

    await user.type(refillField(), '4')
    await pressUpdateAndApply(user)

    expect(
      await screen.findByText('Could not save the change. Please try again.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(refillField()).toHaveValue(4)
    expect(updateButton()).toBeEnabled()
  })

  it('user applies to the items the confirm shows, even when one leaves the list meanwhile (review M2)', async () => {
    // Given Refill changed for rice, salt and flour, and the confirm open
    const user = userEvent.setup()
    const onSave = vi.fn(async (_input: BulkUpdateItemsBatchInput) => {})
    const props = {
      isOpen: true,
      onClose: vi.fn(),
      access: editableAccess(),
      onSave,
    }
    const { rerender } = render(<BulkEditDialog {...props} items={DIFFERENT} />)
    await user.type(refillField(), '4')
    await user.click(updateButton())
    const confirm = await screen.findByRole('alertdialog')

    // When flour leaves the picked items (a live update) before Apply
    rerender(<BulkEditDialog {...props} items={DIFFERENT.slice(0, 2)} />)

    // Then the confirm still names flour, and Apply sends what it named
    expect(confirm).toHaveAccessibleName('Change 3 items?')
    expect(within(confirm).getByText('flour')).toBeInTheDocument()
    await user.click(within(confirm).getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(callArgs(onSave.mock, 0)[0].itemIds).toEqual([
      'rice',
      'salt',
      'flour',
    ])
  })

  // Main session review M1 of tasks B.7 and B.8: the location Update took is
  // the one Apply writes, even when the active location changes meanwhile.
  it('user applies at the location the confirm showed, even when the active location changes', async () => {
    // Given Refill changed at Home, and the confirm open
    const user = userEvent.setup()
    const onSave = vi.fn(async (_input: BulkUpdateItemsBatchInput) => {})
    const props = { isOpen: true, onClose: vi.fn(), onSave, items: DIFFERENT }
    const { rerender } = render(
      <BulkEditDialog {...props} access={editableAccess()} />,
    )
    await user.type(refillField(), '4')
    await user.click(updateButton())
    const confirm = await screen.findByRole('alertdialog')

    // When the active location becomes Office before Apply
    rerender(
      <BulkEditDialog
        {...props}
        access={editableAccess({ locationId: OFFICE, locationName: 'Office' })}
      />,
    )

    // Then the confirm still names Home, where Apply writes
    expect(
      within(confirm).getByText('Changes at Home only'),
    ).toBeInTheDocument()
    expect(within(confirm).queryByText('Only at Home.')).toBeNull()
    expect(within(confirm).queryByText(/Office/)).toBeNull()
    await user.click(within(confirm).getByRole('button', { name: 'Apply' }))

    // And the save writes at Home
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(callArgs(onSave.mock, 0)[0].locationId).toBe(HOME)
  })

  // Main session review L2 of tasks B.7 and B.8
  it('Update is off when a live update leaves no picked item', async () => {
    const user = userEvent.setup()
    const props = {
      isOpen: true,
      onClose: vi.fn(),
      access: editableAccess(),
      onSave: vi.fn(async () => {}),
    }
    const { rerender } = render(
      <BulkEditDialog {...props} items={[bulkItem('rice')]} />,
    )
    await user.type(refillField(), '4')
    expect(updateButton()).toBeEnabled()

    // When the only picked item leaves the list
    rerender(<BulkEditDialog {...props} items={[]} />)

    // Then Update is off, and no "too large" message shows
    expect(updateButton()).toBeDisabled()
    expect(screen.queryByText(/too large/i)).toBeNull()
  })

  // Main session review L3 of tasks B.7 and B.8
  it('user sees that the stock is loading until the fresh read answers', () => {
    const props = {
      isOpen: true,
      onClose: vi.fn(),
      onSave: vi.fn(async () => {}),
      items: [bulkItem('rice')],
    }
    const { rerender } = render(
      <BulkEditDialog
        {...props}
        access={editableAccess({ stocksByItem: undefined })}
      />,
    )
    expect(screen.getByText('Loading the stock…')).toBeInTheDocument()

    rerender(<BulkEditDialog {...props} access={editableAccess()} />)
    expect(screen.queryByText('Loading the stock…')).toBeNull()
  })

  it('Update is off when the only typed field is a number a live update turned off (review L3)', async () => {
    // Given Target typed for two items in packages
    const user = userEvent.setup()
    const props = {
      isOpen: true,
      onClose: vi.fn(),
      access: editableAccess(),
      onSave: vi.fn(async () => {}),
    }
    const { rerender } = render(
      <BulkEditDialog
        {...props}
        items={[bulkItem('rice'), bulkItem('salt')]}
      />,
    )
    await user.type(targetField(), '5')
    expect(updateButton()).toBeEnabled()

    // When a live update moves one item to g and the other to ml
    rerender(
      <BulkEditDialog
        {...props}
        items={[
          gramsItem('rice'),
          gramsItem('salt', { measurementUnitNames: { en: 'ml' } }),
        ]}
      />,
    )

    // Then the number is off, and there is nothing left to update
    expect(targetField()).toBeDisabled()
    expect(updateButton()).toBeDisabled()
  })

  describe('the expiration fields (review of tasks B.5 and B.6)', () => {
    async function intoDaysMode(user: ReturnType<typeof userEvent.setup>) {
      await user.click(
        screen.getByRole('combobox', { name: 'Calculate Expiration based on' }),
      )
      await user.click(
        await screen.findByRole('option', { name: /days from purchase/i }),
      )
    }

    it('user moving items into days from purchase must type the days when they differ (review L1)', async () => {
      // Given rice in days mode (7 days) and salt with no expiration (30
      // stored), so Expires in is Mixed
      const user = userEvent.setup()
      const { onSave } = renderDialog({
        items: [
          bulkItem('rice', {
            expirationMode: 'days from purchase',
            estimatedDueDays: 7,
          }),
          bulkItem('salt', { estimatedDueDays: 30 }),
        ],
      })

      // When both move into days from purchase with Expires in left Mixed
      await user.click(
        screen.getByRole('combobox', { name: 'Calculate Expiration based on' }),
      )
      await user.click(
        await screen.findByRole('option', { name: /days from purchase/i }),
      )

      // Then Update is off, and the field says why
      const days = screen.getByRole('spinbutton', { name: /expires in/i })
      expect(updateButton()).toBeDisabled()
      expect(days).toHaveAccessibleDescription(
        expect.stringContaining('Enter the days for these items.'),
      )

      // When 10 is typed, the save sends it for both
      await user.type(days, '10')
      await pressUpdateAndApply(user)
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
      expect(callArgs(vi.mocked(onSave).mock, 0)[0].settings).toStrictEqual({
        expirationMode: 'days from purchase',
        estimatedDueDays: 10,
      })
    })

    // Main session review L1 of tasks B.7 and B.8: a digit typed and
    // deleted leaves '' in the draft. That must still ask for the days, not
    // send `estimatedDueDays: null`.
    it('user who types the days and deletes them must still type the days', async () => {
      const user = userEvent.setup()
      renderDialog({
        items: [
          bulkItem('rice', {
            expirationMode: 'days from purchase',
            estimatedDueDays: 7,
          }),
          bulkItem('salt', { estimatedDueDays: 30 }),
        ],
      })
      await user.click(
        screen.getByRole('combobox', { name: 'Calculate Expiration based on' }),
      )
      await user.click(
        await screen.findByRole('option', { name: /days from purchase/i }),
      )
      const days = screen.getByRole('spinbutton', { name: /expires in/i })
      await user.type(days, '5')
      await user.clear(days)

      expect(updateButton()).toBeDisabled()
      expect(days).toHaveAccessibleDescription(
        expect.stringContaining('Enter the days for these items.'),
      )
    })

    it('user leaving days from purchase sends estimatedDueDays: null (B18)', async () => {
      const user = userEvent.setup()
      const { onSave } = renderDialog({
        items: [
          bulkItem('rice', {
            expirationMode: 'days from purchase',
            estimatedDueDays: 7,
          }),
          bulkItem('salt', {
            expirationMode: 'days from purchase',
            estimatedDueDays: 7,
          }),
        ],
      })
      await user.click(
        screen.getByRole('combobox', { name: 'Calculate Expiration based on' }),
      )
      await user.click(
        await screen.findByRole('option', { name: 'No expiration' }),
      )
      await pressUpdateAndApply(user)

      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
      expect(callArgs(vi.mocked(onSave).mock, 0)[0].settings).toStrictEqual({
        expirationMode: 'disabled',
        estimatedDueDays: null,
      })
    })

    it('an invalid Expires in keeps Update off and is named by its input', async () => {
      const user = userEvent.setup()
      renderDialog({ items: [bulkItem('rice'), bulkItem('salt')] })
      await intoDaysMode(user)
      const days = screen.getByRole('spinbutton', { name: /expires in/i })
      await user.type(days, '0')

      expect(updateButton()).toBeDisabled()
      expect(days).toHaveAttribute('aria-invalid', 'true')
      expect(days).toHaveAccessibleDescription(
        'Enter a whole number of days, 1 or more.',
      )
    })

    it('user sees settings from both form sections under ONE "Changes for every location" heading', async () => {
      const user = userEvent.setup()
      renderDialog({ items: [bulkItem('rice'), bulkItem('salt')] })
      // An Advanced Stock Settings field (the expiration mode) and a Stock
      // Settings field (Amount per Consume) both change
      await intoDaysMode(user)
      await user.type(
        screen.getByRole('spinbutton', { name: /expires in/i }),
        '7',
      )
      const consume = screen.getByLabelText(/^amount per consume/i)
      await user.clear(consume)
      await user.type(consume, '2')
      await user.click(updateButton())

      const confirm = await screen.findByRole('alertdialog')
      // One heading, no per-section heading (owner text, 2026-12-06)
      const heading = within(confirm).getByRole('heading', {
        name: 'Changes for every location',
      })
      expect(
        within(confirm).getAllByRole('heading', {
          name: 'Changes for every location',
        }),
      ).toHaveLength(1)
      expect(
        within(confirm).queryByRole('heading', { name: /Stock Settings/ }),
      ).toBeNull()
      // Its list holds the fields of both sections, Stock Settings first
      const list = heading.nextElementSibling as HTMLElement
      const fields = within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent)
      expect(fields).toEqual([
        'Amount per Consume',
        'Calculate Expiration based on',
        'Expires in',
      ])
    })

    it('an invalid Warning in keeps Update off', async () => {
      const user = userEvent.setup()
      renderDialog({ items: [bulkItem('rice'), bulkItem('salt')] })
      await intoDaysMode(user)
      await user.type(
        screen.getByRole('spinbutton', { name: /expires in/i }),
        '7',
      )
      expect(updateButton()).toBeEnabled()
      await user.type(
        screen.getByRole('spinbutton', { name: /warning in/i }),
        '1.5',
      )

      expect(updateButton()).toBeDisabled()
      expect(
        screen.getByRole('spinbutton', { name: /warning in/i }),
      ).toHaveAttribute('aria-invalid', 'true')
    })
  })

  it('user who changes the package unit sends the whole unit map', async () => {
    const user = userEvent.setup()
    const { onSave } = renderDialog({
      items: [bulkItem('rice'), bulkItem('salt')],
    })
    const unit = screen.getByRole('combobox', { name: /^package unit$/i })
    await user.clear(unit)
    await user.type(unit, 'tin')
    await user.keyboard('{Escape}')
    await pressUpdateAndApply(user)

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(callArgs(vi.mocked(onSave).mock, 0)[0].settings).toStrictEqual({
      packageUnitNames: { en: 'tin' },
    })
  })

  it('user who changes the consume amount also sends the new recipe amounts (B17)', async () => {
    // Given rice in a recipe, 3 per cook at 1 per consume
    const user = userEvent.setup()
    const { onSave } = renderDialog({
      items: [bulkItem('rice'), bulkItem('salt')],
      access: editableAccess({
        recipes: [
          {
            id: 'bread',
            name: 'Bread',
            names: { en: 'Bread' },
            items: [{ itemId: 'rice', defaultAmount: 3 }],
            createdAt: new Date(0),
            updatedAt: new Date(0),
          },
        ],
      }),
    })

    // When Amount per Consume is set to 2 (3 snaps to 4)
    const consume = screen.getByRole('spinbutton', {
      name: /amount per consume/i,
    })
    await user.clear(consume)
    await user.type(consume, '2')
    await pressUpdateAndApply(user)

    // Then the input carries the recipe list with its new amount
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    const input = callArgs(vi.mocked(onSave).mock, 0)[0]
    expect(input.settings).toStrictEqual({ consumeAmount: 2 })
    expect(input.recipeUpdates).toStrictEqual([
      { recipeId: 'bread', items: [{ itemId: 'rice', defaultAmount: 4 }] },
    ])
  })

  describe('the limits (review M1)', () => {
    const TOO_LARGE =
      'This edit is too large to save at once. Pick fewer items.'

    it('a save refused for its size says so, not "could not save"', async () => {
      const user = userEvent.setup()
      const onSave = vi.fn(async () => {
        throw new BulkLimitError('Pick 1 to 200 items.')
      })
      renderDialog({ items: DIFFERENT, onSave })

      await user.type(refillField(), '4')
      await pressUpdateAndApply(user)

      expect(await screen.findByText(TOO_LARGE)).toBeInTheDocument()
      expect(
        screen.queryByText('Could not save the change. Please try again.'),
      ).toBeNull()
    })

    it('Consumable off with more than 1000 stock rows to convert says so and sends nothing', async () => {
      // Given one item in g with opened stock at 1001 locations
      const user = userEvent.setup()
      const rows = Array.from({ length: MAX_BULK_CONVERSIONS + 1 }, (_, i) =>
        stockRow('flour', `loc-${i}`, { unpackedQuantity: 100 }),
      )
      const { onSave } = renderDialog({
        items: [gramsItem('flour'), gramsItem('rice')],
        access: editableAccess({
          stocksByItem: new Map([['flour', rows]]),
        }),
      })

      // When Consumable is turned off and Update is pressed
      await user.click(screen.getByRole('switch', { name: 'Consumable' }))
      await user.click(updateButton())

      // Then no step opens, the message shows, and nothing is sent
      expect(await screen.findByText(TOO_LARGE)).toBeInTheDocument()
      expect(screen.queryByRole('alertdialog')).toBeNull()
      expect(onSave).not.toHaveBeenCalled()
    })
  })
})

// ── The amounts (bulk edit polish PR C, BP17 to BP19) ──

const packedField = () =>
  screen.getByRole('spinbutton', { name: /^(packed|amount) \(/i })
const queryUnpackedField = () =>
  screen.queryByRole('spinbutton', { name: /^unpacked \(/i })
const UNPACKED_HIDDEN =
  'Unpacked can be changed only when every item is consumable and tracked in one unit.'

describe('BulkEditDialog amounts', () => {
  it('user sees Packed Mixed when the rows differ, and a typed 2 is sent as packedQuantity only', async () => {
    // Given two items with 1 and 3 packs here
    const user = userEvent.setup()
    const { onSave } = renderDialog({
      items: [
        bulkItem('rice', { packedQuantity: 1 }),
        bulkItem('beans', { packedQuantity: 3 }),
      ],
    })
    expect(packedField()).toHaveValue(null)
    expect(packedField()).toHaveAttribute('placeholder', 'Mixed')
    expect(packedField()).toHaveAccessibleDescription(/mixed/i)

    // When Packed is set to 2
    await user.type(packedField(), '2')
    await pressUpdateAndApply(user)

    // Then only Packed is sent, at the active location
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(callArgs(vi.mocked(onSave).mock, 0)[0]).toStrictEqual({
      itemIds: ['rice', 'beans'],
      stock: { packedQuantity: 2 },
      locationId: HOME,
    })
  })

  it('user sees Packed and Unpacked at the top of the "At {location}" grid', () => {
    renderDialog({ items: [bulkItem('rice'), bulkItem('beans')] })
    const grid = targetField().closest('.grid') as HTMLElement
    const inputs = within(grid).getAllByRole('spinbutton')
    expect(inputs.map((i) => i.getAttribute('aria-label'))).toEqual([
      'Packed (bag)',
      'Unpacked (bag)',
      'Target quantity (bag)',
      'Refill threshold (bag)',
    ])
  })

  it('user sees "Amount" when no item is consumable, "Packed" otherwise', () => {
    const { unmount } = render(
      <BulkEditDialog
        items={[
          bulkItem('hammer', { consumable: false }),
          bulkItem('saw', { consumable: false }),
        ]}
        isOpen
        onClose={vi.fn()}
        access={editableAccess()}
        onSave={vi.fn(async () => {})}
      />,
    )
    expect(
      screen.getByRole('spinbutton', { name: 'Amount (bag)' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Decrease amount' }),
    ).toBeInTheDocument()
    unmount()

    renderDialog({
      items: [bulkItem('rice'), bulkItem('hammer', { consumable: false })],
    })
    expect(
      screen.getByRole('spinbutton', { name: 'Packed (bag)' }),
    ).toBeInTheDocument()
  })

  it('user sees Unpacked hidden, with the reason, for items in g and ml', () => {
    renderDialog({
      items: [
        gramsItem('flour'),
        gramsItem('milk', { measurementUnitNames: { en: 'ml' } }),
      ],
    })
    // Packed is there and on: a package is a package
    expect(packedField()).toBeEnabled()
    expect(queryUnpackedField()).not.toBeInTheDocument()
    expect(screen.getByText(UNPACKED_HIDDEN)).toBeInTheDocument()
  })

  it('user sees Unpacked in g for two items in g, and can send it', async () => {
    const user = userEvent.setup()
    const { onSave } = renderDialog({
      items: [gramsItem('flour'), gramsItem('sugar')],
    })
    const unpacked = screen.getByRole('spinbutton', { name: 'Unpacked (g)' })
    expect(screen.queryByText(UNPACKED_HIDDEN)).not.toBeInTheDocument()

    await user.clear(unpacked)
    await user.type(unpacked, '0')
    await pressUpdateAndApply(user)

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(callArgs(vi.mocked(onSave).mock, 0)[0].stock).toStrictEqual({
      unpackedQuantity: 0,
    })
  })

  it('user typing 1.5 packs with a non-consumable item sees the whole-number error, and Update is off', async () => {
    const user = userEvent.setup()
    renderDialog({
      items: [bulkItem('rice'), bulkItem('hammer', { consumable: false })],
    })
    await user.clear(packedField())
    await user.type(packedField(), '1.5')
    expect(packedField()).toHaveAccessibleDescription(/whole number/i)
    expect(packedField()).toBeInvalid()
    expect(updateButton()).toBeDisabled()
  })

  it('user who changes Consumable sees Packed and Unpacked off, and the typed amount dropped', async () => {
    const user = userEvent.setup()
    const { onSave } = renderDialog({
      items: [bulkItem('rice'), bulkItem('beans')],
    })
    // Given Packed typed first
    await user.clear(packedField())
    await user.type(packedField(), '4')

    // When Consumable is changed
    await user.click(screen.getByRole('switch', { name: 'Consumable' }))

    // Then both amounts are off with the note, and Packed shows the stored 1
    expect(packedField()).toBeDisabled()
    expect(packedField()).toHaveValue(1)
    expect(packedField()).toHaveAccessibleDescription(
      /change consumable first/i,
    )
    expect(
      screen.getByRole('spinbutton', { name: /^unpacked \(/i }),
    ).toBeDisabled()

    // And the save sends no amount
    await pressUpdateAndApply(user)
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(callArgs(vi.mocked(onSave).mock, 0)[0].stock).toBeUndefined()
  })

  it('user sees Packed in the "At {location}" group of the confirm, with the log note', async () => {
    const user = userEvent.setup()
    renderDialog({ items: [bulkItem('rice'), bulkItem('beans')] })
    await user.clear(packedField())
    await user.type(packedField(), '2')
    await user.click(updateButton())

    const confirm = await screen.findByRole('alertdialog')
    const group = within(confirm)
      .getByRole('heading', { name: 'Changes at Home only' })
      .closest('div') as HTMLElement
    expect(within(group).getByRole('listitem')).toHaveTextContent('Packed')
    expect(
      within(confirm).getByText(
        'Each item whose amount changes gets a stock count entry in its log.',
      ),
    ).toBeInTheDocument()
  })

  it('user who changes only a setting sees its group first in the confirm, with no line above it', async () => {
    const user = userEvent.setup()
    renderDialog({ items: [bulkItem('rice'), bulkItem('beans')] })
    // Only a catalog field changes (no location field)
    await user.click(screen.getByRole('switch', { name: 'Consumable' }))
    await user.click(updateButton())

    const confirm = await screen.findByRole('alertdialog')
    // The Stock Settings group is the first thing: no line above it
    const first = within(confirm).getByRole('heading', {
      name: 'Changes for every location',
    })
    expect(first).not.toHaveClass('border-t')
    expect(
      within(confirm).queryByRole('heading', { name: /^Changes at / }),
    ).toBeNull()
    // The items list after it has a line
    expect(
      within(confirm).getByRole('heading', { name: 'Items to change' }),
    ).toHaveClass('border-t')
  })

  it('user reads the confirm headings in TW', async () => {
    // Given the confirm with a location group and a settings group
    const user = userEvent.setup()
    renderDialog({ items: [bulkItem('rice'), bulkItem('beans')] })
    await user.click(screen.getByRole('switch', { name: 'Active at Home' }))
    await user.click(screen.getByRole('switch', { name: 'Consumable' }))
    await user.click(updateButton())
    const confirm = await screen.findByRole('alertdialog')

    try {
      // When the app language is TW
      await act(() => i18n.changeLanguage('tw'))

      // Then the three headings use the TW text
      for (const name of [
        '只套用到Home的變更',
        '在所有據點的變更',
        '要變更的品項',
      ]) {
        expect(
          await within(confirm).findByRole('heading', { name }),
        ).toBeInTheDocument()
      }
      expect(within(confirm).queryByText(/這會變更/)).toBeNull()
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it('user who changes only Target sees no log note in the confirm', async () => {
    const user = userEvent.setup()
    renderDialog({ items: [bulkItem('rice'), bulkItem('beans')] })
    await user.clear(targetField())
    await user.type(targetField(), '5')
    await user.click(updateButton())
    const confirm = await screen.findByRole('alertdialog')
    // Something present first: the location group
    expect(
      within(confirm).getByRole('heading', {
        name: 'Changes at Home only',
      }),
    ).toBeInTheDocument()
    expect(
      within(confirm).queryByText(/stock count entry/i),
    ).not.toBeInTheDocument()
  })

  it('a household member sees Packed and Unpacked (B21)', () => {
    renderDialog({
      items: [bulkItem('rice'), bulkItem('beans')],
      access: memberAccess(),
    })
    expect(packedField()).toBeEnabled()
    expect(queryUnpackedField()).toBeEnabled()
  })
})

describe('BulkEditDialog — the form lock', () => {
  // While the confirm is open, Radix hides the main dialog from the
  // accessibility tree, so these queries pass `hidden: true`
  const hiddenRefill = () =>
    screen.getByRole('spinbutton', { name: /refill threshold/i, hidden: true })

  it('user sees the fields read only while the save waits', async () => {
    // Given a changed Refill, and a save that does not end yet
    const user = userEvent.setup()
    const onSave = vi.fn(() => new Promise<void>(() => {}))
    const { onClose } = renderDialog({ items: DIFFERENT, onSave })
    await user.type(refillField(), '4')

    // When the user presses Update, then Apply
    await pressUpdateAndApply(user)

    // Then the fields of the dialog are read only (not disabled), the close
    // button is off, and Apply spins
    expect(hiddenRefill()).toHaveAttribute('readonly')
    expect(hiddenRefill()).not.toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Close', hidden: true }),
    ).toBeDisabled()
    const confirm = screen.getByRole('alertdialog')
    const apply = within(confirm).getByRole('button', { name: 'Apply' })
    expect(apply.querySelector('.animate-spin')).not.toBeNull()
    expect(
      within(confirm).getByRole('button', { name: 'Cancel' }),
    ).toBeDisabled()
    // And Escape does nothing
    await user.keyboard('{Escape}')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('user whose save is refused can fix the text and save again', async () => {
    // Given a changed Refill, and a save that will be refused
    const user = userEvent.setup()
    let refuse: (err: unknown) => void = () => {}
    const onSave = vi
      .fn<(input: BulkUpdateItemsBatchInput) => Promise<void>>()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            refuse = reject
          }),
      )
      .mockResolvedValueOnce(undefined)
    renderDialog({ items: DIFFERENT, onSave })
    await user.type(refillField(), '4')
    await pressUpdateAndApply(user)
    expect(hiddenRefill()).toHaveAttribute('readonly')

    // When the save is refused
    await act(async () => {
      refuse(new Error('refused'))
    })

    // Then Refill is kept and editable again
    expect(refillField()).toHaveValue(4)
    expect(refillField()).not.toHaveAttribute('readonly')
    // And the user can fix it and save again
    await user.clear(refillField())
    await user.type(refillField(), '5')
    await pressUpdateAndApply(user)
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2))
    expect(callArgs(vi.mocked(onSave).mock, 1)[0].stock).toStrictEqual({
      refillThreshold: 5,
    })
  })
})

describe('BulkEditDialog — tags and vendors (issue #715)', () => {
  // Two tag types (category, storage), a child tag, and three vendors
  const linkAccess = (extra: Partial<BulkEditAccess> = {}) =>
    editableAccess({ ...linkCatalog(), ...extra })
  // Milk has dairy, fridge and Costco; Yogurt has fridge only
  const items = [
    bulkItem('milk', { tagIds: ['dairy', 'fridge'], vendorIds: ['costco'] }),
    bulkItem('yogurt', { tagIds: ['fridge'] }),
  ]
  const child = () =>
    screen.getByRole('dialog', { name: /^Edit (tags|vendors)$/ })
  const box = (name: string) => within(child()).getByRole('checkbox', { name })
  const openChild = async (
    user: ReturnType<typeof userEvent.setup>,
    button: 'Edit tags' | 'Edit vendors',
  ) => {
    await user.click(screen.getByRole('button', { name: button }))
    return screen.findByRole('dialog', { name: button })
  }

  it('user sees one compact row per section, with "No changes" and an Edit button', () => {
    renderDialog({ items, access: linkAccess() })

    expect(
      screen.getByRole('heading', {
        name: 'Tags (applies to every location)',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Edit tags' }),
    ).toHaveAccessibleDescription('No changes')
    expect(
      screen.getByRole('button', { name: 'Edit vendors' }),
    ).toHaveAccessibleDescription('No changes')
    // The tick list is not in the bulk edit dialog itself
    expect(screen.queryByRole('checkbox', { name: 'dairy' })).toBeNull()
  })

  it('user sees each tag ticked, empty or a dash in the child dialog, grouped by tag type', async () => {
    const user = userEvent.setup()
    renderDialog({ items, access: linkAccess() })
    const dialog = await openChild(user, 'Edit tags')

    const category = within(dialog).getByRole('group', { name: 'category' })
    expect(
      within(category).getByRole('checkbox', { name: 'dairy' }),
    ).toHaveAttribute('aria-checked', 'mixed')
    expect(
      within(category).getByRole('checkbox', { name: 'vegetables' }),
    ).not.toBeChecked()
    const storage = within(dialog).getByRole('group', { name: 'storage' })
    expect(
      within(storage).getByRole('checkbox', { name: 'fridge' }),
    ).toBeChecked()
  })

  it('user taps a dash row: ticked, then empty, then back to the dash', async () => {
    const user = userEvent.setup()
    renderDialog({ items, access: linkAccess() })
    await openChild(user, 'Edit tags')

    await user.click(box('dairy'))
    expect(box('dairy')).toBeChecked()
    await user.click(box('dairy'))
    expect(box('dairy')).toHaveAttribute('aria-checked', 'false')
    await user.click(box('dairy'))
    expect(box('dairy')).toHaveAttribute('aria-checked', 'mixed')
    // Done with nothing changed: still "No changes", Update off
    await user.click(within(child()).getByRole('button', { name: 'Done' }))
    expect(
      screen.getByRole('button', { name: 'Edit tags' }),
    ).toHaveAccessibleDescription('No changes')
    expect(updateButton()).toBeDisabled()
  })

  it('user who presses Done keeps the picks: the summary shows them and the focus is back on Edit tags', async () => {
    const user = userEvent.setup()
    renderDialog({ items, access: linkAccess() })
    await openChild(user, 'Edit tags')
    await user.click(box('vegetables'))
    await user.click(box('fridge'))
    await user.click(within(child()).getByRole('button', { name: 'Done' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Edit tags' })).toBeNull(),
    )
    const edit = screen.getByRole('button', { name: 'Edit tags' })
    expect(edit).toHaveAccessibleDescription('Add: vegetables Remove: fridge')
    await waitFor(() => expect(edit).toHaveFocus())
    expect(updateButton()).toBeEnabled()
    // Open again: the child starts from the kept picks
    await openChild(user, 'Edit tags')
    expect(box('vegetables')).toBeChecked()
  })

  it('user who presses Cancel drops the picks made in the child dialog, and the focus is back on Edit vendors', async () => {
    const user = userEvent.setup()
    renderDialog({ items, access: linkAccess() })
    await openChild(user, 'Edit vendors')
    await user.click(box('iHerb'))
    await user.click(within(child()).getByRole('button', { name: 'Cancel' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Edit vendors' })).toBeNull(),
    )
    const edit = screen.getByRole('button', { name: 'Edit vendors' })
    expect(edit).toHaveAccessibleDescription('No changes')
    await waitFor(() => expect(edit).toHaveFocus())
    expect(updateButton()).toBeDisabled()
  })

  it('user who presses Escape in the child dialog closes only the child', async () => {
    const user = userEvent.setup()
    renderDialog({ items, access: linkAccess() })
    await openChild(user, 'Edit tags')
    await user.click(box('vegetables'))
    await user.keyboard('{Escape}')

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Edit tags' })).toBeNull(),
    )
    expect(
      screen.getByRole('dialog', { name: 'Edit 2 items' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Edit tags' }),
    ).toHaveAccessibleDescription('No changes')
  })

  it('user who gives a tag and takes a vendor away sends only those, and sees them in the confirm', async () => {
    const user = userEvent.setup()
    const { onSave } = renderDialog({ items, access: linkAccess() })

    await openChild(user, 'Edit tags')
    await user.click(box('vegetables'))
    await user.click(box('fridge'))
    await user.click(within(child()).getByRole('button', { name: 'Done' }))
    await openChild(user, 'Edit vendors')
    // Costco is a dash (only Milk has it): a tap ticks, a second empties
    await user.click(box('Costco'))
    await user.click(box('Costco'))
    await user.click(within(child()).getByRole('button', { name: 'Done' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Edit vendors' })).toBeNull(),
    )
    await user.click(updateButton())

    const confirm = await screen.findByRole('alertdialog')
    const addTags = within(confirm).getByText('Add tags').closest('li')
    expect(within(addTags as HTMLElement).getByText('vegetables')).toHaveClass(
      'capitalize',
    )
    const removeTags = within(confirm).getByText('Remove tags').closest('li')
    expect(
      within(removeTags as HTMLElement).getByText('fridge'),
    ).toBeInTheDocument()
    const removeVendors = within(confirm)
      .getByText('Remove vendors')
      .closest('li')
    expect(
      within(removeVendors as HTMLElement).getByText('Costco'),
    ).toHaveClass('normal-case')
    expect(within(confirm).queryByText('Add vendors')).toBeNull()

    await user.click(within(confirm).getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(callArgs(vi.mocked(onSave).mock, 0)[0]).toStrictEqual({
      itemIds: ['milk', 'yogurt'],
      addTagIds: ['vegetables'],
      removeTagIds: ['fridge'],
      removeVendorIds: ['costco'],
    })
  })

  it('user does not send a tag that another tab deleted while the dialog was open', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(async (_input: BulkUpdateItemsBatchInput) => {})
    const { rerender } = render(
      <BulkEditDialog
        items={items}
        isOpen
        onClose={() => {}}
        access={linkAccess()}
        onSave={onSave}
      />,
    )
    await openChild(user, 'Edit tags')
    await user.click(box('vegetables'))
    await user.click(within(child()).getByRole('button', { name: 'Done' }))
    await openChild(user, 'Edit vendors')
    await user.click(box('iHerb'))
    await user.click(within(child()).getByRole('button', { name: 'Done' }))
    // When vegetables is deleted in another tab
    const catalog = linkCatalog()
    rerender(
      <BulkEditDialog
        items={items}
        isOpen
        onClose={() => {}}
        access={linkAccess({
          tags: (catalog.tags ?? []).filter((t) => t.id !== 'vegetables'),
        })}
        onSave={onSave}
      />,
    )
    await pressUpdateAndApply(user)
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(callArgs(vi.mocked(onSave).mock, 0)[0]).toStrictEqual({
      itemIds: ['milk', 'yogurt'],
      addVendorIds: ['iherb'],
    })
  })

  it('a household member sees no tag or vendor section', () => {
    renderDialog({
      items,
      access: linkAccess({ canEditCatalog: false, showMemberNote: true }),
    })
    // Something present first
    expect(refillField()).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', {
        name: 'Tags (applies to every location)',
      }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit vendors' })).toBeNull()
  })
})
