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
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'

const meta = {
  title: 'Components/App Shell/Layout',
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function LayoutStory({ path }: { path: string }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  )
  const [ready, setReady] = useState(false)

  useEffect(() => {
    async function init() {
      await db.delete()
      await db.open()
      setReady(true)
    }
    init()
  }, [])

  if (!ready) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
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

// Story 1: Regular page — nav visible, pb-20 bottom padding applied
export const Default: Story = {
  render: () => <LayoutStory path="/" />,
}

// Story 2: Fullscreen page — nav hidden, no bottom padding.
// /onboarding is full-screen on every screen width.
export const FullscreenPage: Story = {
  render: () => <LayoutStory path="/onboarding" />,
}

// Story 3: Household list page. On a desktop-width canvas it keeps the
// sidebar; on a mobile-width canvas it is full-screen with its own Back
// button. Resize the canvas across 1024px to see both.
export const HouseholdListPage: Story = {
  render: () => <LayoutStory path="/settings/household/vendors" />,
}
