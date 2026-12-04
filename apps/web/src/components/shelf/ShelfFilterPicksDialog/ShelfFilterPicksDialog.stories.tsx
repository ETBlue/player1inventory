import type { Meta, StoryObj } from '@storybook/react'
import { screen, userEvent } from 'storybook/test'
import type { ItemSettingsPlan } from '@/lib/itemSettingsChange'
import type { FilterAxis } from '@/lib/shelfUtils'
import { ShelfFilterPicksDialog } from './ShelfFilterPicksDialog'

const meta: Meta<typeof ShelfFilterPicksDialog> = {
  title: 'Components/Shelf/ShelfFilterPicksDialog',
  component: ShelfFilterPicksDialog,
}

export default meta
type Story = StoryObj<typeof ShelfFilterPicksDialog>

const vendorAxis: FilterAxis = {
  key: 'vendor',
  kind: 'vendor',
  options: [{ id: 'v1', name: 'Costco', depth: 0 }],
}

const categoryAxis: FilterAxis = {
  key: 'tt-cat',
  kind: 'tag',
  typeName: 'Category',
  options: [
    { id: 'dairy', name: 'Dairy', depth: 0 },
    { id: 'frozen', name: 'Frozen', depth: 0 },
  ],
}

// A rule naming Dairy only. Its child and grandchild tags are offered below it,
// indented, and Dairy is picked by default.
const dairyTreeAxis: FilterAxis = {
  key: 'tt-cat',
  kind: 'tag',
  typeName: 'Category',
  options: [
    { id: 'dairy', name: 'Dairy', depth: 0 },
    { id: 'cheese', name: 'Cheese', depth: 1 },
    { id: 'milk', name: 'Milk', depth: 1 },
    { id: 'cow-milk', name: 'Cow milk', depth: 2 },
    { id: 'oat-milk', name: 'Oat milk', depth: 2 },
  ],
}

const storageMetAxis: FilterAxis = {
  key: 'tt-sto',
  kind: 'tag',
  typeName: 'Storage',
  options: [{ id: 'fridge', name: 'Fridge', depth: 0 }],
  metBy: 'fridge',
}

const multiVendorAxis: FilterAxis = {
  key: 'vendor',
  kind: 'vendor',
  options: [
    { id: 'v1', name: 'Costco', depth: 0 },
    { id: 'v2', name: '7-Eleven', depth: 0 },
  ],
}

const recipeAxis: FilterAxis = {
  key: 'recipe',
  kind: 'recipe',
  options: [
    { id: 'r1', name: 'Pancakes', depth: 0 },
    { id: 'r2', name: 'Waffles', depth: 0 },
  ],
}

export const SingleOpenAxis: Story = {
  args: {
    open: true,
    itemName: 'Oat Milk',
    shelfName: 'Costco Runs',
    axes: [vendorAxis],
    onOpenChange: () => {},
    onConfirm: async () => {},
  },
}

export const ThreeOpenAxes: Story = {
  args: {
    open: true,
    itemName: 'Oat Milk',
    shelfName: 'Breakfast Supplies',
    axes: [categoryAxis, multiVendorAxis, recipeAxis],
    onOpenChange: () => {},
    onConfirm: async () => {},
  },
}

export const ChildTags: Story = {
  args: {
    open: true,
    itemName: 'Oat Milk',
    shelfName: 'Dairy',
    axes: [dairyTreeAxis],
    onOpenChange: () => {},
    onConfirm: async () => {},
  },
}

export const SomeAlreadyMet: Story = {
  args: {
    open: true,
    itemName: 'Oat Milk',
    shelfName: 'Dairy',
    axes: [storageMetAxis, categoryAxis],
    onOpenChange: () => {},
    onConfirm: async () => {},
  },
}

export const WriteFailed: Story = {
  args: {
    open: true,
    itemName: 'Oat Milk',
    shelfName: 'Dairy',
    axes: [categoryAxis],
    onOpenChange: () => {},
    onConfirm: async () => {
      throw new Error('boom')
    },
  },
  // Picks an axis option and submits, so the rejected onConfirm's inline
  // error is visible without a viewer having to interact by hand. The
  // dialog portals to document.body, so this queries the whole `screen`
  // rather than a `within(canvasElement)` scope that would never see it.
  play: async () => {
    const user = userEvent.setup()

    await user.click(await screen.findByRole('radio', { name: 'Frozen' }))
    await user.click(await screen.findByRole('button', { name: /add/i }))

    await screen.findByText(/couldn't add to this shelf/i)
  },
}

// Shelf consumable plan task B.6: the Consumable row (design section 6).
const notConsumableAxis: FilterAxis = {
  key: 'consumable',
  kind: 'consumable',
  options: [{ id: 'notConsumable', name: '', depth: 0 }],
}

const consumableAxis: FilterAxis = {
  key: 'consumable',
  kind: 'consumable',
  options: [{ id: 'consumable', name: '', depth: 0 }],
}

// Mug in one recipe, stocked at two locations with different numbers.
const mugPlan: ItemSettingsPlan = {
  adjustments: [],
  toNonConsumable: true,
  removedFromRecipes: 1,
  conversions: [
    {
      locationId: 'loc-home',
      locationName: 'Home',
      before: {
        unpackedQuantity: 0.5,
        targetQuantity: 2.5,
        refillThreshold: 0.5,
      },
      after: { unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 1 },
    },
    {
      locationId: 'loc-office',
      locationName: 'Office',
      before: {
        unpackedQuantity: 0.25,
        targetQuantity: 1.5,
        refillThreshold: 0,
      },
      after: { unpackedQuantity: 0, targetQuantity: 2, refillThreshold: 0 },
    },
  ],
}

// "Mark as not consumable": the recipe line, the stock line and the
// location table with Target and Refill as fields.
export const MarkNotConsumable: Story = {
  args: {
    open: true,
    itemName: 'Mug',
    shelfName: 'Kitchenware',
    axes: [notConsumableAxis],
    consumablePlan: mugPlan,
    switchedToUnit: 'pack',
    onOpenChange: () => {},
    onConfirm: async () => {},
  },
}

// The item's stock rows or the recipes are still loading: Add is off.
export const MarkNotConsumableLoading: Story = {
  args: {
    ...MarkNotConsumable.args,
    consumablePlan: null,
  },
}

// A location the person can only view: its row is text, Add is off.
export const MarkNotConsumableViewOnlyLocation: Story = {
  args: {
    ...MarkNotConsumable.args,
    canEditLocation: (locationId: string) => locationId !== 'loc-office',
  },
}

// "Mark as consumable" changes no stock, so there is no summary. A recipe
// row below it can now be written.
export const MarkConsumable: Story = {
  args: {
    open: true,
    itemName: 'Cup',
    shelfName: 'Breakfast Things',
    axes: [
      consumableAxis,
      { ...recipeAxis, options: [{ id: 'r1', name: 'Pancakes', depth: 0 }] },
    ],
    onOpenChange: () => {},
    onConfirm: async () => {},
  },
}
