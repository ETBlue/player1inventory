import type { Meta, StoryObj } from '@storybook/react'
import { ArrowUp, Filter, Plus, Search } from 'lucide-react'
import { SelectAllCheckbox } from '@/components/pantry/SelectAllCheckbox'
import { Toolbar } from '@/components/shared/Toolbar'
import { Button } from '@/components/ui/button'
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
