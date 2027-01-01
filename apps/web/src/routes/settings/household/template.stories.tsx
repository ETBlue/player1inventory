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
import { createVendor } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { CloudRolePage, cloudRoleStorySetup } from '@/test/cloudRoleStory'

const meta = {
  title: 'Pages/Settings/Household/Add from Template',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

/** Local mode, with the household's own "PX Mart" (no links yet) */
function AddFromTemplateStory() {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  )
  const [ready, setReady] = useState(false)
  useEffect(() => {
    async function init() {
      await db.delete()
      await db.open()
      await createVendor({ names: { en: 'PX Mart' } })
      setReady(true)
    }
    init()
  }, [])
  if (!ready) return <div>Loading...</div>
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: ['/settings/household/template'],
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

// Language variants (EN/TW) through the Storybook toolbar
export const Default: Story = {
  render: () => <AddFromTemplateStory />,
}

/** Cloud, a household member: a read-only note, no picks */
export const CloudMember: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <CloudRolePage
      path="/settings/household/template"
      householdRole="member"
      mocks={[]}
    />
  ),
}
