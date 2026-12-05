import { ApolloProvider } from '@apollo/client/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { ArrowUp, Filter, Plus, Search } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { ItemListToolbar } from '@/components/item/ItemListToolbar'
import { SelectAllCheckbox } from '@/components/pantry/SelectAllCheckbox'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { Toolbar } from '@/components/shared/Toolbar'
import { Button } from '@/components/ui/button'
import { noopApolloClient } from '@/test/apolloStub'
import type { Item } from '@/types'
import { ListHeaderRows } from '.'

const meta = {
  title: 'Components/Shared/ListHeaderRows',
  component: ListHeaderRows,
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof ListHeaderRows>

export default meta
type Story = StoryObj<typeof meta>

// Row 2 as `ItemListToolbar variant="row2"` draws it: no background, no
// border. Plain buttons here, so the story needs no router or query client.
const row2 = (
  <Toolbar className="bg-transparent border-none">
    <Button size="icon" variant="neutral-ghost" aria-label="Sort direction">
      <ArrowUp />
    </Button>
    <Button size="icon" variant="neutral-ghost" aria-label="Filters">
      <Filter />
    </Button>
    <Button size="icon" variant="neutral-ghost" aria-label="Search">
      <Search />
    </Button>
    <span className="flex-1" />
    <Button variant="neutral-outline">Select</Button>
  </Toolbar>
)

const row1 = (
  <>
    <span className="flex-1">Pantry</span>
    <Button icon={<Plus />}>Add</Button>
  </>
)

// The Pantry list: row 1 (page controls), row 2 (list controls), one line.
export const TwoRows: Story = {
  args: { row1, row2 },
}

// Select mode: the bulk edit bar takes the place of row 1; row 2 stays, and
// the select-all row sits under it.
export const SelectBarReplacesRow1: Story = {
  args: {
    row1,
    row2,
    selectBar: (
      <section aria-label="Selected items">
        <Toolbar className="flex-wrap">
          <output aria-live="polite">2 selected</output>
          <span className="flex-1" />
          <Button variant="neutral-outline">Cancel</Button>
          <Button>Edit</Button>
        </Toolbar>
      </section>
    ),
    selectAll: (
      <SelectAllCheckbox
        checked="indeterminate"
        disabled={false}
        onSelectShown={() => {}}
        onDeselectShown={() => {}}
      />
    ),
  },
}

// The cart page for a location viewer: the "view only" note sits between
// row 1 and row 2. Row 1 ends with its own 2px line; one 1px line separates
// the note from row 2 (toolbar line gaps follow-up).
export const ViewOnlyNote: Story = {
  args: {
    row1,
    note: <ReadOnlyNote text="View only. You can't change anything here." />,
    row2,
  },
}

// A Settings item tab: the page's own toolbar is row 1, so only row 2.
export const Row2Only: Story = {
  args: { row2 },
}

// The same rows inside a scroll area: they stay on top while the list
// scrolls under them.
export const Sticky: Story = {
  args: { row2, sticky: true },
  render: (args) => (
    <div className="h-64 overflow-y-auto">
      <ListHeaderRows {...args} />
      <ul>
        {Array.from({ length: 30 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
          <li key={i} className="px-3 py-2">
            Item {i + 1}
          </li>
        ))}
      </ul>
    </div>
  ),
}

// ItemListToolbar reads the filters and the search from the URL, so this
// story needs a router (and the query client and Apollo stub its tag read
// uses). The URL opens the filter row and the search row.
function UrlProviders({ url, children }: { url: string; children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient())
  const [router] = useState(() =>
    createRouter({
      routeTree: createRootRoute({ component: () => <>{children}</> }),
      history: createMemoryHistory({ initialEntries: [url] }),
    }),
  )
  return (
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>
  )
}

const subrowItems: Item[] = [
  {
    id: 'item-1',
    name: 'Milk',
    tagIds: [],
    vendorIds: [],
    targetUnit: 'package',
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
]

// Select mode with every subrow open: the filter row, the search row and the
// select-all row. Each subrow starts with one 1px line; the header's own line
// closes the last one (toolbar subrow lines design).
export const SelectModeAllSubrowsOpen: Story = {
  render: () => (
    <UrlProviders url="/?filters=1&q=Milk">
      <ListHeaderRows
        data-testid="rows"
        selectBar={
          <section aria-label="Selected items">
            <Toolbar className="flex-wrap">
              <output aria-live="polite">1 selected</output>
              <span className="flex-1" />
              <Button variant="neutral-outline">Cancel</Button>
              <Button>Edit</Button>
            </Toolbar>
          </section>
        }
        row2={
          <ItemListToolbar
            variant="row2"
            sortBy="name"
            sortDirection="asc"
            onSortChange={() => {}}
            items={subrowItems}
          />
        }
        selectAll={
          <SelectAllCheckbox
            checked={true}
            disabled={false}
            onSelectShown={() => {}}
            onDeselectShown={() => {}}
          />
        }
      />
    </UrlProviders>
  ),
}
