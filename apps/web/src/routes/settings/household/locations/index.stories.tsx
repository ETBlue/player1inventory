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
import { createLocation } from '@/db/operations'
import { LOCAL_LOCATION_SORT_KEY } from '@/lib/locationSort'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { DEFAULT_LOCATION_ID } from '@/types'

const meta = {
  title: 'Pages/Settings/Household/Locations/List',
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function DefaultOnlyStory() {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  )
  const [ready, setReady] = useState(false)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()
      // The default location is seeded by the populate hook on fresh open.
      setReady(true)
    }
    setup()
  }, [])

  if (!ready) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: ['/settings/household/locations'],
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

/**
 * `sort`: the local **Sort by** choice (households H7b, owner decision
 * O54-B), written to `localStorage['location-sort']` before the page mounts.
 * `openOffice`: start on the location page of Office instead of the list.
 */
function WithLocationsStory({
  sort,
  openOffice = false,
}: {
  sort?: 'name' | 'custom'
  openOffice?: boolean
}) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  )
  const [startPath, setStartPath] = useState<string | null>(null)

  useEffect(() => {
    async function setup() {
      try {
        if (sort) localStorage.setItem(LOCAL_LOCATION_SORT_KEY, sort)
        else localStorage.removeItem(LOCAL_LOCATION_SORT_KEY)
      } catch {
        // A blocked storage shows Custom, which is still a valid story.
      }
      await db.delete()
      await db.open()
      // Ensure the default exists (fresh open seeds it), then add extras.
      const existing = await db.locations.get(DEFAULT_LOCATION_ID)
      if (!existing) {
        const now = new Date()
        await db.locations.put({
          id: DEFAULT_LOCATION_ID,
          name: 'My Home',
          order: 0,
          isDefault: true,
          createdAt: now,
          updatedAt: now,
        })
      }
      const office = await createLocation('Office')
      await createLocation('Beach House')
      setStartPath(
        openOffice
          ? `/settings/household/locations/${office.id}`
          : '/settings/household/locations',
      )
    }
    setup()
  }, [sort, openOffice])

  if (!startPath) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [startPath] }),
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

export const DefaultOnly: Story = {
  render: () => <DefaultOnlyStory />,
}

export const WithLocations: Story = {
  render: () => <WithLocationsStory />,
}

/**
 * Local mode sorted by Name (households H7b, owner decision O54-B): Beach
 * House, My Home, Office. No row can be dragged under Name.
 */
export const LocalSortedByName: Story = {
  render: () => <WithLocationsStory sort="name" />,
}

/**
 * The location page of Office in local mode (since 2026-12-07, owner
 * request): the name in a field, and Save in the top bar, off until the name
 * changes. Local mode has no people.
 */
export const LocalLocationPage: Story = {
  render: () => <WithLocationsStory openOffice />,
}
