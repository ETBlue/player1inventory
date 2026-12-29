import type { Meta, StoryObj } from '@storybook/react'
import { BulkLinkDialog } from '.'

// The tag or vendor child dialog of bulk edit (issue #715, owner review
// round 1 of PR #755). Demo rows: a tag type with a child tag, and vendors.

const meta: Meta<typeof BulkLinkDialog> = {
  title: 'Components/Item/BulkLinkDialog',
  component: BulkLinkDialog,
  args: {
    open: true,
    onDone: () => {},
    onCancel: () => {},
    choices: {},
  },
}
export default meta
type Story = StoryObj<typeof BulkLinkDialog>

export const Tags: Story = {
  args: {
    title: 'Edit tags',
    groups: [
      {
        id: 'category',
        heading: 'category',
        rows: [
          { id: 'dairy', label: 'dairy', start: 'some' },
          { id: 'cheese', label: 'cheese', depth: 1, start: 'none' },
          { id: 'vegetables', label: 'vegetables', start: 'none' },
        ],
      },
      {
        id: 'storage',
        heading: 'storage',
        rows: [{ id: 'fridge', label: 'fridge', start: 'all' }],
      },
    ],
  },
}

// Kept picks from an earlier Done: Vegetables shows ticked
export const WithKeptPicks: Story = {
  args: { ...Tags.args, choices: { vegetables: 'add' } },
}

// A long list scrolls inside the dialog; the dialog height is capped
export const LongVendorList: Story = {
  args: {
    title: 'Edit vendors',
    capitalize: false,
    groups: [
      {
        id: 'vendors',
        rows: Array.from({ length: 40 }, (_, i) => ({
          id: `v${i}`,
          label: `Shop ${i + 1}`,
          start: i % 3 === 0 ? ('some' as const) : ('none' as const),
        })),
      },
    ],
  },
}
