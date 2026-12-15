import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import type { ItemSettingsPlan } from '@/lib/itemSettingsChange'
import type { FilterAxis } from '@/lib/shelfUtils'
import { ShelfFilterPicksDialog } from './ShelfFilterPicksDialog'

const tagAxis: FilterAxis = {
  key: 'tt-cat',
  kind: 'tag',
  typeName: 'Category',
  options: [
    { id: 'dairy', name: 'Dairy', depth: 0 },
    { id: 'frozen', name: 'Frozen', depth: 0 },
  ],
}
const metAxis: FilterAxis = {
  key: 'tt-sto',
  kind: 'tag',
  typeName: 'Storage',
  options: [{ id: 'fridge', name: 'Fridge', depth: 0 }],
  metBy: 'fridge',
}
const vendorAxis: FilterAxis = {
  key: 'vendor',
  kind: 'vendor',
  options: [
    { id: 'v1', name: 'Costco', depth: 0 },
    { id: 'v2', name: '7-Eleven', depth: 0 },
  ],
}
const recipeAxis: FilterAxis = {
  key: 'recipe',
  kind: 'recipe',
  options: [
    { id: 'r1', name: 'Pancakes', depth: 0 },
    { id: 'r2', name: 'Waffles', depth: 0 },
  ],
}

// A rule naming Dairy only: Dairy, then its child Milk, then Milk's child Oat Milk.
const treeAxis: FilterAxis = {
  key: 'tt-cat',
  kind: 'tag',
  typeName: 'Category',
  options: [
    { id: 'dairy', name: 'Dairy', depth: 0 },
    { id: 'milk', name: 'Milk', depth: 1 },
    { id: 'oat-milk', name: 'Oat Milk', depth: 2 },
  ],
}

// The row that holds a radio: the radio's parent element.
const rowOf = (name: string) =>
  screen.getByRole('radio', { name }).parentElement as HTMLElement

