import type { Meta, StoryObj } from '@storybook/react'
import { MoveLocationConfirm } from './MoveLocationConfirm'

// The move confirm of the location page (sub-locations plan task W1b.2).
// Demo people only.

const meta = {
  title: 'Components/Location/MoveLocationConfirm',
  component: MoveLocationConfirm,
  args: {
    locationName: 'Go bag',
    targetName: 'Car',
    topName: 'Car',
    gain: [{ userId: 'u-kai', displayName: 'Kai', role: 'participant' }],
    loss: [
      { userId: 'u-mei', displayName: 'Mei', role: 'viewer' },
      { userId: 'u-ann', displayName: 'Ann', role: 'participant' },
    ],
    onConfirm: async () => {},
    onClose: () => {},
  },
} satisfies Meta<typeof MoveLocationConfirm>

export default meta
type Story = StoryObj<typeof meta>

/** A move to another tree: who gains and who loses access. */
export const BetweenTrees: Story = {}

/** Only losses (the new tree has fewer people). */
export const OnlyLoss: Story = { args: { gain: [] } }

/** A promotion: everyone keeps their role unless the person changes it. */
export const Promotion: Story = {
  args: {
    targetName: null,
    topName: 'Go bag',
    gain: [],
    loss: [],
    promotionPeople: [
      { userId: 'u-ola', displayName: 'Ola', role: 'organizer' },
      { userId: 'u-mei', displayName: 'Mei', role: 'viewer' },
    ],
  },
}

/** The people changed after the dialog opened; the lists were read again. */
export const Changed: Story = { args: { changed: true } }
