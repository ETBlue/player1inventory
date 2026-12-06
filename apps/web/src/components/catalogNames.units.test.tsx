// Units in the app language on the item card, the quick update dialog, the
// cart amount dialog and the group cards (catalog names, plan task D.5).
//
// Every fixture's OLD single field (`packageUnit`, `measurementUnit`) differs
// from the unit the test expects, so a component that still reads the old
// field fails. A unit with no TW name falls back to its EN name (decision
// 6). An item with no unit shows the translated default: "pack" / 包.
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ItemStockSummary } from '@/components/item/ItemStockSummary'
import { QuickUpdateDialog } from '@/components/item/QuickUpdateDialog'
import { GroupCard } from '@/components/shared/GroupCard'
import { CartAmountDialog } from '@/components/shopping/CartAmountDialog'
import i18n from '@/i18n'
import {
  planItemSettingsChange,
  type QuickUpdateSettingsAccess,
  type QuickUpdateSettingsChange,
  type QuickUpdateStockValues,
} from '@/lib/itemSettingsChange'
import { elementAt } from '@/test/narrow'
import { EDITABLE_SETTINGS } from '@/test/quickUpdateSettings'
import { renderWithRouter } from '@/test/utils'
import type { PantryItem } from '@/types'

const base: PantryItem = {
  id: 'item-1',
  name: 'Milk',
  names: { en: 'Milk', tw: '牛奶' },
  tagIds: [],
  targetUnit: 'package',
  targetQuantity: 4,
  refillThreshold: 1,
  packedQuantity: 2,
  unpackedQuantity: 0,
  consumeAmount: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
}

// The old field holds a word no map holds, so a read of it shows "OLD".
const bottled: PantryItem = {
  ...base,
  packageUnit: 'OLD',
  packageUnitNames: { en: 'bottle', tw: '瓶' },
}
const bottledEnOnly: PantryItem = {
  ...base,
  packageUnit: 'OLD',
  packageUnitNames: { en: 'bottle' },
}
// An item with no package unit: an EMPTY map. The old field is '' (a stored
// row with no unit), so a read of it would show the untranslated "pack".
const noUnit: PantryItem = { ...base, packageUnit: '', packageUnitNames: {} }
// Tracked in millilitres.
const measured: PantryItem = {
  ...base,
  targetUnit: 'measurement',
  amountPerPackage: 1000,
  targetQuantity: 2000,
  packageUnit: 'OLD',
  packageUnitNames: { en: 'bottle', tw: '瓶' },
  measurementUnit: 'OLDML',
  measurementUnitNames: { en: 'ml', tw: '毫升' },
}

async function inLanguage(language: 'en' | 'tw') {
  await i18n.changeLanguage(language)
}

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('units on the item card (D.5)', () => {
  it('user sees the TW package unit in a TW app', async () => {
    await inLanguage('tw')
    await renderWithRouter(<ItemStockSummary item={bottled} />)
    expect(screen.getByText('2 / 4 瓶')).toBeInTheDocument()
  })

  it('user sees the EN package unit in an EN app', async () => {
    await inLanguage('en')
    await renderWithRouter(<ItemStockSummary item={bottled} />)
    expect(screen.getByText('2 / 4 bottle')).toBeInTheDocument()
  })

  it('user sees the EN unit in a TW app when the unit has no TW name', async () => {
    await inLanguage('tw')
    await renderWithRouter(<ItemStockSummary item={bottledEnOnly} />)
    expect(screen.getByText('2 / 4 bottle')).toBeInTheDocument()
  })

  it('user sees 包 for an item with no unit in a TW app', async () => {
    await inLanguage('tw')
    await renderWithRouter(<ItemStockSummary item={noUnit} />)
    expect(screen.getByText('2 / 4 包')).toBeInTheDocument()
  })

  it('user sees "pack" for an item with no unit in an EN app', async () => {
    await inLanguage('en')
    await renderWithRouter(<ItemStockSummary item={noUnit} />)
    expect(screen.getByText('2 / 4 pack')).toBeInTheDocument()
  })

  it('user sees the TW measurement unit in a TW app', async () => {
    await inLanguage('tw')
    await renderWithRouter(<ItemStockSummary item={measured} />)
    expect(screen.getByText('2000 / 2000 毫升')).toBeInTheDocument()
  })

  it('user sees the TW package unit of a non-consumable item in a TW app', async () => {
    await inLanguage('tw')
    await renderWithRouter(
      <ItemStockSummary item={{ ...bottled, consumable: false }} />,
    )
    expect(screen.getByText('2 / 4 瓶')).toBeInTheDocument()
  })
})

