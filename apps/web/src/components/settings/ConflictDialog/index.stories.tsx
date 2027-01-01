import type { Meta, StoryObj } from '@storybook/react'
import type { ConflictSummary } from '@/lib/importData'
import { ConflictDialog } from '.'

const meta: Meta<typeof ConflictDialog> = {
  title: 'Components/Account & Data/ConflictDialog',
  component: ConflictDialog,
  parameters: {
    layout: 'padded',
  },
  args: {
    open: true,
    onSkip: () => {},
    onReplace: () => {},
    onClear: () => {},
    onClose: () => {},
  },
}

export default meta
type Story = StoryObj<typeof ConflictDialog>

// `shelves` is required on `ConflictSummary` (src/lib/importData.ts:998) but is
// NOT in the dialog's `ENTITY_KEYS` list (ConflictDialog.tsx:25-34), so a shelf
// conflict renders no group and there is no
// `settings.import.conflictDialog.entityTypes.shelves` label in either locale.
// Every story therefore keeps it empty: a non-empty value would change nothing
// on screen and would read as if the dialog handled shelves.
const emptyConflicts: ConflictSummary = {
  items: [],
  tags: [],
  tagTypes: [],
  vendors: [],
  recipes: [],
  inventoryLogs: [],
  shoppingCarts: [],
  cartItems: [],
  shelves: [],
}

export const FewConflicts: Story = {
  args: {
    conflicts: {
      ...emptyConflicts,
      items: [
        { id: 'item-1', name: 'Milk', matchReasons: ['id'] },
        { id: 'item-2', name: 'Eggs', matchReasons: ['name'] },
      ],
      vendors: [
        { id: 'vendor-1', name: 'Costco', matchReasons: ['id', 'name'] },
      ],
    },
  },
}

export const ManyConflicts: Story = {
  args: {
    conflicts: {
      items: [
        { id: 'item-1', name: 'Milk', matchReasons: ['id'] },
        { id: 'item-2', name: 'Eggs', matchReasons: ['name'] },
        { id: 'item-3', name: 'Butter', matchReasons: ['id', 'name'] },
      ],
      tags: [
        { id: 'tag-1', name: 'Dairy', matchReasons: ['name'] },
        { id: 'tag-2', name: 'Frozen', matchReasons: ['id'] },
      ],
      tagTypes: [
        { id: 'tagtype-1', name: 'Storage', matchReasons: ['id', 'name'] },
      ],
      vendors: [
        { id: 'vendor-1', name: 'Costco', matchReasons: ['id'] },
        { id: 'vendor-2', name: 'Trader Joes', matchReasons: ['name'] },
      ],
      recipes: [
        { id: 'recipe-1', name: 'Pancakes', matchReasons: ['id', 'name'] },
      ],
      inventoryLogs: [
        { id: 'log-1', name: 'log-1', matchReasons: ['id'] },
        { id: 'log-2', name: 'log-2', matchReasons: ['id'] },
      ],
      shoppingCarts: [{ id: 'cart-1', name: 'cart-1', matchReasons: ['id'] }],
      cartItems: [{ id: 'ci-1', name: 'ci-1', matchReasons: ['id'] }],
      shelves: [],
    },
  },
}

export const MixedMatchReasons: Story = {
  args: {
    conflicts: {
      ...emptyConflicts,
      items: [
        { id: 'item-1', name: 'Milk', matchReasons: ['id'] },
        { id: 'item-2', name: 'Eggs', matchReasons: ['name'] },
        { id: 'item-3', name: 'Butter', matchReasons: ['id', 'name'] },
        { id: 'item-4', name: 'Cheese', matchReasons: ['id'] },
        { id: 'item-5', name: 'Yogurt', matchReasons: ['name'] },
      ],
      recipes: [
        { id: 'recipe-1', name: 'Pancakes', matchReasons: ['id', 'name'] },
        { id: 'recipe-2', name: 'Smoothie', matchReasons: ['name'] },
      ],
    },
  },
}

/**
 * What a household `manager` sees: no "Clear & import", because `clear` is
 * for the owner only (households H4 task E.4).
 */
export const WithoutClear: Story = {
  args: {
    allowClear: false,
    conflicts: {
      ...emptyConflicts,
      items: [{ id: 'item-1', name: 'Milk', matchReasons: ['id'] }],
    },
  },
}

/**
 * What the household owner sees in cloud mode: "Clear & import" opens a
 * second confirm that asks for the household name, typed exactly (owner
 * decision O40, households H6 task K.0). Local mode passes no name and keeps
 * the one-press button.
 */
export const ClearAsksHouseholdName: Story = {
  args: {
    clearConfirmName: 'The Lins',
    conflicts: {
      ...emptyConflicts,
      items: [{ id: 'item-1', name: 'Milk', matchReasons: ['id'] }],
    },
  },
}
