import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { MOVE_REASONS, MoveStockError } from '@/lib/moveStock'
import type { ItemStock, PantryItem } from '@/types'
import { type MovePlace, MoveStockDialog, type MoveStockDialogProps } from '.'

// Demo data: water in House, moved to a go bag or the car.
const JAN_5 = new Date('2027-01-05T00:00:00Z')
const MAR_1 = new Date('2027-03-01T00:00:00Z')
const NOW = new Date('2026-12-29T00:00:00Z')

const WATER: PantryItem = {
  id: 'item-water',
  name: 'water',
  names: { en: 'water', tw: '水' },
  tagIds: [],
  vendorIds: [],
  packageUnit: 'bottle',
  packageUnitNames: { en: 'bottle', tw: '瓶' },
  targetUnit: 'package',
  consumeAmount: 1,
  consumable: true,
  expirationMode: 'date',
  targetQuantity: 10,
  refillThreshold: 2,
  packedQuantity: 6,
  unpackedQuantity: 0,
  createdAt: NOW,
  updatedAt: NOW,
}

function stock(locationId: string, fields: Partial<ItemStock> = {}): ItemStock {
  return {
    id: `stock-${locationId}`,
    itemId: WATER.id,
    locationId,
    targetQuantity: 2,
    refillThreshold: 1,
    packedQuantity: 0,
    unpackedQuantity: 0,
    isActive: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...fields,
  }
}

const SOURCE: MovePlace & { stock: ItemStock } = {
  locationId: 'house',
  label: 'House',
  name: 'House',
  stock: stock('house', {
    packedQuantity: 6,
    targetQuantity: 10,
    refillThreshold: 2,
    dueDate: JAN_5,
  }),
}

const BAG_SAME_DATE: MovePlace = {
  locationId: 'bag',
  label: 'House › Go bag (Dad)',
  name: 'Go bag (Dad)',
  stock: stock('bag', { packedQuantity: 1, dueDate: JAN_5 }),
}
const CAR_OTHER_DATE: MovePlace = {
  locationId: 'car',
  label: 'Car',
  name: 'Car',
  stock: stock('car', { packedQuantity: 2, dueDate: MAR_1 }),
}
const OFFICE_NEW: MovePlace = {
  locationId: 'office',
  label: 'Office',
  name: 'Office',
}
const CABIN_INACTIVE: MovePlace = {
  locationId: 'cabin',
  label: 'Cabin',
  name: 'Cabin',
  stock: stock('cabin', { packedQuantity: 0, isActive: false }),
}

const TARGETS = [BAG_SAME_DATE, CAR_OTHER_DATE, OFFICE_NEW, CABIN_INACTIVE]

// The dialog's target is controlled: the story keeps it in state.
function Controlled(props: MoveStockDialogProps) {
  const [targetId, setTargetId] = useState(props.targetId)
  return (
    <MoveStockDialog
      {...props}
      targetId={targetId}
      onTargetChange={setTargetId}
    />
  )
}

const meta: Meta<typeof MoveStockDialog> = {
  title: 'Components/Item/MoveStockDialog',
  component: MoveStockDialog,
  render: (args) => <Controlled {...args} />,
  args: {
    item: WATER,
    source: SOURCE,
    targets: TARGETS,
    targetId: null,
    isOpen: true,
    onClose: () => {},
    onTargetChange: () => {},
    onMove: async () => {},
  },
}

export default meta
type Story = StoryObj<typeof MoveStockDialog>

/** Nothing picked yet: Move is off. */
export const Default: Story = {}

/** A target with the same date: one line says the date it gets. */
export const SameDate: Story = {
  args: { targetId: BAG_SAME_DATE.locationId },
}

/** The target holds the item with another date: three choices. */
export const DateChoice: Story = {
  args: { targetId: CAR_OTHER_DATE.locationId },
}

/** The target never held the item: its target and refill level. */
export const NewTarget: Story = {
  args: { targetId: OFFICE_NEW.locationId },
}

/** The item is not active at the target: the line, the box and the hint. */
export const InactiveTarget: Story = {
  args: { targetId: CABIN_INACTIVE.locationId },
}

/** A non-consumable item: one Amount field and no date. */
export const NotConsumable: Story = {
  args: {
    item: { ...WATER, consumable: false, expirationMode: 'disabled' },
    targetId: BAG_SAME_DATE.locationId,
  },
}

/** Someone changed the stock: the move is refused and the amounts stay. */
export const StockChanged: Story = {
  args: {
    targetId: BAG_SAME_DATE.locationId,
    onMove: async () => {
      throw new MoveStockError(MOVE_REASONS.STOCK_CHANGED, 'changed')
    },
  },
}
