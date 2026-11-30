// Units in the app language on the item card, the quick update dialog, the
// cart amount dialog and the group cards (catalog names, plan task D.5).
//
// Every fixture's OLD single field (`packageUnit`, `measurementUnit`) differs
// from the unit the test expects, so a component that still reads the old
// field fails. A unit with no TW name falls back to its EN name (decision
// 6). An item with no unit shows the translated default: "pack" / 包.
import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ItemStockSummary } from '@/components/item/ItemStockSummary'
import { QuickUpdateDialog } from '@/components/item/QuickUpdateDialog'
import { GroupCard } from '@/components/shared/GroupCard'
import { CartAmountDialog } from '@/components/shopping/CartAmountDialog'
import i18n from '@/i18n'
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
