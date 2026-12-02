// Catalog names in the app language on the shared cards, badges and filter
// menus (catalog names, plan task D.3). `ItemCard` has its own tests in
// `item/ItemCard/ItemCard.test.tsx`.
//
// Every fixture's mirror `name` is EN, and the test runs in a TW app. So a
// component that still shows the mirror shows "Milk" and the test fails.
import { screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ItemSearchTail } from '@/components/item/ItemSearchTail'
import { QuickUpdateDialog } from '@/components/item/QuickUpdateDialog'
import { TemplateItemRow } from '@/components/onboarding/TemplateItemsBrowser/TemplateItemRow'
import { RecipeCard } from '@/components/recipe/RecipeCard'
import { RecipeFilterDropdown } from '@/components/recipe/RecipeFilterDropdown'
import { ShelfList } from '@/components/shelf/ShelfList'
import { TagBadge } from '@/components/tag/TagBadge'
import { TagInfoForm } from '@/components/tag/TagInfoForm'
import { TagTypeDropdown } from '@/components/tag/TagTypeDropdown'
import { VendorCard } from '@/components/vendor/VendorCard'
import { VendorFilterDropdown } from '@/components/vendor/VendorFilterDropdown'
import i18n from '@/i18n'
import { elementAt } from '@/test/narrow'
import { EDITABLE_SETTINGS } from '@/test/quickUpdateSettings'
import { renderWithRouter } from '@/test/utils'
import type { PantryItem, Recipe, Shelf, Tag, TagType, Vendor } from '@/types'
import { TagColor } from '@/types'

const tagType: TagType = {
  id: 'type-1',
  name: 'Category',
  names: { en: 'Category', tw: '類別' },
  color: TagColor.blue,
}
const dairy: Tag = {
  id: 'tag-1',
  name: 'Dairy',
  names: { en: 'Dairy', tw: '乳製品' },
  typeId: 'type-1',
}
const fruit: Tag = {
  id: 'tag-2',
  name: 'Fruit',
  names: { en: 'Fruit', tw: '水果' },
  typeId: 'type-1',
}
const costco: Vendor = {
  id: 'vendor-1',
  name: 'Costco',
  names: { en: 'Costco', tw: '好市多' },
  createdAt: new Date(),
}
const pancakes: Recipe = {
  id: 'recipe-1',
  name: 'Pancakes',
  names: { en: 'Pancakes', tw: '鬆餅' },
  items: [],
  createdAt: new Date(),
  updatedAt: new Date(),
}
const breakfast: Shelf = {
  id: 'shelf-1',
  name: 'Breakfast',
  names: { en: 'Breakfast', tw: '早餐' },
  type: 'selection',
  order: 0,
  itemIds: [],
  createdAt: new Date(),
  updatedAt: new Date(),
}
const milk: PantryItem = {
  id: 'item-1',
  name: 'Milk',
  names: { en: 'Milk', tw: '牛奶' },
  tagIds: [],
  targetUnit: 'package',
  targetQuantity: 2,
  refillThreshold: 1,
  packedQuantity: 1,
  unpackedQuantity: 0,
  consumeAmount: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
}

