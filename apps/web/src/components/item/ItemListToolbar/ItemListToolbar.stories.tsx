import { ApolloProvider } from '@apollo/client/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  Link,
  RouterProvider,
} from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useCheckedOnlyView } from '@/hooks/useCheckedOnlyView'
import type { SortDirection, SortField } from '@/lib/sortUtils'
import { noopApolloClient } from '@/test/apolloStub'
import type { Item, Recipe, Vendor } from '@/types'
import { ItemListToolbar } from '.'

const queryClient = new QueryClient()

const createStoryRouter = (
  storyComponent: React.ComponentType,
  initialUrl = '/',
) => {
  const rootRoute = createRootRoute({
    component: storyComponent as () => React.ReactNode,
  })

  return createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: [initialUrl] }),
  })
}

function RouterWrapper({
  children,
  initialUrl,
}: {
  children: React.ReactNode
  initialUrl?: string
}) {
  const [router] = useState(() =>
    createStoryRouter(() => <>{children}</>, initialUrl),
  )
  return <RouterProvider router={router} />
}

const meta: Meta<typeof ItemListToolbar> = {
  title: 'Components/Item/ItemListToolbar',
  component: ItemListToolbar,
  decorators: [
    (Story, context) => (
      <ApolloProvider client={noopApolloClient}>
        <QueryClientProvider client={queryClient}>
          {/* A story may open with a search already typed (`?q=`) */}
          <RouterWrapper initialUrl={context.parameters.initialUrl}>
            <Story />
          </RouterWrapper>
        </QueryClientProvider>
      </ApolloProvider>
    ),
  ],
}

export default meta
type Story = StoryObj<typeof ItemListToolbar>

// `ItemListToolbar` reads only `id`, `name`, `tagIds` and `vendorIds` off an
// item: `filterItems` reads `tagIds` (ItemListToolbar.tsx:129 ->
// src/lib/filterUtils.ts:42), `items.length` is the total count (line 136), and
// the `ItemFilters` it renders (line 287) reads `vendorIds` and `id`. The
// per-location stock state (targetQuantity, refillThreshold, packedQuantity,
// unpackedQuantity) moved off `Item` onto `ItemStock` in v15/v16.
const makeItem = (
  overrides: Pick<Item, 'id' | 'name' | 'tagIds' | 'vendorIds'> & Partial<Item>,
): Item => ({
  targetUnit: 'package',
  consumeAmount: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
})

const mockItems: Item[] = [
  makeItem({
    id: 'item-1',
    name: 'Milk',
    tagIds: ['tag-1'],
    vendorIds: ['v1'],
  }),
  makeItem({
    id: 'item-2',
    name: 'Eggs',
    tagIds: [],
    vendorIds: ['v1', 'v2'],
  }),
]

const mockVendors: Vendor[] = [
  { id: 'v1', name: 'Costco', createdAt: new Date() },
  { id: 'v2', name: 'Safeway', createdAt: new Date() },
]

const mockRecipes: Recipe[] = [
  {
    id: 'r1',
    name: 'Pancakes',
    items: [{ itemId: 'item-1', defaultAmount: 2 }],
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 'r2',
    name: 'Scrambled Eggs',
    items: [{ itemId: 'item-2', defaultAmount: 3 }],
    createdAt: new Date(),
    updatedAt: new Date(),
  },
]

function Controlled(props: Partial<Parameters<typeof ItemListToolbar>[0]>) {
  const [sortBy, setSortBy] = useState<SortField>('name')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')

  return (
    <ItemListToolbar
      sortBy={sortBy}
      sortDirection={sortDirection}
      onSortChange={(f, d) => {
        setSortBy(f)
        setSortDirection(d)
      }}
      {...props}
    />
  )
}

export const Default: Story = {
  render: () => <Controlled items={mockItems} />,
}

// Row 2 of a list header (`ListHeaderRows`): no background and no border,
// so it reads as part of the list, under row 1 (bulk edit polish, BP5).
export const Row2Variant: Story = {
  render: () => (
    <Controlled variant="row2" isRelationsToggleEnabled items={mockItems} />
  ),
}

export const WithTagsToggle: Story = {
  render: () => <Controlled isRelationsToggleEnabled items={mockItems} />,
}

export const WithAddButton: Story = {
  render: () => (
    <Controlled isRelationsToggleEnabled items={mockItems}>
      <Link to="/">
        <Button icon={<Plus />}>Add item</Button>
      </Link>
    </Controlled>
  ),
}