describe('ShelfFilterPicksDialog', () => {
  it('user sees child tags indented under the tag the shelf rule names', () => {
    render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[treeAxis]}
        onConfirm={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    )
    // 24px per level; the named tag is not indented
    expect(rowOf('Dairy').style.marginLeft).toBe('')
    expect(rowOf('Milk').style.marginLeft).toBe('24px')
    expect(rowOf('Oat Milk').style.marginLeft).toBe('48px')
  })

  it('user sees the named tag picked when the dialog opens, even with child tags', () => {
    render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[treeAxis]}
        onConfirm={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    )
    expect(screen.getByRole('radio', { name: 'Dairy' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Milk' })).not.toBeChecked()
    expect(screen.getByRole('button', { name: /add/i })).toBeEnabled()
  })

  it('user can pick a child tag, and Add sends that child tag', async () => {
    // Given the dialog with Dairy picked by default
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[treeAxis]}
        onConfirm={onConfirm}
        onOpenChange={vi.fn()}
      />,
    )

    // When the user picks the grandchild and presses Add
    await userEvent.click(screen.getByRole('radio', { name: 'Oat Milk' }))
    await userEvent.click(screen.getByRole('button', { name: /add/i }))

    // Then only the grandchild's id is sent
    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith({ tagIds: ['oat-milk'] }, {}),
    )
  })

  it('user cannot confirm until every open axis has a pick', async () => {
    // Given two open axes, neither picked
    render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[tagAxis, vendorAxis]}
        onConfirm={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    )

    // Then Add is disabled
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled()

    // When only one axis is picked
    await userEvent.click(screen.getByRole('radio', { name: 'Frozen' }))
    // Then Add is still disabled
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled()

    // When the second is picked too
    await userEvent.click(screen.getByRole('radio', { name: 'Costco' }))
    // Then Add is enabled
    expect(screen.getByRole('button', { name: /add/i })).toBeEnabled()
  })

  it('pre-selects an axis that offers exactly one option', async () => {
    // Given one open axis with a single option
    const single: FilterAxis = {
      key: 'vendor',
      kind: 'vendor',
      options: [{ id: 'v1', name: 'Costco', depth: 0 }],
    }
    render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[single]}
        onConfirm={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    )

    // Then it is already chosen and Add is immediately available
    expect(screen.getByRole('radio', { name: 'Costco' })).toBeChecked()
    expect(screen.getByRole('button', { name: /add/i })).toBeEnabled()
  })

  it('renders a satisfied axis read-only and never asks about it', () => {
    render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[metAxis, tagAxis]}
        onConfirm={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    )

    // Then the met axis shows its value but offers no radio
    expect(screen.getByText(/already set: fridge/i)).toBeInTheDocument()
    expect(
      screen.queryByRole('radio', { name: 'Fridge' }),
    ).not.toBeInTheDocument()
  })

  it('omits a met axis from the confirmed picks', async () => {
    // Given one met axis and one open axis
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[metAxis, tagAxis]}
        onConfirm={onConfirm}
        onOpenChange={vi.fn()}
      />,
    )

    // When the open axis is picked and confirmed
    await userEvent.click(screen.getByRole('radio', { name: 'Frozen' }))
    await userEvent.click(screen.getByRole('button', { name: /add/i }))

    // Then only the open axis's pick is sent — the met one is NOT re-written, which is
    // what stops the item gaining a second Storage tag it already has.
    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith({ tagIds: ['frozen'] }, {}),
    )
  })

  it('assembles vendorId and recipeId (not just tagIds) when those axes are open', async () => {
    // Given all three kinds of axis open at once — the vendor and recipe halves
    // of the assembly (`filterPicks.vendorId` / `.recipeId`) are otherwise
    // exercised by no test above this one, which all confirm tag-only picks.
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[tagAxis, vendorAxis, recipeAxis]}
        onConfirm={onConfirm}
        onOpenChange={vi.fn()}
      />,
    )

    // When one option is picked per axis and confirmed
    await userEvent.click(screen.getByRole('radio', { name: 'Frozen' }))
    await userEvent.click(screen.getByRole('radio', { name: '7-Eleven' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Waffles' }))
    await userEvent.click(screen.getByRole('button', { name: /add/i }))

    // Then onConfirm receives all three picks, keyed correctly — a swapped
    // mapping (e.g. vendorId onto tagIds, or a dropped recipeId) would fail
    // this exact assertion.
    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith(
        {
          tagIds: ['frozen'],
          vendorId: 'v2',
          recipeId: 'r2',
        },
        // No stock table, so no edits
        {},
      ),
    )
  })

  it('keeps the dialog open and shows an inline error when the write fails', async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error('boom'))
    const onOpenChange = vi.fn()
    render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[tagAxis]}
        onConfirm={onConfirm}
        onOpenChange={onOpenChange}
      />,
    )

    await userEvent.click(screen.getByRole('radio', { name: 'Frozen' }))
    await userEvent.click(screen.getByRole('button', { name: /add/i }))

    // Then the error is shown, the dialog stays open, and Add is usable again
    expect(
      await screen.findByText(/couldn't add to this shelf/i),
    ).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(screen.getByRole('button', { name: /add/i })).toBeEnabled()
  })

  it('closes on a successful confirm', async () => {
    const onOpenChange = vi.fn()
    render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[tagAxis]}
        onConfirm={vi.fn().mockResolvedValue(undefined)}
        onOpenChange={onOpenChange}
      />,
    )

    await userEvent.click(screen.getByRole('radio', { name: 'Frozen' }))
    await userEvent.click(screen.getByRole('button', { name: /add/i }))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('keeps in-progress picks when axes re-renders as a new array of equal content', async () => {
    // Given a pick made against the initial axes array
    const { rerender } = render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[tagAxis]}
        onConfirm={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    )
    await userEvent.click(screen.getByRole('radio', { name: 'Frozen' }))
    expect(screen.getByRole('radio', { name: 'Frozen' })).toBeChecked()

    // When the caller re-renders with a structurally-identical but
    // referentially-different `axes` array (e.g. recomputed inline in JSX on an
    // unrelated re-render, exactly how ShelfDetailView calls this component)
    const equalContentAxes: FilterAxis = {
      ...tagAxis,
      options: tagAxis.options.map((option) => ({ ...option })),
    }
    rerender(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[equalContentAxes]}
        onConfirm={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    )

    // Then the user's pick survives — it was not wiped by the new array reference
    expect(screen.getByRole('radio', { name: 'Frozen' })).toBeChecked()
  })

  it('resets picks when the axes actually change content, even under the same axis key', async () => {
    // Given a pick made against a two-option axis
    const { rerender } = render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[tagAxis]}
        onConfirm={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    )
    await userEvent.click(screen.getByRole('radio', { name: 'Frozen' }))
    expect(screen.getByRole('radio', { name: 'Frozen' })).toBeChecked()

    // When the same axis KEY reappears with genuinely different options — its old
    // pick ('frozen') no longer names any current option
    const changedAxis: FilterAxis = {
      key: tagAxis.key,
      kind: 'tag',
      typeName: 'Category',
      options: [{ id: 'canned', name: 'Canned', depth: 0 }],
    }
    rerender(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[changedAxis]}
        onConfirm={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    )

    // Then the stale pick is gone and the new single-option axis is freshly
    // pre-selected — not left showing the old ('frozen') value unchecked while
    // Add is wrongly enabled by a pick that names no current option.
    expect(screen.getByRole('radio', { name: 'Canned' })).toBeChecked()
  })
})

