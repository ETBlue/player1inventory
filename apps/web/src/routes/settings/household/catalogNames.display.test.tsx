// Catalog names in the app language on the settings lists and detail pages
// (catalog names, plan task D.3). Each row is written with both names, so
// the mirror `name` is EN, and the tests run in a TW app. A page that still
// shows the mirror shows the EN name and the test fails.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import i18n from '@/i18n'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { TagColor } from '@/types'

const renderAt = (path: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const history = createMemoryHistory({ initialEntries: [path] })
  const router = createRouter({ routeTree, history })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const pageHeading = (name: string) =>
  screen.findByRole('heading', { level: 1, name }, APP_LOAD_WAIT)

describe('settings pages in a TW app (D.3)', APP_TEST_TIMEOUT, () => {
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
    await i18n.changeLanguage('tw')
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user sees the TW tag name in the tag page title', async () => {
    const tagType = await createTagType({
      name: 'Category',
      names: { en: 'Category', tw: '類別' },
      color: TagColor.blue,
    })
    const tag = await createTag({
      name: 'Dairy',
      names: { en: 'Dairy', tw: '乳製品' },
      typeId: tagType.id,
    })
    renderAt(`/settings/household/tags/${tag.id}`)
    expect(await pageHeading('乳製品')).toBeInTheDocument()
  })

  it('user sees the TW vendor name in the vendor page title', async () => {
    const vendor = await createVendor({
      name: 'Costco',
      names: { en: 'Costco', tw: '好市多' },
    })
    renderAt(`/settings/household/vendors/${vendor.id}`)
    expect(await pageHeading('好市多')).toBeInTheDocument()
  })

  it('user sees the TW recipe name in the recipe page title', async () => {
    const recipe = await createRecipe({
      name: 'Pancakes',
      names: { en: 'Pancakes', tw: '鬆餅' },
    })
    renderAt(`/settings/household/recipes/${recipe.id}`)
    expect(await pageHeading('鬆餅')).toBeInTheDocument()
  })

  it('user sees the TW shelf name in the shelf page title', async () => {
    const shelf = await createShelf({
      name: 'Breakfast',
      names: { en: 'Breakfast', tw: '早餐' },
      type: 'selection',
      order: 0,
      itemIds: [],
    })
    renderAt(`/settings/household/shelves/${shelf.id}`)
    expect(await pageHeading('早餐')).toBeInTheDocument()
  })

  it('user sees TW names in the shelf list', async () => {
    await createShelf({
      name: 'Breakfast',
      names: { en: 'Breakfast', tw: '早餐' },
      type: 'selection',
      order: 0,
      itemIds: [],
    })
    renderAt('/settings/household/shelves')
    const main = within(await screen.findByRole('main', {}, APP_LOAD_WAIT))
    expect(await main.findByText('早餐', {}, APP_LOAD_WAIT)).toBeVisible()
    expect(main.queryByText('Breakfast')).not.toBeInTheDocument()
  })

  it('user sees TW tag type names in the tag list', async () => {
    await createTagType({
      name: 'Category',
      names: { en: 'Category', tw: '類別' },
      color: TagColor.blue,
    })
    renderAt('/settings/household/tags')
    expect(
      await screen.findByRole('heading', { name: '類別' }, APP_LOAD_WAIT),
    ).toBeInTheDocument()
  })

  it('user sees TW names on the shelf filters tab', async () => {
    const tagType = await createTagType({
      name: 'Category',
      names: { en: 'Category', tw: '類別' },
      color: TagColor.blue,
    })
    await createTag({
      name: 'Dairy',
      names: { en: 'Dairy', tw: '乳製品' },
      typeId: tagType.id,
    })
    await createVendor({
      name: 'Costco',
      names: { en: 'Costco', tw: '好市多' },
    })
    await createRecipe({
      name: 'Pancakes',
      names: { en: 'Pancakes', tw: '鬆餅' },
    })
    const shelf = await createShelf({
      name: 'Breakfast',
      names: { en: 'Breakfast', tw: '早餐' },
      type: 'filter',
      order: 0,
      filterConfig: {},
    })
    renderAt(`/settings/household/shelves/${shelf.id}/filters`)
    const main = within(await screen.findByRole('main', {}, APP_LOAD_WAIT))
    for (const name of ['類別', '乳製品', '好市多', '鬆餅']) {
      expect(await main.findByText(name, { exact: false })).toBeInTheDocument()
    }
  })

  it('user sees the EN vendor name in an EN app when the mirror is TW', async () => {
    await i18n.changeLanguage('en')
    const vendor = await createVendor({
      name: '好市多',
      names: { en: 'Costco', tw: '好市多' },
    })
    renderAt(`/settings/household/vendors/${vendor.id}`)
    expect(await pageHeading('Costco')).toBeInTheDocument()
  })

  it('user sees a vendor name with one language in an EN app', async () => {
    await i18n.changeLanguage('en')
    const vendor = await createVendor({ names: { tw: '好市多' } })
    renderAt(`/settings/household/vendors/${vendor.id}`)
    expect(await pageHeading('好市多')).toBeInTheDocument()
  })
})
