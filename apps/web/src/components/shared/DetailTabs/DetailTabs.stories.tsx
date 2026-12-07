import type { Meta, StoryObj } from '@storybook/react'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  Calculator,
  ChefHat,
  History,
  Info,
  ListTodo,
  Store,
  Tags,
} from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { DetailTab, DetailTabs } from '.'

const meta = {
  title: 'Components/Shared/DetailTabs',
  component: DetailTabs,
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof DetailTabs>

export default meta
type Story = StoryObj<typeof meta>

// A memory router at `path`, so the links resolve and the tab whose address
// is `path` is the open one. `container-type` stands in for the app shell,
// which gives `w-[100cqw]` its width.
function InRouter({ path, children }: { path: string; children: ReactNode }) {
  const [router] = useState(() =>
    createRouter({
      routeTree: createRootRoute({
        component: () => (
          <div className="[container-type:inline-size]">{children}</div>
        ),
      }),
      history: createMemoryHistory({ initialEntries: [path] }),
    }),
  )
  return <RouterProvider router={router} />
}

// The item page: six tabs, Info open. Below `sm` only the icons show.
export const ItemPage: Story = {
  args: { label: 'Item sections', children: null },
  render: (args) => (
    <InRouter path="/items/milk">
      <DetailTabs label={args.label}>
        <DetailTab
          to="/items/$id"
          params={{ id: 'milk' }}
          activeOptions={{ exact: true }}
          icon={Info}
          label="Info"
        />
        <DetailTab
          to="/items/$id/stock"
          params={{ id: 'milk' }}
          icon={Calculator}
          label="Stock"
        />
        <DetailTab
          to="/items/$id/tags"
          params={{ id: 'milk' }}
          icon={Tags}
          label="Tags"
        />
        <DetailTab
          to="/items/$id/vendors"
          params={{ id: 'milk' }}
          icon={Store}
          label="Vendors"
        />
        <DetailTab
          to="/items/$id/recipes"
          params={{ id: 'milk' }}
          icon={ChefHat}
          label="Recipes"
        />
        <DetailTab
          to="/items/$id/log"
          params={{ id: 'milk' }}
          icon={History}
          label="Log"
        />
      </DetailTabs>
    </InRouter>
  ),
}

// A settings detail page (a tag): Info and Items, Items open.
export const SettingsPage: Story = {
  args: { label: 'Tag sections', children: null },
  render: (args) => (
    <InRouter path="/settings/household/tags/dairy/items">
      <DetailTabs label={args.label}>
        <DetailTab
          to="/settings/household/tags/$id"
          params={{ id: 'dairy' }}
          activeOptions={{ exact: true }}
          icon={Info}
          label="Info"
        />
        <DetailTab
          to="/settings/household/tags/$id/items"
          params={{ id: 'dairy' }}
          icon={ListTodo}
          label="Items"
        />
      </DetailTabs>
    </InRouter>
  ),
}