// Shelf consumable plan task B.6 (design section 6, decisions C13, C24, C28,
// C29, C33).
describe('ShelfFilterPicksDialog consumable axis', () => {
  const notConsumableAxis: FilterAxis = {
    key: 'consumable',
    kind: 'consumable',
    options: [{ id: 'notConsumable', name: '', depth: 0 }],
  }
  const consumableAxis: FilterAxis = {
    key: 'consumable',
    kind: 'consumable',
    options: [{ id: 'consumable', name: '', depth: 0 }],
  }
  const metConsumableAxis: FilterAxis = {
    ...consumableAxis,
    metBy: 'consumable',
  }

  // Two locations whose numbers all differ, so a swapped or a dropped row is
  // seen. Home holds opened stock; Office's refill does not move.
  const twoLocationPlan: ItemSettingsPlan = {
    adjustments: [],
    toNonConsumable: true,
    removedFromRecipes: 1,
    conversions: [
      {
        locationId: 'loc-home',
        locationName: 'Home',
        before: {
          unpackedQuantity: 0.5,
          targetQuantity: 2.5,
          refillThreshold: 0.5,
        },
        after: { unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 1 },
      },
      {
        locationId: 'loc-office',
        locationName: 'Office',
        before: {
          unpackedQuantity: 0.25,
          targetQuantity: 1.5,
          refillThreshold: 0,
        },
        after: { unpackedQuantity: 0, targetQuantity: 2, refillThreshold: 0 },
      },
    ],
  }

  const renderDialog = (
    props: Partial<Parameters<typeof ShelfFilterPicksDialog>[0]> = {},
  ) => {
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(
      <ShelfFilterPicksDialog
        open
        itemName="Mug"
        shelfName="Kitchenware"
        axes={[notConsumableAxis, recipeAxis]}
        consumablePlan={twoLocationPlan}
        switchedToUnit="pack"
        onConfirm={onConfirm}
        onOpenChange={vi.fn()}
        {...props}
      />,
    )
    return { onConfirm, dialog: screen.getByRole('dialog') }
  }

  // The text of each cell of a table row, inputs read by their value.
  const rowCells = (row: HTMLElement) =>
    within(row)
      .getAllByRole('cell')
      .map((cell) => {
        const inputs = within(cell).queryAllByRole('spinbutton')
        return inputs.length > 0
          ? `${cell.textContent?.trim()} ${(inputs[0] as HTMLInputElement).value}`
          : cell.textContent?.trim()
      })

  it('user sees the Consumable row first, with its one option already picked', () => {
    // Given a Not consumable shelf with a recipe rule, and a consumable item
    const { dialog } = renderDialog({
      axes: [
        notConsumableAxis,
        {
          ...recipeAxis,
          options: [recipeAxis.options[0] as FilterAxis['options'][number]],
        },
      ],
    })

    // Then the first radio is "Mark as not consumable", and it is checked
    const radios = within(dialog).getAllByRole('radio')
    expect(radios[0]).toHaveAccessibleName('Mark as not consumable')
    expect(radios[0]).toBeChecked()
    // And its label is "Consumable", not "Recipe"
    expect(
      within(dialog).getByRole('radiogroup', { name: 'Consumable' }),
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeEnabled()
  })

  it('user can add with "Mark as not consumable", and the dialog sends consumable: false', async () => {
    const { dialog, onConfirm } = renderDialog({ axes: [notConsumableAxis] })

    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1))
    expect(onConfirm.mock.calls[0]?.[0]).toEqual({
      tagIds: [],
      consumable: false,
    })
  })

  it('user can add with "Mark as consumable", and the dialog sends consumable: true', async () => {
    const { dialog, onConfirm } = renderDialog({
      axes: [consumableAxis],
      consumablePlan: undefined,
    })

    expect(
      within(dialog).getByRole('radio', { name: 'Mark as consumable' }),
    ).toBeChecked()
    // No summary for "Mark as consumable": it changes no stock
    expect(within(dialog).queryByRole('table')).not.toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1))
    expect(onConfirm.mock.calls[0]?.[0]).toEqual({
      tagIds: [],
      consumable: true,
    })
  })

  it('user sees the met line when the item already has the shelf value', () => {
    const { dialog } = renderDialog({
      axes: [metConsumableAxis],
      consumablePlan: undefined,
    })

    expect(dialog).toHaveTextContent('Already set: Consumable')
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument()
  })

  it('user sees each location in order, with Target and Refill as fields holding the suggested values', () => {
    const { dialog } = renderDialog({ axes: [notConsumableAxis] })

    const rows = within(dialog).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(rowCells(rows[0] as HTMLElement)).toEqual([
      'Home',
      '0.5 → 0',
      '2.5 → 3',
      '0.5 → 1',
    ])
    expect(rowCells(rows[1] as HTMLElement)).toEqual([
      'Office',
      '0.25 → 0',
      '1.5 → 2',
      '0 → 0',
    ])
    // The fields are named by their location
    expect(
      within(dialog).getByRole('spinbutton', {
        name: 'New target quantity at Office',
      }),
    ).toHaveValue(2)
  })

  it('user sees the recipe line and the stock line named by the radio', () => {
    const { dialog } = renderDialog({ axes: [notConsumableAxis] })

    const radio = within(dialog).getByRole('radio', {
      name: 'Mark as not consumable',
    })
    expect(radio).toHaveAccessibleDescription(
      /It will be removed from 1 recipe/,
    )
    expect(radio).toHaveAccessibleDescription(/opened packs are removed/)
  })

  it('user sees no recipe line when the item is in no recipe', () => {
    const { dialog } = renderDialog({
      axes: [notConsumableAxis],
      consumablePlan: { ...twoLocationPlan, removedFromRecipes: 0 },
    })

    expect(dialog).not.toHaveTextContent(/removed from/i)
    expect(dialog).toHaveTextContent(/opened packs are removed/)
  })

  it('user hears no empty summary when nothing else changes', () => {
    // Given an item with no stock to convert and in no recipe
    const { dialog } = renderDialog({
      axes: [notConsumableAxis],
      consumablePlan: {
        ...twoLocationPlan,
        removedFromRecipes: 0,
        conversions: [],
      },
    })

    // Then the radio names no empty summary
    const radio = within(dialog).getByRole('radio', {
      name: 'Mark as not consumable',
    })
    expect(radio).not.toHaveAttribute('aria-describedby')
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeEnabled()
  })

  it('user sees the picks and the table locked while the add waits', async () => {
    // Given the dialog with the location table, and a save that waits
    const onConfirm = vi.fn(() => new Promise<void>(() => {}))
    const onOpenChange = vi.fn()
    const { dialog } = renderDialog({
      axes: [notConsumableAxis, recipeAxis],
      onConfirm,
      onOpenChange,
    })
    const user = userEvent.setup()
    await user.click(within(dialog).getByRole('radio', { name: 'Pancakes' }))

    // When the user presses Add
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))

    // Then the table fields are read only, the picks, Cancel and the close
    // button are off, and Add spins
    const field = within(dialog).getByRole('spinbutton', {
      name: 'New target quantity at Office',
    })
    expect(field).toHaveAttribute('readonly')
    expect(
      within(dialog).getByRole('radio', { name: 'Waffles' }),
    ).toBeDisabled()
    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeDisabled()
    const add = within(dialog).getByRole('button', { name: 'Add' })
    expect(add.querySelector('.animate-spin')).not.toBeNull()
    // And typing and Escape do nothing
    await user.type(field, '9')
    expect(field).toHaveValue(2)
    await user.keyboard('{Escape}')
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('user whose add is refused can change a pick and add again', async () => {
    // Given a save that will be refused, then one that works
    let refuse: (err: unknown) => void = () => {}
    const onConfirm = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            refuse = reject
          }),
      )
      .mockResolvedValueOnce(undefined)
    const onOpenChange = vi.fn()
    const { dialog } = renderDialog({
      axes: [notConsumableAxis, recipeAxis],
      onConfirm,
      onOpenChange,
    })
    const user = userEvent.setup()
    await user.click(within(dialog).getByRole('radio', { name: 'Pancakes' }))
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    const waffles = within(dialog).getByRole('radio', { name: 'Waffles' })
    expect(waffles).toBeDisabled()

    // When the save is refused
    await act(async () => {
      refuse(new Error('refused'))
    })

    // Then the error shows, and the picks work again
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument()
    expect(waffles).toBeEnabled()
    // And the user can change a pick and add again: the dialog closes
    await user.click(waffles)
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(onConfirm).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('user can edit a Target, and the edited number is sent', async () => {
    const { dialog, onConfirm } = renderDialog({ axes: [notConsumableAxis] })

    const field = within(dialog).getByRole('spinbutton', {
      name: 'New target quantity at Office',
    })
    await userEvent.clear(field)
    await userEvent.type(field, '4')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1))
    const edits = onConfirm.mock.calls[0]?.[1]
    expect(edits['loc-office']).toEqual({
      targetQuantity: '4',
      refillThreshold: '0',
    })
    expect(edits['loc-home']).toEqual({
      targetQuantity: '3',
      refillThreshold: '1',
    })
  })

  // A plan whose suggested numbers moved: the stock read came back fresh
  // after a stale cached read (B.6 review). Home's target 2.5 → 5.5, so 6;
  // Office's target 1.5 → 4.5, so 5.
  const freshPlan: ItemSettingsPlan = {
    ...twoLocationPlan,
    conversions: twoLocationPlan.conversions.map((c) =>
      c.locationId === 'loc-home'
        ? {
            ...c,
            before: { ...c.before, targetQuantity: 5.5 },
            after: { ...c.after, targetQuantity: 6 },
          }
        : {
            ...c,
            before: { ...c.before, targetQuantity: 4.5 },
            after: { ...c.after, targetQuantity: 5 },
          },
    ),
  }

  const renderWithRerender = () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    const ui = (plan: ItemSettingsPlan) => (
      <ShelfFilterPicksDialog
        open
        itemName="Mug"
        shelfName="Kitchenware"
        axes={[notConsumableAxis]}
        consumablePlan={plan}
        switchedToUnit="pack"
        onConfirm={onConfirm}
        onOpenChange={vi.fn()}
      />
    )
    const { rerender } = render(ui(twoLocationPlan))
    return {
      onConfirm,
      dialog: screen.getByRole('dialog'),
      rerenderWith: (plan: ItemSettingsPlan) => rerender(ui(plan)),
    }
  }

  it('user sees a new suggested Target when fresher stock arrives, and it is sent', async () => {
    // Given the dialog opened on a plan built from stale stock
    const { dialog, onConfirm, rerenderWith } = renderWithRerender()
    const officeTarget = within(dialog).getByRole('spinbutton', {
      name: 'New target quantity at Office',
    })
    expect(officeTarget).toHaveValue(2)

    // When the fresh plan arrives
    rerenderWith(freshPlan)

    // Then the untouched fields show the new suggestions, and Add sends them
    await waitFor(() => expect(officeTarget).toHaveValue(5))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1))
    const edits = onConfirm.mock.calls[0]?.[1]
    expect(edits['loc-office']).toEqual({
      targetQuantity: '5',
      refillThreshold: '0',
    })
    expect(edits['loc-home']).toEqual({
      targetQuantity: '6',
      refillThreshold: '1',
    })
  })

  it('user keeps a Target they typed when fresher stock arrives', async () => {
    // Given the person typed 7 as Home's target
    const { dialog, onConfirm, rerenderWith } = renderWithRerender()
    const homeTarget = within(dialog).getByRole('spinbutton', {
      name: 'New target quantity at Home',
    })
    await userEvent.clear(homeTarget)
    await userEvent.type(homeTarget, '7')

    // When the fresh plan arrives
    rerenderWith(freshPlan)

    // Then Home keeps the typed 7, and only Office's untouched field moves
    await waitFor(() =>
      expect(
        within(dialog).getByRole('spinbutton', {
          name: 'New target quantity at Office',
        }),
      ).toHaveValue(5),
    )
    expect(homeTarget).toHaveValue(7)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1))
    const edits = onConfirm.mock.calls[0]?.[1]
    expect(edits['loc-home']).toEqual({
      targetQuantity: '7',
      refillThreshold: '1',
    })
    expect(edits['loc-office']?.targetQuantity).toBe('5')
  })

  it('user cannot add while a field holds 1.5', async () => {
    const { dialog } = renderDialog({ axes: [notConsumableAxis] })

    const field = within(dialog).getByRole('spinbutton', {
      name: 'New refill threshold at Home',
    })
    await userEvent.clear(field)
    await userEvent.type(field, '1.5')

    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeDisabled()
  })

  it('location viewer sees that row read only with the reason, and Add is off before any press', () => {
    const { dialog } = renderDialog({
      axes: [notConsumableAxis],
      canEditLocation: (id) => id !== 'loc-office',
    })

    const office = within(dialog).getAllByRole('row')[2] as HTMLElement
    expect(within(office).queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(office).toHaveTextContent('You can view Office, but not change it.')
    expect(office).toHaveTextContent('1.5 → 2')
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeDisabled()
  })

  it('user sees "Loading data…", not "view only", on a row while the location roles load', () => {
    // Cloud: before `GetLocations` answers, no location can be written yet
    const { dialog } = renderDialog({
      axes: [notConsumableAxis],
      canEditLocation: () => false,
      locationRoles: 'loading',
    })

    const home = within(dialog).getAllByRole('row')[1] as HTMLElement
    expect(home).toHaveTextContent('Loading data…')
    expect(dialog).not.toHaveTextContent(/You can view/)
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeDisabled()
  })

  it('user sees "Loading data…" and cannot add while the reads load', () => {
    const { dialog } = renderDialog({
      axes: [notConsumableAxis],
      consumablePlan: null,
    })

    expect(dialog).toHaveTextContent('Loading data…')
    expect(within(dialog).queryByRole('table')).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeDisabled()
  })

  it('user sees the read error and cannot add when a read failed', () => {
    const { dialog } = renderDialog({
      axes: [notConsumableAxis],
      consumablePlan: 'failed',
    })

    expect(dialog).toHaveTextContent(
      "Could not load this item's recipes or stock, so it cannot be saved.",
    )
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeDisabled()
  })
})

describe('ShelfFilterPicksDialog in a TW app', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user sees the vendor choice named 供應商', async () => {
    // Given a TW app and a shelf rule with a vendor axis
    await i18n.changeLanguage('tw')

    // When the dialog opens
    render(
      <ShelfFilterPicksDialog
        open
        itemName="Oat Milk"
        shelfName="Dairy"
        axes={[vendorAxis]}
        onConfirm={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    )

    // Then the vendor choice is named with the TW word for vendor
    expect(
      screen.getByRole('radiogroup', { name: '供應商' }),
    ).toBeInTheDocument()
  })
})
