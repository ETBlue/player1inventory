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
    // In tone order, as `effectChoicesOf` gives them. The tones assume a
    // good direction for blood lipids and inflammatory markers (lowers)
    choices: [
      {
        effectRef: 'b:blood-lipids',
        direction: 'lowers',
        label: 'Blood lipids',
        tone: 'healthy',
      },
      {
        effectRef: 'b:inflammation',
        direction: 'lowers',
        label: 'Inflammatory markers',
        tone: 'healthy',
      },
      {
        effectRef: 'b:inflammation',
        direction: 'raises',
        label: 'Inflammatory markers',
        tone: 'unhealthy',
      },
      {
        effectRef: 'b:alertness',
        direction: 'raises',
        label: 'Alertness',
        tone: 'neutral',
      },
      {
        effectRef: 'b:sleep',
        direction: 'lowers',
        label: 'Sleep',
        tone: 'neutral',
      },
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

// Nothing picked: a plain trigger. Each choice counts its items
export const Default: Story = {
  args: {
    counts: new Map([
      ['b:blood-lipids:lowers', 3],
      ['b:inflammation:lowers', 5],
      ['b:inflammation:raises', 1],
      ['b:alertness:raises', 2],
    ]),
  },
}

// Before the effects have a good direction, every choice is "other": one
// group, no group heading
export const NoGoodDirection: Story = {
  args: {
    choices: [
      {
        effectRef: 'b:alertness',
        direction: 'raises',
        label: 'Alertness',
        tone: 'neutral',
      },
      {
        effectRef: 'b:inflammation',
        direction: 'lowers',
        label: 'Inflammatory markers',
        tone: 'neutral',
      },
    ],
  },
}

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
