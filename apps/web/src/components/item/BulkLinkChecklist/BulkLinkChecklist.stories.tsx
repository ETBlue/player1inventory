import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { BulkLinkChecklist, type BulkLinkRow } from '.'

// One group of the bulk edit dialog's tag or vendor tick list (issue #715).
// The `Interactive` story keeps the rows in state, so a click shows the
// next state; the dialog decides that order (`nextLinkChoice`).

const meta: Meta<typeof BulkLinkChecklist> = {
  title: 'Components/Item/BulkLinkChecklist',
  component: BulkLinkChecklist,
  args: { onToggle: () => {} },
}
export default meta
type Story = StoryObj<typeof BulkLinkChecklist>

// A tag type with a child tag: ticked, a dash, and empty
export const TagType: Story = {
  args: {
    heading: 'storage',
    rows: [
      { id: 'fridge', name: 'fridge', checked: true },
      { id: 'door', name: 'door shelf', depth: 1, checked: 'indeterminate' },
      { id: 'freezer', name: 'freezer', checked: false },
    ],
  },
}

// Vendors: no heading, and the names keep their own casing
export const Vendors: Story = {
  args: {
    capitalize: false,
    rows: [
      { id: 'costco', name: 'Costco', checked: 'indeterminate' },
      { id: 'iherb', name: 'iHerb', checked: false },
      { id: '7-eleven', name: '7-Eleven', checked: true },
    ],
  },
}

function InteractiveList() {
  const [rows, setRows] = useState<BulkLinkRow[]>([
    { id: 'dairy', name: 'dairy', checked: 'indeterminate' },
    { id: 'snack', name: 'snack', checked: false },
  ])
  return (
    <BulkLinkChecklist
      heading="kind"
      rows={rows}
      onToggle={(id) =>
        setRows((current) =>
          current.map((row) =>
            row.id === id ? { ...row, checked: row.checked !== true } : row,
          ),
        )
      }
    />
  )
}

// A click ticks a row, the next click empties it
export const Interactive: Story = {
  render: () => <InteractiveList />,
}
