import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { RemoveLocationItemsDialog } from './RemoveLocationItemsDialog'

// The confirm of the location Items tab's Save when items are unticked
// (location items tab plan, task W2.6). Demo data only.

const meta = {
  title: 'Components/Location/RemoveLocationItemsDialog',
  component: RemoveLocationItemsDialog,
  args: {
    open: true,
    locationName: 'Beach House',
    onConfirm: fn(),
    onCancel: fn(),
    rows: [
      { id: 'rice', label: 'rice', onHand: '2 bags', inCart: true },
      { id: 'milk', label: 'milk', onHand: '1 bottle', inCart: false },
      { id: 'salt', label: 'salt', onHand: null, inCart: true },
      { id: 'tea', label: 'green tea', onHand: null, inCart: false },
    ],
  },
} satisfies Meta<typeof RemoveLocationItemsDialog>

export default meta
type Story = StoryObj<typeof meta>

export const WithStockAndCarts: Story = {}

export const OneItemNoStock: Story = {
  args: {
    rows: [{ id: 'tea', label: 'green tea', onHand: null, inCart: false }],
  },
}

export const Saving: Story = { args: { isPending: true } }
