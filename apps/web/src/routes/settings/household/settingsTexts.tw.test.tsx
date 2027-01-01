// Texts on the household settings pages in a TW app. They were English only
// until 2026-12-03. Each test fails if a page goes back to English.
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

const renderAt = (path: string) => {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

describe('household settings pages in a TW app', () => {
  beforeEach(async () => {
    await Promise.all([
      db.vendors.clear(),
      db.recipes.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
      db.shelves.clear(),
      db.items.clear(),
    ])
    sessionStorage.clear()
    await i18n.changeLanguage('tw')
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user sees the vendor page tabs named in TW Mandarin', async () => {
    const vendor = await createVendor('Costco')
    renderAt(`/settings/household/vendors/${vendor.id}`)
    const tabs = within(
      await screen.findByRole('navigation', { name: '供應商分頁' }),
    )
    expect(tabs.getByRole('link', { name: '基本資訊' })).toBeInTheDocument()
    expect(tabs.getByRole('link', { name: '品項' })).toBeInTheDocument()
  })

  it('user sees the recipe page tabs named in TW Mandarin', async () => {
    const recipe = await createRecipe({ name: 'Pancakes' })
    renderAt(`/settings/household/recipes/${recipe.id}`)
    const tabs = within(
      await screen.findByRole('navigation', { name: '食譜分頁' }),
    )
    expect(tabs.getByRole('link', { name: '基本資訊' })).toBeInTheDocument()
  })

  it('user sees the tag page tabs named in TW Mandarin', async () => {
    const tagType = await createTagType({ name: 'Storage' })
    const tag = await createTag({ name: 'Fridge', typeId: tagType.id })
    renderAt(`/settings/household/tags/${tag.id}`)
    const tabs = within(
      await screen.findByRole('navigation', { name: '標籤分頁' }),
    )
    expect(tabs.getByRole('link', { name: '品項' })).toBeInTheDocument()
  })

  it('user hears the tag list drag help and the delete label in TW Mandarin', async () => {
    const tagType = await createTagType({ name: 'Storage' })
    await createTag({ name: 'Fridge', typeId: tagType.id })
    renderAt('/settings/household/tags')
    expect(
      await screen.findByRole('button', { name: '刪除 Storage' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        '按 Enter 開啟標籤。按空白鍵拿起標籤，使用方向鍵移動，再按一次空白鍵或 Enter 放下。',
      ),
    ).toBeInTheDocument()
  })
  it('user sees the shelf list heading and the empty state in TW Mandarin', async () => {
    // No shelf and no item: the empty state shows
    // (docs/features/shelf/2026-12-03-bug-shelf-list-empty-state.md)
    renderAt('/settings/household/shelves')
    expect(
      await screen.findByRole('heading', { level: 1, name: '貨架' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('尚未建立貨架')).toBeInTheDocument()
    expect(screen.getByText('請使用上方按鈕新增貨架。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '新增貨架' })).toBeInTheDocument()
  })

  it('user sees the unsorted row in TW Mandarin', async () => {
    // One item on no shelf: the Unsorted row shows, not the empty state
    await createItem({
      name: 'Milk',
      tagIds: [],
      vendorIds: [],
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    renderAt('/settings/household/shelves')
    expect(await screen.findByText('未分類貨架')).toBeInTheDocument()
    // The delete confirm of a shelf names the same group
    expect(i18n.t('settings.shelves.deleteDescription')).toBe(
      `品項會移到「${i18n.t('pantry.group.noShelf')}」。`,
    )
    expect(screen.queryByText('尚未建立貨架')).not.toBeInTheDocument()
  })

  it('user sees a filter shelf row in TW Mandarin', async () => {
    await createShelf({
      name: 'Breakfast',
      type: 'filter',
      order: 0,
      filterConfig: {},
    })
    renderAt('/settings/household/shelves')
    expect(await screen.findByText('0 個篩選條件')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '刪除 Breakfast' }),
    ).toBeInTheDocument()
  })

  it('user sees the shelf page tabs, type and buttons in TW Mandarin', async () => {
    const shelf = await createShelf({
      name: 'Breakfast',
      type: 'filter',
      order: 0,
      filterConfig: {},
    })
    renderAt(`/settings/household/shelves/${shelf.id}`)
    const tabs = within(
      await screen.findByRole('navigation', { name: '貨架分頁' }),
    )
    expect(tabs.getByRole('link', { name: '篩選條件' })).toBeInTheDocument()
    expect(screen.getByText('篩選')).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: '刪除貨架' }),
    ).toBeInTheDocument()
  })
})
