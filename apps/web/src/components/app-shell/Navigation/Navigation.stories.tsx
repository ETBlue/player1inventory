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
  title: 'Components/App Shell/Navigation',
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function NavigationStory({ path }: { path: string }) {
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

// Story 1: Pantry tab active (home)
export const PantryActive: Story = {
  render: () => <NavigationStory path="/" />,
}

// Story 2: Shopping tab active
export const CartActive: Story = {
  render: () => <NavigationStory path="/shopping" />,
}

// Story 3: Cooking tab active
export const CookingActive: Story = {
  render: () => <NavigationStory path="/cooking" />,
}

// Story 4: Settings tab active. On mobile `/settings` is one of the four
// bottom bar tab pages, so the bar shows there (owner request, 2026-12-05).
// From 2026-11-23 to then it was full-screen, and this story did not exist.
export const SettingsActive: Story = {
  render: () => <NavigationStory path="/settings" />,
}

// Story 5: Hidden on fullscreen pages (items, and every settings page below
// `/settings` on mobile). The bar is lg:hidden, so on a desktop-width canvas
// it is hidden on every page.
export const HiddenOnFullscreen: Story = {
  render: () => <NavigationStory path="/settings/household" />,
}
