// The cooking page's own texts in a TW app. These texts were English only
// until 2026-12-03. The test fails if one goes back to English.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createItem, createRecipe } from '@/db/operations'
import i18n from '@/i18n'
import { routeTree } from '@/routeTree.gen'

describe('cooking page in a TW app', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    sessionStorage.clear()
    await i18n.changeLanguage('tw')
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user sees the toolbar search controls in TW Mandarin', async () => {
    const flour = await createItem({
      name: 'Flour',
      targetUnit: 'package',
      targetQuantity: 10,
      refillThreshold: 2,
      packedQuantity: 5,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: flour.id, defaultAmount: 1 }],
    })
    const history = createMemoryHistory({
      initialEntries: ['/cooking?q=zzz'],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    expect(
      await screen.findByRole('button', { name: '清除搜尋' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '新增' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '選擇排序依據' }),
    ).toBeInTheDocument()
  })

  it('user sees the recipe expand button named in TW Mandarin', async () => {
    const flour = await createItem({
      name: 'Flour',
      targetUnit: 'package',
      targetQuantity: 10,
      refillThreshold: 2,
      packedQuantity: 5,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })
    await createRecipe({
      name: 'Pasta',
      items: [{ itemId: flour.id, defaultAmount: 1 }],
    })
    const history = createMemoryHistory({ initialEntries: ['/cooking'] })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    expect(
      await screen.findByRole('button', { name: '展開 Pasta' }),
    ).toBeInTheDocument()
  })
})
