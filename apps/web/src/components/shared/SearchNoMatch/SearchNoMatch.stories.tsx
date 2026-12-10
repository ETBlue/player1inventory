import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { SearchInput } from '@/components/shared/SearchInput'
import { SearchNoMatch } from '.'

const meta = {
  title: 'Components/Shared/SearchNoMatch',
  component: SearchNoMatch,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof SearchNoMatch>

export default meta
type Story = StoryObj<typeof meta>

// A search field and the message under it, the way a list page shows them.
// Clear the search empties the field and puts the focus back in it.
function SearchWithNoMatch({
  initial,
  description,
}: {
  initial: string
  description?: string
}) {
  const [query, setQuery] = useState(initial)
  return (
    <div className="max-w-sm">
      <div className="flex items-center gap-2 border border-accessory-default px-3">
        <SearchInput
          label="Search items..."
          value={query}
          onValueChange={setQuery}
        />
      </div>
      {query.trim() ? (
        <SearchNoMatch
          query={query}
          searchLabel="Search items..."
          onClear={() => setQuery('')}
          {...(description !== undefined ? { description } : {})}
        />
      ) : (
        <p className="py-12 text-center text-foreground-muted">
          (The list shows every item again.)
        </p>
      )}
    </div>
  )
}

// The general hint under the query
export const Default: Story = {
  args: { query: 'pizza', searchLabel: 'Search items...', onClear: () => {} },
  render: () => <SearchWithNoMatch initial="pizza" />,
}

// A page that says what was searched (a Pantry vendor view)
export const WithPageLine: Story = {
  args: { query: 'pizza', searchLabel: 'Search items...', onClear: () => {} },
  render: () => (
    <SearchWithNoMatch
      initial="pizza"
      description="No item matching your search is assigned to this vendor"
    />
  ),
}

// A full-width query, as a Zhuyin keyboard types it
export const FullWidthQuery: Story = {
  args: {
    query: 'ｐｉｚｚａ',
    searchLabel: 'Search items...',
    onClear: () => {},
  },
  render: () => <SearchWithNoMatch initial="ｐｉｚｚａ" />,
}
