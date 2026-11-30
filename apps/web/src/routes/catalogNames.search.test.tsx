// Search, exact match and sort by catalog names in a TW app (catalog names,
// plan task D.4; design *Search, "already exists", sorting and filters*).
//
// Every row has both names, and its stored mirror `name` is set to the TW
// name on purpose. So a page that still searches the mirror cannot find a row
// by "milk", and a page that searches only the SHOWN name (the TW name here)
// cannot either. Only a search over every name passes.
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
  createItem,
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

const mainArea = async () =>
  within(await screen.findByRole('main', {}, APP_LOAD_WAIT))

const itemFields = {
  tagIds: [],
  targetUnit: 'package' as const,
  targetQuantity: 2,
  refillThreshold: 0,
  packedQuantity: 1,
  unpackedQuantity: 0,
  consumeAmount: 1,
}

/**
 * Milk (牛奶) and Eggs (雞蛋), both stocked here, both at one vendor, tagged,
 * on one shelf, and each in its own recipe. Every mirror `name` is TW.
 */
async function seed() {
  const vendor = await createVendor({
    name: 'Costco',
    names: { en: 'Costco', tw: '好市多' },
  })
  const tagType = await createTagType({
    name: 'Category',
    names: { en: 'Category', tw: '類別' },
    color: TagColor.blue,
  })
  const tag = await createTag({
    typeId: tagType.id,
    name: 'Dairy',
    names: { en: 'Dairy', tw: '乳製品' },
  })
  const milk = await createItem({
    ...itemFields,
    name: 'Milk',
    names: { en: 'Milk', tw: '牛奶' },
    tagIds: [tag.id],
    vendorIds: [vendor.id],
  })
  const eggs = await createItem({
    ...itemFields,
    name: 'Eggs',
    names: { en: 'Eggs', tw: '雞蛋' },
    tagIds: [tag.id],
    vendorIds: [vendor.id],
  })
  const pancakes = await createRecipe({
    name: 'Pancakes',
    names: { en: 'Pancakes', tw: '鬆餅' },
    items: [{ itemId: milk.id, defaultAmount: 1 }],
  })
  const omelette = await createRecipe({
    name: 'Omelette',
    names: { en: 'Omelette', tw: '歐姆蛋' },
    items: [{ itemId: eggs.id, defaultAmount: 1 }],
  })
  const shelf = await createShelf({
    name: 'Breakfast',
    names: { en: 'Breakfast', tw: '早餐' },
    type: 'selection',
    order: 0,
    itemIds: [milk.id, eggs.id],
  })
  // The mirrors in TW, so neither the mirror nor the shown name holds "milk"
  await db.items.update(milk.id, { name: '牛奶' })
  await db.items.update(eggs.id, { name: '雞蛋' })
  await db.recipes.update(pancakes.id, { name: '鬆餅' })
  await db.recipes.update(omelette.id, { name: '歐姆蛋' })
  return { vendor, tag, shelf, pancakes }
}

type Seeded = Awaited<ReturnType<typeof seed>>

