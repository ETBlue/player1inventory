// The pantry views' own texts in a TW app. These texts were English only
// until 2026-12-03. Each test fails if a view goes back to English.
import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RecipeDetailView } from '@/components/recipe/RecipeDetailView'
import { ShelfDetailView } from '@/components/shelf/ShelfDetailView'
import { VendorDetailView } from '@/components/vendor/VendorDetailView'
import { VendorGroupView } from '@/components/vendor/VendorGroupView'
import { db } from '@/db'
import { createItem } from '@/db/operations'
import i18n from '@/i18n'
import { renderWithRouter } from '@/test/utils'
import { DEFAULT_LOCATION_ID } from '@/types'

const createMilk = () =>
  createItem(
    {
      name: 'Milk',
      names: { en: 'Milk', tw: '牛奶' },
      tagIds: [],
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    },
    DEFAULT_LOCATION_ID,
  )

describe('pantry views in a TW app', () => {
  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.shelves.clear(),
      db.recipes.clear(),
      db.vendors.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
    ])
    sessionStorage.clear()
    localStorage.clear()
    await i18n.changeLanguage('tw')
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user sees the no vendor page title and Go back in TW Mandarin', async () => {
    await createMilk()
    await renderWithRouter(<VendorDetailView vendorId="unsorted" />)
    expect(
      await screen.findByRole('heading', { level: 1, name: '未指定供應商' }),
    ).toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: '回上一頁' }).length,
    ).toBeGreaterThan(0)
  })

  it('user sees the no recipe page title in TW Mandarin', async () => {
    await createMilk()
    await renderWithRouter(<RecipeDetailView recipeId="unsorted" />)
    expect(
      await screen.findByRole('heading', { level: 1, name: '無食譜' }),
    ).toBeInTheDocument()
  })

  it('user sees the unsorted shelf page title in TW Mandarin', async () => {
    await createMilk()
    await renderWithRouter(<ShelfDetailView shelfId="unsorted" />)
    expect(
      await screen.findByRole('heading', { level: 1, name: '未分類貨架' }),
    ).toBeInTheDocument()
  })

  it('user sees the no vendor group card in TW Mandarin', async () => {
    await createMilk()
    await renderWithRouter(<VendorGroupView />)
    expect(await screen.findByText('未指定供應商')).toBeInTheDocument()
  })
})