export const WithLeadingSlot: Story = {
  render: () => {
    const [vendor, setVendor] = useState('')
    return (
      <Controlled
        items={mockItems}
        leading={
          <Select value={vendor || 'all'} onValueChange={setVendor}>
            <SelectTrigger className="bg-transparent border-none">
              <SelectValue placeholder="All vendors" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All vendors</SelectItem>
              <SelectItem value="vendor-1">Costco (12)</SelectItem>
              <SelectItem value="vendor-2">Trader Joe's (8)</SelectItem>
            </SelectContent>
          </Select>
        }
      />
    )
  },
}

export const SortedByStock: Story = {
  render: () => {
    const [sortBy, setSortBy] = useState<SortField>('stock')
    const [sortDirection, setSortDirection] = useState<SortDirection>('asc')

    return (
      <ItemListToolbar
        sortBy={sortBy}
        sortDirection={sortDirection}
        onSortChange={(f, d) => {
          setSortBy(f)
          setSortDirection(d)
        }}
        isRelationsToggleEnabled
        items={mockItems}
      />
    )
  },
}

export const DescendingSort: Story = {
  render: () => {
    const [sortBy, setSortBy] = useState<SortField>('name')
    const [sortDirection, setSortDirection] = useState<SortDirection>('desc')

    return (
      <ItemListToolbar
        sortBy={sortBy}
        sortDirection={sortDirection}
        onSortChange={(f, d) => {
          setSortBy(f)
          setSortDirection(d)
        }}
        isRelationsToggleEnabled
        items={mockItems}
      />
    )
  },
}

export const WithVendors: Story = {
  render: () => (
    <Controlled
      isRelationsToggleEnabled
      items={mockItems}
      vendors={mockVendors}
    />
  ),
}

export const WithRecipes: Story = {
  render: () => (
    <Controlled
      isRelationsToggleEnabled
      items={mockItems}
      recipes={mockRecipes}
    />
  ),
}

export const WithVendorsAndRecipes: Story = {
  render: () => (
    <Controlled
      isRelationsToggleEnabled
      items={mockItems}
      vendors={mockVendors}
      recipes={mockRecipes}
    />
  ),
}

export const HideVendorFilter: Story = {
  render: () => (
    <Controlled
      isRelationsToggleEnabled
      items={mockItems}
      vendors={mockVendors}
      recipes={mockRecipes}
      hideVendorFilter
    />
  ),
}

export const HideRecipeFilter: Story = {
  render: () => (
    <Controlled
      isRelationsToggleEnabled
      items={mockItems}
      vendors={mockVendors}
      recipes={mockRecipes}
      hideRecipeFilter
    />
  ),
}

export const CreateButtonLoading: Story = {
  render: () => (
    <Controlled
      items={mockItems}
      onCreateFromSearch={() => {}}
      hasExactMatch={false}
      isCreating
    />
  ),
}

// A household member searched for a new name (households H5): no Create
// button, and a note under the search row says why.
export const CreateReadOnlyNote: Story = {
  parameters: { initialUrl: '/?q=Butter' },
  render: () => (
    <Controlled
      items={mockItems}
      hasExactMatch={false}
      createReadOnlyNote="Only a household owner or manager can create a new item."
    />
  ),
}

// Row 2 with both subrows open: the filter row (and its status) and the search
// row. Each subrow starts with one 1px line (toolbar subrow lines design).
export const FiltersAndSearchOpen: Story = {
  parameters: { initialUrl: '/?filters=1&q=Milk' },
  render: () => (
    <Controlled
      variant="row2"
      items={mockItems}
      vendors={mockVendors}
      recipes={mockRecipes}
    />
  ),
}

// Filters closed but a vendor filter still on: only the status row shows,
// and it still starts with the line.
export const FilterStatusOnly: Story = {
  parameters: { initialUrl: '/?f_vendor=v1' },
  render: () => (
    <Controlled
      variant="row2"
      items={mockItems}
      vendors={mockVendors}
      recipes={mockRecipes}
    />
  ),
}

// A list with ticks: "Checked only" is a filter, between Filters and Search.
// Milk is ticked; turning the filter on shows "Showing 1 of 2 items", and
// "Clear filter" turns it off.
function WithTicks() {
  const ticked = ['item-1']
  const checkedOnly = useCheckedOnlyView(ticked, (id) => ticked.includes(id))
  return (
    <Controlled variant="row2" items={mockItems} checkedOnly={checkedOnly} />
  )
}

export const WithCheckedOnly: Story = {
  render: () => <WithTicks />,
}
