import type { Meta, StoryObj } from '@storybook/react'
import { moveTargets } from '@/lib/locationMove'
import { MoveLocationPicker } from './MoveLocationPicker'

// The Move to… picker of the location page (sub-locations plan task
// W1b.1). Demo data only: House › Go bag › Power, House › Kitchen, Car ›
// Trunk box, and Office.

const ROWS = [
  { id: 'house', name: 'House', parentId: null },
  { id: 'bag', name: 'Go bag', parentId: 'house' },
  { id: 'power', name: 'Power', parentId: 'bag' },
  { id: 'kitchen', name: 'Kitchen', parentId: 'house' },
  { id: 'car', name: 'Car', parentId: null },
  { id: 'trunk', name: 'Trunk box', parentId: 'car' },
  { id: 'office', name: 'Office', parentId: null },
]

const meta = {
  title: 'Components/Location/MoveLocationPicker',
  component: MoveLocationPicker,
  args: {
    locationName: 'Go bag',
    targets: moveTargets(ROWS, 'bag', 4),
    maxDepth: 4,
    onPick: () => {},
    onClose: () => {},
  },
} satisfies Meta<typeof MoveLocationPicker>

export default meta
type Story = StoryObj<typeof meta>

/** Every target can be picked, except the place Go bag is now. */
export const Default: Story = {}

/** Two levels allowed: Go bag (with Power) cannot go one level deeper. */
export const TooDeep: Story = {
  args: { targets: moveTargets(ROWS, 'bag', 2), maxDepth: 2 },
}

/** Cloud: the person organizes House and Office, not Car. */
export const NotOrganizerOfCar: Story = {
  args: {
    targets: moveTargets(ROWS, 'bag', 4, (top) => top !== 'car'),
  },
}
