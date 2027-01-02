// Catalog names in the app language on the pantry detail views (catalog
// names, plan task D.3). Each row is written with both names, so the mirror
// `name` is EN, and the test runs in a TW app. A view that still shows the
// mirror shows the EN name and the test fails.
import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RecipeDetailView } from '@/components/recipe/RecipeDetailView'
import { ShelfDetailView } from '@/components/shelf/ShelfDetailView'
import { VendorDetailView } from '@/components/vendor/VendorDetailView'
import { db } from '@/db'
import {
  createItem,
  createRecipe,
  createShelf,
  createVendor,
} from '@/db/operations'
import i18n from '@/i18n'
import { renderWithRouter } from '@/test/utils'
import { DEFAULT_LOCATION_ID } from '@/types'

const createMilk = (extra: { vendorIds?: string[] } = {}) =>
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
      ...extra,
    },
    DEFAULT_LOCATION_ID,
  )

describe('pantry detail views in a TW app (D.3)', () => {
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

  it('user sees the TW vendor name in the vendor view title and the TW item name', async () => {
    const vendor = await createVendor({
      name: 'Costco',
      names: { en: 'Costco', tw: '好市多' },
    })
    await createMilk({ vendorIds: [vendor.id] })

    await renderWithRouter(<VendorDetailView vendorId={vendor.id} />)

    expect(
      await screen.findByRole('heading', { level: 1, name: '好市多' }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { name: /牛奶/ }),
    ).toBeInTheDocument()
  })

  it('user sees the TW recipe name in the recipe view title', async () => {
    const milk = await createMilk()
    const recipe = await createRecipe({
      name: 'Pancakes',
      names: { en: 'Pancakes', tw: '鬆餅' },
      items: [{ itemId: milk.id, defaultAmount: 1 }],
    })

    await renderWithRouter(<RecipeDetailView recipeId={recipe.id} />)

    expect(
      await screen.findByRole('heading', { level: 1, name: '鬆餅' }),
    ).toBeInTheDocument()
  })

  it('user sees the TW shelf name in the shelf view title', async () => {
    const milk = await createMilk()
    const shelf = await createShelf({
      name: 'Breakfast',
      names: { en: 'Breakfast', tw: '早餐' },
      type: 'selection',
      order: 0,
      itemIds: [milk.id],
    })

    await renderWithRouter(<ShelfDetailView shelfId={shelf.id} />)

    expect(await screen.findByText('早餐')).toBeInTheDocument()
    expect(screen.queryByText('Breakfast')).not.toBeInTheDocument()
  })
})
