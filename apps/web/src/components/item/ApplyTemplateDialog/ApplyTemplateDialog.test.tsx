import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import type { ApplyCurrent } from '@/lib/applyTemplate'
import { suggest, type TemplateSuggestion } from '@/lib/templateSuggestions'
import { ApplyTemplateDialog } from '.'

// Catalog names task P.3: the apply dialog draws `lib/applyTemplate.ts`.
// The rule itself is tested in `applyTemplate.test.ts`; these tests check
// what the person sees and what Apply and Cancel hand back.

const MILK = suggest('item', 'Milk').find(
  (e) => e.key === 'milk',
) as TemplateSuggestion<'item'>
const COSTCO = suggest('vendor', 'costco')[0] as TemplateSuggestion<'vendor'>

const NEW_ITEM: ApplyCurrent = {
  names: { en: 'milk' },
  settings: {
    packageUnitNames: {},
    measurementUnitNames: {},
    amountPerPackage: undefined,
    consumeAmount: 1,
    targetUnit: 'package',
  },
}

function renderDialog(
  props: Partial<Parameters<typeof ApplyTemplateDialog>[0]> = {},
) {
  const onApply = vi.fn()
  const onCancel = vi.fn()
  render(
    <ApplyTemplateDialog
      entry={MILK}
      current={NEW_ITEM}
      onApply={onApply}
      onCancel={onCancel}
      {...props}
    />,
  )
  return { onApply, onCancel }
}

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('ApplyTemplateDialog', () => {
  it('user sees what each row would change', () => {
    renderDialog()
    const dialog = screen.getByRole('dialog', {
      name: 'Use template: Milk · 牛奶',
    })
    // The EN name is already set (case does not count), TW is empty
    expect(
      within(dialog).getByText('Name (English): milk (already set)'),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('checkbox', {
        name: 'Name (Traditional Chinese)',
      }),
    ).toBeChecked()
    // The unit group, with its three lines
    const units = within(dialog).getByRole('checkbox', { name: 'Units' })
    expect(units).toBeChecked()
    expect(units).toHaveAccessibleDescription(
      'Package Unit: empty → bottle · 瓶 Measurement Unit: empty → mL · 毫升 Amount per Package: empty → 936 Unchecking the units also unchecks Amount per Consume.',
    )
    // The consume row, linked to the unit group
    const consume = within(dialog).getByRole('checkbox', {
      name: 'Amount per Consume',
    })
    expect(consume).toBeChecked()
    expect(consume).toHaveAccessibleDescription(
      '1 pack → 250 mL Needs the units above.',
    )
  })

  it('user can apply the checked rows', async () => {
    const { onApply } = renderDialog()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onApply).toHaveBeenCalledWith(
      {
        names: { en: 'milk', tw: '牛奶' },
        settings: {
          packageUnitNames: { en: 'bottle', tw: '瓶' },
          measurementUnitNames: { en: 'mL', tw: '毫升' },
          amountPerPackage: 936,
          consumeAmount: 250,
          targetUnit: 'measurement',
        },
      },
      // No tag rows here, so no missing tag (task P.4)
      [],
    )
  })

  it('an unchecked row is not applied', async () => {
    const { onApply } = renderDialog()
    const user = userEvent.setup()
    // Unchecking the unit group also unchecks the linked consume row
    await user.click(screen.getByRole('checkbox', { name: 'Units' }))
    expect(
      screen.getByRole('checkbox', { name: 'Amount per Consume' }),
    ).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onApply).toHaveBeenCalledWith(
      { names: { en: 'milk', tw: '牛奶' }, settings: NEW_ITEM.settings },
      [],
    )
  })

  it('checking the linked consume row checks the unit group', async () => {
    renderDialog()
    const user = userEvent.setup()
    await user.click(screen.getByRole('checkbox', { name: 'Units' }))
    await user.click(
      screen.getByRole('checkbox', { name: 'Amount per Consume' }),
    )
    expect(screen.getByRole('checkbox', { name: 'Units' })).toBeChecked()
  })

  it('user can cancel, and nothing changes', async () => {
    const { onApply, onCancel } = renderDialog()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onApply).not.toHaveBeenCalled()
  })

  it('Escape cancels too', async () => {
    const { onApply, onCancel } = renderDialog()
    const user = userEvent.setup()
    await user.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalled()
    expect(onApply).not.toHaveBeenCalled()
  })

  it('a second pick of the same entry starts from new default choices', async () => {
    // Given the dialog opened on Milk for an item named "milk" (TW empty,
    // so TW starts checked), then closed
    const props = { onApply: vi.fn(), onCancel: vi.fn() }
    const { rerender } = render(
      <ApplyTemplateDialog entry={MILK} current={NEW_ITEM} {...props} />,
    )
    expect(
      screen.getByRole('checkbox', { name: 'Name (Traditional Chinese)' }),
    ).toBeChecked()
    rerender(<ApplyTemplateDialog entry={null} current={NEW_ITEM} {...props} />)

    // When the person types a TW name and picks the SAME entry again
    const withTw = { ...NEW_ITEM, names: { en: 'milk', tw: '鮮奶' } }
    rerender(<ApplyTemplateDialog entry={MILK} current={withTw} {...props} />)

    // Then the TW row starts unchecked: it now differs
    expect(
      await screen.findByRole('checkbox', {
        name: 'Name (Traditional Chinese)',
      }),
    ).not.toBeChecked()
  })

  it('a vendor template offers names only', () => {
    renderDialog({ entry: COSTCO, current: { names: {} } })
    expect(screen.getAllByRole('checkbox').map((c) => c.id)).toHaveLength(2)
    expect(screen.queryByRole('checkbox', { name: 'Units' })).toBeNull()
  })

  it('lists the tags: new, already added and missing', () => {
    renderDialog({
      current: { ...NEW_ITEM, tagIds: ['t-fridge'] },
      tagMatches: [
        {
          key: 'refrigerated',
          names: { en: 'Refrigerated', tw: '冷藏' },
          tagId: 't-fridge',
        },
        { key: 'drinks', names: { en: 'Drinks', tw: '飲料' }, tagId: 't-d' },
        {
          key: 'frozen',
          names: { en: 'Frozen', tw: '冷凍' },
          tagId: undefined,
        },
      ],
    })
    expect(screen.getByText('Refrigerated (already added)')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Drinks' })).toBeChecked()
    // A missing tag has a checkbox too, checked (task P.4)
    expect(
      screen.getByRole('checkbox', {
        name: 'Frozen (not in this household yet)',
      }),
    ).toBeChecked()
  })

  it('Apply hands the chosen missing tags over apart from the new values', async () => {
    const { onApply } = renderDialog({
      current: { ...NEW_ITEM, tagIds: [] },
      tagMatches: [
        { key: 'drinks', names: { en: 'Drinks', tw: '飲料' }, tagId: 't-d' },
        {
          key: 'frozen',
          names: { en: 'Frozen', tw: '冷凍' },
          tagId: undefined,
        },
      ],
    })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    const [next, missing] = onApply.mock.calls[0] as [
      { tagIds: string[] },
      { key: string }[],
    ]
    expect(next.tagIds).toEqual(['t-d'])
    expect(missing.map((row) => row.key)).toEqual(['frozen'])
  })

  it('shows the names in the app language', async () => {
    await i18n.changeLanguage('tw')
    renderDialog()
    expect(
      screen.getByRole('dialog', { name: '套用範本：牛奶 · Milk' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('checkbox', { name: '單位' }),
    ).toHaveAccessibleDescription(
      '包裝單位：未設定 → 瓶 · bottle 計量單位：未設定 → 毫升 · mL 每包容量：未設定 → 936 取消勾選單位，也會取消勾選每次消耗量。',
    )
  })
})