describe('search by every name in a TW app (D.4)', APP_TEST_TIMEOUT, () => {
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

  it('user finds 牛奶 on the pantry by typing "milk"', async () => {
    await seed()
    renderAt('/?q=milk')
    const main = await mainArea()
    expect(
      await main.findByRole('heading', { name: /牛奶/ }, APP_LOAD_WAIT),
    ).toBeInTheDocument()
    expect(
      main.queryByRole('heading', { name: /雞蛋/ }),
    ).not.toBeInTheDocument()
  })

  it('user finds 牛奶 on the vendor cart page by typing "milk"', async () => {
    const { vendor } = await seed()
    renderAt(`/shopping/${vendor.id}?q=milk`)
    const main = await mainArea()
    expect(
      await main.findByRole('heading', { name: /牛奶/ }, APP_LOAD_WAIT),
    ).toBeInTheDocument()
    expect(
      main.queryByRole('heading', { name: /雞蛋/ }),
    ).not.toBeInTheDocument()
  })

  it('user finds the recipe that holds 牛奶 on the cooking page by typing "milk"', async () => {
    await seed()
    renderAt('/cooking?q=milk')
    const main = await mainArea()
    expect(
      await main.findByRole('checkbox', { name: '鬆餅' }, APP_LOAD_WAIT),
    ).toBeInTheDocument()
    expect(
      main.queryByRole('checkbox', { name: '歐姆蛋' }),
    ).not.toBeInTheDocument()
  })

  // Decision D4: a row found by its other-language name shows its shown name
  // only. The title highlight marks the search text inside the SHOWN name, so
  // this row has no mark. Chosen in task D.4 as the simplest behaviour that
  // follows D4; a mark on text that is not on screen cannot be shown.
  it('user finds 鬆餅 by its English title, with no highlight', async () => {
    await seed()
    renderAt('/cooking?q=pancake')
    const main = await mainArea()
    const box = await main.findByRole(
      'checkbox',
      { name: '鬆餅' },
      APP_LOAD_WAIT,
    )
    expect(box).toBeInTheDocument()
    expect(main.queryByRole('checkbox', { name: '歐姆蛋' })).toBeNull()
    expect(document.querySelector('main mark')).toBeNull()
  })

  it('user sees the highlight when the search text is in the shown title', async () => {
    // A control for the test above: the mark check can see a mark
    await seed()
    renderAt('/cooking?q=鬆')
    const main = await mainArea()
    await main.findByRole('checkbox', { name: '鬆餅' }, APP_LOAD_WAIT)
    expect(document.querySelector('main mark')).toHaveTextContent('鬆')
  })

  it("user is not offered Create on the cooking page for a recipe's English title", async () => {
    await seed()
    renderAt('/cooking?q=Pancakes')
    const main = await mainArea()
    await main.findByRole('checkbox', { name: '鬆餅' }, APP_LOAD_WAIT)
    // Wait for the search row: Create renders in it, beside Clear search.
    // Without this wait the check below could run before the row renders.
    await main.findByRole('button', { name: 'Clear search' }, APP_LOAD_WAIT)
    expect(main.queryByRole('button', { name: /Create/ })).toBeNull()
  })

  it('user is offered Create on the cooking page for a title no recipe has', async () => {
    // A control for the test above: the Create check can see the button
    await seed()
    renderAt('/cooking?q=Pancake')
    const main = await mainArea()
    await main.findByRole('checkbox', { name: '鬆餅' }, APP_LOAD_WAIT)
    expect(
      await main.findByRole('button', { name: /Create/ }, APP_LOAD_WAIT),
    ).toBeInTheDocument()
  })

  // itemListToolbar.clearSearch in TW
  const CLEAR_SEARCH = '清除搜尋'

  const itemsTab = {
    tags: (r: Seeded) => `/settings/household/tags/${r.tag.id}/items`,
    vendors: (r: Seeded) => `/settings/household/vendors/${r.vendor.id}/items`,
    recipes: (r: Seeded) =>
      `/settings/household/recipes/${r.pancakes.id}/items`,
    shelves: (r: Seeded) => `/settings/household/shelves/${r.shelf.id}/items`,
  }

  for (const [tab, pathOf] of Object.entries(itemsTab)) {
    it(`user finds 牛奶 by "mil" on the ${tab} Items tab`, async () => {
      renderAt(`${pathOf(await seed())}?q=mil`)
      const main = await mainArea()
      expect(
        await main.findByText('牛奶', {}, APP_LOAD_WAIT),
      ).toBeInTheDocument()
      expect(main.queryByText('雞蛋')).not.toBeInTheDocument()
      // A control for the next test: "mil" is no item's whole name, so
      // Create is offered, and the check below can see the button
      // `findByRole`: the button can render after the list (it failed 2 of
      // about 9 runs with `getByRole`)
      expect(
        await main.findByRole('button', { name: '新增品項' }, APP_LOAD_WAIT),
      ).toBeInTheDocument()
    })

    it(`user is not offered Create for "Milk" on the ${tab} Items tab`, async () => {
      renderAt(`${pathOf(await seed())}?q=Milk`)
      const main = await mainArea()
      await main.findByText('牛奶', {}, APP_LOAD_WAIT)
      // Wait for the search row: Create renders in it, beside the clear
      // button. Without this wait the check below could run before the row
      // renders.
      await main.findByRole('button', { name: CLEAR_SEARCH }, APP_LOAD_WAIT)
      expect(
        main.queryByRole('button', { name: '新增品項' }),
      ).not.toBeInTheDocument()
    })
  }
})

describe('sort by the shown name in a TW app (D.4)', APP_TEST_TIMEOUT, () => {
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

  it('user sees the vendor list in Zhuyin order', async () => {
    // Given three vendors. By the EN mirror the order is Eggs, Milk, Rice.
    // By stroke count it is 牛 (4), 米 (6), 雞 (18). Zhuyin gives
    // 米 (ㄇ), 牛 (ㄋ), 雞 (ㄐ).
    await createVendor({
      name: 'Eggs Shop',
      names: { en: 'Eggs Shop', tw: '雞蛋行' },
    })
    await createVendor({
      name: 'Milk Bar',
      names: { en: 'Milk Bar', tw: '牛奶站' },
    })
    await createVendor({
      name: 'Rice Mart',
      names: { en: 'Rice Mart', tw: '米店' },
    })
    renderAt('/settings/household/vendors')
    const main = await mainArea()
    await main.findByText('米店', {}, APP_LOAD_WAIT)
    const names = main
      .getAllByText(/^(米店|牛奶站|雞蛋行)$/)
      .map((el) => el.textContent)
    expect(names).toEqual(['米店', '牛奶站', '雞蛋行'])
  })
})