beforeEach(async () => {
  await i18n.changeLanguage('tw')
})

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('catalog names on cards and badges in a TW app (D.3)', () => {
  it('user sees the TW name on a tag badge', async () => {
    await renderWithRouter(<TagBadge tag={dairy} tagType={tagType} count={3} />)
    expect(screen.getByText(/乳製品/)).toBeInTheDocument()
    expect(screen.queryByText(/Dairy/)).not.toBeInTheDocument()
  })

  it('user sees the TW name on a recipe card and its delete button', async () => {
    await renderWithRouter(
      <RecipeCard recipe={pancakes} itemCount={0} onDelete={vi.fn()} />,
    )
    expect(screen.getByRole('link', { name: '鬆餅' })).toBeInTheDocument()
    // The delete button's name carries the recipe name too
    expect(screen.getByRole('button', { name: /鬆餅/ })).toBeInTheDocument()
  })

  it('user sees the TW name on a vendor card and its delete button', async () => {
    await renderWithRouter(
      <VendorCard vendor={costco} itemCount={0} onDelete={vi.fn()} />,
    )
    expect(screen.getByRole('link', { name: '好市多' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /好市多/ })).toBeInTheDocument()
  })

  it('user sees the TW name on a shelf card', async () => {
    await renderWithRouter(
      <ShelfList
        shelves={[breakfast]}
        onShelfClick={vi.fn()}
        getItemCount={() => 0}
      />,
    )
    expect(screen.getByText('早餐')).toBeInTheDocument()
    expect(screen.queryByText('Breakfast')).not.toBeInTheDocument()
  })

  it('user sees TW tag names on a template item row', async () => {
    await renderWithRouter(
      <TemplateItemRow
        name="牛奶"
        tags={[dairy]}
        tagTypes={[tagType]}
        isChecked={false}
        onToggle={vi.fn()}
      />,
    )
    expect(screen.getByText('乳製品')).toBeInTheDocument()
  })

  it('user sees the TW item name in the quick update dialog', async () => {
    await renderWithRouter(
      <QuickUpdateDialog
        item={milk}
        isOpen
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => {})}
        settingsAccess={EDITABLE_SETTINGS}
      />,
    )
    expect(within(screen.getByRole('dialog')).getByText('牛奶')).toBeVisible()
  })
})

describe('catalog names in the search tail in a TW app (D.3)', () => {
  it('user sees the TW item name in a row button name', async () => {
    await renderWithRouter(
      <ItemSearchTail
        inLocationItems={[]}
        notStockedHereItems={[milk]}
        renderItem={() => null}
        addToLocationAction={{ label: '加入', onAction: vi.fn() }}
      />,
    )
    expect(screen.getByRole('button', { name: /加入.*牛奶/ })).toBeVisible()
  })
})

describe('catalog names in filter menus and the tag form in a TW app (D.3)', () => {
  it('user sees TW names in the tag type filter menu', async () => {
    const user = userEvent.setup()
    await renderWithRouter(
      <TagTypeDropdown
        tagType={tagType}
        tags={[dairy]}
        selectedTagIds={[]}
        onToggleTag={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    // The trigger shows the tag type, the menu shows the tag
    await user.click(screen.getByRole('button', { name: /類別/ }))
    expect(
      await screen.findByRole('menuitemcheckbox', { name: /乳製品/ }),
    ).toBeInTheDocument()
  })

  it('user sees TW names in the recipe filter menu', async () => {
    const user = userEvent.setup()
    await renderWithRouter(
      <RecipeFilterDropdown
        recipes={[pancakes]}
        selectedIds={[]}
        onToggle={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button'))
    expect(
      await screen.findByRole('menuitemcheckbox', { name: /鬆餅/ }),
    ).toBeInTheDocument()
  })

  it('user sees TW names in the vendor filter menu', async () => {
    const user = userEvent.setup()
    await renderWithRouter(
      <VendorFilterDropdown
        vendors={[costco]}
        selectedIds={[]}
        onToggle={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button'))
    expect(
      await screen.findByRole('menuitemcheckbox', { name: /好市多/ }),
    ).toBeInTheDocument()
  })

  it('user sees the TW tag type name in the tag form', async () => {
    await renderWithRouter(
      <TagInfoForm
        tag={fruit}
        tagTypes={[tagType]}
        parentOptions={[{ ...dairy, depth: 0 }]}
        onSave={vi.fn()}
      />,
    )
    // The type select (the first combobox) shows the tag type's TW name
    expect(elementAt(screen.getAllByRole('combobox'), 0)).toHaveTextContent(
      '類別',
    )
  })
})
