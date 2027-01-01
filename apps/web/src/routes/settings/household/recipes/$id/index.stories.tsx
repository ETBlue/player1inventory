import { ApolloProvider } from '@apollo/client/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { db } from '@/db'
import { createRecipe } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { CloudRolePage, cloudRoleStorySetup } from '@/test/cloudRoleStory'
import { suggestionPageMocks } from '@/test/nameSuggestionFixtures'

const meta = {
  title: 'Pages/Settings/Household/Recipes/Info',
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
  const [recipeId, setRecipeId] = useState<string | null>(null)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()

      const recipe = await createRecipe({ name: 'Pasta Bolognese' })
      setRecipeId(recipe.id)
      setReady(true)
    }
    setup()
  }, [])

  if (!ready || !recipeId) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: [`/settings/household/recipes/${recipeId}`],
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

// Cloud, a manager, 咖哩飯 with no EN name (catalog templates plan PR M2c):
// the empty EN input lists the waiting AI suggestion "Curry rice" (from a
// deleted account, so "AI" alone) when it is clicked
export const CloudNameProposals: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <CloudRolePage
      path="/settings/household/recipes/recipe-names-curry"
      householdRole="manager"
      mocks={suggestionPageMocks()}
    />
  ),
}
