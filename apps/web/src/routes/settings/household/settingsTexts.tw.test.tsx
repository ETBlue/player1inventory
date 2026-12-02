// Texts on the household settings pages in a TW app. They were English only
// until 2026-12-03. Each test fails if a page goes back to English.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  createRecipe,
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

  it('user sees the vendor page tabs named in Chinese', async () => {
    const vendor = await createVendor('Costco')
    renderAt(`/settings/household/vendors/${vendor.id}`)
    expect(
      await screen.findByRole('link', { name: '供應商基本資訊分頁' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: '供應商品項分頁' }),
    ).toBeInTheDocument()
  })

  it('user sees the recipe page tabs named in Chinese', async () => {
    const recipe = await createRecipe({ name: 'Pancakes' })
    renderAt(`/settings/household/recipes/${recipe.id}`)
    expect(
      await screen.findByRole('link', { name: '食譜基本資訊分頁' }),
    ).toBeInTheDocument()
  })

  it('user sees the tag page tabs named in Chinese', async () => {
    const tagType = await createTagType({ name: 'Storage' })
    const tag = await createTag({ name: 'Fridge', typeId: tagType.id })
    renderAt(`/settings/household/tags/${tag.id}`)
    expect(
      await screen.findByRole('link', { name: '標籤品項分頁' }),
    ).toBeInTheDocument()
  })

  it('user hears the tag list drag help and the delete label in Chinese', async () => {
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
})
