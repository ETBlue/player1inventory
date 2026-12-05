import type { Decorator, Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen, userEvent } from 'storybook/test'
import {
  bulkItem,
  editableAccess,
  gramsItem,
  HOME,
  memberAccess,
  OFFICE,
  stockRow,
} from '@/test/bulkEditAccess'
import { BulkEditDialog } from '.'

// The bulk edit dialog (design 2026-12-05 bulk edit items, B8 to B22). The
// `access` fixtures stand in for `useBulkItemEdit`, so no Dexie or Apollo.

const queryClient = new QueryClient()
const withQueryClient: Decorator = (Story) => (
  <QueryClientProvider client={queryClient}>
    <Story />
  </QueryClientProvider>
)

const meta: Meta<typeof BulkEditDialog> = {
  title: 'Components/Item/BulkEditDialog',
  component: BulkEditDialog,
  decorators: [withQueryClient],
  args: {
    isOpen: true,
    onClose: () => {},
    onSave: async () => {},
    access: editableAccess(),
  },
}
export default meta
type Story = StoryObj<typeof BulkEditDialog>

// Every picked item holds the same values: each field shows the value.
export const AllSame: Story = {
  args: { items: [bulkItem('rice'), bulkItem('salt'), bulkItem('flour')] },
}

// The items differ in every field: each field shows Mixed.
export const AllMixed: Story = {
  args: {
    items: [
      bulkItem('rice', {
        targetQuantity: 2,
        refillThreshold: 1,
        packageUnitNames: { en: 'bag' },
        expirationMode: 'disabled',
      }),
      bulkItem('salt', {
        targetQuantity: 3,
        refillThreshold: 2,
        isActive: false,
        consumable: false,
        consumeAmount: 2,
        packageUnitNames: { en: 'box' },
        expirationMode: 'date',
        expirationThreshold: 3,
      }),
    ],
  },
}

// One item in g, one in ml: the three numbers are off, with the note (B10).
export const DifferentUnits: Story = {
  args: {
    items: [
      gramsItem('flour'),
      gramsItem('milk', { measurementUnitNames: { en: 'ml' } }),
    ],
  },
}

// Consumable off for an item in g with opened stock at two locations: the
// converted amounts step (B13, B14).
export const ConsumableOffWithConversions: Story = {
  args: {
    items: [gramsItem('flour'), bulkItem('rice')],
    access: editableAccess({
      stocksByItem: new Map([
        [
          'flour',
          [
            stockRow('flour', HOME, {
              unpackedQuantity: 250,
              targetQuantity: 750,
              refillThreshold: 250,
            }),
            stockRow('flour', OFFICE, {
              targetQuantity: 1250,
              refillThreshold: 500,
            }),
          ],
        ],
      ]),
    }),
  },
  play: async () => {
    await userEvent.click(
      await screen.findByRole('switch', { name: 'Consumable' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Update' }))
  },
}

// A household member who is a participant here: only "At {location}" (B21).
export const MemberView: Story = {
  args: {
    items: [bulkItem('rice'), bulkItem('salt')],
    access: memberAccess(),
  },
}

// The confirm, with the location group, a catalog group and 12 names.
export const Confirm: Story = {
  args: {
    items: Array.from({ length: 12 }, (_, i) =>
      bulkItem(`item ${String(i + 1).padStart(2, '0')}`),
    ),
  },
  play: async () => {
    await userEvent.click(
      await screen.findByRole('switch', { name: 'Active here' }),
    )
    await userEvent.click(screen.getByRole('switch', { name: 'Consumable' }))
    await userEvent.click(screen.getByRole('button', { name: 'Update' }))
  },
}
