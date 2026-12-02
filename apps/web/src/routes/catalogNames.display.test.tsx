// Catalog names in the app language on the shopping and cooking pages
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
import { createItem, createRecipe, createVendor } from '@/db/operations'
import i18n from '@/i18n'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'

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
  const vendor = await createVendor({
    name: 'Costco',
    names: { en: 'Costco', tw: '好市多' },
  })
  const item = await createItem({
    name: 'Milk',
    names: { en: 'Milk', tw: '牛奶' },
    tagIds: [],
    vendorIds: [vendor.id],
    targetUnit: 'package',
    targetQuantity: 2,
    refillThreshold: 0,
    packedQuantity: 1,
    unpackedQuantity: 0,
    consumeAmount: 1,
  })
  await createRecipe({
    name: 'Pancakes',
    names: { en: 'Pancakes', tw: '鬆餅' },
    items: [{ itemId: item.id, defaultAmount: 1 }],
  })
  return { vendor, item }
}

describe('shopping and cooking in a TW app (D.3)', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
    sessionStorage.clear()
    localStorage.clear()
    localStorage.setItem('e2e-skip-onboarding', 'true')
    await i18n.changeLanguage('tw')
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
    await db.delete()
  })

  it('user sees the TW recipe name on the cooking page', async () => {
    await seed()
    renderAt('/cooking')
    const main = within(await screen.findByRole('main', {}, APP_LOAD_WAIT))
    expect(
      await main.findByRole('checkbox', { name: '鬆餅' }, APP_LOAD_WAIT),
    ).toBeInTheDocument()
    expect(main.queryByText('Pancakes')).not.toBeInTheDocument()
  })

  it('user sees the TW vendor name on the shopping list', async () => {
    await seed()
    renderAt('/shopping')
    const main = within(await screen.findByRole('main', {}, APP_LOAD_WAIT))
    expect(
      await main.findByText('好市多', {}, APP_LOAD_WAIT),
    ).toBeInTheDocument()
  })

  it('user sees the TW vendor and item names on the vendor cart page', async () => {
    const { vendor } = await seed()
    renderAt(`/shopping/${vendor.id}`)
    const main = within(await screen.findByRole('main', {}, APP_LOAD_WAIT))
    expect(
      await main.findByText('好市多', {}, APP_LOAD_WAIT),
    ).toBeInTheDocument()
    expect(
      await main.findByRole('heading', { name: /牛奶/ }),
    ).toBeInTheDocument()
  })
})
