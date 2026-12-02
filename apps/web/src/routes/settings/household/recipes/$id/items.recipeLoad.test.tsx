// The recipe Items tab waits for the recipe before it lists the items.
//
// The tab marks an item as assigned from the recipe (`useRecipe`), and puts
// assigned items in their own group above the others. When the item list
// loaded before the recipe, every item first showed as NOT assigned (an
// empty checkbox), then jumped to the assigned group with a checked box when
// the recipe arrived. React mounts the row again in the new group, so a test
// that held the first row saw it leave the page. That was the cause of the
// flaky `catalogNames.search.test.tsx` › "user finds 牛奶 by "mil" on the
// recipes Items tab": it failed every time the items loaded first.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createItem, createRecipe } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'

const held = { recipe: false }
let releaseRecipe: () => void = () => {}

vi.mock('@/db/operations', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/db/operations')>()
  return {
    ...original,
    // `useRecipe` reads one recipe with `getRecipe`. While held, the read
    // waits until the test releases it.
    getRecipe: async (...args: Parameters<typeof original.getRecipe>) => {
      if (held.recipe) {
        await new Promise<void>((resolve) => {
          releaseRecipe = resolve
        })
      }
      return original.getRecipe(...args)
    },
  }
})

describe('Recipe Items tab while the recipe loads', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    held.recipe = false
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  it('user never sees an assigned item as not assigned while the recipe loads', async () => {
    // Given Noodles, which is in the recipe Pasta
    const noodles = await createItem({
      name: 'Noodles',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      vendorIds: [],
    })
    const pasta = await createRecipe({
      name: 'Pasta',
      items: [{ itemId: noodles.id, defaultAmount: 1 }],
    })

    // When the tab opens and the item list loads before the recipe
    held.recipe = true
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider
          router={createRouter({
            routeTree,
            history: createMemoryHistory({
              initialEntries: [`/settings/household/recipes/${pasta.id}/items`],
            }),
          })}
        />
      </QueryClientProvider>,
    )
    await waitFor(() => {
      const itemsLoaded = queryClient
        .getQueryCache()
        .findAll({ queryKey: ['items'] })
        .some((q) => q.state.status === 'success')
      expect(itemsLoaded).toBe(true)
    })

    // Then Noodles is not listed as "not assigned" (an empty Add checkbox)
    expect(screen.queryByLabelText('Add Noodles')).not.toBeInTheDocument()

    // When the recipe arrives
    releaseRecipe()

    // Then Noodles shows as assigned
    expect(await screen.findByLabelText('Remove Noodles')).toBeInTheDocument()
  })
})
