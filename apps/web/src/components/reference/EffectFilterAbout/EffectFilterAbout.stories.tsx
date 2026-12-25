import type { Meta, StoryObj } from '@storybook/react'
import { EffectFilterAbout } from './EffectFilterAbout'

const meta = {
  title: 'Reference/EffectFilterAbout',
  component: EffectFilterAbout,
  args: { className: 'max-w-md' },
} satisfies Meta<typeof EffectFilterAbout>

export default meta
type Story = StoryObj<typeof meta>

// Folded, as Settings › Effects shows it first
export const Folded: Story = {}

// Opened: the four texts and the icon legend
export const Opened: Story = {
  play: async ({ canvasElement }) => {
    canvasElement.querySelector('details')?.setAttribute('open', '')
  },
}
