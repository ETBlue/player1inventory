import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { EffectFilterDropdown } from './EffectFilterDropdown'

// The Effects axis of the item filters (catalog templates plan PR N5). The
// choices are the built-in effects that a link reaches.
const meta = {
  title: 'Components/Reference/EffectFilterDropdown',
  component: EffectFilterDropdown,
  parameters: { layout: 'padded' },
  args: {
    choices: [
      { effectRef: 'b:alertness', direction: 'raises', label: 'Alertness' },
      {
        effectRef: 'b:blood-lipids',
        direction: 'lowers',
        label: 'Blood lipids',
      },
      {
        effectRef: 'b:inflammation',
        direction: 'lowers',
        label: 'Inflammatory markers',
      },
      {
        effectRef: 'b:inflammation',
        direction: 'raises',
        label: 'Inflammatory markers',
      },
      { effectRef: 'b:sleep', direction: 'lowers', label: 'Sleep' },
    ],
    selected: [],
    minEvidence: undefined,
    onToggle: fn(),
    onEvidenceChange: fn(),
    onClear: fn(),
    // The manage link needs a router; the list toolbar has one
    showManageLink: false,
  },
} satisfies Meta<typeof EffectFilterDropdown>

export default meta
type Story = StoryObj<typeof meta>

// Nothing picked: a plain trigger
export const Default: Story = {}

// One pick, "authorised only": the trigger counts the pick
export const WithPick: Story = {
  args: {
    selected: [{ effectRef: 'b:inflammation', direction: 'lowers' }],
    minEvidence: 'authorised',
  },
}

// A household with no item nutrients still sees every reachable effect
export const TwoPicks: Story = {
  args: {
    selected: [
      { effectRef: 'b:inflammation', direction: 'lowers' },
      { effectRef: 'b:sleep', direction: 'lowers' },
    ],
  },
}
