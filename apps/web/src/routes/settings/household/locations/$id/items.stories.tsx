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
import { createItem, createLocation } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'

// The location Items tab in local mode (location items tab plan, PR W2).
// Demo data only. The roles are tested in `items.roles.test.tsx`.

const meta = {
  title: 'Pages/Settings/Household/Locations/Items',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function ItemsTabStory({ withItems }: { withItems: boolean }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  )
  const [locationId, setLocationId] = useState<string | null>(null)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()
      const cabin = await createLocation('Beach Cabin')
      if (withItems) {
        // Stocked at the cabin
        await createItem(
          { name: 'Rice', tagIds: [], packedQuantity: 2 },
          cabin.id,
        )
        await createItem({ name: 'Green tea', tagIds: [] }, cabin.id)
        // Stocked only at My Home
        await createItem({ name: 'Milk', tagIds: [] })
        await createItem({ name: 'Olive oil', tagIds: [] })
      }
      setLocationId(cabin.id)
    }
    setup()
  }, [withItems])

  if (!locationId) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: [`/settings/household/locations/${locationId}/items`],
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

export const WithItems: Story = {
  render: () => <ItemsTabStory withItems />,
}

export const NoItems: Story = {
  render: () => <ItemsTabStory withItems={false} />,
}
