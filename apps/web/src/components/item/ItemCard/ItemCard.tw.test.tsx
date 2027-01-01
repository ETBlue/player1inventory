import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { renderWithRouter } from '@/test/utils'
import type { PantryItem, Recipe, Tag, Vendor } from '@/types'
import { ItemCard } from '.'

// These texts were English only until 2026-12-03. Each test fails if the
// card goes back to a hard-coded English text.

beforeEach(async () => {
  await i18n.changeLanguage('tw')
})

afterEach(async () => {
  await i18n.changeLanguage('en')
})

const baseItem: PantryItem = {
  id: 'item-1',
  name: 'Milk',
  tagIds: [],
  consumeAmount: 1,
  targetUnit: 'package',
  packedQuantity: 2,
  unpackedQuantity: 0,
  targetQuantity: 4,
  refillThreshold: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
}

describe('ItemCard in a TW app', () => {
  it('user sees the cart and amount controls named in TW Mandarin', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={null}
        item={baseItem}
        tags={[]}
        tagTypes={[]}
        mode="cooking"
        isChecked={true}
        onCheckboxToggle={vi.fn()}
        controlAmount={2}
        onAmountChange={vi.fn()}
      />,
    )
    expect(
      screen.getByRole('checkbox', { name: '移除 Milk' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '減少 Milk 的數量' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '增加 Milk 的數量' }),
    ).toBeInTheDocument()
  })

  it('user sees the expiry and the relation counts in TW Mandarin', async () => {
    const item: PantryItem = {
      ...baseItem,
      expirationMode: 'days from purchase',
      estimatedDueDays: 5,
      dueDate: new Date(Date.now() + 5 * 86400000),
      tagIds: ['t1', 't2'],
      vendorIds: ['v1'],
    }
    const tags = [
      { id: 't1', name: 'a', typeId: 'tt' },
      { id: 't2', name: 'b', typeId: 'tt' },
    ] as Tag[]
    const vendors = [{ id: 'v1', name: 'Costco' }] as Vendor[]
    const recipes = [] as Recipe[]
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={new Date()}
        item={item}
        tags={tags}
        tagTypes={[]}
        vendors={vendors}
        recipes={recipes}
        showTags={false}
      />,
    )
    expect(screen.getByText('5 天後到期')).toBeInTheDocument()
    expect(screen.getByText('2 個標籤')).toBeInTheDocument()
    expect(screen.getByText('1 個供應商')).toBeInTheDocument()
  })

  it('user hears an inactive item named in TW Mandarin', async () => {
    const item: PantryItem = {
      ...baseItem,
      targetQuantity: 0,
      refillThreshold: 0,
      isActive: false,
    }
    await renderWithRouter(
      <ItemCard lastPurchaseDate={null} item={item} tags={[]} tagTypes={[]} />,
    )
    expect(screen.getByText('暫時沒在用', { exact: false })).toHaveClass(
      'sr-only',
    )
  })
})
