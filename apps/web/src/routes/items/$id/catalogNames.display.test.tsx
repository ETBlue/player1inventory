// Catalog names in the app language on the item page (catalog names, plan
// task D.3): the title, the Tags, Vendors and Recipes tabs, and the Log tab.
// Each row is written with both names, so the mirror `name` is EN, and the
// tests run in a TW app. A page that still shows the mirror shows the EN
// name and the test fails.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  addInventoryLog,
  createItem,
  createRecipe,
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
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

async function seed() {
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
  const vendor = await createVendor({
    name: 'Costco',
    names: { en: 'Costco', tw: '好市多' },
  })
  const item = await createItem({
    name: 'Milk',
    names: { en: 'Milk', tw: '牛奶' },
    tagIds: [tag.id],
    vendorIds: [vendor.id],
    targetUnit: 'package',
    targetQuantity: 2,
    refillThreshold: 0,
    packedQuantity: 1,
    unpackedQuantity: 0,
  })
  await createRecipe({
    name: 'Pancakes',
    names: { en: 'Pancakes', tw: '鬆餅' },
    items: [{ itemId: item.id, defaultAmount: 1 }],
  })
  return { item, vendor }
}

describe('item page in a TW app (D.3)', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
    sessionStorage.clear()
    await i18n.changeLanguage('tw')
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
    await db.delete()
  })

  it('user sees the TW item name in the page title', async () => {
    const { item } = await seed()
    renderAt(`/items/${item.id}`)
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: '牛奶' },
        APP_LOAD_WAIT,
      ),
    ).toBeInTheDocument()
  })

  it('user sees the TW recipe name in the converted amounts dialog of the Info tab', async () => {
    // Given Milk used 3 at a time in 鬆餅 (mirror "Pancakes")
    const user = userEvent.setup()
    const { item } = await seed()
    await db.recipes.toCollection().modify((r) => {
      r.items = [{ itemId: item.id, defaultAmount: 3 }]
    })
    renderAt(`/items/${item.id}`)
    await screen.findByRole(
      'heading',
      { level: 1, name: '牛奶' },
      APP_LOAD_WAIT,
    )

    // When the user changes the consume amount to 2 and saves
    const consumeAmount = document.getElementById('consumeAmount')
    if (!(consumeAmount instanceof HTMLInputElement)) {
      throw new Error('expected the consume amount field')
    }
    await user.clear(consumeAmount)
    await user.type(consumeAmount, '2')
    await user.click(
      screen.getByRole('button', { name: i18n.t('common.save') }),
    )

    // Then the dialog names the recipe in TW, not by its EN mirror
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('鬆餅')).toBeInTheDocument()
    expect(within(dialog).queryByText(/Pancakes/i)).not.toBeInTheDocument()
  })

  it('user sees TW names on the Tags tab', async () => {
    const { item } = await seed()
    renderAt(`/items/${item.id}/tags`)
    expect(
      await screen.findByRole('heading', { name: '類別' }, APP_LOAD_WAIT),
    ).toBeInTheDocument()
    expect(await screen.findByText('乳製品')).toBeInTheDocument()
  })

  it('user sees the TW vendor name on the Vendors tab', async () => {
    const { item } = await seed()
    renderAt(`/items/${item.id}/vendors`)
    expect(
      await screen.findByText('好市多', {}, APP_LOAD_WAIT),
    ).toBeInTheDocument()
  })

  it('user sees the TW recipe name on the Recipes tab', async () => {
    const { item } = await seed()
    renderAt(`/items/${item.id}/recipes`)
    expect(
      await screen.findByText('鬆餅', {}, APP_LOAD_WAIT),
    ).toBeInTheDocument()
  })

  it('user sees the TW name of a vendor that still exists on the Log tab', async () => {
    // Given a purchase log that stored the vendor's old EN name only
    const { item, vendor } = await seed()
    await addInventoryLog({
      itemId: item.id,
      delta: 1,
      quantity: 1,
      occurredAt: new Date(2026, 10, 24, 9, 5),
      logKey: 'purchase',
      logParams: { vendorId: vendor.id, vendorName: 'Costco' },
    })

    renderAt(`/items/${item.id}/log`)

    // Then the row names the vendor's current TW name
    expect(
      await screen.findByText('在 好市多 購買', {}, APP_LOAD_WAIT),
    ).toBeInTheDocument()
  })

  it('user sees the TW unit on the Log tab (D.5)', async () => {
    // Given an item in bottles; the old single field holds another word, so
    // a tab that reads it shows "OLD"
    const item = await createItem({
      name: 'Juice',
      names: { en: 'Juice', tw: '果汁' },
      tagIds: [],
      packageUnit: 'bottle',
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 0,
      packedQuantity: 1,
      unpackedQuantity: 0,
    })
    await db.items.update(item.id, { packageUnit: 'OLD' })
    await addInventoryLog({
      itemId: item.id,
      delta: 3,
      quantity: 5,
      occurredAt: new Date(2026, 10, 24, 9, 5),
      logKey: 'stockCount',
    })

    renderAt(`/items/${item.id}/log`)

    // Then the amounts carry the TW unit
    expect(
      await screen.findByText('+3 瓶', {}, APP_LOAD_WAIT),
    ).toBeInTheDocument()
  })
})