describe('units in the quick update dialog (D.5)', () => {
  it('user sees the TW units in the field names in a TW app', async () => {
    await inLanguage('tw')
    await renderWithRouter(
      <QuickUpdateDialog
        item={measured}
        isOpen
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => {})}
        settingsAccess={EDITABLE_SETTINGS}
      />,
    )
    const dialog = screen.getByRole('dialog')
    // The packed field is in packages, the unpacked one in the tracking unit
    expect(
      within(dialog).getByRole('spinbutton', { name: /瓶/ }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getAllByRole('spinbutton', { name: /毫升/ }).length,
    ).toBeGreaterThan(0)
    expect(within(dialog).queryByText(/OLD/)).not.toBeInTheDocument()
  })

  it('user sees 包 in the field names for an item with no unit in a TW app', async () => {
    await inLanguage('tw')
    await renderWithRouter(
      <QuickUpdateDialog
        item={noUnit}
        isOpen
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => {})}
        settingsAccess={EDITABLE_SETTINGS}
      />,
    )
    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getAllByRole('spinbutton', { name: /包/ }).length,
    ).toBeGreaterThan(0)
    expect(
      within(dialog).queryByRole('spinbutton', { name: /pack/ }),
    ).not.toBeInTheDocument()
  })
})

describe('units in the cart amount dialog (D.5)', () => {
  it('user sees the TW package unit in a TW app', async () => {
    await inLanguage('tw')
    await renderWithRouter(
      <CartAmountDialog
        item={bottled}
        initialAmount={2}
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => {})}
      />,
    )
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getAllByText(/瓶/).length).toBeGreaterThan(0)
    expect(within(dialog).queryByText(/OLD/)).not.toBeInTheDocument()
  })
})

describe('the group card total (D.5)', () => {
  it('user sees the group total in 包 in a TW app', async () => {
    await inLanguage('tw')
    await renderWithRouter(
      <GroupCard
        name="乳製品"
        itemCount={2}
        onClick={vi.fn()}
        totalPackedQuantity={3}
        totalTargetInPacks={5}
      />,
    )
    expect(screen.getByText('3 / 5 包')).toBeInTheDocument()
  })
})

