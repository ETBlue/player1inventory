import type { Meta, StoryObj } from '@storybook/react'
import { EffectFilterAbout } from './EffectFilterAbout'

const meta = {
  title: 'Components/Reference/EffectFilterAbout',
  component: EffectFilterAbout,
  args: { className: 'max-w-md' },
} satisfies Meta<typeof EffectFilterAbout>

export default meta
type Story = StoryObj<typeof meta>

// As Settings › Effects shows it: open, the icon legend and two short lines
export const Default: Story = {}

// A narrow screen (390 px)
export const Narrow: Story = {
  args: { className: 'max-w-[358px]' },
}
