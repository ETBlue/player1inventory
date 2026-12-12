import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { useState } from 'react'
import { AddFromTemplateCard } from './AddFromTemplateCard'

// The card holds a router `Link`, so it renders inside a one-route router.
// Local mode: `usePermissions` lets everyone edit the catalog.
function WithRouter() {
  const [queryClient] = useState(() => new QueryClient())
  const [router] = useState(() =>
    createRouter({
      routeTree: createRootRoute({ component: AddFromTemplateCard }),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    }),
  )
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

const meta: Meta<typeof WithRouter> = {
  title: 'Components/Settings/AddFromTemplateCard',
  component: WithRouter,
  parameters: { layout: 'padded' },
}

export default meta
type Story = StoryObj<typeof WithRouter>

export const Default: Story = {}