// The stock settings of the quick edit dialog (#467) under the catalog
// names rules: the Package Unit field edits the app language only, and every
// unit the dialog shows is the unit shown in the app language.
describe('stock settings in the quick update dialog (catalog names)', () => {
  const t = (key: string) => i18n.t(key)

  async function openSettings(user: ReturnType<typeof userEvent.setup>) {
    await user.click(
      screen.getByRole('button', {
        name: i18n.t('common.headingEveryLocation', {
          heading: t('pantry.quickUpdate.settings.toggle'),
        }),
      }),
    )
  }
  const packageUnitField = () =>
    screen.getByLabelText(t('items.form.packageUnit.label'))

  function renderSettings(
    item: PantryItem,
    onSubmit = vi.fn<
      (
        stock: QuickUpdateStockValues,
        settings?: QuickUpdateSettingsChange,
      ) => Promise<void>
    >(async () => {}),
    settingsAccess: QuickUpdateSettingsAccess = EDITABLE_SETTINGS,
  ) {
    return {
      onSubmit,
      view: renderWithRouter(
        <QuickUpdateDialog
          item={item}
          isOpen
          onClose={vi.fn()}
          onSubmit={onSubmit}
          settingsAccess={settingsAccess}
        />,
      ),
    }
  }

  it('user sees the TW package unit in the field, and a new TW unit keeps the EN one', async () => {
    // Given a TW app and an item with a unit in both languages (mirror "OLD")
    await inLanguage('tw')
    const user = userEvent.setup()
    const { onSubmit, view } = renderSettings(bottled)
    await view
    await openSettings(user)

    // Then the field shows the TW unit
    expect(packageUnitField()).toHaveValue('瓶')

    // When the user types a new TW unit
    await user.clear(packageUnitField())
    await user.type(packageUnitField(), '罐')

    // Then the packed field is named with it before Update
    expect(
      screen.getAllByRole('spinbutton', { name: /罐/ }).length,
    ).toBeGreaterThan(0)

    // And Update hands over the map with the EN unit kept
    await user.click(
      screen.getByRole('button', { name: t('pantry.quickUpdate.submit') }),
    )
    await user.click(
      screen.getByRole('button', {
        name: t('pantry.quickUpdate.settings.apply'),
      }),
    )
    const settings = elementAt(onSubmit.mock.calls, 0)[1]
    expect(settings?.updates).toEqual({
      packageUnitNames: { en: 'bottle', tw: '罐' },
    })
  })

  it('user sees an empty TW field with the EN unit as its placeholder', async () => {
    // Given a TW app and a unit with an EN name only
    await inLanguage('tw')
    const user = userEvent.setup()
    await renderSettings(bottledEnOnly).view
    await openSettings(user)

    // Then the TW field is empty, and the EN unit is the placeholder
    expect(packageUnitField()).toHaveValue('')
    expect(packageUnitField()).toHaveAttribute('placeholder', 'bottle')
  })

  it('user sees 包 beside Amount per Consume for an item with no unit in a TW app', async () => {
    await inLanguage('tw')
    const user = userEvent.setup()
    await renderSettings(noUnit).view
    await openSettings(user)

    // The consume amount label names the translated default unit, not the
    // hard-coded "pack" of `UnitInline`
    const label = screen.getByText(t('items.form.consumeAmount.label'), {
      exact: false,
    })
    expect(label).toHaveTextContent('(包)')
    expect(label).not.toHaveTextContent('pack')
  })

  it('user sees the TW unit in the confirm when Consumable goes off in a TW app', async () => {
    // Given a TW app, the bottled item with an opened bottle, and the real plan
    await inLanguage('tw')
    const user = userEvent.setup()
    const item = { ...bottled, unpackedQuantity: 0.5 }
    const access: QuickUpdateSettingsAccess = {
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
              locationId: 'loc-1',
              unpackedQuantity: 0.5,
              targetQuantity: 4,
              refillThreshold: 1,
            },
          ],
          locations: [],
          language: 'tw',
        }),
    }
    await renderSettings(item, undefined, access).view
    await openSettings(user)

    // When Consumable goes off and the user presses Update
    await user.click(
      screen.getByRole('switch', { name: t('items.form.consumable.label') }),
    )
    await user.click(
      screen.getByRole('button', { name: t('pantry.quickUpdate.submit') }),
    )

    // Then the confirm counts whole 瓶, not the mirror "OLD"
    const confirm = screen.getByRole('alertdialog')
    expect(confirm).toHaveTextContent('瓶')
    expect(confirm).not.toHaveTextContent('OLD')
  })

  // Unit suggestions (catalog names, plan task F.3)
  it('user picks a suggested package unit and Update saves both languages', async () => {
    // Given an EN app and an item with no package unit
    const user = userEvent.setup()
    const { onSubmit, view } = renderSettings(noUnit)
    await view
    await openSettings(user)

    // When the user types "bott" and picks "bottle · 瓶"
    await user.type(packageUnitField(), 'bott')
    await user.click(screen.getByRole('option', { name: 'bottle · 瓶' }))

    // Then the field shows the EN unit, and the Packed field is named with it
    expect(packageUnitField()).toHaveValue('bottle')

    // And Update hands over the map with BOTH languages
    await user.click(
      screen.getByRole('button', { name: t('pantry.quickUpdate.submit') }),
    )
    await user.click(
      screen.getByRole('button', {
        name: t('pantry.quickUpdate.settings.apply'),
      }),
    )
    const settings = elementAt(onSubmit.mock.calls, 0)[1]
    expect(settings?.updates).toEqual({
      packageUnitNames: { en: 'bottle', tw: '瓶' },
    })
  })

  it('user picks a suggested package unit with the keyboard in a TW app', async () => {
    // Given a TW app and an item with no package unit
    await inLanguage('tw')
    const user = userEvent.setup()
    const { onSubmit, view } = renderSettings(noUnit)
    await view
    await openSettings(user)

    // When the user types 瓶, presses ArrowDown and Enter
    await user.type(packageUnitField(), '瓶')
    await user.keyboard('{ArrowDown}{Enter}')

    // Then the dialog is still open, and Update saves both languages
    expect(packageUnitField()).toHaveValue('瓶')
    await user.click(
      screen.getByRole('button', { name: t('pantry.quickUpdate.submit') }),
    )
    await user.click(
      screen.getByRole('button', {
        name: t('pantry.quickUpdate.settings.apply'),
      }),
    )
    const settings = elementAt(onSubmit.mock.calls, 0)[1]
    expect(settings?.updates).toEqual({
      packageUnitNames: { en: 'bottle', tw: '瓶' },
    })
  })

  it('user presses Escape on the open unit list and the dialog stays open', async () => {
    // Given the list open under the Package Unit field. The dialog is open
    // by prop, so "closed" is seen as a call of onClose.
    const user = userEvent.setup()
    const onClose = vi.fn()
    await renderWithRouter(
      <QuickUpdateDialog
        item={noUnit}
        isOpen
        onClose={onClose}
        onSubmit={vi.fn(async () => {})}
        settingsAccess={EDITABLE_SETTINGS}
      />,
    )
    await openSettings(user)
    await user.type(packageUnitField(), 'piece')
    expect(screen.getByRole('listbox')).toBeInTheDocument()

    // When the user presses Escape once
    await user.keyboard('{Escape}')

    // Then only the list closes; the dialog does not close
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    expect(packageUnitField()).toHaveValue('piece')

    // When the user presses Escape again, the dialog closes
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })
})
