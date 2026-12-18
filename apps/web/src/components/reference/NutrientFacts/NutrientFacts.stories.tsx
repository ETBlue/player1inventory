import type { Meta, StoryObj } from '@storybook/react'
import { nutrientView } from '@/test/referenceFixtures'
import { NutrientFacts } from '.'

const meta = {
  title: 'Components/Reference/NutrientFacts',
  component: NutrientFacts,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof NutrientFacts>

export default meta
type Story = StoryObj<typeof meta>

// Calcium: both limits from the TW rules, standard ids, parent Minerals
export const Calcium: Story = {
  args: { nutrient: nutrientView('b:calcium'), parentName: 'Minerals' },
}

// A group with no limits of its own (Minerals): "None"
export const Group: Story = {
  args: { nutrient: nutrientView('b:minerals'), parentName: null },
}

// Live cultures: a rule that is a text, not a number
export const TextRule: Story = {
  args: { nutrient: nutrientView('b:live-cultures'), parentName: null },
}

// Polyphenols: a level no law sets, marked as a proposal
export const Proposal: Story = {
  args: { nutrient: nutrientView('b:polyphenols'), parentName: null },
}
