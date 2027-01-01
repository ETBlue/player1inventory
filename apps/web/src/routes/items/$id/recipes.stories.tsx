import { ApolloProvider } from '@apollo/client/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { db } from '@/db'
import { createItem, createRecipe } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { addRecipeWithOldLinks } from '@/test/oldRecipeLinks'

const meta = {
  title: 'Pages/Items/Detail/Recipes',
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function DefaultStory() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  )
  const [ready, setReady] = useState(false)
  const [itemId, setItemId] = useState<string | null>(null)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()

      const item = await createItem({
        name: 'Eggs',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 1,
        unpackedQuantity: 0,
        consumeAmount: 1,
      })

      // Recipes exist but item is not assigned to any
      await createRecipe({ name: 'Omelette', items: [] })
      await createRecipe({ name: 'Scrambled Eggs', items: [] })

      setItemId(item.id)
      setReady(true)
    }
    setup()
  }, [])

  if (!ready || !itemId) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: [`/items/${itemId}/recipes`],
    }),
    context: { queryClient },
  })

  return (
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>
  )
}

function WithRecipesStory({
  nonConsumable = false,
}: {
  nonConsumable?: boolean
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  )
  const [ready, setReady] = useState(false)
  const [itemId, setItemId] = useState<string | null>(null)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()

      // The non-consumable variant is a Teapot: it stays in the recipe it
      // was in (removable), but cannot join another one (owner decision
      // 2026-11-26: only consumable items can be in a recipe)
      const item = await createItem({
        name: nonConsumable ? 'Teapot' : 'Flour',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 3,
        refillThreshold: 1,
        packedQuantity: 2,
        unpackedQuantity: 0,
        consumeAmount: 1,
        ...(nonConsumable ? { consumable: false } : {}),
      })

      // Recipe with this item assigned. For the non-consumable item it is
      // an old link, made before the rule: no write can make one any more.
      await (nonConsumable ? addRecipeWithOldLinks : createRecipe)({
        name: 'Pancakes',
        items: [{ itemId: item.id, defaultAmount: 1 }],
      })
      // Another recipe without this item
      await createRecipe({ name: 'Pasta Sauce', items: [] })

      setItemId(item.id)
      setReady(true)
    }
    setup()
  }, [nonConsumable])

  if (!ready || !itemId) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: [`/items/${itemId}/recipes`],
    }),
    context: { queryClient },
  })

  return (
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>
  )
}

function EmptyRecipesStory() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  )
  const [ready, setReady] = useState(false)
  const [itemId, setItemId] = useState<string | null>(null)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()

      const item = await createItem({
        name: 'Butter',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 1,
        unpackedQuantity: 0,
        consumeAmount: 1,
      })

      // No recipes at all
      setItemId(item.id)
      setReady(true)
    }
    setup()
  }, [])

  if (!ready || !itemId) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: [`/items/${itemId}/recipes`],
    }),
    context: { queryClient },
  })

  return (
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>
  )
}

export const Default: Story = {
  render: () => <DefaultStory />,
}

// A pressed badge that is not saved yet: the top bar Save is on (item
// relations Save, design
// `docs/features/items/2026-11-27-item-relations-save-design.md`). The
// `play` presses "Omelette"; the smoke test presses it the same way.
export const PressedUnsaved: Story = {
  name: 'Pressed, not saved yet',
  render: () => <DefaultStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const user = userEvent.setup()

    await user.click(await canvas.findByRole('button', { name: 'Omelette' }))

    await waitFor(() =>
      expect(canvas.getByRole('button', { name: /^save$/i })).toBeEnabled(),
    )
  },
}

export const WithRecipes: Story = {
  render: () => <WithRecipesStory />,
}

export const EmptyRecipes: Story = {
  render: () => <EmptyRecipesStory />,
}

export const NonConsumableItem: Story = {
  render: () => <WithRecipesStory nonConsumable />,
}
