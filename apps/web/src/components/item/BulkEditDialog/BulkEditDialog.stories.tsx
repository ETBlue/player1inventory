import type { Decorator, Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen, userEvent, within } from 'storybook/test'
import {
  bulkItem,
  editableAccess,
  gramsItem,
  HOME,
  linkCatalog,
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

// Every picked item holds the same values: each field shows the value,
// Packed and Unpacked included (bulk edit polish BP18).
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
// Packed stays on; Unpacked is hidden, with the reason (BP18).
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
      await screen.findByRole('switch', { name: 'Active at Home' }),
    )
    await userEvent.click(screen.getByRole('switch', { name: 'Consumable' }))
    await userEvent.click(screen.getByRole('button', { name: 'Update' }))
  },
}

// No item is consumable: one "Amount" field, in whole pieces (BP18, BP19).
export const NotConsumable: Story = {
  args: {
    items: [
      bulkItem('hammer', { consumable: false, packedQuantity: 1 }),
      bulkItem('saw', { consumable: false, packedQuantity: 2 }),
    ],
  },
}

// Packed set to 0 for three items: the confirm lists Packed and says each
// changed item gets a stock count entry in its log (BP19).
export const AmountConfirm: Story = {
  args: {
    items: [
      bulkItem('beans', { packedQuantity: 1 }),
      bulkItem('corn', { packedQuantity: 2 }),
      bulkItem('peas', { packedQuantity: 5 }),
    ],
  },
  play: async () => {
    await userEvent.type(
      await screen.findByRole('spinbutton', { name: 'Packed (bag)' }),
      '0',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Update' }))
  },
}

// Tags and vendors (issue #715): one compact row each, "No changes" and an
// Edit button that opens the tick list in its own dialog.
const tagsAndVendorsArgs = {
  items: [
    bulkItem('milk', {
      tagIds: ['dairy', 'fridge'],
      vendorIds: ['costco', '7-eleven'],
    }),
    bulkItem('yogurt', { tagIds: ['fridge'], vendorIds: ['costco'] }),
  ],
  access: editableAccess(linkCatalog()),
}
export const TagsAndVendors: Story = { args: tagsAndVendorsArgs }

// The tags child dialog, open over the bulk edit dialog
export const TagsDialog: Story = {
  args: tagsAndVendorsArgs,
  play: async () => {
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit tags' }),
    )
  },
}

async function pickTagsAndVendor() {
  await userEvent.click(
    await screen.findByRole('button', { name: 'Edit tags' }),
  )
  const tags = await screen.findByRole('dialog', { name: 'Edit tags' })
  await userEvent.click(
    within(tags).getByRole('checkbox', { name: 'vegetables' }),
  )
  await userEvent.click(within(tags).getByRole('checkbox', { name: 'fridge' }))
  await userEvent.click(within(tags).getByRole('button', { name: 'Done' }))
  await userEvent.click(screen.getByRole('button', { name: 'Edit vendors' }))
  const vendors = await screen.findByRole('dialog', { name: 'Edit vendors' })
  await userEvent.click(
    within(vendors).getByRole('checkbox', { name: 'iHerb' }),
  )
  await userEvent.click(within(vendors).getByRole('button', { name: 'Done' }))
}

// After Done in both child dialogs: each row sums up its picks
export const TagsAndVendorsPicked: Story = {
  args: tagsAndVendorsArgs,
  play: pickTagsAndVendor,
}

// The confirm after the picks above
export const TagsAndVendorsConfirm: Story = {
  args: tagsAndVendorsArgs,
  play: async () => {
    await pickTagsAndVendor()
    await userEvent.click(screen.getByRole('button', { name: 'Update' }))
  },
}
